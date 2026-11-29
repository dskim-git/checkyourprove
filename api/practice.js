// 증명 연습 통과의 서버 확인 (로드맵 5-3b, 2026-11-29 사용자 결정)
// POST /api/practice  { action: 'verify', items: [{ levelId, problemId }] }  (Authorization: Bearer <Firebase ID 토큰>)
// 1~3단계(빈칸 고르기·채우기, 순서 맞추기)의 통과를 학생의 연습 기록(practice/{uid}/attempts, 서버가 직접 읽음)으로 다시 채점해
// 맞으면 practiceVerified/{uid}.passes에 기록한다. 4~7단계는 api/ai.js가 AI 판단 때 기록한다.
// 기록을 보내지 않고 서버가 Firestore에서 읽으므로, 화면이 꾸며 보낸 답은 쓰이지 않는다(기록 자체는 학생이 쓰지만 답이 맞아야 통과).

import { db, handler, HttpError } from './_lib/server.js';
import { markPass, readVerified } from './_lib/verified.js';
import { getProblem } from '../src/data/problems/index.js';
import { ANSWER_LEVELS, answersCorrect, passKey } from '../src/services/practiceVerify.js';

export default handler(async ({ body, token }) => {
  if (String(body.action ?? '') !== 'verify') throw new HttpError(400, '알 수 없는 요청이에요.');
  if (!token.role) throw new HttpError(403, '가입이 승인된 뒤에 쓸 수 있어요.');
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 60)
    .map((x) => ({ levelId: String(x?.levelId ?? ''), problemId: String(x?.problemId ?? '') }))
    .filter((x) => ANSWER_LEVELS.includes(x.levelId) && getProblem(x.problemId));
  // 수학적 귀납법은 관리자가 켰을 때만 확인한다(꺼져 있으면 답하지 않고 남겨 두었다가 켠 뒤 다시 요청될 때 확인, 2026-11-30)
  const inductionOpen = items.some((x) => getProblem(x.problemId).method === 'induction')
    ? (await db().doc('settings/admin').get()).data()?.practice?.induction === true : true;
  if (!inductionOpen) items.splice(0, items.length, ...items.filter((x) => getProblem(x.problemId).method !== 'induction'));
  const have = (await readVerified(token.uid)).passes ?? {};
  const verified = [];
  const refused = [];
  for (const { levelId, problemId } of items) {
    const key = passKey(levelId, problemId);
    if (have[key]) {
      verified.push(key);
      continue;
    }
    const attempt = (await db().doc(`practice/${token.uid}/attempts/${key}`).get()).data();
    if (attempt?.passedAt && answersCorrect(levelId, getProblem(problemId), attempt.data)) {
      await markPass(token.uid, levelId, problemId, 'answers');
      verified.push(key);
    } else refused.push(key);
  }
  return { ok: true, verified, refused };
});
