// 확인된 통과 (로드맵 5-3b, 2026-11-29 사용자 결정): 서버 모드에서 인증(배지)은 서버가 확인한 통과로만 센다.
// - firebase/dataSync.js가 practiceVerified/{uid}를 받아 applyRemoteVerified로 넣고, setVerifiedBackend로 확인 요청 통로를 잇는다.
// - 화면의 "통과"는 바로 보이고(학생 기기 기록), 서버가 확인하기 전에는 "인증 확인 중"으로 보이며 인증에 세지 않는다.
// - 1~3단계는 통과하면 서버에 확인을 요청하고(api/practice.js), 연결이 끊겼던 것은 다음에 접속할 때 다시 요청한다.
//   4~7단계는 서버가 AI로 판단할 때 기록하므로 응답에 온 열쇠를 바로 넣는다.
// 프로토타입·시연 모드는 지금처럼 학생 기기의 통과로 센다.

import { isFirebase } from './appMode.js';
import { ANSWER_LEVELS, passKey } from '../services/practiceVerify.js';

let backend = null;
let passes = null; // null: 아직 받지 않음
const pending = new Set(); // 확인을 요청했지만 아직 답이 없는 열쇠
const listeners = new Set();

/** { verify(items) → Promise<{ verified, refused } | { error }> } */
export function setVerifiedBackend(b) {
  backend = b;
}
export function applyRemoteVerified(data) {
  passes = { ...(data?.passes ?? {}) };
}
export const resetVerified = () => { passes = null; pending.clear(); };

/** 인증을 서버 확인으로 세는가(서버 모드) */
export const verifiedMode = () => isFirebase;
export const isVerifiedPass = (levelId, problemId) => Boolean(passes?.[passKey(levelId, problemId)]);
export const isVerifying = (levelId, problemId) => pending.has(passKey(levelId, problemId));

/** 서버가 확인했다고 응답한 열쇠를 바로 넣는다(실시간 값이 오기 전에도 화면이 맞게) */
export function markVerifiedLocal(keys) {
  passes ??= {};
  (Array.isArray(keys) ? keys : [keys]).filter(Boolean).forEach((k) => { passes[k] ??= { at: new Date().toISOString(), local: true }; });
}

/** 1~3단계 통과의 확인을 요청한다. { verified, refused } 또는 { error } */
export async function verifyAnswerPasses(items) {
  const list = items.filter((x) => ANSWER_LEVELS.includes(x.levelId) && !isVerifiedPass(x.levelId, x.problemId));
  if (!list.length || !backend) return { verified: [], refused: [] };
  list.forEach((x) => pending.add(passKey(x.levelId, x.problemId)));
  const r = await backend.verify(list.map(({ levelId, problemId }) => ({ levelId, problemId })));
  list.forEach((x) => pending.delete(passKey(x.levelId, x.problemId)));
  if (!r?.error) markVerifiedLocal(r.verified);
  listeners.forEach((fn) => fn());
  return r ?? { error: '서버에서 답이 없어요.' };
}

/** 확인되지 않은 1~3단계 통과를 모두 다시 요청한다(접속할 때) */
export function retryUnverified(attempts) {
  const items = attempts.filter((a) => a.passedAt && ANSWER_LEVELS.includes(a.levelId) && !isVerifiedPass(a.levelId, a.problemId))
    .map((a) => ({ levelId: a.levelId, problemId: a.problemId }));
  return items.length ? verifyAnswerPasses(items) : Promise.resolve({ verified: [], refused: [] });
}

export const onVerifiedChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
