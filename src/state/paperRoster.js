// 수기 연구 면담: 학번·이름 보기(2026-12-06 사용자 결정)
// 대응표는 서버의 paperRoster(관리자만 읽음, 올리는 도구만 씀)에서 수기 자료와 함께 받는다(state/paperStore.js).
// 화면에서는 면담 화면에만 보여 주고, 다른 사람과 화면을 함께 볼 때를 위해 이 창에서 잠시 가릴 수 있다(가림은 저장하지 않음).
// 면담 기록 CSV와 분석 화면에는 넣지 않는다.

import { paperRosterEntry, paperRosterSize } from './paperStore.js';

let hidden = false;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

export const rosterHidden = () => hidden;
export function setRosterHidden(value) {
  hidden = Boolean(value);
  emit();
}
/** 서버에서 받은 대응표의 학생 수(0이면 아직 올리지 않았거나 받지 못함) */
export const rosterSize = () => paperRosterSize();
/** 연구 번호의 학번·이름. 가렸거나 없으면 null */
export const rosterOf = (code) => (hidden ? null : paperRosterEntry(code));
export function onRosterChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
