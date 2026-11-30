// 수기 연구의 면담 글(관리자만). 녹음 정보(paperRecordings/{id}.transcript)에 있고 서버 함수(api/paper.js)만 쓴다.
// - 고친 글은 잠시 모았다가 글 전체를 저장한다. 서버의 글 번호(rev)가 다르면 덮어쓰지 않고 알린다(conflict).
// - 저장하지 못한 글은 이 탭의 메모리에 남아, 화면을 떠났다 돌아와도 이어서 저장할 수 있다.
// - 로그아웃하거나 계정이 바뀌면 메모리의 글을 버린다.

import { applyPaperRow, notifyPaper, paperRecordingApi, paperSession, recordingRow, recordingRows } from './paperStore.js';

let session = null;
let drafts = new Map(); // 녹음 id → { rev, segments, roles, done, version, savedVersion, status, error, timer, job }
let running = new Map(); // 글로 바꾸는 중인 녹음 id → Promise
function check() {
  if (session === paperSession()) return;
  drafts.forEach((d) => clearTimeout(d.timer));
  session = paperSession();
  drafts = new Map();
  running = new Map();
}

/** 글이 있는 녹음(녹음을 지우고 글만 남긴 것 포함). 연구 번호, 녹음한 시각 순서 */
export const transcriptRows = () => recordingRows().filter((r) => r.transcript && !r.deleting)
  .sort((a, b) => a.code.localeCompare(b.code) || String(a.createdAt).localeCompare(String(b.createdAt)));

const isDirty = (d) => d.version !== d.savedVersion;
export function hasUnsavedText() {
  check();
  return [...drafts.values()].some(isDirty);
}
export function isTranscribing(id) {
  check();
  return running.has(id);
}

/** 지금 화면에 보여 줄 글: { rev, segments, roles, done, status } 또는 null. status: idle | saving | saved | error | conflict */
export function transcriptDraft(id) {
  check();
  const mine = drafts.get(id);
  const saved = recordingRow(id)?.transcript;
  if (mine && (isDirty(mine) || mine.job)) return mine;
  if (!saved) return null;
  if (!mine || mine.rev < saved.rev) {
    drafts.set(id, {
      rev: saved.rev, segments: saved.segments, roles: saved.roles ?? {}, done: Boolean(saved.doneAt),
      version: 0, savedVersion: 0, status: 'idle', error: '', timer: null, job: null,
    });
  }
  return drafts.get(id);
}

/** 고친다. patch: { segments, roles, done } */
export function editTranscript(id, patch) {
  const d = transcriptDraft(id);
  if (!d) return;
  Object.assign(d, patch);
  d.version += 1;
  if (d.status === 'conflict') return;
  d.status = 'saving';
  clearTimeout(d.timer);
  d.timer = setTimeout(() => saveTranscript(id), 1500);
}

/** 바로 저장한다. 저장하는 동안 더 고치면 이어서 한 번 더 저장한다. 모두 저장했으면 true */
export function saveTranscript(id) {
  check();
  const d = drafts.get(id);
  if (!d) return Promise.resolve(true);
  clearTimeout(d.timer);
  if (d.job) return d.job;
  if (!isDirty(d)) return Promise.resolve(true);
  if (d.status === 'conflict') return Promise.resolve(false);
  const mine = paperSession();
  d.status = 'saving';
  d.job = (async () => {
    while (isDirty(d)) {
      const { version, rev, segments, roles, done } = d;
      const { recording } = await paperRecordingApi('rec-text', { id, rev, segments, roles, done });
      if (mine !== paperSession()) return false;
      d.rev = recording.transcript.rev;
      d.savedVersion = version;
      applyPaperRow('recordings', recording);
    }
    clearTimeout(d.timer);
    d.status = 'saved';
    d.error = '';
    return true;
  })().catch((error) => {
    const changed = (recordingRow(id)?.transcript?.rev ?? 0) !== d.rev;
    d.status = changed || error?.status === 409 ? 'conflict' : 'error';
    d.error = error?.message ?? '';
    return false;
  }).finally(() => {
    d.job = null;
    if (mine === paperSession()) notifyPaper();
  });
  return d.job;
}

/** 이 탭에서 고친 것을 버리고 서버의 글을 쓴다 */
export function dropTranscriptDraft(id) {
  check();
  clearTimeout(drafts.get(id)?.timer);
  drafts.delete(id);
}

/** 글로 바꾼다(관리자가 누를 때만). 같은 녹음을 겹쳐 보내지 않는다. 화면을 떠나도 이 탭이 열려 있으면 이어진다 */
export function transcribeRecording(id) {
  check();
  if (!running.has(id)) {
    const mine = paperSession();
    const jobs = running;
    jobs.set(id, (async () => {
      if (!await saveTranscript(id)) throw new Error('고친 글을 아직 저장하지 못했어요. 먼저 저장해 주세요.');
      const { recording } = await paperRecordingApi('rec-transcribe', { id, rev: recordingRow(id)?.transcript?.rev ?? 0 });
      if (mine !== paperSession()) return;
      dropTranscriptDraft(id);
      applyPaperRow('recordings', recording);
    })().finally(() => {
      jobs.delete(id);
      if (mine === paperSession()) notifyPaper();
    }));
  }
  return running.get(id);
}
