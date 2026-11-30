// 수기 연구 저장소 (관리자만). 서버 모드에서만 쓰고, firebase/paperSync.js가 통로를 잇는다.
//   items   판독 초안 { id, code, class, stage, prop, draft, uncertain, memo }: 바꾸지 않음
//   reviews 고친 값과 채점 { values, confirmedAt, reading, scores, completeness, actualMethod, note, gradedAt, ai, aiSeen, scoresBeforeAi }
//   stats   설문 통계처럼 미리 계산한 값(학생별 응답은 넣지 않음)
// 수기 화면을 열 때만 받는다. 고친 값은 잠시 모았다가 바뀐 칸만 쓴다.

import { DEFAULT_RUBRIC } from '../data/rubric.js';
import { paperFields } from '../data/paperStudy.js';

let backend = null;
let loading = null;
let items = new Map();
let reviews = new Map();
let stats = {};
let saveState = 'idle'; // idle | saving | saved | error
let timer = null;
let pending = 0; // 서버에 보냈고 아직 답을 받지 못한 문서 수
const dirty = new Map(); // id → 아직 쓰지 않은 칸 이름
const images = new Map();
const listeners = new Set();

const emit = () => listeners.forEach((f) => f());
/** 값이나 저장 상태가 바뀌면 부른다. 돌려준 함수를 부르면 그만둔다 */
export function onPaperChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** { load() → { items, stats }, save(id, fields) → Promise, image(id) → Promise<{ main, mark }> } */
export function setPaperBackend(next) {
  clearTimeout(timer);
  backend = next;
  loading = null;
  items = new Map();
  reviews = new Map();
  stats = {};
  saveState = 'idle';
  dirty.clear();
  pending = 0;
  images.clear();
}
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
    emit();
  }).catch((error) => {
    if (backend === mine) loading = null;
    throw error;
  });
  return loading;
}

/** 서버의 채점 기록. 아직 쓰지 않은 칸은 이 기기의 값을 지킨다(쓴 칸은 Firestore가 받은 값에 넣어 준다) */
export function applyRemotePaperReviews(list) {
  const next = new Map(list.map((r) => [r.id, r]));
  dirty.forEach((keys, id) => {
    const mine = reviews.get(id);
    if (!mine) return;
    const merged = { ...(next.get(id) ?? { id }) };
    keys.forEach((k) => { merged[k] = mine[k]; });
    next.set(id, merged);
  });
  reviews = next;
  emit();
}

export const paperItems = () => [...items.values()].sort((a, b) => a.id.localeCompare(b.id));
export const paperItem = (id) => items.get(id) ?? null;
export const paperStats = (name) => stats[name] ?? null;
export const paperReview = (id) => reviews.get(id) ?? {};

/** 지금 쓰는 값: 고친 값이 있으면 그것, 없으면 판독 초안 */
export function paperValue(id, key) {
  const values = reviews.get(id)?.values;
  return values && key in values ? values[key] : items.get(id)?.draft?.[key];
}
export const isEdited = (id, key) => key in (reviews.get(id)?.values ?? {});
const asText = (v) => JSON.stringify(Array.isArray(v) ? [...v].sort() : v ?? null);

/** 칸 하나를 고친다. 초안과 같아지면 고친 값을 지운다 */
export function setPaperValue(id, key, value) {
  const values = { ...(reviews.get(id)?.values ?? {}) };
  if (asText(value) === asText(items.get(id)?.draft?.[key])) delete values[key];
  else values[key] = value;
  savePaperReview(id, { values });
}

export const missingScores = (r) => [
  ...(r?.reading ? [] : ['reading']),
  ...DEFAULT_RUBRIC.filter((c) => r?.scores?.[c.id] == null).map((c) => `c-${c.id}`),
  ...(r?.completeness ? [] : ['completeness']),
  ...(r?.actualMethod ? [] : ['actualMethod']),
];
export const isGraded = (id) => Boolean(reviews.get(id)?.gradedAt) && !missingScores(reviews.get(id)).length;
export const isConfirmed = (id) => Boolean(reviews.get(id)?.confirmedAt);
export const totalScore = (r) => DEFAULT_RUBRIC.reduce((s, c) => s + Number(r?.scores?.[c.id] ?? 0), 0);

/** 판독할 때 확실하지 않다고 표시했고 아직 확인하지 않은 칸 */
export function openUncertain(id) {
  const item = items.get(id);
  if (!item || isConfirmed(id)) return [];
  const keys = paperFields(item.stage).map((f) => f.key);
  return (item.uncertain ?? []).filter((k) => keys.includes(k));
}

export function savePaperReview(id, patch) {
  if (!items.has(id)) return;
  reviews.set(id, { ...(reviews.get(id) ?? { id }), ...patch });
  dirty.set(id, new Set([...(dirty.get(id) ?? []), ...Object.keys(patch)]));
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
  const batch = [...dirty].map(([id, keys]) => [id, Object.fromEntries([...keys].map((k) => [k, reviews.get(id)?.[k] ?? null]))]);
  dirty.clear();
  pending += batch.length;
  return Promise.all(batch.map(([id, fields]) => mine.save(id, fields).then(() => true, (error) => {
    console.warn('[수기 연구] 저장하지 못함', error?.code ?? error);
    if (backend !== mine) return false;
    const newer = dirty.get(id) ?? new Set();
    const lost = Object.fromEntries(Object.entries(fields).filter(([k]) => !newer.has(k)));
    reviews.set(id, { ...(reviews.get(id) ?? { id }), ...lost });
    dirty.set(id, new Set([...newer, ...Object.keys(fields)]));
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
export function paperImage(id) {
  if (!backend) return Promise.reject(new Error('서버에 연결되지 않았어요.'));
  let p = images.get(id);
  if (!p) {
    p = backend.image(id);
    p.catch(() => { if (images.get(id) === p) images.delete(id); });
  }
  images.delete(id);
  images.set(id, p);
  if (images.size > 12) images.delete(images.keys().next().value);
  return p;
}
