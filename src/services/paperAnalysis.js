// 수기 연구 분석 (관리자만): 점수·확신·증명법·체크리스트·반영 비율 계산과 CSV
// - 값이 없으면 null로 두고 계산에서 뺀다(0으로 세지 않음). 결과마다 쓴 수(n)를 함께 돌려준다.
// - 한 학생이 명제 3개를 증명했으므로 "학생 평균"은 학생마다 먼저 평균을 낸 뒤 평균한다.
// - 차시를 비교할 때는 세 차시를 모두 채점한 학생·명제만 쓴다(학생 구성이 달라 생기는 차이를 막는다).
// - AI가 제안한 점수는 쓰지 않는다. 관리자가 확정한 점수(gradedAt)만 쓴다.

import { MARK_STYLES, PAPER_CHECKS, PAPER_METHODS, paperFields, READING_OPTIONS } from '../data/paperStudy.js';
import { ACTUAL_METHOD_OPTIONS, COMPLETENESS_OPTIONS, DEFAULT_RUBRIC } from '../data/rubric.js';
import { isConfirmed, isEdited, isGraded, paperReview, paperValue, totalScore } from '../state/paperStore.js';
import { csvCell } from './researchExport.js';

export const mean = (list) => {
  const v = list.filter((x) => x != null && Number.isFinite(x));
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};
const groupBy = (list, key) => list.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]), new Map());
/** 학생마다 평균을 낸 뒤 평균. { mean, n: 값이 있는 학생 수 } */
export function studentMean(list, value) {
  const per = [...groupBy(list, (i) => i.code).values()].map((own) => mean(own.map(value))).filter((v) => v != null);
  return { mean: mean(per), n: per.length };
}

const PROPS = [1, 2, 3];
const STAGES = [1, 2, 3];
const score = (i) => (isGraded(i.id) ? totalScore(paperReview(i.id)) : null);

/** 세 차시를 모두 채점한 학생·명제: [{ code, prop, 1: 항목, 2: 항목, 3: 항목 }] */
export function scoredTriples(items) {
  return [...groupBy(items.filter((i) => isGraded(i.id)), (i) => `${i.code}-${i.prop}`).values()]
    .filter((g) => STAGES.every((n) => g.some((i) => i.stage === n)))
    .map((g) => ({ code: g[0].code, prop: g[0].prop, ...Object.fromEntries(g.map((i) => [i.stage, i])) }));
}

export function scoreSummary(items) {
  const triples = scoredTriples(items);
  const byStage = (list, value) => Object.fromEntries(STAGES.map((n) => [n, mean(list.map((t) => value(t[n])))]));
  const students = (list) => new Set(list.map((t) => t.code)).size;
  const gap = (t) => score(t[2]) - score(t[1]);
  const improve = (t) => score(t[3]) - score(t[1]);
  return {
    triples: triples.length,
    students: students(triples),
    improve: studentMean(triples, improve),
    gap: studentMean(triples, gap),
    byProp: PROPS.map((prop) => {
      const list = triples.filter((t) => t.prop === prop);
      return { prop, n: list.length, values: byStage(list, score) };
    }),
    // 기준마다 만점이 달라 달성률(%)로 맞춘다
    byCriterion: DEFAULT_RUBRIC.map((c) => ({
      id: c.id,
      title: c.title,
      values: Object.fromEntries(STAGES.map((n) => {
        const v = studentMean(triples, (t) => (paperReview(t[n].id).scores[c.id] / c.max) * 100).mean;
        return [n, v];
      })),
    })),
    points: triples.map((t) => ({ x: gap(t), y: improve(t), code: t.code, prop: t.prop })),
  };
}

const answered = (items, stage, key) => items.filter((i) => i.stage === stage && paperValue(i.id, key) != null);

export function answerSummary(items) {
  const value = (key) => (i) => paperValue(i.id, key);
  const stage3 = items.filter((i) => i.stage === 3);
  const ratios = answered(items, 3, 'mine');
  return {
    confidence: PROPS.map((prop) => {
      const cells = STAGES.map((n) => {
        const list = answered(items, n, 'confidence').filter((i) => i.prop === prop);
        return [n, { mean: mean(list.map(value('confidence'))), n: list.length }];
      });
      return { prop, cells: Object.fromEntries(cells), values: Object.fromEntries(cells.map(([n, c]) => [n, c.mean])) };
    }),
    // 여러 개를 체크한 답은 체크한 방법마다 센다
    methods: PROPS.map((prop) => ({
      prop,
      stages: Object.fromEntries(STAGES.map((n) => {
        const list = items.filter((i) => i.stage === n && i.prop === prop);
        const picks = list.map((i) => paperValue(i.id, 'method') ?? []);
        return [n, {
          n: list.length,
          counts: Object.fromEntries(PAPER_METHODS.map((m) => [m.id, picks.filter((p) => p.includes(m.id)).length])),
          none: picks.filter((p) => !p.length).length,
          many: picks.filter((p) => p.length > 1).length,
        }];
      })),
    })),
    checks: {
      n: stage3.length,
      rows: PAPER_CHECKS.map((c) => ({ ...c, count: stage3.filter((i) => (paperValue(i.id, 'checks') ?? []).includes(c.id)).length })),
      empty: stage3.filter((i) => !(paperValue(i.id, 'checks') ?? []).length).length,
    },
    ratio: {
      total: stage3.length,
      n: ratios.length,
      average: studentMean(ratios, value('mine')),
      byProp: PROPS.map((prop) => {
        const list = ratios.filter((i) => i.prop === prop);
        return { prop, n: list.length, mean: mean(list.map(value('mine'))) };
      }),
      bins: Array.from({ length: 11 }, (_, k) => ratios.filter((i) => Math.floor(paperValue(i.id, 'mine')) === k).length),
      styles: MARK_STYLES.map((s) => ({ ...s, count: stage3.filter((i) => paperValue(i.id, 'markStyle') === s.id).length })),
    },
  };
}

/** 선생님이 확인한 판독 정확도(증명 글, 채점을 마친 항목) */
export function readingSummary(items) {
  const graded = items.filter((i) => isGraded(i.id));
  return { n: graded.length, rows: READING_OPTIONS.map((o) => ({ ...o, count: graded.filter((i) => paperReview(i.id).reading === o.id).length })) };
}

/** AI 채점을 본 증명에서 AI 제안과 확정 점수가 얼마나 같은지. 먼저 채점하고 나중에 본 것은 보기 전 점수로 따로 센다 */
export function aiAgreement(items) {
  const rows = items.filter((i) => isGraded(i.id) && paperReview(i.id).ai);
  const compare = (list, scoresOf) => {
    if (!list.length) return null;
    const diffs = list.map((i) => paperReview(i.id).ai.total - DEFAULT_RUBRIC.reduce((s, c) => s + scoresOf(paperReview(i.id))[c.id], 0));
    return { n: list.length, diff: mean(diffs), same: diffs.filter((d) => d === 0).length, near: diffs.filter((d) => Math.abs(d) <= 1).length };
  };
  const full = (s) => s && DEFAULT_RUBRIC.every((c) => s[c.id] != null);
  return {
    after: compare(rows, (r) => r.scores),
    before: compare(rows.filter((i) => full(paperReview(i.id).scoresBeforeAi)), (r) => r.scoresBeforeAi),
  };
}

const label = (options, id) => options.find((o) => o.id === id)?.label ?? id ?? '';
const fieldText = (f, v) => {
  if (v == null) return '';
  return f.type === 'multi' ? v.map((id) => label(f.options, id)).join('; ') : f.key === 'markStyle' ? label(f.options, v) : v;
};
/** 엑셀이 수식으로 여기지 않게 한다(학생이 쓴 글은 =, +, -로 시작할 수 있다) */
const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

/** 항목(학생 × 차시 × 명제)마다 한 줄. 연구 번호만 쓴다 */
export function paperCsv(items) {
  const fields = [...new Map([1, 2, 3].flatMap((n) => paperFields(n)).map((f) => [f.key, f])).values()];
  const names = { note: '막힌 지점(1차시)·특징적인 점(2차시)', proof: '증명', mine: '나의 반영 비율(0~10칸)', confidence: '확신(별 수)' };
  const head = ['연구 번호', '반', '차시', '명제', ...fields.map((f) => names[f.key] ?? f.label), '고친 칸', '답 확인', '채점 완료', '증명 판독',
    ...DEFAULT_RUBRIC.map((c) => c.title), '합계', '완성도', '실제 증명법', '채점 메모', 'AI 채점을 봄', 'AI 제안 합계'];
  const rows = items.map((i) => {
    const r = paperReview(i.id);
    const graded = isGraded(i.id);
    const own = paperFields(i.stage);
    return [i.code, i.class, i.stage, i.prop,
      ...fields.map((f) => {
        const mine = own.find((x) => x.key === f.key);
        return mine ? fieldText(mine, paperValue(i.id, f.key)) : '';
      }),
      own.filter((f) => isEdited(i.id, f.key)).map((f) => f.label).join('; '), isConfirmed(i.id) ? 'Y' : 'N', graded ? 'Y' : 'N', label(READING_OPTIONS, r.reading),
      ...DEFAULT_RUBRIC.map((c) => (graded ? r.scores[c.id] : '')), graded ? totalScore(r) : '',
      graded ? label(COMPLETENESS_OPTIONS, r.completeness) : '', graded ? label(ACTUAL_METHOD_OPTIONS, r.actualMethod) : '', r.note ?? '',
      r.aiSeen ? 'Y' : 'N', r.ai?.total ?? ''];
  });
  return `﻿${[head, ...rows].map((row) => row.map((v) => csvCell(safe(v))).join(',')).join('\r\n')}`;
}
