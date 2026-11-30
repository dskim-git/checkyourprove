// 수기 연구: 학생 한 명의 자료를 보여 주는 조각(학생별 결과와 면담이 함께 씀), 점수 출처 고르기

import { DEFAULT_CHAT_TAGS } from '../../data/chatTags.js';
import { COPY_OPTIONS, PAPER_CHECKS, PAPER_METHODS, PAPER_SOURCES, PAPER_STAGES, paperProblem } from '../../data/paperStudy.js';
import { DEFAULT_RUBRIC, RUBRIC_TOTAL } from '../../data/rubric.js';
import { chatPart } from '../../services/paperAnalysis.js';
import { gradeLabels, itemId, STAGES } from '../../services/paperStudents.js';
import { chatReview, isConfirmed, openUncertain, paperChat, paperItem, paperValue, scoresFrom } from '../../state/paperStore.js';
import { readJson, writeJson } from '../../state/storage.js';
import { dotPlot, splitBar } from '../../ui/charts.js';
import { notice } from '../../ui/components.js';
import { escapeHtml } from '../../ui/dom.js';
import { statementHtml } from '../../ui/mathText.js';
import { reviewHref } from './paperParts.js';

export const studentHref = (code) => `#/admin/paper/students/${code}`;
export const interviewHref = (code) => `#/admin/paper/interviews/${code}`;
export const fmt = (v, digits = 1) => (v == null ? '–' : Number.isInteger(v) ? String(v) : v.toFixed(digits));
export const signed = (v, digits = 1) => (v == null ? '–' : `${v > 0 ? '+' : ''}${fmt(v, digits)}`);

export const SCORE_SERIES = [
  { key: 1, label: '1차시 나의 증명', short: '나', cls: 'mine' },
  { key: 2, label: '2차시 AI의 증명', short: 'AI', cls: 'ai' },
  { key: 3, label: '3차시 최종 증명', short: '최종', cls: 'final' },
];
const SURVEY_SERIES = [
  { key: 'pre', label: '사전', short: '사전', cls: 'mine' },
  { key: 'post', label: '사후', short: '사후', cls: 'final' },
];

// ── 점수 출처와 반(이 브라우저에 기억, 학생별 결과와 면담이 같은 값을 씀) ──
const KEY = 'checkyourprove.prototype.paperStudentView';
export function studentView() {
  const saved = readJson(KEY, {}) ?? {};
  return {
    source: PAPER_SOURCES.some((s) => s.id === saved.source) ? saved.source : 'r1',
    klass: ['9', '10'].includes(saved.klass) ? saved.klass : 'all',
  };
}
export const setStudentView = (patch) => writeJson(KEY, { ...studentView(), ...patch });
const select = (id, name, label, options, value) => `<div class="field"><label class="field__label" for="${id}">${label}</label>
  <select class="field__select" id="${id}" name="${name}">${options.map(([v, t]) => `<option value="${v}"${v === value ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('')}</select></div>`;
export const viewPicker = ({ withClass = false } = {}) => {
  const v = studentView();
  return `<div class="paper-filter" data-student-view>${withClass ? select('sv-class', 'klass', '반', [['all', '전체'], ['9', '9반'], ['10', '10반']], v.klass) : ''}
    ${select('sv-source', 'source', '점수 출처', PAPER_SOURCES.map((s) => [s.id, s.label]), v.source)}</div>`;
};
/** 고르는 칸이 바뀌었으면 저장하고 칸 이름을 돌려준다 */
export function handleViewChange({ target: t }) {
  if (!t.closest('[data-student-view]')) return null;
  setStudentView({ [t.name]: t.value });
  return t.name;
}

/** 점수 글: 내지 않음 / 채점 전 / 8점 */
export const scoreText = (id, total) => (!paperItem(id) ? '내지 않음' : total == null ? '채점 전' : `${fmt(total)}점`);

const names = (ids, options) => (ids ?? []).map((id) => options.find((o) => o.id === id)?.label ?? id).join(', ');
const facts = (rows) => `<dl class="read-list an-dl">${rows.map(([dt, dd]) => `<div><dt>${escapeHtml(dt)}</dt><dd>${dd}</dd></div>`).join('')}</dl>`;

/** 명제 하나: 점수 표, 차시마다 쓴 답, AI 대화. p = studentSummary(...).props의 하나 */
export function propPanel(code, p, source, { open = true } = {}) {
  const { prop, totals } = p;
  const ids = Object.fromEntries(STAGES.map((n) => [n, itemId(code, n, prop)]));
  const scores = Object.fromEntries(STAGES.map((n) => [n, paperItem(ids[n]) ? scoresFrom(ids[n], source) : null]));
  const value = (stage, key, show) => {
    if (!paperItem(ids[stage])) return '내지 않음';
    const v = paperValue(ids[stage], key);
    const empty = v == null || (Array.isArray(v) ? !v.length : !String(v).trim());
    return `${empty ? '답이 없음' : show(v)}${openUncertain(ids[stage]).includes(key) ? ' <span class="tag tag--warn">애매한 판독</span>' : ''}`;
  };
  const text = (stage, key) => value(stage, key, (v) => `<span class="paper-text">${escapeHtml(v)}</span>`);
  const common = (stage) => {
    const g = gradeLabels(ids[stage], source);
    return [
      ['체크한 증명 방법', value(stage, 'method', (v) => escapeHtml(names(v, PAPER_METHODS)))],
      ['채점자가 본 증명 방법', escapeHtml(g.actualMethod || '채점 전')],
      ['완성도', escapeHtml(g.completeness || '채점 전')],
      ['확신', value(stage, 'confidence', (v) => `별 ${escapeHtml(v)}개`)],
    ];
  };
  const block = (stage, rows) => {
    const s = PAPER_STAGES[stage - 1];
    if (!paperItem(ids[stage])) return `<div><h3 class="an-sub">${s.label}</h3><p class="empty-text">활동지를 내지 않았습니다.</p></div>`;
    return `<div><h3 class="an-sub">${s.label}</h3>${facts([...common(stage), ...rows])}
      <details class="ref-card"><summary>증명 보기</summary><p class="paper-proof">${escapeHtml(String(paperValue(ids[stage], 'proof') ?? '').trim() || '쓴 증명이 없습니다.')}</p></details>
      <p><a href="${reviewHref(ids[stage])}">손글씨 원본과 채점 보기</a>${isConfirmed(ids[stage]) ? '' : ' <span class="tag">답 확인 전</span>'}</p></div>`;
  };
  const cell = (n, c) => (scores[n] ? `${fmt(Number(scores[n][c.id]))} / ${c.max}` : scoreText(ids[n], null));
  return `<details class="panel iv-prop" data-paper-prop="${prop}"${open ? ' open' : ''}>
    <summary class="iv-prop__summary"><span class="section-title">명제 ${prop}</span><span class="meta">${STAGES.map((n) => `${n}차시 ${scoreText(ids[n], totals[n])}`).join(' → ')}</span></summary>
    <p class="proposition__statement iv-prop__statement">${statementHtml(paperProblem(prop).statement)}</p>
    <div class="table-wrap" role="region" aria-label="명제 ${prop}의 기준별 점수" tabindex="0"><table class="data-table data-table--compact">
      <thead><tr><th scope="col">채점 기준</th>${SCORE_SERIES.map((s) => `<th scope="col">${s.label}</th>`).join('')}</tr></thead>
      <tbody>${DEFAULT_RUBRIC.map((c) => `<tr><th scope="row">${escapeHtml(c.title)}</th>${STAGES.map((n) => `<td class="num">${cell(n, c)}</td>`).join('')}</tr>`).join('')}
        <tr><th scope="row">합계 (${RUBRIC_TOTAL}점)</th>${STAGES.map((n) => `<td class="num"><strong>${scoreText(ids[n], totals[n])}</strong></td>`).join('')}</tr></tbody>
    </table></div>
    <div class="iv-stages">
      ${block(1, [['막힌 지점', text(1, 'note')]])}
      ${block(2, [['AI 답변에서 특징적인 점', text(2, 'note')]])}
      ${block(3, [
        ['내 증명에서 보완할 점', value(3, 'checks', (v) => escapeHtml(names(v, PAPER_CHECKS)))],
        ['AI 증명에서 보완할 점', text(3, 'aiFix')],
        ['AI의 답변 중 도움이 된 점', text(3, 'helpful')],
        ['반영 비율', value(3, 'mine', (v) => `<span class="ratio-cell">${splitBar(v)}<span class="num">나 ${v * 10}%, AI ${100 - v * 10}%</span></span>`)],
      ])}
      ${chatBlock(code, prop)}
    </div>
  </details>`;
}

function chatBlock(code, prop) {
  const chat = paperChat(code);
  if (!chat) return '<div><h3 class="an-sub">AI 대화 (MIZOU)</h3><p class="empty-text">대화 기록이 없습니다.</p></div>';
  const review = chatReview(code);
  const part = chatPart(chat, prop);
  const tags = [...new Set([...part.flatMap((m) => review.tags?.[m.i] ?? []), ...(review.whole?.[prop] ?? [])])];
  const asks = part.filter((m) => m.role === 'student');
  return `<div><h3 class="an-sub">AI 대화 (MIZOU)</h3>${facts([
    ['학생이 보낸 말', asks.length ? `<ol class="iv-asks">${asks.map((m) => `<li>${escapeHtml(m.text)}</li>`).join('')}</ol>` : '이 명제를 다룬 말이 없음'],
    ['대화 태그', tags.length ? `<span class="tag-chips">${tags.map((t) => `<span class="tag">${escapeHtml(DEFAULT_CHAT_TAGS.find((x) => x.id === t)?.label ?? t)}</span>`).join('')}</span>` : review.doneAt ? '붙인 태그 없음' : '태그를 붙이기 전'],
    ['옮겨 적은 증명과 비교', escapeHtml(COPY_OPTIONS.find((o) => o.id === review.copy?.[prop])?.label ?? '고르지 않음')],
  ])}<p><a href="#/admin/paper/chats/${code}">대화 전체 보기</a>${review.doneAt ? '' : ' <span class="tag">대화 확인 전</span>'}</p></div>`;
}

/** 사전·사후 설문. s = surveyResult(code) */
export function surveyPanel(s) {
  const head = '<h2 id="ps-survey" class="section-title">사전·사후 설문 (AI 리터러시, 5점 척도)</h2>';
  if (!s) return `<section class="panel" aria-labelledby="ps-survey">${head}<p class="empty-text">설문 응답이 없습니다.</p></section>`;
  const flat = [...(s.flatPre ? ['사전'] : []), ...(s.flatPost ? ['사후'] : [])];
  const diff = (r) => (r.pre == null || r.post == null ? null : r.post - r.pre);
  return `<section class="panel" aria-labelledby="ps-survey">${head}
    ${s.hasPre && s.hasPost ? '' : notice('eye', `${s.hasPre ? '사후' : '사전'} 설문을 내지 않았습니다`, '사전과 사후를 비교할 수 없습니다.')}
    ${s.resubmitted ? notice('warn', '사전 설문을 두 번 낸 학생입니다', '나중에 낸 응답을 썼습니다. 먼저 낸 응답은 쓰지 않았고 이 화면에도 나오지 않으므로, 이 학생의 변화는 조심해서 보세요.') : ''}
    ${flat.length ? notice('eye', `${flat.join('과 ')} 설문의 20문항에 모두 같은 답을 골랐습니다`, '불성실한 응답이라고 단정할 수는 없지만 조심해서 보세요.') : ''}
    ${dotPlot({ title: '하위요인별 평균', rows: s.factors.map((f) => ({ label: f.name, values: { pre: f.pre, post: f.post } })), min: 1, max: 5, ticks: [1, 2, 3, 4, 5], series: SURVEY_SERIES, digits: 2, missing: '응답 없음' })}
    <details class="ref-card"><summary>문항별 답 보기</summary><div class="table-wrap" role="region" aria-label="문항별 답" tabindex="0"><table class="data-table data-table--compact">
      <thead><tr><th scope="col">문항</th><th scope="col">사전</th><th scope="col">사후</th><th scope="col">변화</th></tr></thead>
      <tbody>${s.items.map((r) => `<tr><th scope="row">${escapeHtml(r.name)}</th><td class="num">${fmt(r.pre)}</td><td class="num">${fmt(r.post)}</td><td class="num">${signed(diff(r))}</td></tr>`).join('')}</tbody>
    </table></div></details>
    <p class="meta">학생이 스스로 매긴 점수입니다. 한 학생의 작은 변화는 우연일 수 있고, 변화가 수업이나 AI 때문이라고 단정할 수 없습니다.</p>
  </section>`;
}
