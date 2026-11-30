// 관리자 > 수기 연구 > AI 대화 (#/admin/paper/chats, /chats/P01)
// 2차시에 쓴 MIZOU 대화(이름을 지움). 말마다 다룬 명제를 확인하고, 명제별로 태그를 붙이고, 옮겨 적은 증명과 AI 답을 비교한다.
// 원래 대화는 바꾸지 않고 확인한 것만 따로 저장한다. AI 태그 제안은 참고용이고 태그는 직접 고른다.

import { DEFAULT_CHAT_TAGS } from '../../data/chatTags.js';
import { COPY_OPTIONS, paperProblem } from '../../data/paperStudy.js';
import { buildChatTagAssistRequest } from '../../services/aiRequests.js';
import { chatPart, chatsCsv, chatSummary, copyMatch } from '../../services/paperAnalysis.js';
import { requestChatTagAssist } from '../../services/teacherAi.js';
import {
  chatProps, chatReview, flushPaper, hasUnsavedPaper, onPaperChange, paperChat, paperChats, paperItem, paperSaveState, paperValue, saveChatReview,
} from '../../state/paperStore.js';
import { barList, bindChartTips, columns, statTiles } from '../../ui/charts.js';
import { breadcrumb, notice, renderNotFound } from '../../ui/components.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { downloadCsv, paperChrome, reviewHref, SAVE_TEXT, withPaper } from './paperParts.js';

const TAGS = DEFAULT_CHAT_TAGS;
const PROPS = [1, 2, 3];
const percent = (v) => (v == null ? '–' : `${Math.round(v * 100)}%`);
const chatHref = (code) => `#/admin/paper/chats/${code}`;
const tagLabel = (id) => TAGS.find((t) => t.id === id)?.label ?? id;

// ── 목록과 요약 ──
export function renderPaperChats(root) {
  return withPaper(root, 'AI 대화', () => {
    const draw = () => {
      const chats = paperChats();
      const s = chatSummary(chats, TAGS);
      const next = chats.find((c) => !chatReview(c.id).doneAt);
      root.innerHTML = `<div class="page page--teacher page--analysis page--paper">
        ${paperChrome('chats', '2차시에 학생이 MIZOU와 나눈 대화를 명제별로 보고 태그를 붙입니다. 이름은 지웠고 관리자만 볼 수 있습니다.')}
        ${chats.length ? `${statTiles([
          { label: '확인한 대화', value: `${s.done} / ${s.chats}`, sub: '대화 하나는 학생 한 명의 대화 전체' },
          { label: '학생이 보낸 말', value: `${s.questions}개`, sub: `학생별 중앙값 ${s.median}개` },
          ...s.match.map((m) => ({ label: `명제 ${m.prop}: AI 답과 겹치는 비율`, value: percent(m.match), sub: `옮긴 증명 ${m.n}개의 평균` })),
        ])}
        <div class="actions actions--start">${next ? `<a class="button button--primary" href="${chatHref(next.id)}">${s.done ? '이어서 확인하기' : '대화 확인 시작하기'}</a>` : ''}
          <button type="button" class="button button--secondary" data-action="csv">대화 CSV</button></div>
        <section class="panel" aria-labelledby="pc-sum">
          <h2 id="pc-sum" class="section-title">대화 요약</h2>
          <div class="an-charts">
            ${columns({ title: '학생이 보낸 말의 수', note: `학생 ${s.chats}명입니다. 인사처럼 짧은 말도 셌습니다.`, bins: s.bins.map((b) => ({ label: b.label, full: `${b.label}개`, count: b.count, tip: `${b.label}개: ${b.count}명` })), axisLabel: '학생 한 명이 보낸 말의 수', unit: '명' })}
            ${s.done ? barList({ title: `태그가 붙은 대화 (확인한 대화 ${s.done}개)`, rows: s.tags.map((t) => ({ label: t.label, value: t.chats, sub: `${Math.round((t.chats / s.done) * 100)}%` })), unit: '개', wide: true }) : '<p class="empty-text">확인을 끝낸 대화가 생기면 태그 결과가 나옵니다.</p>'}
            ${s.copies.n ? barList({ title: `옮겨 적은 방법 (비교한 증명 ${s.copies.n}개)`, rows: s.copies.rows.map((o) => ({ label: o.label, value: o.count })), unit: '개', wide: true }) : ''}
          </div>
          <p class="meta">"AI 답과 겹치는 비율"은 학생이 옮겨 적은 증명에서 연속한 두 글자씩 묶은 것 가운데, 가장 비슷한 AI 답에도 있는 묶음의 비율입니다. 판독과 명제 연결이 확인되지 않은 것도 들어 있고, 같은 식을 쓰면 겹칠 수 있어 베꼈다는 뜻은 아닙니다. MIZOU 기록에는 대화 시각과 사용한 AI 모델이 없습니다.</p>
        </section>
        <section class="panel" aria-labelledby="pc-list">
          <h2 id="pc-list" class="section-title">학생별 대화</h2>
          <div class="table-wrap" role="region" aria-labelledby="pc-list" tabindex="0"><table class="data-table data-table--compact">
            <thead><tr><th scope="col">연구 번호</th><th scope="col">반</th><th scope="col">학생의 말</th><th scope="col">명제 연결 확인 필요</th><th scope="col">상태</th><th scope="col">태그</th></tr></thead>
            <tbody>${chats.map((c) => {
              const r = chatReview(c.id);
              const tags = new Set([...Object.values(r.tags ?? {}), ...Object.values(r.whole ?? {})].flat());
              return `<tr><th scope="row"><a href="${chatHref(c.id)}">${escapeHtml(c.id)}</a></th><td>${Number(c.class)}반</td><td class="num">${c.messages.filter((m) => m.role === 'student').length}개</td>
                <td class="num">${r.doneAt ? '–' : `${c.unsure.length}개`}</td><td><span class="tag ${r.doneAt ? 'tag--mint' : ''}">${r.doneAt ? '확인함' : '확인 전'}</span></td><td>${[...tags].map((t) => escapeHtml(tagLabel(t))).join(', ') || '–'}</td></tr>`;
            }).join('')}</tbody></table></div>
        </section>` : '<p class="empty-text">아직 올린 대화가 없습니다.</p>'}
      </div>`;
    };
    const onClick = (event) => {
      if (event.target.closest('[data-action="csv"]')) downloadCsv(chatsCsv(paperChats(), TAGS), '수기연구-AI대화.csv');
    };
    draw();
    const stopTips = bindChartTips(root);
    const off = onPaperChange(draw);
    root.addEventListener('click', onClick);
    return () => {
      off();
      stopTips();
      root.removeEventListener('click', onClick);
    };
  });
}

// ── 대화 하나 ──
let tab = 'all'; // 다음 대화에서도 같은 칸을 본다: 'all' | 1 | 2 | 3

export function renderPaperChat(root, [code]) {
  return withPaper(root, 'AI 대화', () => mount(root, code));
}

function mount(root, code) {
  const chat = paperChat(code);
  if (!chat) {
    renderNotFound(root);
    return null;
  }
  const codes = paperChats().map((c) => c.id);
  const index = codes.indexOf(code);
  const prev = codes[index - 1];
  const next = codes[index + 1];
  let alive = true;
  let pendingProp = null;
  let aiError = '';

  const review = () => chatReview(code);

  function chips(scope, name, chosen, suggested, label) {
    const ai = new Set((suggested ?? []).map((s) => s.tag));
    return `<div class="tag-chips" role="group" aria-label="${escapeHtml(label)}">${TAGS.filter((t) => t.scope === scope).map((t) => `<label class="pick pick--tag${ai.has(t.id) ? ' is-ai' : ''}" title="${escapeHtml(t.desc)}">
      <input type="checkbox" data-${name} value="${t.id}"${(chosen ?? []).includes(t.id) ? ' checked' : ''}><span>${escapeHtml(t.label)}${ai.has(t.id) ? ' <span class="tag tag--ai">AI</span>' : ''}</span></label>`).join('')}</div>`;
  }
  const reasons = (list) => (list?.length ? `<p class="ai-suggest">${list.map((s) => `<span class="tag tag--ai">AI: ${escapeHtml(tagLabel(s.tag))}</span><span>${escapeHtml(s.reason ?? '')}</span>`).join('')}</p>` : '');

  function message(m, best) {
    const props = chatProps(code, m.i);
    const ai = tab === 'all' ? null : review().ai?.[tab];
    const unsure = !review().doneAt && chat.unsure.includes(m.i) && !review().props?.[m.i];
    const who = m.role === 'student' ? '학생' : 'AI';
    return `${chat.breaks.includes(m.i) ? '<li class="meta paper-break">여기부터 다시 접속한 대화입니다. 시각 기록이 없어 어느 대화가 먼저인지는 알 수 없습니다.</li>' : ''}
      <li class="chat__msg chat__msg--${m.role} tag-msg" id="msg-${m.i}">
        <p class="chat__who"><span class="num">${m.i + 1}.</span> ${who} ${best === m.i ? '<span class="tag tag--mint">옮긴 증명과 가장 비슷함</span>' : ''}${tab === 'all' && unsure ? '<span class="tag tag--warn">명제 확인 필요</span>' : ''}</p>
        <div class="chat__body">${escapeHtml(m.text)}</div>
        ${tab === 'all' ? `<div class="tag-chips" role="group" aria-label="${m.i + 1}번 말이 다룬 명제">${PROPS.map((p) => `<label class="pick pick--tag"><input type="checkbox" data-prop-at="${m.i}" value="${p}"${props.includes(p) ? ' checked' : ''}><span>명제 ${p}</span></label>`).join('')}</div>`
          : `${reasons(ai?.messages?.[m.i])}${chips(m.role, `tag-at="${m.i}"`, review().tags?.[m.i], ai?.messages?.[m.i], `${m.i + 1}번 말의 태그`)}`}
      </li>`;
  }

  function comparePanel(prop) {
    const id = `${code}-w2-${prop}`;
    if (!paperItem(id)) return '<section class="grade-sub"><h2 class="grade-sub__title">옮겨 적은 증명과 비교</h2><p class="meta">2차시 활동지를 내지 않았습니다.</p></section>';
    const proof = String(paperValue(id, 'proof') ?? '');
    const m = copyMatch(chat, prop);
    return `<section class="grade-sub" aria-labelledby="pc-copy"><h2 id="pc-copy" class="grade-sub__title">옮겨 적은 증명과 비교</h2>
      <p class="paper-proof">${proof.trim() ? escapeHtml(proof) : '쓴 증명이 없습니다.'}</p>
      <p><a href="${reviewHref(id)}">손글씨 원본 보기</a></p>
      ${m ? `<dl class="paper-facts"><div><dt>가장 비슷한 AI 답</dt><dd><a href="#msg-${m.best}" data-jump="${m.best}">${m.best + 1}번 말</a> (겹치는 비율 ${percent(m.match)})</dd></div><div><dt>길이</dt><dd>그 AI 답의 ${percent(m.length)}</dd></div></dl>
        <p class="meta">겹치는 비율은 참고용입니다. AI 답에는 증명이 아닌 설명도 들어 있어 길이는 정확히 비교할 수 없습니다.</p>` : '<p class="meta">비교할 AI 답이 없습니다. 명제 연결을 확인해 주세요.</p>'}
      <div class="field"><label class="field__label" for="pc-copy-select">비교한 결과</label><select class="field__select" id="pc-copy-select" name="copy"><option value="">고르지 않음</option>${COPY_OPTIONS.map((o) => `<option value="${o.id}"${review().copy?.[prop] === o.id ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select></div></section>`;
  }

  function aiPanel(prop) {
    const ai = review().ai?.[prop];
    const part = chatPart(chat, prop);
    const stale = ai && ai.indexes.join() !== part.map((m) => m.i).join();
    return `<section class="ai-assist" aria-labelledby="pc-ai"><div class="section-head"><h2 id="pc-ai" class="section-title">AI 태그 제안</h2>
      <button type="button" class="button button--secondary button--small" data-action="ai"${pendingProp || !part.length ? ' disabled' : ''}>${pendingProp === prop ? 'AI가 읽는 중…' : ai ? '다시 제안받기' : 'AI로 제안받기'}</button></div>
      ${ai ? `<p>${escapeHtml(ai.summary)}</p>${ai.fallback ? '<p class="meta">AI의 답을 읽지 못해 간단한 규칙으로 만든 제안입니다.</p>' : ''}${stale ? '<p class="field__error">제안을 받은 뒤 명제 연결이 바뀌었습니다. 다시 제안받아 주세요.</p>' : ''}` : ''}
      <p class="meta">이 명제를 다룬 대화(이름을 지움), 명제, 태그 설명만 AI에 보냅니다. 연구 번호와 손글씨는 보내지 않습니다. 참고용이며 태그는 선생님이 직접 고릅니다.</p>
      ${aiError ? `<p class="field__error" role="alert">${escapeHtml(aiError)}</p>` : ''}</section>`;
  }

  function draw() {
    const all = chat.messages.map((m, i) => ({ ...m, i }));
    const list = tab === 'all' ? all : chatPart(chat, tab);
    const best = tab === 'all' ? null : copyMatch(chat, tab)?.best;
    const r = review();
    const unsure = r.doneAt ? 0 : chat.unsure.filter((i) => !r.props?.[i]).length;
    root.innerHTML = `<div class="page page--teacher page--grade page--paper">
      ${breadcrumb([{ label: '수기 연구', href: '#/admin/paper' }, { label: 'AI 대화', href: '#/admin/paper/chats' }, { label: code }])}
      <header class="page-intro"><h1>${escapeHtml(code)}의 AI 대화 <span class="grade-count">${index + 1} / ${codes.length}</span></h1>
        <p class="grade-who"><span class="tag">${Number(chat.class)}반</span><span class="tag ${r.doneAt ? 'tag--mint' : ''}" data-done>${r.doneAt ? '확인함' : '확인 전'}</span></p></header>
      <div class="pick-group__options paper-tabs" role="group" aria-label="볼 대화 고르기">${[['all', '전체와 명제 연결'], ...PROPS.map((p) => [p, `명제 ${p}`])].map(([v, t]) => `<label class="pick pick--tag"><input type="radio" name="chatTab" value="${v}"${v === tab ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>
      <div class="split grade-layout">
        <section class="split__main tag-conv" aria-labelledby="pc-talk">
          <h2 id="pc-talk" class="section-title">${tab === 'all' ? '대화 전체' : `명제 ${tab}에 관한 대화`} (${list.length})</h2>
          ${tab === 'all' ? `<p class="meta">말마다 다룬 명제를 골라 주세요. 여러 개를 골라도 되고, 증명과 관계없는 말은 모두 꺼도 됩니다. 처음 값은 대화에 나온 번호와 식을 보고 정한 초안입니다.${unsure ? ` 확인이 필요한 말이 ${unsure}개 있습니다.` : ''}</p>`
            : `<p class="proposition__statement paper-statement">${statementHtml(paperProblem(tab).statement)}</p>`}
          ${list.length ? `<ol class="chat__log chat__log--compact tag-log">${list.map((m) => message(m, best)).join('')}</ol>` : '<p class="empty-text">이 명제에 연결된 말이 없습니다. "전체와 명제 연결"에서 고칠 수 있습니다.</p>'}
        </section>
        <div class="split__side tag-side">
          ${tab === 'all' ? notice('eye', '확인하는 순서', '먼저 말마다 다룬 명제를 확인해 주세요. 그다음 위에서 명제 1, 2, 3을 차례로 눌러 태그를 붙이고 옮겨 적은 증명과 비교해 주세요.') : `${comparePanel(tab)}${aiPanel(tab)}
          <section class="grade-sub" aria-labelledby="pc-whole"><h2 id="pc-whole" class="grade-sub__title">명제 ${tab} 대화 전체의 태그</h2>${reasons(r.ai?.[tab]?.conversation)}${chips('conversation', 'whole', r.whole?.[tab], r.ai?.[tab]?.conversation, '대화 전체의 태그')}</section>`}
          <div class="field"><label class="field__label" for="pc-note">대화 메모 <span class="field__req">(선택)</span></label><textarea class="field__input" id="pc-note" name="note" rows="3">${escapeHtml(r.note ?? '')}</textarea></div>
        </div>
      </div>
      <div class="actions grade-actions"><p class="save-status" data-save role="status"></p>
        ${prev ? `<a class="button button--ghost" href="${chatHref(prev)}">이전</a>` : ''}${next ? `<a class="button button--ghost" href="${chatHref(next)}">건너뛰기</a>` : ''}
        <button type="button" class="button button--primary" data-action="done">대화 확인 끝내고 다음</button></div>
    </div>`;
    drawSave();
  }
  const drawSave = () => {
    const el = root.querySelector('[data-save]');
    if (el) el.textContent = SAVE_TEXT[paperSaveState()];
  };
  function redraw(focus = null) {
    const y = window.scrollY;
    draw();
    window.scrollTo(0, y);
    if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
  }

  async function runAi() {
    const prop = tab;
    const part = chatPart(chat, prop);
    if (pendingProp || !part.length) return;
    pendingProp = prop;
    aiError = '';
    redraw();
    const request = buildChatTagAssistRequest({ problem: paperProblem(prop), messages: part, tags: TAGS });
    try {
      const result = await requestChatTagAssist(request);
      // 보낸 말의 순서(0부터)를 대화 전체의 번호로 바꾼다
      const messages = Object.fromEntries(Object.entries(result.messages ?? {}).filter(([k]) => part[k]).map(([k, v]) => [part[k].i, v]));
      const before = review();
      saveChatReview(code, {
        ai: {
          ...(before.ai ?? {}),
          [prop]: {
            messages, conversation: result.conversation ?? [], summary: result.summary ?? '', fallback: result.fallback ?? null, indexes: part.map((m) => m.i),
            model: request.model ?? null, promptVersion: request.promptVersion ?? null, at: new Date().toISOString(),
          },
        },
        // 이 명제에서 처음 AI를 보기 전에 붙인 태그를 남긴다
        ...(before.ai?.[prop] ? {} : { beforeAi: { ...(before.beforeAi ?? {}), [prop]: { tags: Object.fromEntries(part.filter((m) => before.tags?.[m.i]).map((m) => [m.i, before.tags[m.i]])), whole: before.whole?.[prop] ?? [] } } }),
      });
    } catch (error) {
      aiError = error?.message || 'AI 제안을 받지 못했어요. 잠시 뒤 다시 눌러 주세요.';
    }
    pendingProp = null;
    if (alive) redraw('[data-action="ai"]');
  }

  const onChange = ({ target: t }) => {
    const r = review();
    const picked = (sel) => [...root.querySelectorAll(`${sel}:checked`)].map((x) => x.value);
    if (t.name === 'chatTab') {
      tab = t.value === 'all' ? 'all' : Number(t.value);
      aiError = '';
      redraw('input[name="chatTab"]:checked');
    } else if (t.dataset.propAt) {
      const i = t.dataset.propAt;
      saveChatReview(code, { props: { ...(r.props ?? {}), [i]: picked(`[data-prop-at="${i}"]`).map(Number) } });
      redraw(`[data-prop-at="${i}"][value="${t.value}"]`);
    } else if (t.dataset.tagAt) {
      const i = t.dataset.tagAt;
      saveChatReview(code, { tags: { ...(r.tags ?? {}), [i]: picked(`[data-tag-at="${i}"]`) } });
    } else if ('whole' in t.dataset) saveChatReview(code, { whole: { ...(r.whole ?? {}), [tab]: picked('[data-whole]') } });
    else if (t.name === 'copy') saveChatReview(code, { copy: { ...(r.copy ?? {}), [tab]: t.value || null } });
  };
  const onInput = ({ target: t }) => {
    if (t.name === 'note') saveChatReview(code, { note: t.value });
  };
  const onClick = (event) => {
    const jump = event.target.closest('[data-jump]');
    if (jump) {
      event.preventDefault(); // 주소(#)는 화면 이동에 쓰므로 바꾸지 않고 그 말로 옮긴다
      const el = root.querySelector(`#msg-${jump.dataset.jump}`);
      el?.setAttribute('tabindex', '-1');
      el?.scrollIntoView({ block: 'center' });
      el?.focus({ preventScroll: true });
      return;
    }
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'ai') runAi();
    if (action === 'done') {
      saveChatReview(code, { doneAt: new Date().toISOString() });
      flushPaper();
      tab = 'all';
      window.location.hash = next ? chatHref(next) : '#/admin/paper/chats';
    }
  };
  const onLeave = (event) => {
    if (hasUnsavedPaper()) event.preventDefault();
  };

  draw();
  const off = onPaperChange(drawSave);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('click', onClick);
  window.addEventListener('beforeunload', onLeave);
  return () => {
    alive = false;
    off();
    flushPaper();
    root.removeEventListener('change', onChange);
    root.removeEventListener('input', onInput);
    root.removeEventListener('click', onClick);
    window.removeEventListener('beforeunload', onLeave);
  };
}
