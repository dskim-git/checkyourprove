// 수기 연구의 면담 글(녹음을 글로 바꾼 것): 모양 확인, 고치기, 내려받기. 서버 함수(api/paper.js)도 모양 확인을 함께 쓴다.
// 면담 글 = { segments: [{ speaker, at, end, text }], roles: { 화자 번호: 역할 }, rev, service, createdAt, updatedAt, doneAt, by }
// at·end는 녹음의 처음부터 잰 밀리초, speaker는 1부터 쓰는 화자 번호, rev는 저장할 때마다 1씩 커지는 번호다.

export const SPEAKER_ROLES = [
  { id: 'teacher', label: '선생님' },
  { id: 'student', label: '학생' },
  { id: 'other', label: '그 밖의 사람' },
];
export const SPEAKERS = [1, 2, 3];
export const SEGMENTS_MAX = 5000;
const BYTES_MAX = 700000; // Firestore 문서 한도(1MiB)보다 작게

/** 저장할 수 있는 모양이면 필요한 값만 골라 돌려주고, 아니면 null */
export function cleanTranscript({ segments, roles } = {}) {
  if (!Array.isArray(segments) || segments.length > SEGMENTS_MAX || !roles || typeof roles !== 'object') return null;
  const ok = segments.every((s) => s && SPEAKERS.includes(s.speaker) && typeof s.text === 'string'
    && Number.isInteger(s.at) && Number.isInteger(s.end) && s.at >= 0 && s.end >= s.at);
  const known = Object.entries(roles).filter(([, role]) => role);
  if (!ok || !known.every(([n, role]) => SPEAKERS.includes(Number(n)) && SPEAKER_ROLES.some((r) => r.id === role))) return null;
  const out = { segments: segments.map(({ speaker, at, end, text }) => ({ speaker, at, end, text })), roles: Object.fromEntries(known) };
  return new TextEncoder().encode(JSON.stringify(out)).length <= BYTES_MAX ? out : null;
}

export const roleLabel = (roles, speaker) => SPEAKER_ROLES.find((r) => r.id === roles?.[speaker])?.label ?? '';
export const speakerLabel = (roles, speaker) => roleLabel(roles, speaker) || `화자 ${speaker}`;

/** 12:05, 한 시간이 넘으면 1:02:05 */
export function clock(ms) {
  const s = Math.floor(ms / 1000);
  const two = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

/** i번째 말을 글자 위치 at에서 둘로 나눈다. 두 번째 말의 시작 시각은 글자 수로 어림한다. 나눌 수 없으면 null */
export function splitSegment(segments, i, at) {
  const s = segments[i];
  const [a, b] = [s.text.slice(0, at).trim(), s.text.slice(at).trim()];
  if (!a || !b) return null;
  const middle = Math.round(s.at + (s.end - s.at) * (at / s.text.length));
  return [...segments.slice(0, i), { ...s, end: middle, text: a }, { ...s, at: middle, text: b }, ...segments.slice(i + 1)];
}

/** i번째 말을 바로 위의 말에 합친다(화자는 위의 말을 따른다) */
export function mergeSegment(segments, i) {
  const [a, b] = [segments[i - 1], segments[i]];
  return [...segments.slice(0, i - 1), { ...a, end: Math.max(a.end, b.end), text: `${a.text.trim()} ${b.text.trim()}`.trim() }, ...segments.slice(i + 1)];
}

/** 모든 말에서 글자를 바꾼다(이름 가리기). { segments, count } */
export function replaceText(segments, find, to) {
  if (!find) return { segments, count: 0 };
  let count = 0;
  const next = segments.map((s) => {
    const parts = s.text.split(find);
    count += parts.length - 1;
    return parts.length > 1 ? { ...s, text: parts.join(to) } : s;
  });
  return { segments: next, count };
}

/** 글 파일(.txt)의 내용 */
export const transcriptText = (head, { segments, roles }) => `\uFEFF${[head, '', ...segments.map((s) => `[${clock(s.at)}] ${speakerLabel(roles, s.speaker)}: ${s.text}`)].join('\r\n')}\r\n`;
