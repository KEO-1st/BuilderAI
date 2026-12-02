/**
 * Vision-model review of the finished render.
 *
 * Pixel statistics cannot see "the character is walking in place" or "the box
 * floats next to his hand". This pass samples frames from the real MP4 and asks
 * a vision-capable model (any OpenAI-compatible endpoint that accepts images,
 * e.g. Ollama with qwen2.5vl) to judge those things. When no vision model is
 * configured the pass reports itself as skipped — never as passed.
 */
import { aiConfig, type AiConfig } from '../story/llm';
import type { Storyboard } from '../schema';

export interface VisionFinding {
  level: 'warning' | 'info';
  code: string;
  message: string;
}

export interface VisionReview {
  status: 'pass' | 'warn' | 'skipped' | 'error';
  provider: string;
  detail: string;
  findings: VisionFinding[];
}

export interface VisionInput {
  frames: Array<{ at: number; jpeg: Buffer }>;
  storyboard: Storyboard;
  config?: Partial<AiConfig>;
  timeoutMs?: number;
}

const env = (typeof process !== 'undefined' ? process.env : {}) as Record<string, string | undefined>;

const INSTRUCTIONS = `You are the animation supervisor for a cinematic vertical animated short.
You get frames sampled from the finished video, in time order, plus the script and shot list.
The narration is an independent voiceover; characters must be silent visual actors.
Judge only what is visible:
- walking in place: feet slide, no travel while the body "walks"
- floating: a character or prop hovers above the floor / is not touching the ground
- clipping: body parts or props intersecting each other or the set
- repeated framing: consecutive shots look identical (same set, angle, pose)
- wrong set: the frame does not look like the location the shot list names
- action mismatch: the shot does not show what its line says or the actor is idle during an action
- broken faces: eyes/mouth detached from the head, hair covering the face, face rotated off the head
- composition: subject cropped at the edge, unreadable framing, empty set with no actor, black frame
- lip-sync/dialogue look: a character posed as if speaking to camera
Reply with JSON only: {"issues":[{"code":"walk-in-place","message":"what you see and in which frame"}]}
Use an empty issues array when the frames look correct. Do not invent issues.`;

function dataUrl(buf: Buffer) {
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

export async function visionReview(input: VisionInput): Promise<VisionReview> {
  const cfg = aiConfig(input.config);
  // a text model may be configured for writing; vision needs its own model
  const model = env.BUILDERAI_VISION_MODEL || cfg.model;
  const provider = `${model} at ${cfg.baseUrl}`;
  if (input.frames.length === 0) {
    return { status: 'skipped', provider, detail: 'no frames sampled', findings: [] };
  }
  // keep the prompt inside a small local vision model's context window
  const sceneList = input.storyboard.scenes
    .map((s, i) => {
      const sets = [...new Set(s.shots.map((sh) => sh.environment))].slice(0, 4).join('/') || s.environment;
      return `line ${i + 1}: sets=${sets}; narration="${s.narration.text.slice(0, 120)}"`;
    })
    .join('\n');
  const content: Array<Record<string, unknown>> = [
    { type: 'text', text: `${INSTRUCTIONS}\n\nScript:\n${sceneList}\n\nFrames follow in time order with their timestamps.` },
  ];
  for (const f of input.frames) {
    content.push({ type: 'text', text: `frame at ${f.at.toFixed(2)}s` });
    content.push({ type: 'image_url', image_url: { url: dataUrl(f.jpeg) } });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? Number(env.BUILDERAI_VISION_TIMEOUT || 240_000));
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 400,
        messages: [
          { role: 'system', content: 'You are a strict animation reviewer. Reply with JSON only.' },
          { role: 'user', content },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return {
        status: 'error',
        provider,
        detail: `vision request failed (${res.status}): ${text.slice(0, 180)}`,
        findings: [],
      };
    }
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = body.choices?.[0]?.message?.content ?? '';
    const parsed = parseIssues(raw);
    if (!parsed) {
      return { status: 'error', provider, detail: `vision model returned no usable JSON: ${raw.slice(0, 160)}`, findings: [] };
    }
    const findings = parsed
      .filter((f) => f.code && f.message)
      .slice(0, 8)
      .map((f) => ({ level: 'warning' as const, code: String(f.code).slice(0, 40), message: String(f.message).slice(0, 300) }));
    return {
      status: findings.length ? 'warn' : 'pass',
      provider,
      detail: findings.length ? `${findings.length} visual issue(s) reported` : 'frames look clean',
      findings,
    };
  } catch (err) {
    return {
      status: 'error',
      provider,
      detail: err instanceof Error ? (err.name === 'AbortError' ? 'vision request timed out' : err.message) : String(err),
      findings: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseIssues(raw: string): Array<{ code?: string; message?: string }> | null {
  // the model may answer {"issues":[...]} or a bare [...]
  const objStart = raw.indexOf('{');
  const objEnd = raw.lastIndexOf('}');
  const arrStart = raw.indexOf('[');
  const arrEnd = raw.lastIndexOf(']');
  const asObjects = (list: unknown): Array<{ code?: string; message?: string }> | null =>
    Array.isArray(list)
      ? list.filter((i): i is { code?: string; message?: string } => typeof i === 'object' && i !== null).map((i: any) => ({
          code: i.code ?? i.issue ?? i.type ?? 'vision',
          message: typeof i.message === 'string' ? i.message : typeof i === 'string' ? i : JSON.stringify(i),
        }))
      : null;
  if (arrStart >= 0 && arrEnd > arrStart) {
    try {
      const direct = asObjects(JSON.parse(raw.slice(arrStart, arrEnd + 1)));
      if (direct) return direct;
    } catch {
      /* try the object form */
    }
  }
  if (objStart < 0 || objEnd <= objStart) return null;
  try {
    const obj = JSON.parse(raw.slice(objStart, objEnd + 1)) as Record<string, unknown>;
    for (const key of ['issues', 'problems', 'findings']) {
      const list = asObjects(obj[key]);
      if (list) return list;
    }
    return null;
  } catch {
    return null;
  }
}
