// 확인된 통과 기록 (로드맵 5-3b, 2026-11-29): practiceVerified/{uid} — 서버만 쓰고 본인이 읽는다.
//   { passes: { '활동:명제': { at, via('answers'|'ai'|'legacy'), score? } },
//     progress: { 'step-by-step:명제': { covered, at }, 'fill-steps:명제': { missing, passed, at } } }
// 인증(배지)·교사 업무판의 연습 현황은 passes로만 센다.

import { db } from './server.js';
import { passKey, validMissing } from '../../src/services/practiceVerify.js';

const now = () => new Date().toISOString();
const ref = (uid) => db().doc(`practiceVerified/${uid}`);

export async function readVerified(uid) {
  return (await ref(uid).get()).data() ?? { passes: {}, progress: {} };
}

/** 통과 하나를 기록한다(이미 있으면 처음 시각을 지킨다) */
export async function markPass(uid, levelId, problemId, via, extra = {}) {
  const key = passKey(levelId, problemId);
  await db().runTransaction(async (tx) => {
    const d = (await tx.get(ref(uid))).data() ?? {};
    if (d.passes?.[key]) return;
    tx.set(ref(uid), { passes: { [key]: { at: now(), via, ...extra } } }, { merge: true });
  });
  return key;
}

/**
 * AI 단계 점검이 통과일 때 활동의 진행을 서버에 쌓고, 다 채우면 통과로 기록한다.
 * - 한 단계씩 증명하기: 서버가 센 다음 단계(covered)와 요청의 stepIndex가 같을 때만 쌓는다(예시를 보고 쌓은 단계는 서버를 거치지 않으므로 다 채워지지 않는다).
 *   stepIndex 0은 새로 시작.
 * - 빠진 단계 채우기: 이번에 비운 두 단계(missing)가 모두 통과하면.
 * @returns {Promise<string|null>} 통과로 기록했으면 열쇠
 */
export async function stepProgress(uid, { levelId, problem, stepIndex, covers, missing }) {
  const key = passKey(levelId, problem.id);
  const total = problem.steps.length;
  let passed = false;
  await db().runTransaction(async (tx) => {
    const d = (await tx.get(ref(uid))).data() ?? {};
    if (d.passes?.[key]) return;
    const cur = d.progress?.[key] ?? null;
    let next = null;
    if (levelId === 'step-by-step') {
      const covered = stepIndex === 0 ? 0 : cur?.covered ?? 0;
      if (stepIndex !== covered) return; // 서버가 모르는 단계가 끼어 있다
      next = { covered: Math.min(total, covered + Math.max(1, covers ?? 1)), at: now() };
      passed = next.covered >= total;
    } else if (levelId === 'fill-steps') {
      if (!validMissing(missing, total) || !missing.includes(stepIndex)) return;
      const same = cur && JSON.stringify([...cur.missing].sort()) === JSON.stringify([...missing].sort());
      const done = new Set(same ? cur.passed : []);
      done.add(stepIndex);
      next = { missing: [...missing].sort((a, b) => a - b), passed: [...done].sort((a, b) => a - b), at: now() };
      passed = missing.every((i) => done.has(i));
    } else return;
    const patch = { progress: { [key]: next } };
    if (passed) patch.passes = { [key]: { at: now(), via: 'ai' } };
    tx.set(ref(uid), patch, { merge: true });
  });
  return passed ? key : null;
}
