// 수기 연구 서버 함수 (관리자만): 손글씨 이미지와 면담 녹음을 Storage에서 주고받는다.
//   POST { action: 'image', id } → { main, mark } (JPEG를 base64 글로)
//   POST { action: 'blind', id } → { blind } (증명 칸만 자른 그림. 차시를 알 수 있는 인쇄 글자가 없음)
//   POST { action: 'rec-part', id, code, n, data }  녹음 조각 하나(3MB 이하, base64)를 저장 → { done }: 이미 다 올렸거나 지운 녹음이면 true
//   POST { action: 'rec-finish', id, code, createdAt, durationMs, mimeType, size }  조각이 모두 맞으면 녹음 정보를 쓴다 → { recording }
//   POST { action: 'rec-read', id, n } → { data }
//   POST { action: 'rec-delete', id, code }  파일을 지우고 지운 표시만 남긴다(다른 기기에 남은 사본이 다시 올라오지 않게) → { recording }
// Storage의 paper/…와 paper-recordings/…는 보안 규칙으로 브라우저가 직접 읽지 못하고, 주소만 알면 열리는 내려받기 링크도 만들지 않는다.
// 이미지에는 이름·반·번호 칸이 없고, 파일 이름에도 연구 번호만 쓴다.

import { bucket, db, handler, HttpError } from './_lib/server.js';
import { PAPER_CODE, PAPER_ID, RECORDING_ID, RECORDING_PART, RECORDING_PARTS_MAX } from '../src/data/paperStudy.js';

async function image(body) {
  const id = String(body.id ?? '');
  if (!PAPER_ID.test(id)) throw new HttpError(400, '항목 번호가 맞지 않아요.');
  const files = await bucket();
  try {
    if (body.action === 'blind') {
      const [blind] = await files.file(`paper/${id}-blind.jpg`).download();
      return { blind: blind.toString('base64') };
    }
    const [[main], [mark]] = await Promise.all([`${id}.jpg`, `${id}-mark.jpg`].map((name) => files.file(`paper/${name}`).download()));
    return { main: main.toString('base64'), mark: mark.toString('base64') };
  } catch (error) {
    if (Number(error?.code) === 404) throw new HttpError(404, '이 항목의 이미지가 없어요.');
    throw error;
  }
}

// ── 면담 녹음 ──
const folder = (code, id) => `paper-recordings/${code}/${id}/`;
const partPath = (code, id, n) => folder(code, id) + String(n).padStart(3, '0');
const partNumber = (n, count) => {
  if (!Number.isInteger(n) || n < 0 || n >= count) throw new HttpError(400, '녹음 조각 번호가 맞지 않아요.');
  return n;
};

async function recording(body, uid) {
  const id = String(body.id ?? '');
  if (!RECORDING_ID.test(id)) throw new HttpError(400, '녹음 번호가 맞지 않아요.');
  const doc = db().doc(`paperRecordings/${id}`);
  const saved = (await doc.get()).data();
  const files = await bucket();

  if (body.action === 'rec-read') {
    if (!saved || saved.deleting || saved.deleted) throw new HttpError(404, '이 녹음이 없어요.');
    const [data] = await files.file(partPath(saved.code, id, partNumber(body.n, saved.parts))).download();
    return { data: data.toString('base64') };
  }

  const code = String(body.code ?? '');
  if (!PAPER_CODE.test(code)) throw new HttpError(400, '연구 번호가 맞지 않아요.');
  if (saved && saved.code !== code) throw new HttpError(409, '다른 학생의 녹음이에요.');

  if (body.action === 'rec-delete') {
    if (!saved?.deleted) await doc.set({ id, code, deleting: true }, { merge: true });
    await files.deleteFiles({ prefix: folder(code, id) });
    const left = { id, code, deleted: true, deletedAt: saved?.deletedAt ?? new Date().toISOString(), by: uid };
    await doc.set(left);
    return { recording: left };
  }

  if (body.action === 'rec-part') {
    if (saved) return { done: true };
    const n = partNumber(body.n, RECORDING_PARTS_MAX);
    const data = Buffer.from(String(body.data ?? ''), 'base64');
    if (!data.length || data.length > RECORDING_PART) throw new HttpError(400, '녹음 조각의 크기가 맞지 않아요.');
    await files.file(partPath(code, id, n)).save(data, { resumable: false, metadata: { contentType: 'application/octet-stream', cacheControl: 'private, no-store' } });
    return { done: false };
  }

  // rec-finish
  if (saved) return { recording: saved };
  const { size, durationMs, mimeType, createdAt } = body;
  const parts = Math.ceil(size / RECORDING_PART);
  if (!Number.isInteger(size) || size <= 0 || parts > RECORDING_PARTS_MAX || !Number.isFinite(durationMs) || durationMs < 0
    || !/^audio\/[\w.+-]+(;\s*codecs=[\w.,"-]+)?$/.test(String(mimeType)) || Number.isNaN(Date.parse(createdAt))) {
    throw new HttpError(400, '녹음 정보가 맞지 않아요.');
  }
  const [list] = await files.getFiles({ prefix: folder(code, id) });
  const sizes = new Map(list.map((f) => [f.name, Number(f.metadata.size)]));
  const whole = sizes.size === parts
    && Array.from({ length: parts }, (_, n) => sizes.get(partPath(code, id, n)) === Math.min(RECORDING_PART, size - n * RECORDING_PART)).every(Boolean);
  if (!whole) throw new HttpError(409, '녹음이 다 올라가지 않았어요. 다시 올려 주세요.');
  const row = {
    id, code, createdAt: new Date(createdAt).toISOString(), durationMs: Math.round(durationMs), mimeType, size, parts,
    transcript: null, by: uid, uploadedAt: new Date().toISOString(),
  };
  try {
    await doc.create(row);
    return { recording: row };
  } catch (error) {
    if (error?.code !== 6) throw error; // 6(이미 있음): 그사이 다른 탭이 먼저 썼거나 지웠음
    return { recording: (await doc.get()).data() };
  }
}

export default handler(async ({ body, token }) => {
  if (token.role !== 'admin') throw new HttpError(403, '관리자만 볼 수 있어요.');
  if (['image', 'blind'].includes(body.action)) return image(body);
  if (['rec-part', 'rec-finish', 'rec-read', 'rec-delete'].includes(body.action)) return recording(body, token.uid);
  throw new HttpError(400, '알 수 없는 요청이에요.');
});
