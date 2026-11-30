// 수기 연구의 면담 선정과 기록(관리자만, paperInterviews/{P01}). 기록의 모양과 완료 조건은 앱 수업의 면담(state/interviewStore.js)과 같다.
// 바뀐 칸만 저장한다. 면담 대상에서 빼도 기록은 남고, 다시 정하면 이어서 쓴다.

import { applyRecordPatch, newRecord } from './interviewStore.js';
import { paperInterview, savePaperInterview } from './paperStore.js';

const now = () => new Date().toISOString();
export const paperSelection = (code) => paperInterview(code)?.selection ?? null;
/** 면담 기록. 아직 만들지 않았으면 null */
export const paperRecord = (code) => (paperInterview(code)?.createdAt ? paperInterview(code) : null);

export function selectPaper(code, { types, reasons = [], note = '' }) {
  const at = paperSelection(code)?.at ?? now();
  savePaperInterview(code, { selection: { types: [...new Set(types)], reasons, note, at, updatedAt: now() } });
}
export function updatePaperSelection(code, patch) {
  if (paperSelection(code)) savePaperInterview(code, { selection: { ...paperSelection(code), ...patch, updatedAt: now() } });
}
export const unselectPaper = (code) => savePaperInterview(code, { selection: null });

export function ensurePaperRecord(code, questions) {
  if (!paperRecord(code)) savePaperInterview(code, newRecord(questions));
}

/** 기록을 고친다. 동의를 표시하기 전에는 "완료"로 바꿀 수 없다(false를 돌려줌) */
export function updatePaperRecord(code, patch) {
  const before = paperRecord(code);
  if (!before) return false;
  const next = structuredClone(before);
  const ok = applyRecordPatch(next, patch);
  const changed = Object.keys(next).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(before[k]));
  if (changed.length) savePaperInterview(code, Object.fromEntries(changed.map((k) => [k, next[k]])));
  return ok;
}

const saveQuestions = (code, change) => {
  const r = paperRecord(code);
  if (r) savePaperInterview(code, { questions: change([...r.questions]) });
};

/** 면담 화면의 쓰는 쪽(views/teacher/interviewForm.js)이 쓰는 모양 */
export const paperInterviewStore = (code) => ({
  selection: () => paperSelection(code),
  record: () => paperRecord(code),
  select: (value) => selectPaper(code, value),
  updateSelection: (patch) => updatePaperSelection(code, patch),
  updateRecord: (patch) => updatePaperRecord(code, patch),
  updateQuestion: (id, patch) => saveQuestions(code, (qs) => qs.map((q) => (q.id === id ? { ...q, ...patch } : q))),
  addQuestions: (list) => saveQuestions(code, (qs) => [...qs, ...list.filter((q) => !qs.some((x) => x.id === q.id)).map((q) => ({ answer: '', ...q }))]),
  removeQuestion: (id) => saveQuestions(code, (qs) => qs.filter((q) => q.id !== id)),
  moveQuestion: (id, delta) => saveQuestions(code, (qs) => {
    const i = qs.findIndex((q) => q.id === id);
    const j = i + delta;
    if (i >= 0 && j >= 0 && j < qs.length) [qs[i], qs[j]] = [qs[j], qs[i]];
    return qs;
  }),
});
