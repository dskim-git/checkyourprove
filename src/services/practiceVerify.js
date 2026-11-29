// 증명 연습 통과의 서버 확인 (로드맵 5-3b, 2026-11-29 사용자 결정)
// 인증(배지)은 서버가 확인한 통과로만 센다(firebase 모드). 이 모듈은 서버 함수와 화면이 함께 쓰는 판단 규칙이다.
// - 1~3단계(빈칸 고르기·채우기, 순서 맞추기): 기록에 남은 답을 명제 데이터로 다시 채점한다(api/practice.js).
// - 4~7단계(빠진 단계 채우기, 한 단계씩, AI 코치, 혼자 증명하기): 서버가 AI로 판단할 때 그 자리에서 기록한다(api/ai.js).
// 정답 데이터는 앱 안에 있으므로(2026-11-27 사용자 결정) 정답을 보고 옮겨 쓰는 것까지 막지는 못한다. 기기의 기록을 고쳐 배지를 얻는 것을 막는다.

import { blanksOf } from '../data/proofModel.js';
import { isSameAnswer } from './textMatch.js';

/** 서버가 답으로 다시 채점할 수 있는 활동 단계 */
export const ANSWER_LEVELS = ['choose-blanks', 'fill-blanks', 'order-steps'];
/** 서버가 AI 판단 때 기록하는 활동 단계 */
export const AI_LEVELS = ['fill-steps', 'step-by-step', 'ai-coach', 'solo'];

export const passKey = (levelId, problemId) => `${levelId}:${problemId}`;

/**
 * 1~3단계: 기록의 답이 모두 맞는가
 * @param {string} levelId
 * @param {object} problem 명제
 * @param {{ answers?: object, order?: number[], revealed?: boolean }} data 연습 기록의 data
 */
export function answersCorrect(levelId, problem, data) {
  if (!problem?.steps?.length || !data || data.revealed) return false;
  if (levelId === 'choose-blanks' || levelId === 'fill-blanks') {
    const blanks = blanksOf(problem);
    return blanks.length > 0 && blanks.every((b) => isSameAnswer(String(data.answers?.[b.id] ?? ''), b.answers));
  }
  if (levelId === 'order-steps') {
    const order = Array.isArray(data.order) ? data.order : [];
    return order.length === problem.steps.length && order.every((stepIndex, position) => stepIndex === position);
  }
  return false;
}

/** 빠진 단계 채우기: 비운 단계가 두 개이고, 가운데 단계가 둘 이상이면 가운데에서 골랐는가(activities/kit.js pickMiddleSteps) */
export function validMissing(missing, total) {
  if (!Array.isArray(missing) || missing.length !== 2 || new Set(missing).size !== 2) return false;
  const middleOnly = total - 2 >= 2;
  return missing.every((i) => Number.isInteger(i) && (middleOnly ? i > 0 && i < total - 1 : i >= 0 && i < total));
}
