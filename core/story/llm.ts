/**
 * AI provider bridge.
 *
 * BuilderAI is AI-first: story, script and storyboard come from a language
 * model. Any OpenAI-compatible endpoint works — Ollama / LM Studio / llama.cpp
 * locally, or a hosted provider (OpenAI, OpenRouter, Groq, ...) with a key.
 *
 * When nothing is configured the deterministic story engine is used, but that
 * is always reported to the user as `built-in engine`, never as model output.
 */

export type ProviderPresetId = 'ollama' | 'lmstudio' | 'openai' | 'openrouter' | 'groq' | 'custom';

export interface ProviderPreset {
  id: ProviderPresetId;
  label: string;
  baseUrl: string;
  model: string;
  needsKey: boolean;
  note: string;
}

export const PRESETS: ProviderPreset[] = [
  { id: 'ollama', label: 'Ollama (local)', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b', needsKey: false, note: 'Free and offline. Start Ollama and pull a model.' },
  { id: 'lmstudio', label: 'LM Studio (local)', baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model', needsKey: false, note: 'Free and offline. Enable the local server in LM Studio.' },
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true, note: 'Requires a billing-enabled API key.' },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', needsKey: true, note: 'Many models behind one key; some are free.' },
  { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', needsKey: true, note: 'Fast hosted inference with a free tier.' },
  { id: 'custom', label: 'Custom OpenAI-compatible', baseUrl: '', model: '', needsKey: true, note: 'Any /v1 endpoint that speaks chat completions.' },
];

export interface AiConfig {
  presetId: ProviderPresetId;
  baseUrl: string;
  model: string;
  apiKey?: string;
}

const env = (typeof process !== 'undefined' ? process.env : {}) as Record<string, string | undefined>;

export function aiConfig(overrides?: Partial<AiConfig>): AiConfig {
  const presetId = (overrides?.presetId || env.BUILDERAI_AI_PRESET || 'ollama') as ProviderPresetId;
  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  return {
    presetId,
    baseUrl: (overrides?.baseUrl || env.BUILDERAI_LLM_URL || preset.baseUrl).replace(/\/$/, ''),
    model: overrides?.model || env.BUILDERAI_LLM_MODEL || preset.model,
    apiKey: overrides?.apiKey || env.BUILDERAI_LLM_KEY || env.OPENAI_API_KEY || undefined,
  };
}

export interface AiStatus {
  configured: boolean;
  reachable: boolean;
  presetId: ProviderPresetId;
  label: string;
  baseUrl: string;
  model: string;
  detail: string;
  models?: string[];
}

export function hasModel(cfg: AiConfig): boolean {
  return !!(cfg.baseUrl && cfg.model);
}

/** Probe the endpoint without spending tokens. */
export async function probeAi(cfg = aiConfig(), timeoutMs = 2500): Promise<AiStatus> {
  const preset = PRESETS.find((p) => p.id === cfg.presetId) ?? PRESETS[0];
  const base: AiStatus = {
    configured: hasModel(cfg),
    reachable: false,
    presetId: cfg.presetId,
    label: preset.label,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    detail: hasModel(cfg) ? 'not checked yet' : 'no endpoint configured',
  };
  if (!hasModel(cfg)) return base;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${cfg.baseUrl}/models`, {
      signal: ctrl.signal,
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
    });
    if (!res.ok) return { ...base, detail: `HTTP ${res.status} from ${cfg.baseUrl}` };
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (json.data || []).map((m) => m.id).filter(Boolean) as string[];
    const picked = models.includes(cfg.model) ? cfg.model : models[0];
    if (!picked) return { ...base, detail: 'endpoint reachable, no models installed', models };
    return {
      ...base,
      reachable: true,
      model: picked,
      detail: `ready: ${picked} at ${cfg.baseUrl}`,
      models,
    };
  } catch {
    return { ...base, detail: `unreachable at ${cfg.baseUrl}` };
  } finally {
    clearTimeout(timer);
  }
}

/** Force the configured model (no silent model swap on hosted endpoints). */
async function resolveModel(cfg: AiConfig): Promise<string> {
  if (cfg.model) return cfg.model;
  const probe = await probeAi(cfg, 3000);
  if (!probe.reachable || !probe.model) throw new Error(probe.detail);
  return probe.model;
}

export class AiError extends Error {
  constructor(message: string, readonly detail?: string) {
    super(message);
    this.name = 'AiError';
  }
}

/** Ask the model for strict JSON. Throws AiError on transport, HTTP or parse failure. */
export async function aiJson<T>(system: string, user: string, opts: { cfg?: AiConfig; temperature?: number; timeoutMs?: number; maxTokens?: number } = {}): Promise<T> {
  const cfg = opts.cfg ?? aiConfig();
  if (!cfg.baseUrl) throw new AiError('No AI endpoint configured', 'Set an endpoint in Settings');
  const model = await resolveModel(cfg);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 180_000);
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        model,
        temperature: opts.temperature ?? 0.85,
        ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new AiError(`AI request failed: HTTP ${res.status}`, body.slice(0, 300));
    }
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = json.choices?.[0]?.message?.content ?? '';
    return parseJsonLoose<T>(raw);
  } catch (err) {
    if (err instanceof AiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') throw new AiError('AI request timed out', `${model} did not answer in time`);
    throw new AiError(err instanceof Error ? err.message : String(err));
  } finally {
    clearTimeout(timer);
  }
}

/** Models sometimes wrap JSON in prose or code fences; extract the object. */
export function parseJsonLoose<T>(raw: string): T {
  const text = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(text) as T;
  } catch {
    const start = text.search(/[[{]/);
    if (start === -1) throw new AiError('Model returned no JSON', text.slice(0, 200));
    const open = text[start];
    const close = open === '{' ? '}' : ']';
    const end = text.lastIndexOf(close);
    if (end <= start) throw new AiError('Model returned truncated JSON', text.slice(0, 200));
    try {
      return JSON.parse(text.slice(start, end + 1)) as T;
    } catch (err) {
      throw new AiError('Model returned invalid JSON', err instanceof Error ? err.message : String(err));
    }
  }
}
