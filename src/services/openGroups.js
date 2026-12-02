// 서술 답을 비슷한 뜻끼리 묶기(수기 연구 > 연구 분석 > 서술 답, 2026-12-02 사용자 요청). 서버(api/ai.js)와 화면이 함께 쓴다.
// AI가 묶음을 정하고(1단계), 답을 묶음에 나눈다(2단계, 여러 번에 나눠 보냄). 관리자가 묶음 이름과 답의 묶음을 고친다.
// AI를 쓸 수 없거나 답을 읽지 못하면 낱말 규칙으로 묶는다(뜻을 정확히 가르지 못한다고 화면에 알린다).
// AI에게는 답 글과 명제 번호만 보낸다(연구 번호·반은 보내지 않음). 답 번호(n)는 이 요청 안에서만 쓰는 순서다.

import { isNoneAnswer, wordFrequencies } from './classInsights.js';

export const MAX_GROUPS = 10;
export const ANSWER_CHARS = 300;
export const GROUP_ANSWERS_MAX = 400; // 1단계(묶음 정하기)에 한 번에 보내는 답
export const ASSIGN_BATCH = 40; // 2단계(나누기)에 한 번에 보내는 답
export const NONE_LABEL = '없음·모름';
const GROUP_ID = /^g\d{1,2}$/;

/** 답 글이 바뀌었는지 알아보는 짧은 값(글 자체는 묶음 문서에 다시 쓰지 않는다) */
export function textKey(text) {
  const s = String(text ?? '').trim().replace(/\s+/g, ' ');
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length.toString(36)}.${h.toString(36)}`;
}

const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** 묶음 목록 다듬기: [{ id: 'g1', label, desc }], 이름이 없거나 같은 id는 뺀다 */
export function cleanGroups(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).flatMap((g, k) => {
    const id = GROUP_ID.test(String(g?.id)) ? String(g.id) : `g${k + 1}`;
    const label = str(g?.label, 40);
    if (!label || seen.has(id)) return [];
    seen.add(id);
    return [{ id, label, desc: str(g?.desc, 160) }];
  }).slice(0, MAX_GROUPS);
}

/** 서버로 보낼 답 다듬기: [{ n, prop, text }] */
export function cleanAnswers(list, max) {
  return (Array.isArray(list) ? list : []).slice(0, max).map((a) => ({
    n: Math.max(0, Math.round(Number(a?.n) || 0)),
    prop: [1, 2, 3].includes(Number(a?.prop)) ? Number(a.prop) : null,
    text: str(a?.text, ANSWER_CHARS),
  })).filter((a) => a.text);
}

const words = (text) => new Set(wordFrequencies([text], { limit: 30 }).map((w) => w.word));

/** 낱말 규칙으로 묶음 정하기: "없음" 답, 여러 답에 나온 낱말(최대 6개), 기타 */
export function ruleGroups(answers) {
  const real = answers.filter((a) => !isNoneAnswer(a.text));
  const top = wordFrequencies(real.map((a) => a.text), { limit: 40 }).filter((w) => w.docs >= 2);
  const picked = [];
  const covered = new Set();
  top.forEach((w) => {
    if (picked.length >= 6) return;
    const own = real.filter((a) => !covered.has(a.n) && words(a.text).has(w.word));
    if (own.length < 2) return;
    picked.push(w.word);
    own.forEach((a) => covered.add(a.n));
  });
  const groups = [
    ...(answers.length > real.length ? [{ id: 'g1', label: NONE_LABEL, desc: '쓸 내용이 없다거나 모르겠다고 한 답' }] : []),
    ...picked.map((w) => ({ label: `"${w}"이 나온 답`, desc: `"${w}"라는 낱말이 들어 있는 답` })),
    { label: '기타', desc: '위 묶음에 들지 않은 답' },
  ].map((g, k) => ({ id: `g${k + 1}`, ...g }));
  return groups;
}

/** 낱말 규칙으로 나누기: "없음" 답은 없음 묶음, 나머지는 묶음 이름·설명과 겹치는 낱말이 가장 많은 묶음, 없으면 기타 */
export function ruleAssign(answers, groups) {
  const none = groups.find((g) => g.label === NONE_LABEL || /없음|모름/.test(g.label));
  const other = groups.find((g) => /기타/.test(g.label));
  const keys = groups.map((g) => ({ id: g.id, words: words(`${g.label} ${g.desc}`) }));
  return Object.fromEntries(answers.map((a) => {
    if (isNoneAnswer(a.text)) return [a.n, none?.id ?? other?.id ?? null];
    const mine = words(a.text);
    const best = keys.map((k) => ({ id: k.id, hit: [...mine].filter((w) => k.words.has(w)).length })).sort((x, y) => y.hit - x.hit)[0];
    return [a.n, best?.hit ? best.id : other?.id ?? null];
  }));
}

/** AI가 돌려준 나누기 결과 다듬기: { n: 묶음 id }. 모르는 번호·묶음은 뺀다 */
export function cleanAssign(raw, answers, groups) {
  const ids = new Set(groups.map((g) => g.id));
  const ns = new Set(answers.map((a) => String(a.n)));
  return Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {})
    .map(([n, g]) => [String(n), String(typeof g === 'object' ? g?.group ?? g?.id : g)])
    .filter(([n, g]) => ns.has(n) && ids.has(g)));
}

/** 다음에 쓸 묶음 id */
export const nextGroupId = (groups) => `g${Math.max(0, ...groups.map((g) => Number(String(g.id).slice(1)) || 0)) + 1}`;
