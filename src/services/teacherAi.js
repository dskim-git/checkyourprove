// 교사 보조 통로 (로드맵 5-4, 2026-11-29): 채점 제안·대화 태그 제안
// 서버 모드: api/ai.js(teacherGradeAssist·teacherChatTagAssist)가 교사 보조용 모델로 판단한다(식 검사기 결과를 함께 넘김).
// 프로토타입·시연 모드: 더미 규칙(mockGradeAssist.js, mockChatTagAssist.js).
// 함수 이름·인자·돌려주는 모양은 더미와 같다. 서버가 답하지 못하면 안내 글을 담은 Error를 던진다(화면이 보여 줌).

import { askTeacherAi, usesServerAi } from '../state/aiStore.js';
import { requestGradeAssist as mockGrade } from './mockGradeAssist.js';
import { requestChatTagAssist as mockTags } from './mockChatTagAssist.js';
import { ruleAssign, ruleGroups } from './openGroups.js';

async function viaServer(action, request) {
  const r = await askTeacherAi(action, { propositionId: request.input.propositionId, ...request.input });
  if (r?.error || !r?.result) throw new Error(r?.error ?? 'AI가 답하지 않았어요. 잠시 뒤 다시 눌러 주세요.');
  request.model = r.model;
  request.promptVersion = r.promptVersion;
  return { ...r.result, ...(r.fallback ? { fallback: r.fallback } : {}) };
}

export const requestGradeAssist = (request) => (usesServerAi() ? viaServer('teacherGradeAssist', request) : mockGrade(request));
export const requestChatTagAssist = (request) => (usesServerAi() ? viaServer('teacherChatTagAssist', request) : mockTags(request));

/** 수기 연구 서술 답 묶기(관리자만): { question, answers: [{ n, prop, text }] } → { groups } / + groups → { assign }. 서버가 없으면 낱말 규칙 */
async function viaServerOpen(action, payload) {
  const r = await askTeacherAi(action, payload);
  if (r?.error || !r?.result) throw new Error(r?.error ?? 'AI가 답하지 않았어요. 잠시 뒤 다시 눌러 주세요.');
  return { ...r.result, model: r.model, promptVersion: r.promptVersion, fallback: r.fallback ?? null };
}
export const requestOpenGroups = (payload) => (usesServerAi() ? viaServerOpen('paperOpenGroups', payload)
  : Promise.resolve({ groups: ruleGroups(payload.answers), model: 'mock', promptVersion: null, fallback: 'rules' }));
export const requestOpenAssign = (payload) => (usesServerAi() ? viaServerOpen('paperOpenAssign', payload)
  : Promise.resolve({ assign: ruleAssign(payload.answers, payload.groups), model: 'mock', promptVersion: null, fallback: 'rules' }));
