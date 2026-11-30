// 관리자 > 수기 연구 > 블라인드 채점 (#/admin/paper/blind)
// 채점자 2·3의 자리. 연구 번호, 반, 차시, 다른 채점자의 점수, AI 채점을 보여 주지 않고 채점자마다 정해진 무작위 순서로 채점한다.
// 그림은 증명 칸만 자른 것이다(차시를 알 수 있는 인쇄 글자를 뺌). 주소에도 연구 번호를 쓰지 않는다.

import { BLIND_RATERS, PAPER_METHODS, paperProblem } from '../../data/paperStudy.js';
import { ACTUAL_METHOD_OPTIONS, COMPLETENESS_OPTIONS, DEFAULT_RUBRIC, RUBRIC_TOTAL } from '../../data/rubric.js';
import {
  flushPaper, hasUnsavedPaper, isRated, missingScores, onPaperChange, paperImage, paperItems, paperRating, paperSaveState, paperValue, savePaperRating, totalScore,
} from '../../state/paperStore.js';
import { readJson, writeJson } from '../../state/storage.js';
import { notice } from '../../ui/components.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { radioLines } from './gradingParts.js';
import { paperChrome, SAVE_TEXT, withPaper } from './paperParts.js';

const KEY = 'checkyourprove.prototype.paperBlind';

/** 채점자마다 다르고 늘 같은 무작위 순서(글자를 섞어 만든 수로 정렬) */
export function blindPaperOrder(rater, ids) {
  const rank = (id) => {
    let h = 2166136261;
    for (const ch of `${rater}|${id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  };
  return [...ids].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export function renderPaperBlind(root) {
  return withPaper(root, '블라인드 채점', () => mount(root));
}

function mount(root) {
  const saved = readJson(KEY, {}) ?? {};
  const view = {
    rater: BLIND_RATERS.some((r) => r.id === saved.rater) ? saved.rater : BLIND_RATERS[0].id,
    prop: ['1', '2', '3'].includes(saved.prop) ? saved.prop : 'all',
  };
  let list = [];
  let at = -1; // -1: 시작 화면, list.length: 끝
  let alive = true;

  const makeList = () => {
    list = blindPaperOrder(view.rater, paperItems().filter((i) => view.prop === 'all' || String(i.prop) === view.prop).map((i) => i.id));
  };
  const item = () => paperItems().find((i) => i.id === list[at]);
  const rating = () => paperRating(list[at], view.rater);
  const doneCount = () => list.filter((id) => isRated(id, view.rater)).length;
  const nextOpen = (from) => {
    const after = list.findIndex((id, k) => k >= from && !isRated(id, view.rater));
    return after >= 0 ? after : list.findIndex((id) => !isRated(id, view.rater));
  };

  function drawStart(focusName = null) {
    const done = doneCount();
    root.innerHTML = `<div class="page page--teacher page--paper">
      ${paperChrome('blind', '누가 몇 차시에 쓴 증명인지 모르는 상태로 채점합니다. 다른 채점자의 점수와 AI 채점도 보이지 않습니다.')}
      <section class="panel" aria-labelledby="bl-start">
        <h2 id="bl-start" class="section-title">채점자와 명제 고르기</h2>
        <div class="paper-filter">
          <div class="field"><label class="field__label" for="bl-rater">채점자</label><select class="field__select" id="bl-rater" name="rater">${BLIND_RATERS.map((r) => `<option value="${r.id}"${r.id === view.rater ? ' selected' : ''}>${escapeHtml(r.label)}</option>`).join('')}</select></div>
          <div class="field"><label class="field__label" for="bl-prop">명제</label><select class="field__select" id="bl-prop" name="prop">${[['all', '전체'], ['1', '명제 1'], ['2', '명제 2'], ['3', '명제 3']].map(([v, t]) => `<option value="${v}"${v === view.prop ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
        </div>
        <p>${list.length}개 중 <strong class="num">${done}</strong>개를 채점했습니다.</p>
        <div class="actions actions--start"><button type="button" class="button button--primary" data-action="start"${done === list.length ? ' disabled' : ''}>${done === list.length ? '모두 채점했습니다' : done ? '이어서 채점하기' : '채점 시작하기'}</button></div>
        <p class="meta">증명은 채점자마다 정해진 무작위 순서로 나옵니다. 모두 채점하지 않아도 앞에서부터 원하는 만큼만 채점할 수 있으며, 채점한 증명만 일치도 계산에 씁니다.</p>
      </section>
      ${notice('eye', '알아 둘 점', 'AI 증명은 말투나 길이 때문에, 학생의 증명은 글씨 때문에 누가 언제 썼는지 짐작될 수 있습니다. 같은 사람이 채점자 2로 다시 채점하면 채점자 간 일치도가 아니라 같은 사람의 채점이 얼마나 일관적인지를 보여 줍니다. 이 화면도 관리자만 열 수 있습니다.')}
    </div>`;
    if (focusName) root.querySelector(`[name="${focusName}"]`)?.focus();
  }

  function drawItem() {
    const i = item();
    const r = rating();
    const methods = paperValue(i.id, 'method') ?? [];
    const proof = String(paperValue(i.id, 'proof') ?? '');
    root.innerHTML = `<div class="page page--teacher page--grade page--paper paper-desk">
      <header class="paper-head">
        <h1>블라인드 채점 <span class="grade-count">${at + 1} / ${list.length}</span></h1>
        <p class="grade-who"><span class="tag">${escapeHtml(BLIND_RATERS.find((x) => x.id === view.rater).label)}</span><span class="tag">명제 ${i.prop}</span><span data-progress></span></p>
        <p class="proposition__statement paper-statement">${statementHtml(paperProblem(i.prop).statement)}</p>
        <div class="paper-head__nav"><button type="button" class="button button--ghost button--small" data-action="stop">그만하기</button>${at > 0 ? '<button type="button" class="button button--ghost button--small" data-action="prev">이전</button>' : ''}</div>
      </header>
      <div class="split grade-layout paper-layout">
        <section class="split__main grade-read paper-read" aria-labelledby="bl-src" tabindex="0">
          <h2 id="bl-src" class="section-title">증명</h2>
          <div data-img-status role="status"></div>
          <div class="paper-scan"><img data-blind-img alt="손글씨 증명" style="width:100%" hidden></div>
          <p class="meta">체크한 증명 방법: ${escapeHtml(methods.length ? methods.map((m) => PAPER_METHODS.find((x) => x.id === m)?.label ?? m).join(', ') : '없음')}</p>
          <h3 class="grade-sub__title">글자로 옮긴 증명</h3>
          <p class="paper-proof">${proof.trim() ? escapeHtml(proof) : '쓴 증명이 없습니다.'}</p>
          <p class="meta">손글씨를 기준으로 채점하고, 옮긴 글은 참고만 해 주세요. 칸 밖에 쓴 글이나 첫 글자는 그림에서 잘리거나 가려질 수 있으니, 이럴 때는 옮긴 글도 확인해 주세요.</p>
        </section>
        <div class="split__side paper-right"><div class="paper-right__body"><section class="grade-form" data-score-form aria-labelledby="bl-score">
          <h2 id="bl-score" class="section-title">증명 채점</h2>
          ${proof.trim() || r.gradedAt ? '' : '<div class="actions actions--start"><button type="button" class="button button--secondary button--small" data-action="blank">쓴 증명이 없음: 모두 0점으로 고르기</button></div>'}
          ${DEFAULT_RUBRIC.map((c) => radioLines({
            name: `c-${c.id}`, legend: `${c.title} (0~${c.max}점)`, help: c.desc, value: r.scores?.[c.id],
            options: Object.keys(c.levels).map(Number).sort((a, b) => b - a).map((n) => ({ id: n, html: `<strong class="num">${n}점</strong> ${escapeHtml(c.levels[n])}` })),
          })).join('')}
          ${radioLines({ name: 'completeness', legend: '완성도 (점수에 넣지 않음)', value: r.completeness, options: COMPLETENESS_OPTIONS })}
          ${radioLines({ name: 'actualMethod', legend: '실제로 쓴 증명법', value: r.actualMethod, options: ACTUAL_METHOD_OPTIONS })}
          <div class="field"><label class="field__label" for="bl-memo">채점 메모 <span class="field__req">(선택)</span></label>
            <textarea class="field__input" id="bl-memo" name="memo" rows="2">${escapeHtml(r.note ?? '')}</textarea></div>
        </section></div>
          <div class="actions grade-actions">
            <p class="grade-total" data-total aria-live="polite"></p>
            <p class="save-status" data-save role="status"></p>
            <p class="field__error" data-missing role="alert"></p>
            <button type="button" class="button button--primary" data-action="done">채점 끝내고 다음</button>
          </div>
        </div>
      </div>
    </div>`;
    drawStatus();
    loadImage();
  }

  function drawStatus() {
    if (at < 0) return;
    const r = rating();
    const n = Object.values(r.scores ?? {}).filter((v) => v != null).length;
    const set = (sel, html) => { const el = root.querySelector(sel); if (el && el.innerHTML !== html) el.innerHTML = html; };
    set('[data-total]', `합계 <strong class="num">${n ? totalScore(r) : '–'}</strong> / ${RUBRIC_TOTAL}${n && n < DEFAULT_RUBRIC.length ? ` <span class="meta">(${n}/${DEFAULT_RUBRIC.length}개)</span>` : ''}`);
    set('[data-save]', escapeHtml(SAVE_TEXT[paperSaveState()]));
    set('[data-progress]', `<span class="tag ${isRated(list[at], view.rater) ? 'tag--mint' : ''}">${isRated(list[at], view.rater) ? '채점함' : '채점 전'}</span>`);
  }

  function loadImage() {
    const id = list[at];
    const status = root.querySelector('[data-img-status]');
    status.innerHTML = '<span class="meta">손글씨를 불러오는 중…</span>';
    paperImage(id, 'blind').then((src) => {
      if (!alive || list[at] !== id) return;
      const img = root.querySelector('[data-blind-img]');
      img.src = src;
      img.hidden = false;
      status.innerHTML = '';
      const next = nextOpen(at + 1);
      if (next >= 0 && next !== at) paperImage(list[next], 'blind').catch(() => {});
    }, (error) => {
      if (!alive || list[at] !== id) return;
      status.innerHTML = `${notice('warn', '손글씨를 불러오지 못했어요', error?.message ?? '')}<button type="button" class="button button--secondary button--small" data-action="img-retry">다시 시도</button>`;
    });
  }

  function show(index) {
    flushPaper();
    at = index;
    if (at < 0) drawStart();
    else drawItem();
    window.scrollTo(0, 0);
    const h1 = root.querySelector('h1');
    h1?.setAttribute('tabindex', '-1');
    h1?.focus({ preventScroll: true });
  }
  const save = (patch) => savePaperRating(list[at], view.rater, patch);
  const check = (name, value) => {
    const input = root.querySelector(`[data-score-form] input[name="${name}"][value="${value}"]`);
    if (input) input.checked = true;
  };

  const ACTIONS = {
    start: () => show(nextOpen(0)),
    stop: () => show(-1),
    prev: () => show(at - 1),
    'img-retry': loadImage,
    blank: () => {
      save({ scores: Object.fromEntries(DEFAULT_RUBRIC.map((c) => [c.id, 0])), completeness: 'none', actualMethod: 'unclear' });
      DEFAULT_RUBRIC.forEach((c) => check(`c-${c.id}`, 0));
      check('completeness', 'none');
      check('actualMethod', 'unclear');
    },
    done: () => {
      const missing = missingScores(rating(), false);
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
      save({ gradedAt: new Date().toISOString() });
      show(nextOpen(at + 1));
    },
  };
  const onClick = (event) => {
    const b = event.target.closest('[data-action]');
    if (b && ACTIONS[b.dataset.action]) ACTIONS[b.dataset.action](b);
  };
  const onChange = ({ target: t }) => {
    if (at < 0) {
      if (!(t.name in view)) return;
      view[t.name] = t.value;
      writeJson(KEY, view);
      makeList();
      drawStart(t.name);
      return;
    }
    if (!t.closest('[data-score-form]') || t.type !== 'radio') return;
    if (t.name.startsWith('c-')) save({ scores: { ...(rating().scores ?? {}), [t.name.slice(2)]: Number(t.value) } });
    else save({ [t.name]: t.value });
    const slot = root.querySelector(`[data-error-for="${t.name}"]`);
    if (slot) slot.hidden = true;
    root.querySelector('[data-missing]').textContent = '';
  };
  const onInput = ({ target: t }) => {
    if (t.name === 'memo' && at >= 0) save({ note: t.value });
  };
  const onLeave = (event) => {
    if (hasUnsavedPaper()) event.preventDefault();
  };

  makeList();
  drawStart();
  const off = onPaperChange(drawStatus);
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  window.addEventListener('beforeunload', onLeave);
  return () => {
    alive = false;
    off();
    flushPaper();
    root.removeEventListener('click', onClick);
    root.removeEventListener('change', onChange);
    root.removeEventListener('input', onInput);
    window.removeEventListener('beforeunload', onLeave);
  };
}
