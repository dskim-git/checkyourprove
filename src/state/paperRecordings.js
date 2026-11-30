// 수기 연구의 면담 녹음(관리자만). 녹음 = { id, code, createdAt, durationMs, mimeType, size, parts }, 이 기기에만 있으면 { blob, pending: true }
// - 먼저 이 기기에 저장한 뒤 서버 함수(api/paper.js)로 나눠 올리고, 다 올라가면 기기의 사본을 지운다. 실패하면 남겨 두고 다시 올린다.
// - 파일은 내려받기 링크가 없다. 들을 때 서버 함수로 나눠 받아 이 탭의 메모리에서만 합친다.
// 앱 수업의 녹음(state/recordingStore.js)과 저장하는 곳을 나눈다(교사 화면에 나오지 않게).

import { RECORDING_PART } from '../data/paperStudy.js';
import { storageKey } from './appMode.js';
import { createBlobStore } from './blobStore.js';
import { applyPaperRow, paperRecordingApi, recordingRows } from './paperStore.js';
import { dropTranscriptDraft, saveTranscript } from './paperTranscripts.js';

const local = createBlobStore(storageKey('checkyourprove.prototype.paperRecordings'));
const uploading = new Map(); // 녹음 id → 올리는 중인 Promise
export const paperRecordingsInMemory = () => local.inMemory();
export const paperUploading = () => uploading.size > 0;

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** 녹음 목록(새것부터): 서버의 녹음 + 아직 올리지 못한 이 기기의 녹음 */
export async function listPaperRecordings(code = null) {
  const mine = await local.all();
  const rows = recordingRows();
  const known = new Set(rows.map((r) => r.id));
  return [...rows.filter((r) => !r.deleted), ...mine.filter((r) => !known.has(r.id)).map((r) => ({ ...r, pending: true }))]
    .filter((r) => !code || r.code === code)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function send(rec) {
  const { id, code, blob } = rec;
  for (let n = 0; n * RECORDING_PART < blob.size; n += 1) {
    const data = await toBase64(blob.slice(n * RECORDING_PART, (n + 1) * RECORDING_PART));
    if ((await paperRecordingApi('rec-part', { id, code, n, data })).done) break; // 다른 탭이 이미 올렸거나 지운 녹음
  }
  const { recording } = await paperRecordingApi('rec-finish', {
    id, code, createdAt: rec.createdAt, durationMs: rec.durationMs, mimeType: rec.mimeType, size: blob.size,
  });
  await local.remove(id);
  applyPaperRow('recordings', recording);
}

/** 올린다. 성공하면 true. 같은 녹음을 두 번 겹쳐 올리지 않는다 */
function upload(rec) {
  if (!uploading.has(rec.id)) {
    uploading.set(rec.id, send(rec).then(() => true, (error) => {
      console.warn('[수기 연구] 녹음을 올리지 못함', error?.message ?? error);
      return false;
    }).finally(() => uploading.delete(rec.id)));
  }
  return uploading.get(rec.id);
}

/** 이 기기에 저장한 뒤 올린다. 올렸으면 true, 이 기기에만 있으면 false */
export async function savePaperRecording(rec) {
  await local.put(rec);
  return upload(rec);
}

/** 올리지 못한 녹음을 다시 올린다. 모두 올렸으면 true */
export async function retryPaperUploads() {
  let ok = true;
  for (const rec of await local.all()) ok = (await upload(rec)) && ok;
  return ok;
}

/** 녹음 파일 하나를 받는다. onPart(받은 조각 수, 모두) */
export async function openPaperRecording(rec, onPart = () => {}) {
  if (rec.blob) return rec.blob;
  const parts = [];
  for (let n = 0; n < rec.parts; n += 1) {
    const { data } = await paperRecordingApi('rec-read', { id: rec.id, n });
    parts.push(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    onPart(n + 1, rec.parts);
  }
  const blob = new Blob(parts, { type: rec.mimeType });
  if (blob.size !== rec.size) throw new Error('녹음을 다 받지 못했어요. 다시 눌러 주세요.');
  return blob;
}

/** 지운다. 올리는 중이면 끝날 때까지 기다린다. 서버에서 지운 것을 확인한 뒤에 이 기기의 사본을 지운다. keepText: 면담 글은 남긴다 */
export async function deletePaperRecording(rec, keepText = false) {
  await uploading.get(rec.id);
  if (keepText && !await saveTranscript(rec.id)) throw new Error('고친 글을 아직 저장하지 못해 녹음을 지우지 않았어요. 글 화면에서 먼저 저장해 주세요.');
  const { recording } = await paperRecordingApi('rec-delete', { id: rec.id, code: rec.code, keepText });
  if (!keepText) dropTranscriptDraft(rec.id);
  await local.remove(rec.id);
  applyPaperRow('recordings', recording);
}
