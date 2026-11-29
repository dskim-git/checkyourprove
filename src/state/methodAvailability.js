// 증명 연습에서 열어 둔 증명법 (2026-11-30 사용자 결정)
// 수학적 귀납법은 2학년 대수 단원이라, 고1 학생이 주로 쓰는 동안은 관리자가 끄고 켠다(관리자 설정 > 연습 기본값, 앱 전체, 처음 값 끔).
// 꺼져 있으면 증명법 선택·배지(홈·내 기록)·교사 업무판 열·이어 하기·증명법 한눈에 보기의 설명 카드에서 빠지고, 주소로 들어와도 막는다.
// 서버(api/ai.js 연습 AI, api/practice.js 통과 확인)도 같은 설정(settings/admin.practice.induction)으로 거절한다.
// 이미 한 기록은 지우지 않는다(다시 켜면 그대로 보인다).

import { METHODS } from '../data/methods.js';
import { getProblem } from '../data/problems/index.js';
import { getAdmin } from './adminStore.js';

/** 관리자가 켜야 열리는 증명법 */
export const OPTIONAL_METHODS = ['induction'];

export const isMethodOpen = (id) => !OPTIONAL_METHODS.includes(id) || Boolean(getAdmin().practice?.[id]);
export const openMethods = () => METHODS.filter((m) => isMethodOpen(m.id));
export const isProblemOpen = (problemId) => {
  const method = getProblem(problemId)?.method;
  return !method || isMethodOpen(method);
};
