// OpenRouter 호출 (로드맵 5단계). 키는 서버 환경 변수 OPENROUTER_API_KEY에만 둔다(VITE_ 금지, 브라우저 번들에 들어가지 않음).
// 대체 모델: OpenRouter의 models 배열(앞 모델이 오류·시간 초과면 다음 모델)을 쓴다. 실제로 답한 모델은 응답의 model.
// 비용: usage.include로 받은 usage.cost(달러).

const BASE = 'https://openrouter.ai/api/v1';
export const CALL_MS = 45000; // AI를 한 번 부를 때의 제한 시간(답의 내용을 다 받을 때까지)

export const hasOpenRouterKey = () => Boolean(process.env.OPENROUTER_API_KEY);

export class AiError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // 'timeout' | 'upstream' | 'empty'
  }
}

/**
 * AI 제공처에 보내고 답을 모두 받는다(OpenRouter와 Upstage가 함께 씀).
 * 제공처가 응답만 먼저 시작하고 내용을 늦게 보낼 수 있으므로, 제한 시간은 내용을 다 받은 뒤에 끈다(2026-12-01).
 */
export async function postJson(url, { headers, body, timeoutMs = CALL_MS }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  let text;
  try {
    res = await fetch(url, { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    text = await res.text();
  } catch (error) {
    throw new AiError(controller.signal.aborted ? 'timeout' : 'upstream', error?.message ?? 'fetch failed');
  } finally {
    clearTimeout(timer);
  }
  try {
    return { res, data: JSON.parse(text) ?? {} };
  } catch {
    return { res, data: {} };
  }
}

/**
 * @param {{ models: string[], messages: {role, content}[], maxTokens: number, temperature?: number, plugins?: object[], timeoutMs?: number }} req
 * @returns {Promise<{ text: string, model: string, usage: { promptTokens, completionTokens, costUsd } }>}
 */
export async function chatCompletion({ models, messages, maxTokens, temperature = 0.3, plugins, reasoning, timeoutMs }) {
  const list = [...new Set(models.filter(Boolean))];
  const { res, data } = await postJson(`${BASE}/chat/completions`, {
    timeoutMs,
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'X-Title': 'checkyourprove' },
    body: {
      model: list[0],
      ...(list.length > 1 ? { models: list } : {}),
      messages,
      max_tokens: maxTokens,
      temperature,
      usage: { include: true },
      ...(plugins ? { plugins } : {}),
      ...(reasoning ? { reasoning } : {}),
    },
  });
  if (!res.ok || data.error) throw new AiError('upstream', `${res.status} ${data.error?.message ?? ''}`.trim());
  const choice = data.choices?.[0];
  const content = choice?.message?.content;
  // 본문이 조각 배열로 오는 모델도 있다
  const text = (Array.isArray(content) ? content.map((c) => (typeof c === 'string' ? c : c?.text ?? '')).join('') : String(content ?? '')).trim();
  // 추론 모델은 토큰을 추론에 다 쓰면 본문이 빌 수 있다(finish_reason 'length'). 부르는 쪽이 토큰을 늘려 다시 부른다
  if (!text) throw new AiError('empty', `empty answer (finish ${choice?.finish_reason ?? '?'}, ${data.model ?? list[0]})`);
  const u = data.usage ?? {};
  // 웹 검색(plugins web)을 쓰면 출처가 annotations로 온다
  const seen = new Set();
  const sources = (choice?.message?.annotations ?? [])
    .map((a) => a?.url_citation).filter((c) => c?.url && !seen.has(c.url) && seen.add(c.url))
    .map((c) => ({ url: String(c.url).slice(0, 500), title: String(c.title ?? '').slice(0, 200) }));
  return {
    text,
    sources,
    model: data.model ?? list[0],
    usage: { promptTokens: u.prompt_tokens ?? null, completionTokens: u.completion_tokens ?? null, costUsd: typeof u.cost === 'number' ? u.cost : null, webSearches: u.server_tool_use_details?.web_search_requests ?? null },
  };
}

// 모델 목록(가격·문맥 길이): 공개 주소라 키가 필요 없다. 함수가 살아 있는 동안 10분 보관한다.
let modelCache = null;
export async function listModels() {
  if (modelCache && Date.now() - modelCache.at < 10 * 60 * 1000) return modelCache.list;
  const res = await fetch(`${BASE}/models`);
  if (!res.ok) throw new AiError('upstream', `models ${res.status}`);
  const data = await res.json();
  const list = (data.data ?? []).map((m) => ({
    id: m.id,
    name: m.name,
    inUsd: Number(m.pricing?.prompt ?? 0) * 1e6, // 100만 토큰당 달러
    outUsd: Number(m.pricing?.completion ?? 0) * 1e6,
    context: m.context_length ?? null,
    created: m.created ?? null,
  })).filter((m) => m.id && !m.id.endsWith(':batch'));
  modelCache = { at: Date.now(), list };
  return list;
}
