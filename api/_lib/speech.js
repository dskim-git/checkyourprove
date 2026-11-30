// 면담 녹음을 글로 바꾸기: Azure AI Speech Fast Transcription (서비스는 2026-11-27 사용자 결정, 수기 연구에 연결은 2026-12-01)
// 비밀 값: AZURE_SPEECH_KEY (Vercel 환경 변수, 로컬은 .env.local). 리전은 한국(koreacentral)으로 고정해 음성을 다른 나라 리전으로 보내지 않는다.
// 녹음 주소를 넘기지 않고 파일만 직접 보낸다(내려받기 링크를 만들지 않음). 연구 번호와 파일 이름도 보내지 않는다.

import { HttpError } from './server.js';

const URL_TRANSCRIBE = 'https://koreacentral.api.cognitive.microsoft.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15';
export const SPEECH_SERVICE = 'azure-fast-transcription koreacentral 2025-10-15';
const TIMEOUT_MS = 270000; // Vercel 함수의 최대 시간(300초)보다 짧게

const speechKey = () => String(process.env.AZURE_SPEECH_KEY ?? '').trim();
export const hasSpeechKey = () => Boolean(speechKey());

/** 화면에 보여 줄 까닭. Azure가 보낸 글은 그대로 보여 주지 않는다 */
function failure(status, data) {
  const error = data?.error ?? data ?? {};
  const codes = [error.code, error.innerError?.code, error.innererror?.code].filter(Boolean).map(String);
  console.warn('[speech] Azure', status, codes.join('/'));
  if (codes.includes('AudioLengthLimitExceeded') || status === 413) return new HttpError(422, '녹음이 너무 길거나 커서 글로 바꿀 수 없어요.');
  if (codes.includes('EmptyAudioFile')) return new HttpError(422, '녹음에 소리가 없어요. 녹음을 들어 보고 확인해 주세요.');
  if (codes.includes('InvalidAudioFormat') || status === 415) return new HttpError(422, 'Azure가 이 녹음의 파일 형식을 읽지 못했어요. 크롬이나 엣지로 녹음해 주세요.');
  if (status === 401 || status === 403) return new HttpError(503, 'Azure 키를 쓸 수 없어요. 키가 맞는지, Speech 리소스의 지역이 Korea Central인지 확인해 주세요.');
  if (status === 429) return new HttpError(503, 'Azure의 사용 한도를 넘었어요. 잠시 뒤에 다시 하거나 Azure의 요금제를 확인해 주세요.');
  if (status >= 500) return new HttpError(502, 'Azure에 문제가 생겼어요. 잠시 뒤에 다시 눌러 주세요.');
  return new HttpError(422, `Azure가 이 녹음을 글로 바꾸지 못했어요(${codes.at(-1) ?? status}).`);
}

/** 녹음 파일 → [{ speaker(1부터, 말한 순서), at, end(밀리초), text }] */
export async function transcribe(audio, mimeType) {
  const form = new FormData();
  form.append('audio', new Blob([audio], { type: mimeType.split(';')[0] }), 'audio');
  form.append('definition', JSON.stringify({ locales: ['ko-KR'], diarization: { enabled: true, maxSpeakers: 2 }, profanityFilterMode: 'None' }));
  let res;
  let data;
  try {
    res = await fetch(URL_TRANSCRIBE, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': speechKey() },
      body: form,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    data = await res.json().catch((error) => {
      if (error instanceof SyntaxError) return null;
      throw error;
    });
  } catch (error) {
    console.warn('[speech]', error?.name, error?.cause?.code ?? '');
    throw error?.name === 'TimeoutError'
      ? new HttpError(504, '시간이 너무 오래 걸려 멈췄어요. 잠시 뒤에 다시 눌러 주세요.')
      : new HttpError(502, 'Azure에 연결하지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
  }
  if (!res.ok) throw failure(res.status, data);
  if (!Array.isArray(data?.phrases)) throw new HttpError(502, 'Azure의 답을 읽지 못했어요. 잠시 뒤에 다시 눌러 주세요.');
  const order = []; // Azure의 화자 번호는 순서가 정해져 있지 않다
  const ms = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const segments = data.phrases
    .map((p) => ({ raw: p.speaker ?? 0, at: ms(p.offsetMilliseconds), end: ms(p.offsetMilliseconds) + ms(p.durationMilliseconds), text: String(p.text ?? '').trim() }))
    .filter((p) => p.text)
    .sort((a, b) => a.at - b.at)
    .map(({ raw, ...p }) => {
      if (!order.includes(raw)) order.push(raw);
      return { speaker: order.indexOf(raw) + 1, ...p };
    });
  if (!segments.length) throw new HttpError(422, '녹음에서 말소리를 찾지 못했어요. 녹음을 들어 보고 확인해 주세요.');
  return segments;
}
