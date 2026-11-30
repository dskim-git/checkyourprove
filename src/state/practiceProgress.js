// 증명 연습 진행·인증 상태 계산

import { LEVELS, TEST_FREE_NAVIGATION } from '../data/levels.js';
import { problemsByMethod } from '../data/problems/index.js';
import { METHODS } from '../data/methods.js';
import { practiceSettings } from './practiceSettings.js';
import { findAttempt } from './attemptStore.js';
import { isVerifiedPass, verifiedMode } from './verifiedStore.js';
import { canTeach, currentUser } from './accountStore.js';

/** 인증에 세는 통과: 서버 모드는 서버가 확인한 통과(5-3b), 아니면 학생 기기의 통과 */
export const countsAsPass = (levelId, problemId) => (verifiedMode() ? isVerifiedPass(levelId, problemId) : Boolean(findAttempt(levelId, problemId)?.passedAt));

export function requiredClears(methodId) {
  const total = problemsByMethod(methodId).length;
  return Math.min(practiceSettings().requiredClears, total);
}

/** 명제 하나의 이 활동 단계 상태 */
export function problemStatus(levelId, problemId) {
  return attemptStatus(findAttempt(levelId, problemId));
}

/** 연습 기록 하나의 상태(교사 업무판의 연습 현황에서도 쓴다) */
/**
 * 기록 하나의 상태. own: 로그인한 사람의 기록인가.
 * 다른 학생의 기록(교사 업무판)은 서버가 passedAt을 확인된 통과의 시각으로 바꿔 보내므로 그 값으로 판단한다
 * (isVerifiedPass는 로그인한 사람의 확인 기록이라 쓰면 안 됨).
 */
export function attemptStatus(attempt, { own = true } = {}) {
  if (!attempt) return { state: 'new', label: '시작 전', action: '시작하기' };
  if ((attempt.passedAt || (!own && attempt.status === 'passed')) && attempt.status !== 'in-progress') {
    const label = attempt.score != null ? `통과 ${attempt.score}점` : '통과';
    // 서버 모드: 서버가 아직 확인하지 않은 통과는 인증에 세지 않는다(5-3b)
    const checking = own ? verifiedMode() && !isVerifiedPass(attempt.levelId, attempt.problemId) : !attempt.passedAt;
    return { state: 'passed', label: checking ? `${label} · 인증 확인 중` : label, action: '다시 보기', checking };
  }
  if (attempt.status === 'ended') {
    return { state: 'ended', label: attempt.score != null ? `미통과 ${attempt.score}점` : '미통과', action: '다시 보기' };
  }
  if (attempt.passedAt) return { state: 'passed', label: '통과, 다시 푸는 중', action: '이어서 하기' };
  return { state: 'progress', label: '진행 중', action: '이어서 하기' };
}

export function clearedCount(methodId, levelId) {
  return problemsByMethod(methodId).filter((problem) => countsAsPass(levelId, problem.id)).length;
}

export function isCertified(methodId, levelId) {
  return clearedCount(methodId, levelId) >= requiredClears(methodId);
}

/** AI를 쓰는 활동인데 연습 모드 AI가 꺼져 있는가 */
export const aiBlocked = (level) => Boolean(level?.usesAi) && !practiceSettings().practiceAi;

/** 교사·관리자는 수업 준비와 시연을 위해 모든 단계가 열린다(2026-11-30 사용자 결정). AI가 꺼져 잠긴 단계는 그대로 잠긴다 */
export const staffPreview = () => canTeach(currentUser());

export function isUnlocked(methodId, index) {
  if (aiBlocked(LEVELS[index])) return false;
  if (index === 0 || TEST_FREE_NAVIGATION || staffPreview() || practiceSettings().unlockAll) return true;
  return isCertified(methodId, LEVELS[index - 1].id);
}

/** 증명법 하나의 활동 단계별 상태 목록 */
export function levelStates(methodId) {
  return LEVELS.map((level, index) => {
    const certified = isCertified(methodId, level.id);
    const unlocked = isUnlocked(methodId, index);
    return {
      level,
      index,
      certified,
      unlocked,
      cleared: clearedCount(methodId, level.id),
      required: requiredClears(methodId),
      aiOff: aiBlocked(level),
      state: certified ? 'certified' : unlocked ? 'open' : 'locked',
    };
  });
}

export function certifiedLevelCount(methodId) {
  return LEVELS.filter((level) => isCertified(methodId, level.id)).length;
}

/**
 * 한 학생의 연습 기록 목록으로 증명법별 인증 단계 수와 최근 활동(교사 업무판의 증명 연습 현황, 2026-11-28).
 * @param {Array<{levelId, problemId, method, status, score, passedAt, updatedAt}>} attempts
 * @param {{ requiredClears: number }} settings 그 학생 학급의 연습 설정
 */
export function practiceSummary(attempts, settings) {
  const passed = new Set(attempts.filter((a) => a.passedAt).map((a) => `${a.levelId}:${a.problemId}`));
  const tried = new Set(attempts.map((a) => `${a.levelId}:${a.problemId}`));
  // 증명법 → 활동 단계 → 'certified'(인증) | 'tried'(시도했지만 미인증). 시도하지 않은 단계는 없음(학급 요약, 6-2)
  const levels = Object.fromEntries(METHODS.map(({ id: methodId }) => {
    const problems = problemsByMethod(methodId);
    const need = Math.min(settings.requiredClears, problems.length);
    return [methodId, Object.fromEntries(LEVELS.map((level) => {
      const count = (set) => problems.filter((p) => set.has(`${level.id}:${p.id}`)).length;
      const state = need > 0 && count(passed) >= need ? 'certified' : count(tried) ? 'tried' : null;
      return [level.id, state];
    }).filter(([, state]) => state))];
  }));
  const certified = Object.fromEntries(METHODS.map(({ id }) => [id, Object.values(levels[id]).filter((s) => s === 'certified').length]));
  const recent = [...attempts].filter((a) => a.updatedAt).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0] ?? null;
  return { certified, levels, recent, recentStatus: recent ? attemptStatus(recent, { own: false }) : null, lastActiveAt: recent?.updatedAt ?? null };
}
