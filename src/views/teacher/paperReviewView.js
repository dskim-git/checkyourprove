// 관리자 > 수기 연구 > 활동지 하나 확인·채점 (#/admin/paper/P01-w1-1)
// 왼쪽: 손글씨 원본(확대)과 학생이 쓴 답 전부(판독 초안을 바로 고침, 답 확인 끝내기). 오른쪽: AI 채점, 루브릭.
// 넓은 화면(paper-desk)에서는 화면 전체가 스크롤되지 않는다. 원본, 답, 채점 칸만 저마다 스크롤하고 제목은 한 줄로 줄인다(2026-11-30 사용자 요청).
// 고치면 바로 저장된다(처음 판독한 값은 따로 남는다). 별과 반영 비율 칸에는 그 부분을 확대한 그림을 함께 보여 준다.
// "답 확인"과 "증명 채점"은 따로 끝낼 수 있다. AI 제안은 참고용이고 점수는 직접 고른다(제안을 보기 전 점수를 남김).

import { paperFields, paperProblem, paperStage, READING_OPTIONS } from '../../data/paperStudy.js';
import { ACTUAL_METHOD_OPTIONS, COMPLETENESS_OPTIONS, DEFAULT_RUBRIC, RUBRIC_TOTAL } from '../../data/rubric.js';
import { buildGradeAssistRequest } from '../../services/aiRequests.js';
import { requestGradeAssist } from '../../services/teacherAi.js';
import {
  flushPaper, hasUnsavedPaper, isConfirmed, isEdited, isGraded, missingScores, onPaperChange, openUncertain, paperImage, paperItem, paperReview,
  paperSaveState, paperValue, savePaperReview, setPaperValue, totalScore,
} from '../../state/paperStore.js';
import { breadcrumb, notice, renderNotFound } from '../../ui/components.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { radioLines } from './gradingParts.js';
import { paperQueue, reviewHref, SAVE_TEXT, withPaper } from './paperParts.js';

const labelOf = (options, id) => options.find((o) => o.id === id)?.label ?? id;
let zoom = 100; // 다음 활동지에서도 같은 크기로 본다

export function renderPaperReview(root, [id]) {
  return withPaper(root, '수기 연구', () => mount(root, id));
}

function mount(root, id) {
  const item = paperItem(id);
  if (!item) {
    renderNotFound(root);
    return null;
  }
  const fields = paperFields(item.stage);
  // 들어올 때의 순서를 쓴다(끝낸 것이 조건에서 빠져도 이전·다음이 흐트러지지 않게)
  const queue = paperQueue(id);
  const index = queue.findIndex((i) => i.id === id);
  const prev = queue[index - 1];
  const next = queue[index + 1];
  let alive = true;
  let aiPending = false;
  let aiError = '';

  const draftText = (f) => {
    const v = item.draft?.[f.key];
    if (f.type === 'multi') return v?.length ? v.map((x) => labelOf(f.options, x)).join(', ') : '없음';
    if (v == null) return f.none ?? '없음';
    return f.options ? labelOf(f.options, v) : v || '빈칸';
  };

  function control(f) {
    const v = paperValue(id, f.key);
    const fid = `pv-${f.key}`;
    if (f.type === 'text') return `<textarea class="field__input" id="${fid}" name="${fid}" rows="${f.rows}" aria-describedby="${fid}-state">${escapeHtml(v ?? '')}</textarea>`;
    if (f.type === 'select') {
      return `<select class="field__select" id="${fid}" name="${fid}" aria-describedby="${fid}-state">${f.none ? `<option value=""${v == null ? ' selected' : ''}>${escapeHtml(f.none)}</option>` : ''}${f.options.map((o) => `<option value="${o.id}"${v === o.id ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select>`;
    }
    const multi = f.type === 'multi';
    const list = multi ? f.options : [...f.options, { id: '', label: f.none }];
    const on = (o) => (multi ? (v ?? []).includes(o.id) : o.id === '' ? v == null : v === o.id);
    return `<div class="pick-group__options">${list.map((o) => `<label class="pick pick--tag"><input type="${multi ? 'checkbox' : 'radio'}" name="${fid}" value="${o.id}"${on(o) ? ' checked' : ''}><span>${escapeHtml(o.label)}</span></label>`).join('')}</div>`;
  }

  const fieldState = (f) => {
    const unsure = openUncertain(id).includes(f.key);
    return `${unsure ? '<span class="tag tag--warn">판독이 애매함</span>' : ''}${isEdited(id, f.key)
      ? `<span class="tag tag--mint">고침</span><span class="meta paper-draft">처음 판독: ${escapeHtml(draftText(f))}</span><button type="button" class="button button--ghost button--small" data-action="undo" data-key="${f.key}" aria-label="${escapeHtml(f.label)}을 처음 판독으로 되돌리기">되돌리기</button>` : ''}`;
  };

  function fieldBlock(f) {
    const fid = `pv-${f.key}`;
    const state = `<div class="paper-field__state" id="${fid}-state" data-state-for="${f.key}">${fieldState(f)}</div>`;
    const mark = f.mark ? `<img class="paper-mark" data-paper-mark alt="${item.stage === 3 ? '별과 반영 비율' : '별'} 부분을 확대한 그림" hidden>` : '';
    return f.type === 'text' || f.type === 'select'
      ? `<div class="field paper-field" data-field="${f.key}"><label class="field__label" for="${fid}">${escapeHtml(f.label)}</label>${mark}<div data-control>${control(f)}</div>${state}</div>`
      : `<fieldset class="pick-group paper-field" data-field="${f.key}"><legend class="field__label">${escapeHtml(f.label)}</legend>${mark}<div data-control>${control(f)}</div>${state}</fieldset>`;
  }

  function scoreForm() {
    const r = paperReview(id);
    const criteria = DEFAULT_RUBRIC.map((c) => radioLines({
      name: `c-${c.id}`, legend: `${c.title} (0~${c.max}점)`, help: c.desc, value: r.scores?.[c.id], aiSlot: true,
      options: Object.keys(c.levels).map(Number).sort((a, b) => b - a).map((n) => ({ id: n, html: `<strong class="num">${n}점</strong> ${escapeHtml(c.levels[n])}` })),
    })).join('');
    return `<div class="section-head"><h2 id="pr-score" class="section-title">증명 채점</h2><p class="meta">손글씨 원본을 기준으로 채점해 주세요.</p></div>
      <div class="actions actions--start" data-blank-box hidden><button type="button" class="button button--secondary button--small" data-action="blank">쓴 증명이 없음: 모두 0점으로 고르기</button></div>
      ${radioLines({ name: 'reading', legend: '증명 판독은 어땠나요?', help: 'AI가 처음 읽은 글을 기준으로 고릅니다. 판독 정확도를 계산할 때 씁니다.', value: r.reading, options: READING_OPTIONS })}
      ${criteria}
      ${radioLines({ name: 'completeness', legend: '완성도 (점수에 넣지 않음)', value: r.completeness, options: COMPLETENESS_OPTIONS, aiSlot: true })}
      ${radioLines({ name: 'actualMethod', legend: '실제로 쓴 증명법', value: r.actualMethod, options: ACTUAL_METHOD_OPTIONS, aiSlot: true })}
      <div class="field"><label class="field__label" for="pv-memo">채점 메모 <span class="field__req">(선택)</span></label>
        <textarea class="field__input" id="pv-memo" name="memo" rows="2">${escapeHtml(r.note ?? '')}</textarea></div>`;
  }

  // ── 조금씩 다시 그리기(쓰던 글과 초점을 지킨다) ──
  const proofNow = () => String(paperValue(id, 'proof') ?? '');
  function drawStates() {
    fields.forEach((f) => {
      const slot = root.querySelector(`[data-state-for="${f.key}"]`);
      if (slot) slot.innerHTML = fieldState(f);
    });
  }
  function drawStatus() {
    const r = paperReview(id);
    const n = Object.values(r.scores ?? {}).filter((v) => v != null).length;
    const set = (sel, html) => { const el = root.querySelector(sel); if (el && el.innerHTML !== html) el.innerHTML = html; };
    set('[data-total]', `합계 <strong class="num">${n ? totalScore(r) : '–'}</strong> / ${RUBRIC_TOTAL}${n && n < DEFAULT_RUBRIC.length ? ` <span class="meta">(${n}/${DEFAULT_RUBRIC.length}개)</span>` : ''}`);
    set('[data-save]', escapeHtml(SAVE_TEXT[paperSaveState()]));
    set('[data-progress]', `<span class="tag ${isConfirmed(id) ? 'tag--mint' : ''}">${isConfirmed(id) ? '답 확인함' : '답 확인 전'}</span><span class="tag ${isGraded(id) ? 'tag--mint' : ''}">${isGraded(id) ? '채점함' : '채점 전'}</span>`);
    const blank = root.querySelector('[data-blank-box]');
    if (blank) blank.hidden = Boolean(proofNow().trim()) || isGraded(id);
  }

  function drawAi() {
    const panel = root.querySelector('[data-ai-panel]');
    if (!panel) return;
    const { ai } = paperReview(id);
    const empty = !proofNow().trim();
    const stale = ai && ai.text !== proofNow();
    panel.innerHTML = `<div class="section-head"><h2 id="pr-ai" class="section-title">AI 채점</h2>
        <button type="button" class="button button--secondary button--small" data-action="ai"${aiPending || empty ? ' disabled' : ''}>${aiPending ? 'AI가 채점하는 중…' : ai ? '다시 채점하기' : 'AI로 채점하기'}</button></div>
      ${empty ? '<p class="meta">증명이 비어 있어 AI로 채점할 수 없습니다.</p>' : ai ? '' : '<p class="meta">읽어낸 증명을 먼저 확인하고 눌러 주세요. 결과는 참고용입니다. 명제, 체크한 증명법, 증명 글만 보내고 손글씨 그림과 연구 번호는 보내지 않습니다.</p>'}
      ${ai ? `<p class="ai-assist__total">AI 제안 <strong class="num">${ai.total}</strong> / ${RUBRIC_TOTAL}</p><p>${escapeHtml(ai.summary)}</p>
        ${ai.fallback ? '<p class="meta">AI의 답을 읽지 못해 간단한 규칙으로 계산한 결과입니다. 다시 채점해 보세요.</p>' : ''}
        ${stale ? '<p class="field__error">AI가 채점한 뒤 증명 글이 바뀌었습니다. 다시 채점해 주세요.</p>' : ''}
        <p class="meta">기준마다 AI가 고른 점수와 근거를 아래에 표시했습니다. AI도 틀릴 수 있으니 원본과 비교해 주세요.</p>
        ${stale || ai.fallback ? '' : '<div class="actions actions--start"><button type="button" class="button button--ghost button--small" data-action="ai-apply">비어 있는 기준만 AI 점수로 채우기</button></div>'}` : ''}
      ${aiError ? `<p class="field__error" role="alert">${escapeHtml(aiError)}</p>` : ''}`;
    const marks = ai ? {
      ...Object.fromEntries(DEFAULT_RUBRIC.map((c) => [`c-${c.id}`, { text: `AI ${ai.criteria[c.id]}점`, reason: ai.reasons?.[c.id] ?? '' }])),
      completeness: { text: `AI: ${labelOf(COMPLETENESS_OPTIONS, ai.completeness)}`, reason: '' },
      actualMethod: { text: `AI: ${labelOf(ACTUAL_METHOD_OPTIONS, ai.actualMethod)}`, reason: '' },
    } : {};
    root.querySelectorAll('[data-ai-for]').forEach((slot) => {
      const m = marks[slot.dataset.aiFor];
      slot.hidden = !m;
      slot.innerHTML = m ? `<span class="tag tag--ai">${escapeHtml(m.text)}</span>${m.reason ? `<span>${escapeHtml(m.reason)}</span>` : ''}` : '';
    });
  }

  function drawZoom() {
    const img = root.querySelector('[data-paper-img]');
    if (img) img.style.width = `${zoom}%`;
    const out = root.querySelector('[data-zoom]');
    if (out) out.textContent = `${zoom}%`;
  }

  function loadImages() {
    const status = root.querySelector('[data-img-status]');
    status.innerHTML = '<span class="meta">손글씨 원본을 불러오는 중…</span>';
    paperImage(id).then(({ main, mark }) => {
      if (!alive) return;
      const img = root.querySelector('[data-paper-img]');
      img.src = main;
      img.hidden = false;
      root.querySelectorAll('[data-paper-mark]').forEach((m) => { m.src = mark; m.hidden = false; });
      status.innerHTML = '';
      if (next) paperImage(next.id).catch(() => {}); // 다음 활동지를 미리 받아 둔다
    }, (error) => {
      if (!alive) return;
      status.innerHTML = `${notice('warn', '손글씨 원본을 불러오지 못했어요', error?.message ?? '')}<button type="button" class="button button--secondary button--small" data-action="img-retry">다시 시도</button>`;
    });
  }

  function draw() {
    const stage = paperStage(item.stage);
    root.innerHTML = `<div class="page page--teacher page--grade page--paper paper-desk">
      <header class="paper-head">
        ${breadcrumb([{ label: '수기 연구', href: '#/admin/paper' }, { label: id }])}
        <h1>${escapeHtml(stage.label)}, 명제 ${item.prop} <span class="grade-count">${index + 1} / ${queue.length}</span></h1>
        <p class="grade-who"><span class="tag tag--strong">${escapeHtml(item.code)}</span><span class="tag">${Number(item.class)}반</span><span data-progress class="grade-who"></span></p>
        <p class="proposition__statement paper-statement">${statementHtml(paperProblem(item.prop).statement)}</p>
        <div class="paper-head__nav">${prev ? `<a class="button button--ghost button--small" href="${reviewHref(prev.id)}">이전</a>` : ''}${next ? `<a class="button button--ghost button--small" href="${reviewHref(next.id)}">건너뛰기</a>` : ''}</div>
      </header>
      <div class="split grade-layout paper-layout">
        <div class="split__main grade-read paper-left">
        <section class="paper-read paper-source" aria-labelledby="pr-src" tabindex="0">
          <div class="paper-zoom"><h2 id="pr-src" class="section-title">손글씨 원본</h2>
            <span class="paper-zoom__tools"><button type="button" class="button button--ghost button--small" data-action="zoom-out" aria-label="작게">−</button><span class="num" data-zoom aria-live="polite"></span><button type="button" class="button button--ghost button--small" data-action="zoom-in" aria-label="크게">+</button></span></div>
          <div data-img-status role="status"></div>
          <div class="paper-scan"><img data-paper-img alt="${escapeHtml(`${item.code} ${stage.label} 명제 ${item.prop} 손글씨`)}" hidden></div>
        </section>
          <section class="paper-answers" aria-labelledby="pr-answers">
            <h2 id="pr-answers" class="section-title">학생이 쓴 답</h2>
            <p class="meta">AI가 읽은 초안입니다. 원본과 다르면 고치되, 학생이 틀리게 쓴 것은 그대로 둡니다. [?]는 확실하지 않은 글자입니다.</p>
            ${item.memo ? notice('eye', '판독하면서 남긴 메모', item.memo) : ''}
            ${fields.map(fieldBlock).join('')}
            <div class="actions actions--start"><button type="button" class="button button--secondary" data-action="confirm">답 확인 끝내고 다음</button></div>
          </section>
        </div>
        <div class="split__side paper-right">
          <div class="paper-right__body">
            <section class="ai-assist" data-ai-panel aria-labelledby="pr-ai"></section>
            <section class="grade-form" data-score-form aria-labelledby="pr-score">${scoreForm()}</section>
          </div>
          <div class="actions grade-actions">
            <p class="grade-total" data-total aria-live="polite"></p>
            <p class="save-status" data-save role="status"></p>
            <p class="field__error" data-missing role="alert"></p>
            <button type="button" class="button button--primary" data-action="done">확인·채점 끝내고 다음</button>
          </div>
        </div>
      </div>
    </div>`;
    drawStatus();
    drawAi();
    drawZoom();
    loadImages();
  }

  // ── 동작 ──
  const readValue = (f) => {
    const box = root.querySelector(`[data-field="${f.key}"]`);
    if (f.type === 'text') return box.querySelector('textarea').value;
    if (f.type === 'multi') return [...box.querySelectorAll('input:checked')].map((x) => x.value);
    const raw = f.type === 'select' ? box.querySelector('select').value : box.querySelector('input:checked')?.value ?? '';
    return raw === '' ? null : f.options.find((o) => String(o.id) === raw)?.id ?? null;
  };
  const fieldOf = (el) => fields.find((f) => f.key === el.closest('[data-field]')?.dataset.field);

  function setScores(patch) {
    savePaperReview(id, { scores: { ...(paperReview(id).scores ?? {}), ...patch } });
  }
  function checkRadio(name, value) {
    const input = root.querySelector(`[data-score-form] input[name="${name}"][value="${value}"]`);
    if (input) input.checked = true;
  }

  async function runAi() {
    const text = proofNow();
    if (!text.trim() || aiPending) return;
    aiPending = true;
    aiError = '';
    drawAi();
    const methods = paperValue(id, 'method') ?? [];
    const request = buildGradeAssistRequest({
      problem: paperProblem(item.prop), proofText: text, chosenMethod: methods.length === 1 ? methods[0] : methods.length ? '여러 개 체크함' : '체크하지 않음',
      rubric: DEFAULT_RUBRIC, source: 'ink',
    });
    try {
      const result = await requestGradeAssist(request);
      const before = paperReview(id);
      savePaperReview(id, {
        ai: {
          criteria: result.criteria, reasons: result.reasons, completeness: result.completeness, actualMethod: result.actualMethod, summary: result.summary ?? '',
          fallback: result.fallback ?? null, total: Object.values(result.criteria).reduce((s, v) => s + v, 0), text,
          model: request.model ?? null, promptVersion: request.promptVersion ?? null, at: new Date().toISOString(),
        },
        aiSeen: true,
        // 처음 AI를 보기 전에 고른 점수를 남긴다(나중에 AI의 영향을 살펴보려고)
        ...(before.aiSeen ? {} : { scoresBeforeAi: before.scores ?? null }),
      });
    } catch (error) {
      aiError = error?.message || 'AI 채점을 받지 못했어요. 잠시 뒤 다시 눌러 주세요.';
    }
    aiPending = false;
    if (alive) drawAi();
  }

  function go() {
    flushPaper();
    window.location.hash = next ? reviewHref(next.id) : '#/admin/paper';
  }

  function finish() {
    const missing = missingScores(paperReview(id));
    root.querySelectorAll('[data-error-for]').forEach((el) => { el.hidden = true; });
    if (missing.length) {
      missing.forEach((name) => {
        const slot = root.querySelector(`[data-error-for="${name}"]`);
        if (slot) { slot.hidden = false; slot.textContent = '골라 주세요.'; }
      });
      root.querySelector('[data-missing]').textContent = `아직 고르지 않은 채점 항목이 ${missing.length}개 있어요.`;
      const first = root.querySelector(`#g-${missing[0]}`);
      first?.scrollIntoView({ block: 'center' });
      first?.querySelector('input')?.focus({ preventScroll: true });
      return;
    }
    const now = new Date().toISOString();
    savePaperReview(id, { confirmedAt: now, gradedAt: now });
    go();
  }

  const onInput = (event) => {
    const t = event.target;
    if (t.matches('[data-field] textarea')) {
      setPaperValue(id, fieldOf(t).key, t.value);
      if (fieldOf(t).key === 'proof') drawAi();
    } else if (t.name === 'memo') savePaperReview(id, { note: t.value });
  };
  const onChange = (event) => {
    const t = event.target;
    if (t.closest('[data-field]') && !t.matches('textarea')) {
      const f = fieldOf(t);
      setPaperValue(id, f.key, readValue(f));
      return;
    }
    if (!t.closest('[data-score-form]') || t.type !== 'radio') return;
    if (t.name.startsWith('c-')) setScores({ [t.name.slice(2)]: Number(t.value) });
    else savePaperReview(id, { [t.name]: t.value });
    const slot = root.querySelector(`[data-error-for="${t.name}"]`);
    if (slot) slot.hidden = true;
    root.querySelector('[data-missing]').textContent = '';
  };
  const ACTIONS = {
    'zoom-in': () => { zoom = Math.min(250, zoom + 25); drawZoom(); },
    'zoom-out': () => { zoom = Math.max(50, zoom - 25); drawZoom(); },
    'img-retry': loadImages,
    ai: runAi,
    'ai-apply': () => {
      const { ai, scores, completeness, actualMethod } = paperReview(id);
      const fill = Object.fromEntries(DEFAULT_RUBRIC.filter((c) => scores?.[c.id] == null).map((c) => [c.id, ai.criteria[c.id]]));
      setScores(fill);
      Object.entries(fill).forEach(([k, v]) => checkRadio(`c-${k}`, v));
      if (!completeness) { savePaperReview(id, { completeness: ai.completeness }); checkRadio('completeness', ai.completeness); }
      if (!actualMethod) { savePaperReview(id, { actualMethod: ai.actualMethod }); checkRadio('actualMethod', ai.actualMethod); }
    },
    blank: () => {
      const zero = Object.fromEntries(DEFAULT_RUBRIC.map((c) => [c.id, 0]));
      savePaperReview(id, { scores: zero, completeness: 'none', actualMethod: 'unclear' });
      Object.keys(zero).forEach((k) => checkRadio(`c-${k}`, 0));
      checkRadio('completeness', 'none');
      checkRadio('actualMethod', 'unclear');
    },
    undo: (b) => {
      const f = fields.find((x) => x.key === b.dataset.key);
      setPaperValue(id, f.key, item.draft?.[f.key] ?? null);
      const box = root.querySelector(`[data-field="${f.key}"] [data-control]`);
      box.innerHTML = control(f);
      box.querySelector('textarea, select, input')?.focus();
      if (f.key === 'proof') drawAi();
    },
    confirm: () => {
      savePaperReview(id, { confirmedAt: new Date().toISOString() });
      go();
    },
    done: finish,
  };
  const onClick = (event) => {
    const b = event.target.closest('[data-action]');
    if (b && ACTIONS[b.dataset.action]) ACTIONS[b.dataset.action](b);
  };
  const onLeave = (event) => {
    if (hasUnsavedPaper()) event.preventDefault();
  };

  draw();
  const off = onPaperChange(() => {
    drawStates();
    drawStatus();
  });
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('click', onClick);
  window.addEventListener('beforeunload', onLeave);
  return () => {
    alive = false;
    off();
    flushPaper();
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onChange);
    root.removeEventListener('click', onClick);
    window.removeEventListener('beforeunload', onLeave);
  };
}
