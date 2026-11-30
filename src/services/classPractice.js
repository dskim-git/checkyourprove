// 교사 업무판의 학급 요약 계산 (로드맵 6-2, 2026-11-30 사용자 결정)
// 핵심 숫자, 증명법별 인증 분포, 막히는 활동 단계, 살펴볼 학생. 학생마다 계산한 값(practiceSummary)을 모으기만 한다.
// - 활동(최근 7일, 시작 여부)은 모든 연습 기록으로, 인증·분포·막힘은 열어 둔 증명법(openMethods)만 센다.
// - 막힘 = 그 단계를 시도했지만(답을 쓰거나 끝내 기록이 저장됨) 인증 기준만큼 통과하지 못한 학생. 진행 중인 학생도 들어간다.
//   틀린 횟수는 서버가 보내지 않아 알 수 없다. 서버 모드의 통과는 서버가 확인한 통과만 센다.

import { LEVELS } from '../data/levels.js';

export const ACTIVE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 인증 단계 수를 나누는 구간 */
export const CERT_BINS = [
  { label: '0개', min: 0, max: 0 },
  { label: '1~2개', min: 1, max: 2 },
  { label: '3~4개', min: 3, max: 4 },
  { label: '5~6개', min: 5, max: 6 },
  { label: '7개', min: 7, max: 7 },
];

/**
 * @param {Array<{ kind, certified: Object, lastActiveAt: string|null, levels?: Object|null }>} rows 학생마다 한 줄
 *   (levels: { [증명법]: { [활동 단계]: 'certified' | 'tried' } }, 없으면 막힘을 계산하지 않음)
 * @param {Array<{ id }>} methods 열어 둔 증명법
 * @param {number} now 기준 시각(ms)
 */
export function classSummary(rows, methods, now = Date.now()) {
  const since = now - ACTIVE_DAYS * DAY_MS;
  const notStarted = rows.filter((r) => !r.lastActiveAt);
  const inactive = rows.filter((r) => r.lastActiveAt && new Date(r.lastActiveAt).getTime() < since)
    .sort((a, b) => new Date(a.lastActiveAt) - new Date(b.lastActiveAt));
  const certifiedOf = (r, m) => r.certified?.[m.id] ?? 0;
  const sum = rows.reduce((t, r) => t + methods.reduce((s, m) => s + certifiedOf(r, m), 0), 0);

  const distribution = methods.map((method) => ({
    method,
    bins: CERT_BINS.map((b) => ({ label: b.label, count: rows.filter((r) => certifiedOf(r, method) >= b.min && certifiedOf(r, method) <= b.max).length })),
  }));

  const stuck = rows.some((r) => !r.levels) ? null : methods.flatMap((method) => LEVELS.map((level, index) => {
    const states = rows.map((r) => r.levels[method.id]?.[level.id]).filter(Boolean);
    return { method, level, index, tried: states.length, count: states.filter((s) => s === 'tried').length };
  })).filter((x) => x.count > 0)
    // 많이 막힌 순서. 같으면 시도한 학생 가운데 비율이 높은 쪽(시도한 학생이 적은 쪽), 그다음 증명법·단계 순서
    .sort((a, b) => b.count - a.count || a.tried - b.tried);

  return {
    total: rows.length,
    guests: rows.filter((r) => r.kind === 'guest').length,
    active: rows.length - notStarted.length - inactive.length,
    notStarted,
    inactive,
    average: rows.length ? Math.round((sum / rows.length) * 10) / 10 : null,
    maxLevels: methods.length * LEVELS.length,
    distribution,
    stuck,
  };
}
