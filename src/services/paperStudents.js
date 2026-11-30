// 수기 연구: 학생 한 명의 결과 모으기 (관리자만)
// 없는 값은 null로 두고 계산에서 뺀다. 향상은 1차시와 3차시를 모두 채점한 명제만 비교한다.

import { ACTUAL_METHOD_OPTIONS, COMPLETENESS_OPTIONS } from '../data/rubric.js';
import { isRated, paperChat, paperItem, paperItems, paperRating, paperReview, paperStats, paperSurvey, paperValue, scoresFrom } from '../state/paperStore.js';
import { mean } from './paperAnalysis.js';

export const PROPS = [1, 2, 3];
export const STAGES = [1, 2, 3];
export const itemId = (code, stage, prop) => `${code}-w${stage}-${prop}`;

/** 10점 만점 합계. 내지 않았거나 채점 전이면 null */
export function paperTotal(id, source) {
  const s = paperItem(id) ? scoresFrom(id, source) : null;
  return s ? Object.values(s).reduce((n, v) => n + Number(v), 0) : null;
}

/** 채점자가 고른 완성도와 실제 증명법(점수 출처가 평균이면 두 채점자의 것, 다르면 둘 다) */
export function gradeLabels(id, source) {
  const raters = (source === 'avg' ? ['r1', 'r2'] : [source]).filter((r) => paperItem(id) && isRated(id, r));
  const of = (key, options) => [...new Set(raters.map((r) => (r === 'r1' ? paperReview(id) : paperRating(id, r))[key]))]
    .map((v) => options.find((o) => o.id === v)?.label ?? v).join(' / ');
  return { completeness: of('completeness', COMPLETENESS_OPTIONS), actualMethod: of('actualMethod', ACTUAL_METHOD_OPTIONS) };
}

/** 학생 한 명의 사전·사후 설문: 하위요인 평균과 문항별 답. 내지 않은 설문은 null */
export function surveyResult(code) {
  const s = paperSurvey(code);
  const whole = paperStats('survey')?.sets?.find((x) => x.id === 'all');
  if (!s || !whole) return null;
  const avg = (answers, nums) => (answers ? mean(nums.map((n) => answers[n - 1])) : null);
  const flat = (answers) => Boolean(answers) && new Set(answers).size === 1;
  return {
    resubmitted: Boolean(s.resubmitted),
    hasPre: Boolean(s.pre),
    hasPost: Boolean(s.post),
    flatPre: flat(s.pre),
    flatPost: flat(s.post),
    factors: whole.factors.map((f) => ({ name: f.name, pre: avg(s.pre, f.items), post: avg(s.post, f.items) })),
    items: whole.items.map((f, i) => ({ name: f.name, pre: s.pre?.[i] ?? null, post: s.post?.[i] ?? null })),
  };
}

export function studentSummary(code, source, items = paperItems().filter((i) => i.code === code)) {
  const props = PROPS.map((prop) => ({ prop, totals: Object.fromEntries(STAGES.map((n) => [n, paperTotal(itemId(code, n, prop), source)])) }));
  const pairs = props.filter((p) => p.totals[1] != null && p.totals[3] != null);
  const before = mean(pairs.map((p) => p.totals[1]));
  const after = mean(pairs.map((p) => p.totals[3]));
  const answers = (stage, key) => items.filter((i) => i.stage === stage).map((i) => paperValue(i.id, key));
  const survey = surveyResult(code);
  return {
    code,
    klass: Number(items[0]?.class ?? paperSurvey(code)?.class),
    items,
    props,
    graded: items.filter((i) => scoresFrom(i.id, source)).length,
    pairs: pairs.length,
    before,
    after,
    improve: pairs.length ? after - before : null,
    mine: mean(answers(3, 'mine')),
    confidence: { 1: mean(answers(1, 'confidence')), 3: mean(answers(3, 'confidence')) },
    questions: paperChat(code)?.messages.filter((m) => m.role === 'student').length ?? null,
    survey,
  };
}

/** 모든 학생의 요약(연구 번호 순서) */
export function studentSummaries(source) {
  const byCode = new Map();
  paperItems().forEach((i) => byCode.set(i.code, [...(byCode.get(i.code) ?? []), i]));
  return [...byCode].map(([code, items]) => studentSummary(code, source, items));
}
