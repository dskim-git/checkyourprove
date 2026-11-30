// 수기 연구 서버 함수 (관리자만): 손글씨 이미지를 Storage에서 꺼내 준다.
//   POST { action: 'image', id } → { main, mark } (JPEG를 base64 글로)
//   POST { action: 'blind', id } → { blind } (증명 칸만 자른 그림. 차시를 알 수 있는 인쇄 글자가 없음)
// Storage의 paper/…는 보안 규칙으로 브라우저가 직접 읽지 못하고, 주소만 알면 열리는 내려받기 링크도 만들지 않는다.
// 이미지에는 이름·반·번호 칸이 없고, 파일 이름에도 연구 번호만 쓴다.

import { bucket, handler, HttpError } from './_lib/server.js';
import { PAPER_ID } from '../src/data/paperStudy.js';

export default handler(async ({ body, token }) => {
  if (token.role !== 'admin') throw new HttpError(403, '관리자만 볼 수 있어요.');
  if (body.action !== 'image' && body.action !== 'blind') throw new HttpError(400, '알 수 없는 요청이에요.');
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
});
