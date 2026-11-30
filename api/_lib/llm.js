// AI 제공처를 가려 부르기 (로드맵 5-1 보강, 2026-11-29 사용자 결정): OpenRouter 또는 Upstage 직접.
// 모델 값이 'upstage:이름'이면 Upstage(UPSTAGE_API_KEY), 아니면 OpenRouter(OPENROUTER_API_KEY).
// 기본 모델을 먼저 부르고 실패하면 대체 모델을 부른다(제공처가 달라도 됨).
// 키가 없는 제공처의 모델은 건너뛴다. 부를 수 있는 모델이 하나도 없으면 null(호출하는 쪽이 더미 AI로).

import { AiError, chatCompletion as openrouterChat, hasOpenRouterKey } from './openrouter.js';
import { splitModel } from '../../src/data/aiConfig.js';

const UPSTAGE_BASE = 'https://api.upstage.ai/v1';
const TIMEOUT_MS = 45000;

export const hasUpstageKey = () => Boolean(process.env.UPSTAGE_API_KEY);
export const providerKeys = () => ({ openrouter: hasOpenRouterKey(), upstage: hasUpstageKey() });
const usable = (id) => (splitModel(id).provider === 'upstage' ? hasUpstageKey() : hasOpenRouterKey());

/** Upstage 채팅(OpenAI와 같은 모양). 비용은 무료 기간이라 0으로 둔다(토큰 수는 남김) */
async function upstageChat({ model, messages, maxTokens, temperature }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${UPSTAGE_BASE}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.UPSTAGE_API_KEY}` },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature }),
    });
  } catch (error) {
    throw new AiError(error?.name === 'AbortError' ? 'timeout' : 'upstream', error?.message ?? 'fetch failed');
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new AiError('upstream', `upstage ${res.status} ${data.error?.message ?? ''}`.trim());
  const text = String(data.choices?.[0]?.message?.content ?? '').trim();
  if (!text) throw new AiError('empty', `empty answer (finish ${data.choices?.[0]?.finish_reason ?? '?'}, upstage ${model})`);
  const u = data.usage ?? {};
  return { text, model: `upstage:${data.model ?? model}`, usage: { promptTokens: u.prompt_tokens ?? null, completionTokens: u.completion_tokens ?? null, costUsd: 0 } };
}

async function callOnce(id, req) {
  const { provider, name } = splitModel(id);
  // 웹 검색·추론 강도는 OpenRouter에만(Upstage는 쓰지 않음)
  return provider === 'upstage' ? upstageChat({ messages: req.messages, maxTokens: req.maxTokens, temperature: req.temperature, model: name }) : openrouterChat({ ...req, models: [name] });
}
/** 한 모델 부르기. 본문이 비면(추론에 토큰을 다 씀) 토큰 한도를 두 배로 한 번 더 */
async function callOne(id, req) {
  try {
    return await callOnce(id, req);
  } catch (error) {
    if (error?.kind !== 'empty') throw error;
    return callOnce(id, { ...req, maxTokens: Math.min(req.maxTokens * 2, 16000) });
  }
}

/**
 * @param {{ models: string[], messages, maxTokens, temperature?, plugins? }} req  models = [기본, 대체]
 * @returns {Promise<{ text, model, usage, requestedModel } | null>}  null: 부를 수 있는 모델이 없음
 *   model: 제공처가 알려 준 실제 이름(날짜가 붙거나 바뀔 수 있음), requestedModel: 답한 모델의 설정 값(기본 또는 대체)
 */
export async function complete({ models, messages, maxTokens, temperature = 0.3, plugins, reasoning }) {
  const list = [...new Set(models.filter(Boolean))].filter(usable);
  if (!list.length) return null;
  const req = { messages, maxTokens, temperature, plugins, reasoning };
  // OpenRouter의 models 배열 대체는 기본 모델이 가드레일·데이터 정책에 막히면 넘어가지 않고 오류를 낸다(2026-11-29 확인).
  // 그래서 기본을 먼저 부르고, 실패하면 서버가 대체 모델을 직접 부른다.
  let last;
  for (const id of list) {
    try {
      return { ...(await callOne(id, req)), requestedModel: id };
    } catch (error) {
      last = error;
    }
  }
  throw last;
}

/**
 * 대체 모델이 답했는가. 제공처가 알려 준 이름은 설정 값과 다를 수 있어(Upstage 'solar-pro-4' → 'solar-pro4-260806',
 * 미리보기 모델은 정식 이름으로 바뀜) 이름이 아니라 실제로 부른 설정 값으로 판단한다(2026-11-30).
 */
export const isFallback = (answer, primary) => Boolean(answer?.requestedModel) && answer.requestedModel !== primary;

/** 관리자의 "시험": 그 모델 하나만 짧게 불러 본다 */
export async function testModel(id) {
  if (!usable(id)) return { ok: false, error: `${splitModel(id).provider === 'upstage' ? 'UPSTAGE_API_KEY' : 'OPENROUTER_API_KEY'}가 서버에 없어요.` };
  const started = Date.now();
  try {
    const r = await callOne(id, { messages: [{ role: 'user', content: '1+1은? 숫자만 답하세요.' }], maxTokens: 400, temperature: 0 });
    return { ok: true, model: r.model, text: r.text.slice(0, 80), ms: Date.now() - started, usage: r.usage };
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error).slice(0, 200) };
  }
}
