// 면담 녹음 파일 저장소 (구현 7, 프로토타입: 이 브라우저의 IndexedDB)
//
// 녹음 = { id, studentId, pseudonym, sessionLabel, sample, createdAt, durationMs, mimeType, size, blob, transcript: null }
// 녹음 파일은 localStorage에 넣기에 커서 IndexedDB에 둔다. IndexedDB를 쓸 수 없으면(사생활 보호 모드 등) 이 탭의 메모리에만 두고
// 화면에 알린다(새로 고치면 사라짐). 보관 기한(연구 종료일)은 state/interviewStore.js의 retentionUntil.
// 사용자 결정(2026-11-27): 연구 기간 동안 보관, 녹음 관리 화면에서 듣기·내려받기·삭제, 기한이 다가오거나 지나면 알림(자동 삭제는 하지 않음).
// 서버 연결(firebase 모드, 로드맵 4-4): 예시 학생이 아닌 녹음은 Firebase Storage(담당 교사·관리자만)로 올린다(firebase/recordingSync.js).
//   먼저 이 기기에 pending으로 두고 올린 뒤 지운다. 실패하면 남겨 두었다가 다음 목록 때 다시 올린다(면담 중 녹음을 잃지 않게).
//   서버 녹음은 blob 대신 url(내려받기 주소)로 재생·내려받기 한다. 전사(transcript)는 서버 함수가 음성 인식 API로 채운다(5단계 뒤).
import { isFirebase, storageKey } from './appMode.js';
import { createBlobStore } from './blobStore.js';
import { findSession, localStudentId } from './sessionStore.js';

let backend = null;
/** { list(), counts(회차 id들) → Map(회차 → 수, 못 받으면 null), upload(rec) → 성공 여부, remove(id), removeAll() } */
export function setRecordingBackend(b) {
  backend = b;
}
const isSampleRec = (rec) => Boolean(rec?.sample) || String(rec?.studentId).startsWith('sample-');

const local = createBlobStore(storageKey('checkyourprove.prototype.recordings'));

/** IndexedDB를 쓰지 못해 메모리에만 두는 중인가 */
export const recordingsInMemory = () => local.inMemory();
const localAll = () => local.all();
const localDelete = (id) => local.remove(id);

/** 올리지 못한 녹음을 다시 올린다(서버 모드) */
async function retryPending() {
  if (!isFirebase || !backend) return;
  for (const r of (await localAll()).filter((x) => x.pending)) {
    if (await backend.upload(r)) await localDelete(r.id);
  }
}

export async function listRecordings({ studentId = null } = {}) {
  let all;
  if (isFirebase && backend) {
    await retryPending();
    // 서버 녹음 + 이 기기에 남은 것(예시 학생, 아직 못 올린 녹음)
    all = [...await backend.list(), ...await localAll()];
  } else {
    all = await localAll();
  }
  return all.filter((r) => !studentId || r.studentId === studentId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/**
 * 회차마다 녹음 수만 센다(연구 진행 현황, 6-4). 목록과 달리 못 올린 녹음을 올리지 않고, 못 받은 회차는 0이 아니라 null로 둔다.
 * @returns {Promise<Map<string, { saved: number|null, waiting: number }>>} waiting = 이 기기에서 아직 올리지 못한 녹음
 */
export async function recordingCounts(sessionIds) {
  const locals = (await localAll().catch(() => [])).filter((r) => !isSampleRec(r));
  if (!isFirebase) {
    return new Map(sessionIds.map((id) => {
      const session = findSession(id);
      return [id, { saved: session ? locals.filter((r) => r.studentId === localStudentId(session)).length : null, waiting: 0 }];
    }));
  }
  const counts = backend ? await backend.counts(sessionIds) : new Map();
  return new Map(sessionIds.map((id) => [id, {
    saved: counts.get(id) ?? null,
    waiting: locals.filter((r) => r.pending && String(r.studentId).startsWith(`${id}_`)).length,
  }]));
}

export async function saveRecording(rec) {
  const pending = isFirebase && !isSampleRec(rec);
  const full = { transcript: null, ...rec, size: rec.size ?? rec.blob?.size ?? 0, ...(pending ? { pending: true } : {}) };
  await local.put(full);
  // 서버 모드: 바로 올리고, 올리면 기기 사본을 지운다
  if (pending && backend && await backend.upload(full)) {
    await localDelete(full.id);
    return { ...full, pending: false };
  }
  return full;
}

export async function deleteRecording(id) {
  await localDelete(id);
  if (isFirebase) await backend?.remove(id);
}

export async function deleteAllRecordings() {
  await local.clear();
  if (isFirebase) await backend?.removeAll();
}

/** 내려받을 파일 이름 (예: 면담녹음_예시학생01_20261128-1320.webm) */
export function recordingFileName(rec) {
  const d = new Date(rec.createdAt);
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const who = String(rec.pseudonym ?? rec.studentId).replace(/[\\/:*?"<>|()\s]+/g, '');
  const ext = String(rec.mimeType ?? '').includes('mp4') ? 'm4a' : String(rec.mimeType ?? '').includes('ogg') ? 'ogg' : 'webm';
  return `면담녹음_${who}_${stamp}.${ext}`;
}

/** 보관 기한 상태: { state: 'none'|'ok'|'soon'|'over', days } (soon = 14일 이내) */
export function retentionState(until, today = new Date()) {
  if (!until) return { state: 'none', days: null };
  const end = new Date(`${until}T23:59:59`);
  const days = Math.ceil((end - today) / 86400000);
  if (Number.isNaN(days)) return { state: 'none', days: null };
  return { state: days < 0 ? 'over' : days <= 14 ? 'soon' : 'ok', days };
}

export const formatDuration = (ms) => {
  const s = Math.round((ms ?? 0) / 1000);
  return `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`;
};

export const formatSize = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round((bytes ?? 0) / 1024))}KB`);
