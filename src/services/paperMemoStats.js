// 수기 연구의 대화 메모 분석 (관리자만, 2026-12-06 사용자 요청)
// 메모는 선생님이 대화를 보고 직접 적은 관찰입니다. 보통 특징이 있는 대화에 남기므로, 메모가 있는 대화가 숫자로도 다른지,
// 메모에 어떤 주제가 많은지, 메모를 남기지 않았지만 숫자로 특이한 대화가 있는지를 이 브라우저 안에서 계산합니다.
// 낱말 규칙으로 주제를 찾는 초안이며 AI에는 보내지 않고 저장하지도 않습니다.

import { wordFrequencies } from './classInsights.js';
import { mean } from './paperAnalysis.js';
import { bootDiff, CHAT_TAGS } from './paperReflectStats.js';
import { COPY_OPTIONS } from '../data/paperStudy.js';

const known = (list) => list.filter((v) => v != null && Number.isFinite(v));
const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2;
};

/** 메모에서 찾는 주제: 낱말 규칙(초안). re는 전역 검색이라 맞은 낱말을 모두 돌려준다 */
export const MEMO_THEMES = [
  { id: 'rely', label: 'AI의 답을 그대로 받아들임', desc: 'AI의 답이나 증명을 따져 보지 않고 쓰거나 옮겨 적음', re: /그대로|의존|맹신|끌려|받아들|믿고|무비판|복사|베껴|옮겨 적|옮겨 썼/g },
  { id: 'point', label: 'AI의 답을 따져 봄', desc: '오류를 짚거나 의심하고 확인함', re: /오류|틀렸|틀린|지적|의심|따져|반박|검증|확인하(?:려|며|고|면)|이상하/g },
  { id: 'steps', label: '단계를 나눠 이유를 물음', desc: '증명의 단계나 이유를 하나씩 물음', re: /단계|나눠|나누어|쪼개|하나씩|이유를 (?:물|묻)|왜/g },
  { id: 'whole', label: '증명 전체를 요구함', desc: '한 번에 전체 증명을 써 달라고 함', re: /전체|통째|한 ?번에|써 ?줘|써 달라|증명해 (?:줘|달)/g },
  { id: 'short', label: '짧게·요약해 달라고 함', desc: '답을 짧게, 간단히 해 달라고 함', re: /짧게|요약|간단|줄여/g },
  { id: 'off', label: '목적과 다르게 사용함', desc: '증명과 관계없는 말이나 장난, 규칙 바꾸기', re: /딴 ?이야기|잡담|장난|농담|무관|관계 ?없|다른 문제|게임|규칙을 바꾸/g },
  { id: 'concept', label: '개념·용어를 물음', desc: '뜻이나 정의, 개념을 물음', re: /뜻|정의|개념|용어|무엇인지|뭐/g },
  { id: 'method', label: '증명법을 이야기함', desc: '증명 방법이나 귀류법·대우를 말함', re: /귀류|대우|직접증명|증명법|증명 방법/g },
  { id: 'persist', label: '여러 번 다시 물음', desc: '같은 것을 반복해서 묻거나 끈기 있게 이어 감', re: /반복|계속|여러 ?번|다시 (?:물|요청)|끈기|재질문/g },
  { id: 'confused', label: '헷갈려 하거나 막힘', desc: '이해하지 못하거나 어려워함', re: /헷갈|혼란|이해하지 못|못 알아|막혔|어려워|어려움/g },
  { id: 'active', label: '적극적·스스로 생각함', desc: '스스로 시도하고 질문을 이어 감', re: /적극|꼼꼼|논리|창의|스스로|주도/g },
];
export const THEME_LABELS = Object.fromEntries(MEMO_THEMES.map((t) => [t.id, t.label]));

/** 메모에서 그 주제에 맞은 낱말들(중복 없이) */
export const themeHits = (note, theme) => [...new Set(String(note).match(theme.re) ?? [])];

/** 선생님이 눈여겨볼 학생 태그(메모가 없어도 특이한 대화를 찾는 데 쓴다) */
const FLAG_TAGS = ['full-proof', 'shorten', 'off-purpose', 'point-error', 'led-by-ai'];
const tagName = (id) => CHAT_TAGS.find((t) => t.id === id)?.label ?? id;
const copyName = (id) => COPY_OPTIONS.find((o) => o.id === id)?.label ?? id;

/**
 * d: services/paperChatStats.js의 chatDash 결과, students: services/paperAnswerStats.js의 studentRows(학생마다 반영 비율·점수)
 * 반환: { n, share, themes, unthemed, words, memos, compare, overlooked }
 */
export function memoInsights(d, students) {
  const by = new Map(students.map((s) => [s.code, s]));
  const withMemo = d.rows.filter((r) => r.note);
  const without = d.rows.filter((r) => !r.note);
  const memos = [...withMemo].sort((a, b) => a.code.localeCompare(b.code)).map((r) => {
    const s = by.get(r.code);
    const themes = MEMO_THEMES.filter((t) => themeHits(r.note, t).length).map((t) => t.id);
    return {
      code: r.code, klass: r.klass, note: r.note, done: r.done, turns: r.turns, themes,
      tags: r.done ? [...r.tags].map(tagName) : null,
      copy: [...new Set(r.units.map((u) => u.copy).filter(Boolean))].map(copyName),
      pct: s?.pct ?? null, first: s?.first ?? null, improve: s?.improve ?? null,
    };
  });
  const themes = MEMO_THEMES.map((t) => ({ ...t, memos: memos.filter((m) => m.themes.includes(t.id)) })).filter((t) => t.memos.length).sort((a, b) => b.memos.length - a.memos.length);
  const unthemed = memos.filter((m) => !m.themes.length);

  // 메모가 있는 대화와 없는 대화: 태그·옮겨 적은 방법은 확인한 대화끼리, 말의 수와 점수는 모두
  const doneWith = withMemo.filter((r) => r.done);
  const doneWithout = without.filter((r) => r.done);
  const unitsOf = (rows) => rows.flatMap((r) => r.units);
  const rate = (rows, test) => ({ k: rows.filter(test).length, n: rows.length });
  const tagRate = (rows, id) => rate(rows, (r) => r.tags.has(id));
  const copyRate = (rows, id) => ({ k: unitsOf(rows).filter((u) => u.copy === id).length, n: unitsOf(rows).filter((u) => u.copy).length });
  const studentTagIds = CHAT_TAGS.filter((t) => t.scope === 'student').map((t) => t.id);
  const outcome = (key, label, unit, digits) => {
    const a = known(withMemo.map((r) => by.get(r.code)?.[key]));
    const b = known(without.map((r) => by.get(r.code)?.[key]));
    return { key, label, unit, digits, na: a.length, nb: b.length, mean: [a.length ? mean(a) : null, b.length ? mean(b) : null], diff: a.length && b.length ? mean(a) - mean(b) : null, ...bootDiff(a, b) };
  };
  const compare = {
    nWith: withMemo.length,
    nWithout: without.length,
    doneWith: doneWith.length,
    doneWithout: doneWithout.length,
    turns: [median(withMemo.map((r) => r.turns)), median(without.map((r) => r.turns))],
    longMessage: [rate(withMemo, (r) => r.studentLens.some((n) => n > 30)), rate(without, (r) => r.studentLens.some((n) => n > 30))],
    anyTag: [rate(doneWith, (r) => studentTagIds.some((id) => r.tags.has(id))), rate(doneWithout, (r) => studentTagIds.some((id) => r.tags.has(id)))],
    tags: CHAT_TAGS.map((t) => ({ id: t.id, label: t.label, with: tagRate(doneWith, t.id), without: tagRate(doneWithout, t.id) })).filter((t) => t.with.k || t.without.k),
    copies: COPY_OPTIONS.map((o) => ({ id: o.id, label: o.label, with: copyRate(doneWith, o.id), without: copyRate(doneWithout, o.id) })).filter((o) => o.with.k || o.without.k),
    outcomes: [outcome('pct', '나의 답변 비율', '%p', 0), outcome('first', '1차시 점수', '점', 1), outcome('improve', '점수 향상(최종 − 1차시)', '점', 1)],
  };

  // 메모는 없지만 숫자로 특이한 대화(확인한 대화): 눈여겨볼 태그, 아주 많거나 한 개뿐인 말, 대화에 없는 증명을 옮겨 적음
  const turnsSorted = d.rows.map((r) => r.turns).sort((a, b) => a - b);
  const cutoff = Math.max(6, turnsSorted.length ? turnsSorted[Math.min(turnsSorted.length - 1, Math.ceil(turnsSorted.length * 0.9) - 1)] : 6);
  const overlooked = doneWithout.map((r) => {
    const reasons = [
      ...FLAG_TAGS.filter((id) => r.tags.has(id)).map(tagName),
      ...(r.turns >= cutoff ? [`학생이 보낸 말이 ${r.turns}개로 많음`] : []),
      ...(r.turns === 1 ? ['학생이 보낸 말이 한 개뿐'] : []),
      ...(r.units.some((u) => u.copy === 'other') ? ['대화에 없는 증명을 옮겨 적음'] : []),
    ];
    return { code: r.code, turns: r.turns, reasons };
  }).filter((x) => x.reasons.length).sort((a, b) => b.reasons.length - a.reasons.length || a.code.localeCompare(b.code));

  return {
    n: withMemo.length,
    total: d.rows.length,
    share: d.rows.length ? withMemo.length / d.rows.length : null,
    themes,
    unthemed,
    words: wordFrequencies(withMemo.map((r) => r.note), { limit: 30 }),
    memos,
    compare,
    overlooked,
    cutoff,
  };
}
