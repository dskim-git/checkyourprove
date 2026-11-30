// 학생용 "내 학습" (로드맵 6-3, 2026-11-30 사용자 결정): 다음에 할 활동, 최근 7일 활동, 다시 해 볼 활동
// 로그인한 학생 자신의 기록(attemptStore)만 쓴다. 다른 학생과 비교하지 않고, AI 없이 정해진 규칙으로 고른다.
// 닫힌 증명법(수학적 귀납법), 잠긴 단계, AI가 꺼져 쓸 수 없는 단계는 권하지 않는다.

import { LEVELS } from '../data/levels.js';
import { getProblem, problemsByMethod } from '../data/problems/index.js';
import { openMethods } from './methodAvailability.js';
import { findAttempt } from './attemptStore.js';
import { countsAsPass, isUnlocked, levelStates } from './practiceProgress.js';
import { dayKey, openAttempts } from './motivation.js';

export const WEEK_DAYS = 7;
export const RETRY_LIMIT = 3;

const byRecent = (key) => (a, b) => String(key(b) ?? '').localeCompare(String(key(a) ?? ''));

/** 지금 들어가서 할 수 있는 활동의 기록인가 */
function usable(attempt) {
  const index = LEVELS.findIndex((level) => level.id === attempt.levelId);
  return index >= 0 && Boolean(getProblem(attempt.problemId)) && isUnlocked(attempt.method, index);
}

/** 활동 단계 하나: 통과한 명제 수(서버가 확인하는 중인 통과도 넣음), 인증까지 남은 수, 다음 명제 */
function levelPlan(method, state) {
  const passed = (p) => countsAsPass(state.level.id, p.id) || Boolean(findAttempt(state.level.id, p.id)?.passedAt);
  const problems = problemsByMethod(method.id);
  const left = problems.filter((p) => !passed(p));
  const done = problems.length - left.length;
  return {
    method,
    level: state.level,
    index: state.index,
    open: state.unlocked && !state.certified,
    done,
    remaining: state.required - done,
    // 아직 해 보지 않은 명제를 먼저, 없으면 통과하지 못한 명제
    problem: left.find((p) => !findAttempt(state.level.id, p.id)) ?? left[0] ?? null,
  };
}

/**
 * 다음에 할 활동 하나. 순서(사용자 결정): 하던 것 → 인증 직전(통과가 가장 적게 남은 단계 중 이미 통과한 명제가 있는 곳)
 *  → 최근에 연습한 증명법에서 아직 인증하지 않은 가장 쉬운 단계(다 했으면 다른 증명법) → 기록이 없으면 첫 증명법 1단계
 * @returns {{ kind: 'continue'|'near'|'easy'|'start', method, level, index, problem, remaining? } | { kind: 'waiting'|'done' }}
 *   waiting: 남은 단계가 모두 서버의 통과 확인을 기다림, done: 지금 할 수 있는 단계를 모두 인증함
 */
export function nextActivity() {
  const methods = openMethods();
  const attempts = openAttempts().sort(byRecent((a) => a.updatedAt));
  const current = attempts.find((a) => a.status === 'in-progress' && usable(a));
  if (current) {
    const index = LEVELS.findIndex((level) => level.id === current.levelId);
    return { kind: 'continue', method: methods.find((m) => m.id === current.method), level: LEVELS[index], index, problem: getProblem(current.problemId) };
  }

  const recent = methods.find((m) => m.id === attempts[0]?.method) ?? methods[0];
  const ordered = [recent, ...methods.filter((m) => m !== recent)];
  const open = ordered.flatMap((m) => levelStates(m.id).map((state) => levelPlan(m, state))).filter((x) => x.open);
  const todo = open.filter((x) => x.remaining > 0 && x.problem);
  // sort는 순서를 지키므로 남은 수가 같으면 최근 증명법, 쉬운 단계가 먼저
  const near = todo.filter((x) => x.done > 0).sort((a, b) => a.remaining - b.remaining)[0];
  if (near) return { kind: 'near', ...near };
  if (todo.length) return { kind: attempts.length ? 'easy' : 'start', ...todo[0] };
  return { kind: open.length ? 'waiting' : 'done' };
}

/** 최근 7일(오늘 포함, 기기의 날짜): 날짜마다 끝낸 활동 수와 그중 통과한 수. 끝내지 않은 활동은 세지 않는다. */
export function weekActivity(now = new Date()) {
  const days = Array.from({ length: WEEK_DAYS }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (WEEK_DAYS - 1 - i), 12);
    return { key: dayKey(date), date, today: i === WEEK_DAYS - 1, done: 0, passed: 0 };
  });
  const byKey = new Map(days.map((d) => [d.key, d]));
  // 다시 풀어도 지난 결과가 history에 남으므로 끝낸 횟수를 모두 센다
  openAttempts().forEach((attempt) => (attempt.history ?? []).forEach((h) => {
    const day = h.completedAt ? byKey.get(dayKey(h.completedAt)) : null;
    if (!day) return;
    day.done += 1;
    if (h.status === 'passed') day.passed += 1;
  }));
  return days;
}

/** 다시 해 볼 활동: 끝냈지만 한 번도 통과하지 못한 것(최근 것부터). except: 다음에 할 활동으로 이미 보인 것 */
export function retryActivities(except = null) {
  return openAttempts()
    .filter((a) => a.status === 'ended' && !a.passedAt && usable(a)
      && !(a.levelId === except?.level?.id && a.problemId === except?.problem?.id))
    .sort(byRecent((a) => a.completedAt ?? a.updatedAt))
    .slice(0, RETRY_LIMIT);
}
