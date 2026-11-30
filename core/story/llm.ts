/**
 * Optional local LLM bridge.
 *
 * BuilderAI is zero-budget and local-first, so no cloud API key is ever
 * required. Any OpenAI-compatible local server (Ollama, LM Studio, llama.cpp
 * server) can be used by setting BUILDERAI_LLM_URL. When nothing is running,
 * the deterministic local creative engine in `engine.ts` is used instead.
 */

export interface LlmConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

const env = (typeof process !== 'undefined' ? process.env : {}) as Record<string, string | undefined>;

export function llmConfig(): LlmConfig {
  return {
    baseUrl: (env.BUILDERAI_LLM_URL || 'http://127.0.0.1:11434/v1').replace(/\/$/, ''),
    model: env.BUILDERAI_LLM_MODEL || 'llama3.1',
    apiKey: env.BUILDERAI_LLM_KEY,
  };
}

export async function probeLlm(timeoutMs = 1200): Promise<{ available: boolean; model?: string; detail: string }> {
  const cfg = llmConfig();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${cfg.baseUrl}/models`, { signal: ctrl.signal });
    if (!res.ok) return { available: false, detail: `HTTP ${res.status} from ${cfg.baseUrl}` };
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (json.data || []).map((m) => m.id).filter(Boolean) as string[];
    const picked = models.find((m) => m === cfg.model) || models[0];
    if (!picked) return { available: false, detail: 'No local model installed' };
    return { available: true, model: picked, detail: `${cfg.baseUrl} (${picked})` };
  } catch (err) {
    return { available: false, detail: `Local LLM unreachable at ${cfg.baseUrl}` };
  } finally {
    clearTimeout(timer);
  }
}

/** Ask a local model for strict JSON. Throws on transport or parse failure. */
export async function llmJson<T>(system: string, user: string, timeoutMs = 120_000): Promise<T> {
  const cfg = llmConfig();
  const probe = await probeLlm(4000);
  if (!probe.available || !probe.model) throw new Error(probe.detail);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: probe.model,
        temperature: 0.9,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = json.choices?.[0]?.message?.content ?? '';
    const start = raw.indexOf('{');
    const arr = raw.indexOf('[');
    const from = start === -1 ? arr : arr === -1 ? start : Math.min(start, arr);
    if (from === -1) throw new Error('LLM returned no JSON');
    return JSON.parse(raw.slice(from, raw.lastIndexOf(from === start ? '}' : ']') + 1)) as T;
  } finally {
    clearTimeout(timer);
  }
}
