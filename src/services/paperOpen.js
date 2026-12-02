// 수기 연구 서술 답 묶기와 세기 (관리자만, 2026-12-02 사용자 요청). 묶음은 paperOpen/{질문 id}에 저장한다(state/paperStore.js).
// - 묶음은 질문 하나에 하나(명제 1~3, 9·10반의 답을 함께 묶는다). 반·명제·확인한 답 조건은 셀 때만 쓴다.
// - 답 글이 묶은 뒤에 바뀌면(관리자가 판독을 고침) 그 답은 "다시 나눌 답"으로 센다(묶음에 넣어 세지 않는다).
// - AI에게는 답 글과 명제 번호만 보낸다. 연구 번호와 반은 이 파일 안에서만 쓴다.

import { PAPER_OPEN } from '../data/paperStudy.js';
import { openCoding, paperValue, saveOpenCoding } from '../state/paperStore.js';
import { isNoneAnswer, wordFrequencies } from './classInsights.js';
import { ASSIGN_BATCH, GROUP_ANSWERS_MAX, nextGroupId, textKey } from './openGroups.js';
import { requestOpenAssign, requestOpenGroups } from './teacherAi.js';

export const openQuestion = (qid) => PAPER_OPEN.find((q) => q.id === qid) ?? PAPER_OPEN[0];

/** 질문에 쓴 답: [{ id, code, class, prop, text, none }] (빈 답은 뺀다) */
export function openAnswers(items, q) {
  return items.filter((i) => i.stage === q.stage).map((i) => {
    const text = String(paperValue(i.id, q.key) ?? '').trim();
    return { id: i.id, code: i.code, class: i.class, prop: i.prop, text, none: isNoneAnswer(text) };
  }).filter((a) => a.text);
}

/** 이 답이 지금 들어 있는 묶음(글이 바뀌었거나 아직 나누지 않았으면 null) */
export function groupOf(coding, a) {
  const g = coding?.assign?.[a.id];
  return g && coding.keys?.[a.id] === textKey(a.text) && coding.groups?.some((x) => x.id === g) ? g : null;
}

/**
 * 세기. items: 조건(반·확인한 답)에 맞는 항목, prop: 'all' 또는 1~3
 * → { q, asked: 그 차시 항목 수, answers, none, coding, groups: [{ id, label, desc, list, count, byProp }], loose: 묶음이 없는 답, changed: 글이 바뀐 답 수, words }
 */
export function openSummary(items, qid, prop = 'all') {
  const q = openQuestion(qid);
  const scope = items.filter((i) => i.stage === q.stage && (prop === 'all' || i.prop === prop));
  const answers = openAnswers(scope, q);
  const coding = openCoding(q.id);
  const groups = (coding?.groups ?? []).map((g) => {
    const list = answers.filter((a) => groupOf(coding, a) === g.id);
    return { ...g, list, count: list.length, byProp: Object.fromEntries([1, 2, 3].map((p) => [p, list.filter((a) => a.prop === p).length])) };
  });
  const loose = answers.filter((a) => !groupOf(coding, a));
  return {
    q,
    asked: scope.length,
    answers,
    none: answers.filter((a) => a.none).length,
    coding,
    groups,
    loose,
    changed: coding ? loose.filter((a) => coding.assign?.[a.id]).length : 0,
    words: wordFrequencies(answers.filter((a) => !a.none).map((a) => a.text), { limit: 40 }),
  };
}

/**
 * AI로 묶기. 질문의 모든 답(두 반, 명제 1~3)을 쓴다.
 * fresh: 묶음부터 새로 정한다(관리자가 고친 묶음과 나누기가 사라짐). 아니면 묶음은 두고 묶음이 없는 답만 나눈다.
 * onStep(글): 진행 상황. 끝나면 저장하고 { groups, assigned, fallback } 를 돌려준다.
 */
export async function groupOpenAnswers(allItems, qid, { fresh, onStep = () => {} }) {
  const q = openQuestion(qid);
  const all = openAnswers(allItems, q);
  const before = openCoding(q.id);
  const todo = fresh || !before?.groups?.length ? all : all.filter((a) => !groupOf(before, a));
  if (!todo.length) return { groups: before?.groups ?? [], assigned: 0, fallback: null };
  // 번호(n)는 이 요청 안에서만 쓰는 순서다(연구 번호를 보내지 않는다)
  const send = (list) => list.map((a) => ({ n: all.indexOf(a), prop: a.prop, text: a.text }));
  let groups = before?.groups ?? [];
  let fallback = null;
  let model = null;
  let promptVersion = null;
  if (fresh || !groups.length) {
    onStep('AI가 묶음을 정하는 중…');
    const r = await requestOpenGroups({ question: q.label, answers: send(all.slice(0, GROUP_ANSWERS_MAX)) });
    groups = r.groups;
    fallback = r.fallback;
    ({ model, promptVersion } = r);
  }
  const assign = fresh ? {} : { ...(before?.assign ?? {}) };
  const keys = fresh ? {} : { ...(before?.keys ?? {}) };
  for (let k = 0; k < todo.length; k += ASSIGN_BATCH) {
    const part = todo.slice(k, k + ASSIGN_BATCH);
    onStep(`답을 묶음에 나누는 중… (${Math.min(k + ASSIGN_BATCH, todo.length)}/${todo.length})`);
    // eslint-disable-next-line no-await-in-loop
    const r = await requestOpenAssign({ question: q.label, groups, answers: send(part) });
    fallback ??= r.fallback;
    model ??= r.model;
    promptVersion ??= r.promptVersion;
    part.forEach((a) => {
      const g = r.assign?.[all.indexOf(a)];
      if (g) {
        assign[a.id] = g;
        keys[a.id] = textKey(a.text);
      }
    });
  }
  saveOpenCoding(q.id, { groups, assign, keys, ai: { model, promptVersion, fallback, at: new Date().toISOString(), fresh: Boolean(fresh || !before?.groups?.length) } });
  return { groups, assigned: todo.filter((a) => assign[a.id] && keys[a.id] === textKey(a.text)).length, fallback };
}

// ── 관리자가 고치기 ──
export function moveAnswer(qid, a, groupId) {
  const c = openCoding(qid) ?? {};
  const assign = { ...(c.assign ?? {}) };
  const keys = { ...(c.keys ?? {}) };
  if (groupId) {
    assign[a.id] = groupId;
    keys[a.id] = textKey(a.text);
  } else {
    delete assign[a.id];
    delete keys[a.id];
  }
  saveOpenCoding(qid, { assign, keys, editedAt: new Date().toISOString() });
}
export function renameGroup(qid, groupId, patch) {
  const c = openCoding(qid) ?? {};
  saveOpenCoding(qid, { groups: (c.groups ?? []).map((g) => (g.id === groupId ? { ...g, ...patch } : g)), editedAt: new Date().toISOString() });
}
export function addGroup(qid, label) {
  const c = openCoding(qid) ?? {};
  const groups = c.groups ?? [];
  const id = nextGroupId(groups);
  saveOpenCoding(qid, { groups: [...groups, { id, label: String(label).trim().slice(0, 40) || '새 묶음', desc: '' }], editedAt: new Date().toISOString() });
  return id;
}
/** 묶음 지우기. 화면은 지금 든 답이 없는 묶음에만 버튼을 보여 준다. 글이 바뀌어 빠진 답의 옛 기록도 함께 지운다 */
export function removeGroup(qid, groupId) {
  const c = openCoding(qid) ?? {};
  const assign = Object.fromEntries(Object.entries(c.assign ?? {}).filter(([, g]) => g !== groupId));
  const keys = Object.fromEntries(Object.entries(c.keys ?? {}).filter(([id]) => id in assign));
  saveOpenCoding(qid, { groups: (c.groups ?? []).filter((g) => g.id !== groupId), assign, keys, editedAt: new Date().toISOString() });
}
