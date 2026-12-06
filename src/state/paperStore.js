// 수기 연구 저장소 (관리자만). 서버 모드에서만 쓰고, firebase/paperSync.js가 통로를 잇는다.
//   items   판독 초안 { id, code, class, stage, prop, draft, uncertain, memo }: 바꾸지 않음
//   reviews 고친 값과 채점 { values, confirmedAt, reading, scores, completeness, actualMethod, note, gradedAt, ai, aiSeen, scoresBeforeAi }
//   chats   MIZOU 대화(이름을 지움) { id, code, class, messages: [{ role, text, props }], breaks, unsure }: 바꾸지 않음
//   ratings 블라인드 채점 { item, rater, scores, completeness, actualMethod, note, gradedAt }. id = P01-w1-1_r2
//   chatReviews 대화 확인 { props: { 번호: [명제] }, tags: { 번호: [태그] }, whole: { 명제: [태그] }, copy: { 명제: 비교 }, note, ai, doneAt }
//   design  설계 근거 { title, kind, finding, evidence, reflected, check, draft, removed }
//   interviews 면담 { selection: { types, reasons, note, at } | null, status, scheduledAt, interviewer, consent, questions, memo, history … }. id = P01
//   recordings 녹음 정보 { code, createdAt, durationMs, mimeType, size, parts, transcript }: 서버 함수만 쓴다(파일은 state/paperRecordings.js, 글은 state/paperTranscripts.js)
//   open    서술 답 묶음 { groups: [{ id, label, desc }], assign: { 항목 id: 묶음 id }, keys: { 항목 id: 글 확인값 }, ai, editedAt }. id = 1-note (services/paperOpen.js)
//   surveys 학생별 사전·사후 설문 { code, class, pre: [20개] | null, post, resubmitted }: 바꾸지 않음
//   stats   설문 통계처럼 미리 계산한 값(학생별 응답은 넣지 않음)
//   roster  학번·이름 대응표 { code, sid, name }(2026-12-06 사용자 결정, 면담 화면에서 학생을 알아보는 데만 씀): 바꾸지 않음. 받지 못해도 다른 자료는 그대로 쓴다
// 수기 화면을 열 때만 받는다. 고친 값은 잠시 모았다가 바뀐 칸만 쓴다.

import { DEFAULT_RUBRIC } from '../data/rubric.js';
import { BLIND_RATERS, PAPER_OPEN_ID, paperFields } from '../data/paperStudy.js';

let backend = null;
let session = 0; // 로그인한 계정이나 통로가 바뀔 때마다 커진다
let loading = null;
let items = new Map();
const emptyTables = () => ({ reviews: new Map(), ratings: new Map(), chatReviews: new Map(), design: new Map(), interviews: new Map(), recordings: new Map(), open: new Map() });
let tables = emptyTables();
let chats = new Map();
let surveys = new Map();
let roster = new Map();
let stats = {};
let saveState = 'idle'; // idle | saving | saved | error
let timer = null;
let pending = 0; // 서버에 보냈고 아직 답을 받지 못한 문서 수
const dirty = new Map(); // '표/id' → 아직 쓰지 않은 칸 이름
const split = (key) => [key.slice(0, key.indexOf('/')), key.slice(key.indexOf('/') + 1)];
const images = new Map();
const listeners = new Set();

const emit = () => listeners.forEach((f) => f());
/** 값이나 저장 상태가 바뀌면 부른다. 돌려준 함수를 부르면 그만둔다 */
export function onPaperChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** { load() → { items, stats, chats, surveys, roster }, recordingApi(동작, 값) → Promise, save(표, id, fields) → Promise, image(id) → Promise<{ main, mark }>, blindImage(id) → Promise<주소> } */
export function setPaperBackend(next) {
  clearTimeout(timer);
  session += 1;
  backend = next;
  loading = null;
  items = new Map();
  tables = emptyTables();
  chats = new Map();
  surveys = new Map();
  roster = new Map();
  stats = {};
  saveState = 'idle';
  dirty.clear();
  pending = 0;
  images.clear();
}
export const paperSession = () => session;
/** 다른 저장소(면담 글)의 상태가 바뀌었을 때 화면에 알린다 */
export const notifyPaper = () => emit();
export const hasPaperBackend = () => Boolean(backend);
export const paperReady = () => items.size > 0;

/** 처음 한 번 받는다. 실패하면 다시 부를 수 있다 */
export function loadPaper() {
  if (!backend) return Promise.reject(new Error('서버에 연결된 앱에 관리자로 로그인해야 볼 수 있어요.'));
  const mine = backend;
  loading ??= mine.load().then((data) => {
    if (backend !== mine) return;
    items = new Map(data.items.map((i) => [i.id, i]));
    stats = data.stats ?? {};
    chats = new Map((data.chats ?? []).map((c) => [c.id, c]));
    surveys = new Map((data.surveys ?? []).map((x) => [x.id, x]));
    roster = new Map((data.roster ?? []).map((x) => [x.id, { sid: String(x.sid ?? ''), name: String(x.name ?? '') }]));
    emit();
  }).catch((error) => {
    if (backend === mine) loading = null;
    throw error;
  });
  return loading;
}

/** 서버의 기록(표 하나 전체). 아직 쓰지 않은 칸은 이 기기의 값을 지킨다(쓴 칸은 Firestore가 받은 값에 넣어 준다) */
export function applyRemotePaper(table, list) {
  const next = new Map(list.map((r) => [r.id, r]));
  dirty.forEach((keys, key) => {
    const [name, id] = split(key);
    const mine = tables[name].get(id);
    if (name !== table || !mine) return;
    const merged = { ...(next.get(id) ?? { id }) };
    keys.forEach((k) => { merged[k] = mine[k]; });
    next.set(id, merged);
  });
  tables[table] = next;
  emit();
}

/** 서버 함수가 방금 쓴 문서 하나(구독으로 오기 전에 화면에 먼저 보여 준다) */
export function applyPaperRow(table, row) {
  tables[table].set(row.id, row);
  emit();
}

export const paperItems = () => [...items.values()].sort((a, b) => a.id.localeCompare(b.id));
export const paperItem = (id) => items.get(id) ?? null;
export const paperStats = (name) => stats[name] ?? null;
export const paperReview = (id) => tables.reviews.get(id) ?? {};
export const ratingId = (id, rater) => `${id}_${rater}`;
export const paperRating = (id, rater) => tables.ratings.get(ratingId(id, rater)) ?? {};
export const paperChats = () => [...chats.values()].sort((a, b) => a.id.localeCompare(b.id));
export const paperChat = (code) => chats.get(code) ?? null;
export const chatReview = (code) => tables.chatReviews.get(code) ?? {};
/** 이 말이 다룬 명제들: 고친 값이 있으면 그것 */
export const chatProps = (code, i) => chatReview(code).props?.[i] ?? chats.get(code)?.messages[i]?.props ?? [];
export const paperSurvey = (code) => surveys.get(code) ?? null;
export const paperSurveys = () => [...surveys.values()];
/** 연구 번호의 학번·이름(서버의 대응표). 없으면 null */
export const paperRosterEntry = (code) => roster.get(code) ?? null;
export const paperRosterSize = () => roster.size;
export const paperCodes = () => [...new Set([...items.values()].map((i) => i.code))].sort();
export const paperInterview = (code) => tables.interviews.get(code) ?? null;
export const recordingRow = (id) => tables.recordings.get(id) ?? null;
export const recordingRows = () => [...tables.recordings.values()];
export const designNote = (id) => tables.design.get(id) ?? null;
export const designNotes = () => [...tables.design.values()].filter((d) => !d.removed)
  .sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')) || a.id.localeCompare(b.id));

/** 지금 쓰는 값: 고친 값이 있으면 그것, 없으면 판독 초안 */
export function paperValue(id, key) {
  const { values } = paperReview(id);
  return values && key in values ? values[key] : items.get(id)?.draft?.[key];
}
export const isEdited = (id, key) => key in (paperReview(id).values ?? {});
const asText = (v) => JSON.stringify(Array.isArray(v) ? [...v].sort() : v ?? null);

/** 칸 하나를 고친다. 초안과 같아지면 고친 값을 지운다 */
export function setPaperValue(id, key, value) {
  const values = { ...(paperReview(id).values ?? {}) };
  if (asText(value) === asText(items.get(id)?.draft?.[key])) delete values[key];
  else values[key] = value;
  savePaperReview(id, { values });
}

export const missingScores = (r, withReading = true) => [
  ...(r?.reading || !withReading ? [] : ['reading']),
  ...DEFAULT_RUBRIC.filter((c) => r?.scores?.[c.id] == null).map((c) => `c-${c.id}`),
  ...(r?.completeness ? [] : ['completeness']),
  ...(r?.actualMethod ? [] : ['actualMethod']),
];
export const isGraded = (id) => Boolean(paperReview(id).gradedAt) && !missingScores(paperReview(id)).length;
export const isRated = (id, rater) => (rater === 'r1' ? isGraded(id) : Boolean(paperRating(id, rater).gradedAt) && !missingScores(paperRating(id, rater), false).length);
/** 채점을 끝낸 기준별 점수. source: 'r1' | 'r2' | 'r3' | 'avg'(채점자 1과 2가 모두 채점한 것의 평균). 없으면 null */
export function scoresFrom(id, source) {
  if (source === 'avg') {
    const [a, b] = ['r1', 'r2'].map((r) => scoresFrom(id, r));
    return a && b ? Object.fromEntries(DEFAULT_RUBRIC.map((c) => [c.id, (a[c.id] + b[c.id]) / 2])) : null;
  }
  if (!isRated(id, source)) return null;
  return source === 'r1' ? paperReview(id).scores : paperRating(id, source).scores;
}
export const isConfirmed = (id) => Boolean(paperReview(id).confirmedAt);
export const totalScore = (r) => DEFAULT_RUBRIC.reduce((s, c) => s + Number(r?.scores?.[c.id] ?? 0), 0);

/** 판독할 때 확실하지 않다고 표시했고 아직 확인하지 않은 칸 */
export function openUncertain(id) {
  const item = items.get(id);
  if (!item || isConfirmed(id)) return [];
  const keys = paperFields(item.stage).map((f) => f.key);
  return (item.uncertain ?? []).filter((k) => keys.includes(k));
}

export const savePaperReview = (id, patch) => (items.has(id) ? savePaper('reviews', id, patch) : undefined);
export const savePaperRating = (id, rater, patch) => (items.has(id) && BLIND_RATERS.some((r) => r.id === rater)
  ? savePaper('ratings', ratingId(id, rater), { item: id, rater, ...patch }) : undefined);
export const saveChatReview = (code, patch) => (chats.has(code) ? savePaper('chatReviews', code, patch) : undefined);
export const savePaperInterview = (code, patch) => (paperCodes().includes(code) ? savePaper('interviews', code, patch) : undefined);
export const paperRecordingApi = (action, payload) => (backend ? backend.recordingApi(action, payload) : Promise.reject(new Error('서버에 연결되지 않았어요.')));
export const saveDesignNote = (id, patch) => savePaper('design', id, patch);
export const openCoding = (qid) => tables.open.get(qid) ?? null;
export const saveOpenCoding = (qid, patch) => (PAPER_OPEN_ID.test(qid) ? savePaper('open', qid, patch) : undefined);

function savePaper(table, id, patch) {
  const key = `${table}/${id}`;
  tables[table].set(id, { ...(tables[table].get(id) ?? { id }), ...patch });
  dirty.set(key, new Set([...(dirty.get(key) ?? []), ...Object.keys(patch)]));
  saveState = 'saving';
  clearTimeout(timer);
  timer = setTimeout(flushPaper, 700);
  emit();
}

export const paperSaveState = () => saveState;
export const hasUnsavedPaper = () => dirty.size > 0 || pending > 0;

/**
 * 모아 둔 것을 바로 쓴다. 기다리지 않고 Firestore의 쓰기 대기열에 넣으므로 인터넷이 끊겨도 이 기기에 남았다가 연결되면 보내진다.
 * 서버가 거절한 칸만 되살려 다음에 다시 쓴다.
 */
export function flushPaper() {
  clearTimeout(timer);
  const mine = backend;
  if (!mine || !dirty.size) return Promise.resolve();
  const valueOf = (key, k) => tables[split(key)[0]].get(split(key)[1])?.[k] ?? null;
  const batch = [...dirty].map(([key, keys]) => [key, Object.fromEntries([...keys].map((k) => [k, valueOf(key, k)]))]);
  dirty.clear();
  pending += batch.length;
  return Promise.all(batch.map(([key, fields]) => mine.save(...split(key), fields).then(() => true, (error) => {
    console.warn('[수기 연구] 저장하지 못함', error?.code ?? error);
    if (backend !== mine) return false;
    const [table, id] = split(key);
    const newer = dirty.get(key) ?? new Set();
    const lost = Object.fromEntries(Object.entries(fields).filter(([k]) => !newer.has(k)));
    tables[table].set(id, { ...(tables[table].get(id) ?? { id }), ...lost });
    dirty.set(key, new Set([...newer, ...Object.keys(fields)]));
    return false;
  }).then((ok) => {
    if (backend !== mine) return;
    pending -= 1;
    if (!ok) saveState = 'error';
    else if (!pending && !dirty.size) saveState = 'saved';
    emit();
  })));
}

/** 손글씨 이미지. 서버 함수가 관리자에게만 준다. 이 탭의 메모리에만 최근 12개를 둔다 */
export function paperImage(id, kind = 'image') {
  if (!backend) return Promise.reject(new Error('서버에 연결되지 않았어요.'));
  const key = `${kind}/${id}`;
  let p = images.get(key);
  if (!p) {
    p = kind === 'blind' ? backend.blindImage(id) : backend.image(id);
    p.catch(() => { if (images.get(key) === p) images.delete(key); });
  }
  images.delete(key);
  images.set(key, p);
  if (images.size > 12) images.delete(images.keys().next().value);
  return p;
}
