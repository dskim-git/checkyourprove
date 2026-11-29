// 증명 연습의 AI 점검·코치·채점 통로 (로드맵 5-3, 2026-11-29)
// 서버 모드: api/ai.js(practiceStepCheck·practiceCoach·practiceGrade)가 실제 AI + 식 검사기로 판단한다.
// 프로토타입·시연 모드: 더미 점검(mockProofChecker.js, 식 검사기 포함).
// 함수 이름·인자(request)·돌려주는 모양은 더미 점검과 같다. 서버가 답하지 못하면 { error: 안내 글 }이 붙은 결과를 돌려준다
// (화면은 시도 횟수를 세지 않고 안내만 보여 준다. 쓴 글은 그대로).

import { askPracticeAi, usesServerAi } from '../state/aiStore.js';
import * as mock from './mockProofChecker.js';
import { markVerifiedLocal } from '../state/verifiedStore.js';

const payload = (request) => {
  const i = request.input ?? {};
  return {
    propositionId: i.propositionId,
    levelId: request.levelId ?? i.levelId ?? '',
    stepIndex: i.stepIndex,
    studentStep: i.studentStep,
    previousSteps: i.previousSteps,
    tries: i.tries,
    studentProof: i.studentProof,
    round: i.round,
    missing: request.missing,
  };
};

async function viaServer(action, request) {
  const r = await askPracticeAi(action, payload(request));
  if (r?.error || !r?.result) return { error: r?.error ?? 'AI가 답하지 않았어요. 잠시 뒤 다시 해 보세요.' };
  // 요청 기록(attempt.requestLog)에 실제 모델·프롬프트 버전을 남긴다
  request.model = r.model;
  request.promptVersion = r.promptVersion;
  if (r.verified) markVerifiedLocal(r.verified); // 5-3b: 서버가 이 활동의 통과를 기록함
  return { ...r.result, model: r.model, promptVersion: r.promptVersion, ...(r.fallback ? { fallback: r.fallback } : {}) };
}

export async function requestStepCheck(request) {
  if (!usesServerAi()) return mock.requestStepCheck(request);
  const r = await viaServer('practiceStepCheck', request);
  return r.error ? { verdict: 'fail', passed: false, message: r.error, good: [], fixes: [], how: '', error: r.error } : r;
}

export async function requestCoachReview(request) {
  if (!usesServerAi()) return mock.requestCoachReview(request);
  const r = await viaServer('practiceCoach', request);
  return r.error ? { complete: false, summary: r.error, strengths: [], items: [], suggestions: [], error: r.error } : r;
}

export async function requestGrade(request) {
  if (!usesServerAi()) return mock.requestGrade(request);
  return viaServer('practiceGrade', request);
}
