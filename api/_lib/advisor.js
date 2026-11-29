// 모델 상담 챗봇 (로드맵 5-2, 2026-11-29 사용자 결정): 관리자 설정 > AI에서 상담하고, 추천은 카드로 보여 관리자가 [이대로 적용]을 눌러야 바뀐다.
// 챗봇 답 끝의 ```json {"recommend":{용도:{model,fallback}},"summary":"…"} ``` 을 읽어 확인한다(목록에 있는 식별자인지).

import { AI_USES, isModelId, splitModel, UPSTAGE_MODELS } from '../../src/data/aiConfig.js';

const USES = new Set(AI_USES.map((u) => u.id));
const UPSTAGE = new Set(UPSTAGE_MODELS.map((m) => m.id));

/** 답에서 추천 JSON 블록을 찾는다(마지막 것). { block(원문), json } 또는 null */
function findBlock(text) {
  const s = String(text ?? '');
  const fenced = [...s.matchAll(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/g)].at(-1);
  if (fenced) {
    try { return { block: fenced[0], json: JSON.parse(fenced[1]) }; } catch { /* 아래에서 다시 */ }
  }
  const at = s.lastIndexOf('{"recommend"');
  if (at >= 0) {
    const end = s.lastIndexOf('}');
    try { return { block: s.slice(at, end + 1), json: JSON.parse(s.slice(at, end + 1)) }; } catch { return null; }
  }
  return null;
}

/**
 * @param {string} text 챗봇 답
 * @param {Set<string>} known OpenRouter 목록의 식별자
 * @returns {{ text: string, recommendation: { uses: object, summary: string } | null }}
 */
export function parseRecommendation(text, known) {
  const found = findBlock(text);
  if (!found?.json?.recommend || typeof found.json.recommend !== 'object') return { text: String(text ?? '').trim(), recommendation: null };
  const check = (id) => {
    const v = String(id ?? '').trim();
    if (!v || !isModelId(v)) return { id: v, known: false };
    const { provider, name } = splitModel(v);
    return { id: v, known: provider === 'upstage' ? UPSTAGE.has(name) : known.has(name) };
  };
  const uses = {};
  Object.entries(found.json.recommend).forEach(([use, rec]) => {
    if (!USES.has(use) || !rec || typeof rec !== 'object') return;
    uses[use] = { model: check(rec.model), fallback: check(rec.fallback) };
  });
  const clean = String(text).replace(found.block, '').trim();
  return Object.keys(uses).length
    ? { text: clean, recommendation: { uses, summary: String(found.json.summary ?? '').trim().slice(0, 1000) } }
    : { text: clean, recommendation: null };
}
