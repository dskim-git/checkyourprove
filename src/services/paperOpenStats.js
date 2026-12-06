// 수기 연구의 서술 답 추가 분석 (관리자만, 2026-12-06 사용자 요청)
// 서술 답을 비슷한 뜻끼리 묶은 결과(paperOpen)와 길이, 점수·반영 비율·확신, 반별 차이를 견준다. 화면에서 계산만 하고 저장하거나 보내지 않는다.
// 증명 단위(학생 × 명제)로 센다. 한 학생의 명제 3개가 서로 다른 묶음에 들 수 있어, 집단 비교는 증명 단위의 참고용이다.

import { PAPER_OPEN } from '../data/paperStudy.js';
import { openSummary } from './paperOpen.js';
import { unitRows } from './paperAnswerStats.js';
import { mean } from './paperAnalysis.js';
import { bootDiff } from './paperReflectStats.js';
import { mannWhitney } from './paperSurveyStats.js';

const known = (list) => list.filter((v) => v != null && Number.isFinite(v));
const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2;
};
/** 글자 수(공백 뺌) */
export const textLength = (text) => String(text ?? '').replace(/\s+/g, '').length;

export const LENGTH_BINS = [
  { id: 'l1', label: '10자 이하', test: (n) => n <= 10, tone: 2 },
  { id: 'l2', label: '11~30자', test: (n) => n > 10 && n <= 30, tone: 3 },
  { id: 'l3', label: '31자 이상', test: (n) => n > 30, tone: 5 },
];

/** 질문 하나의 요약: 답한 수, 내용이 있는 답(없음·모름이 아닌 답)의 수와 길이, 묶음 */
function questionRow(items, qid, prop) {
  const s = openSummary(items, qid, prop);
  const content = s.answers.filter((a) => !a.none);
  const lens = content.map((a) => textLength(a.text));
  const ranked = [...s.groups].sort((a, b) => b.count - a.count);
  return {
    id: qid,
    q: s.q,
    asked: s.asked,
    written: s.answers.length,
    none: s.none,
    content: content.length,
    contentShare: s.answers.length ? content.length / s.answers.length : null,
    median: median(lens),
    bins: LENGTH_BINS.map((b) => lens.filter((n) => b.test(n)).length),
    grouped: Boolean(s.coding?.groups?.length),
    groups: s.groups.length,
    loose: s.loose.length,
    top: ranked[0]?.count ? ranked[0] : null,
    words: s.words,
    s,
  };
}

/** 질문 네 개를 같은 조건으로 나란히 */
export const compareQuestions = (items, prop) => PAPER_OPEN.map((q) => questionRow(items, q.id, prop));

/** 학생 × 명제 → 점수·반영 비율·확신: unitRows의 한 줄 */
function outcomeOf(list, stage, units) {
  const by = new Map(units.map((u) => [`${u.code}-${u.prop}`, u]));
  const rows = list.map((a) => by.get(`${a.code}-${a.prop}`)).filter(Boolean);
  const both = rows.filter((u) => u.s[1]?.total != null && u.s[3]?.total != null);
  const total = (n) => mean(known(both.map((u) => u.s[n]?.total)));
  return {
    n: list.length,
    graded: both.length,
    v: { 1: total(1), 2: total(2), 3: total(3) },
    improve: mean(known(both.map((u) => u.s[3].total - u.s[1].total))),
    pct: (() => { const m = mean(known(rows.map((u) => u.s[3]?.mine))); return m == null ? null : m * 10; })(),
    conf: mean(known(rows.map((u) => u.s[stage]?.conf))),
    values: {
      s1: known(both.map((u) => u.s[1].total)),
      improve: known(both.map((u) => u.s[3].total - u.s[1].total)),
      pct: known(rows.map((u) => (u.s[3]?.mine == null ? null : u.s[3].mine * 10))),
    },
  };
}

export const OUTCOME_KEYS = [
  { key: 's1', label: '1차시 점수', unit: '점', digits: 1 },
  { key: 'improve', label: '점수 향상(최종 − 1차시)', unit: '점', digits: 1 },
  { key: 'pct', label: '나의 답변 비율', unit: '%p', digits: 0 },
];

/**
 * 답의 종류에 따른 결과. summary: openSummary 결과(묶음), items: 활동지 항목(반 조건을 건 것), source: 점수 출처
 * 반환: { content, none, diffs: 내용 있는 답 − 없음·모름 답의 차이와 95% 구간, groups }
 */
export function outcomes(summary, items, source, ok = () => true) {
  const units = unitRows(items, source, ok);
  const stage = summary.q.stage;
  const content = outcomeOf(summary.answers.filter((a) => !a.none), stage, units);
  const none = outcomeOf(summary.answers.filter((a) => a.none), stage, units);
  const diffs = OUTCOME_KEYS.map((o) => {
    const a = content.values[o.key];
    const b = none.values[o.key];
    const diff = a.length && b.length ? mean(a) - mean(b) : null;
    return { ...o, na: a.length, nb: b.length, diff, ...bootDiff(a, b), p: mannWhitney(a, b)?.p ?? null };
  });
  const groups = summary.groups.map((g) => ({ id: g.id, label: g.label, ...outcomeOf(g.list, stage, units) }));
  return { content, none, diffs, groups };
}

/** 반마다 묶음에 답한 비율 */
export function byClass(summary) {
  const classes = [9, 10];
  const totals = classes.map((k) => summary.answers.filter((a) => Number(a.class) === k).length);
  return {
    totals,
    groups: summary.groups.map((g) => ({
      id: g.id,
      label: g.label,
      counts: classes.map((k) => g.list.filter((a) => Number(a.class) === k).length),
    })),
    content: classes.map((k, i) => {
      const own = summary.answers.filter((a) => Number(a.class) === k);
      return { klass: k, n: totals[i], k: own.filter((a) => !a.none).length };
    }),
  };
}

/** 확인한 답만 쓰면 묶음별 비율이 어떻게 달라지는가: all, confirmed는 같은 질문의 openSummary */
export function confirmedCompare(all, confirmed) {
  const share = (s, id) => {
    const g = s.groups.find((x) => x.id === id);
    return s.answers.length ? (g?.count ?? 0) / s.answers.length : null;
  };
  return {
    nAll: all.answers.length,
    nConfirmed: confirmed.answers.length,
    rows: all.groups.map((g) => ({ id: g.id, label: g.label, all: share(all, g.id), confirmed: share(confirmed, g.id), nAll: g.count, nConfirmed: confirmed.groups.find((x) => x.id === g.id)?.count ?? 0 })),
    noneAll: all.answers.length ? all.none / all.answers.length : null,
    noneConfirmed: confirmed.answers.length ? confirmed.none / confirmed.answers.length : null,
  };
}
