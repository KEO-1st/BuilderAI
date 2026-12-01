import type { Concept, Scene, Storyboard } from '../schema';
import { validateStoryboard } from '../schema';
import { conceptToStoryboard, generateConcepts } from './engine';
import { ScriptPrompt, StoryboardPrompt2 } from './prompts';
import { aiConfig, aiJson, AiError, probeAi, type AiConfig } from './llm';

export type ScriptSource = 'ai' | 'built-in';

export interface ScriptDraft {
  title: string;
  lines: string[];
  source: ScriptSource;
  /** model id, or 'built-in engine' */
  provider: string;
  detail: string;
  issues: string[];
}

export interface StoryboardResult {
  storyboard: Storyboard;
  source: ScriptSource;
  provider: string;
  issues: string[];
}

interface ScriptJson {
  title?: unknown;
  lines?: unknown;
}

const cleanLine = (s: string) =>
  s.replace(/\s+/g, ' ').replace(/^["'\-–—\d.\s]+/, '').trim();

function normalizeLines(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const lines = raw
    .filter((l): l is string => typeof l === 'string')
    .map(cleanLine)
    .filter((l) => l.split(' ').length >= 4 && l.length <= 220);
  if (lines.length < 6 || lines.length > 14) return null;
  return lines;
}

/** Deterministic script used only when no model answers. Clearly labelled. */
export function fallbackScript(idea: string, concept: Concept): ScriptDraft {
  const subject = idea.replace(/^(a|an|the)\s+/i, '').trim();
  const lines = concept.beats.map((b) => (b.includes(subject) ? b : `${b}`)).slice(0, 10);
  return {
    title: concept.title,
    lines,
    source: 'built-in',
    provider: 'built-in engine',
    detail: 'No language model answered, so the built-in story engine wrote this script.',
    issues: [],
  };
}

export async function writeScript(
  idea: string,
  concept: Concept,
  opts: { cfg?: AiConfig; useAi?: boolean } = {},
): Promise<ScriptDraft> {
  const cfg = opts.cfg ?? aiConfig();
  if (opts.useAi === false) return fallbackScript(idea, concept);
  const issues: string[] = [];
  try {
    const status = await probeAi(cfg, 2500);
    if (!status.reachable) {
      const fallback = fallbackScript(idea, concept);
      fallback.detail = status.detail.startsWith('unreachable')
        ? `No AI endpoint answered (${status.detail}); this script came from the built-in engine.`
        : `AI not configured (${status.detail}); this script came from the built-in engine.`;
      fallback.issues = [status.detail];
      return fallback;
    }
    const raw = await aiJson<ScriptJson>(ScriptPrompt.system, ScriptPrompt.user(idea, concept), {
      cfg: { ...cfg, model: status.model },
      temperature: 0.9,
      timeoutMs: 150_000,
    });
    const lines = normalizeLines(raw.lines);
    if (!lines) {
      issues.push('model returned a script with the wrong number or shape of lines');
      return { ...fallbackScript(idea, concept), detail: 'The model answer failed validation; the built-in script was used instead.', issues };
    }
    return {
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 80) : concept.title,
      lines,
      source: 'ai',
      provider: status.model,
      detail: `Written by ${status.model} at ${cfg.baseUrl}`,
      issues,
    };
  } catch (err) {
    const msg = err instanceof AiError ? `${err.message}${err.detail ? ` (${err.detail})` : ''}` : String(err);
    issues.push(msg);
    return { ...fallbackScript(idea, concept), detail: `AI failed: ${msg}. The built-in script was used instead.`, issues };
  }
}

interface PlanScene {
  line?: number;
  environment?: string;
  timeOfDay?: string;
  shot?: string;
  move?: string;
  action?: string;
  expression?: string;
  actor?: string;
  prop?: string;
}

interface PlanJson {
  scenes?: PlanScene[];
}

const ENVS = new Set(['room', 'street', 'space', 'train', 'stage', 'lab', 'desert', 'kitchen', 'store', 'elevator']);
const SHOTS = new Set(['wide', 'medium', 'closeup']);
const MOVES = new Set(['static', 'push-in', 'pull-out', 'pan-left', 'pan-right', 'orbit', 'handheld', 'crane-up']);
const ACTIONS = new Set(['idle', 'talk', 'point', 'wave', 'shrug', 'walk', 'run', 'reach', 'hold', 'inspect', 'celebrate', 'panic', 'lift']);
const EXPRS = new Set(['neutral', 'happy', 'sad', 'angry', 'surprised', 'scared', 'confused', 'determined']);
const PROP_ALIASES: Record<string, string> = {
  register: 'register', till: 'register', cash: 'register', receipt: 'receipt', ticket: 'ticket',
  panel: 'elevator-panel', button: 'elevator-panel', elevator: 'elevator-panel', indicator: 'floor-indicator',
  gauge: 'gauge', dial: 'gauge', shelf: 'shelf', cup: 'cup', desk: 'desk', mug: 'cup',
};

/** Storyboard from the approved lines: AI picks shots, engine guarantees validity. */
export async function buildStoryboardFromScript(
  idea: string,
  concept: Concept,
  draft: ScriptDraft,
  opts: { seed?: number; cfg?: AiConfig; useAi?: boolean; characters?: Storyboard['characters'] } = {},
): Promise<StoryboardResult> {
  const seed = opts.seed;
  const base = conceptToStoryboard(concept, idea, { seed, characters: opts.characters });
  applyLines(base, draft.lines);
  const issues: string[] = [];
  const cfg = opts.cfg ?? aiConfig();
  if (opts.useAi === false) {
    return { storyboard: base, source: 'built-in', provider: 'built-in engine', issues };
  }
  let status;
  try {
    status = await probeAi(cfg, 2500);
  } catch {
    status = null;
  }
  if (!status?.reachable) {
    return { storyboard: base, source: 'built-in', provider: 'built-in engine', issues: [status?.detail ?? 'AI unreachable'] };
  }
  try {
    const cast = base.characters
      .map((c) => `${c.id} (${c.role}: ${c.name}, ${c.appearance.bodyType}, ${c.appearance.costume})`)
      .join('; ');
    const raw = await aiJson<PlanJson>(
      StoryboardPrompt2.system,
      StoryboardPrompt2.user(draft.lines, cast, idea),
      { cfg: { ...cfg, model: status.model }, temperature: 0.7, timeoutMs: 150_000 },
    );
    const plan = Array.isArray(raw.scenes) ? raw.scenes : [];
    if (plan.length === 0) {
      issues.push('model returned no shot plan');
      return { storyboard: base, source: 'built-in', provider: 'built-in engine', issues };
    }
    const byLine = new Map<number, PlanScene>();
    for (const p of plan) {
      const i = typeof p.line === 'number' ? p.line : Number(p.line);
      if (Number.isInteger(i) && i >= 0 && i < base.scenes.length) byLine.set(i, p);
    }
    applyPlan(base, byLine, draft.lines);
    const check = validateStoryboard(base);
    if (!check.ok) {
      issues.push(...check.issues.slice(0, 5).map((i) => `${i.path}: ${i.message}`));
      return { storyboard: conceptToStoryboard(concept, idea, { seed, characters: opts.characters }), source: 'built-in', provider: 'built-in engine', issues };
    }
    return { storyboard: base, source: 'ai', provider: status.model, issues };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    issues.push(msg);
    return { storyboard: base, source: 'built-in', provider: 'built-in engine', issues };
  }
}

function applyLines(board: Storyboard, lines: string[]) {
  const n = Math.min(board.scenes.length, lines.length);
  for (let i = 0; i < n; i++) board.scenes[i].narration.text = lines[i];
  if (lines.length < board.scenes.length) {
    // never keep template lines that the user deleted: drop the extra scenes
    board.scenes = board.scenes.slice(0, Math.max(1, lines.length));
    board.scenes = renumber(board.scenes);
  }
  if (lines.length > board.scenes.length) {
    const extra = lines.slice(board.scenes.length);
    const last = board.scenes[board.scenes.length - 1];
    for (const text of extra) {
      const copy = structuredClone(last);
      copy.id = `s${board.scenes.length + 1}`;
      copy.narration.text = text;
      copy.actions = copy.actions.map((a) => ({ ...a, start: 0.15 }));
      copy.expressions = copy.expressions.map((e) => ({ ...e, start: 0.15 }));
      board.scenes.push(copy);
    }
  }
}

function renumber(scenes: Scene[]): Scene[] {
  return scenes.map((s, i) => ({ ...s, id: `s${i + 1}` }));
}

function applyPlan(board: Storyboard, byLine: Map<number, PlanScene>, lines: string[]) {
  // the plan's dominant location wins: one short, one place
  const votes = new Map<string, number>();
  byLine.forEach((p) => {
    if (typeof p.environment === 'string' && ENVS.has(p.environment)) votes.set(p.environment, (votes.get(p.environment) ?? 0) + 1);
  });
  const dominant = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const firstEnv = dominant ?? board.scenes[0]?.environment;
  board.scenes.forEach((scene, i) => {
    const p = byLine.get(i);
    if (!p) return;
    if (typeof p.environment === 'string' && ENVS.has(p.environment)) scene.environment = p.environment as Scene['environment'];
    // one location per short: only move if the line actually moves
    if (!movesInLine(lines[i]) && scene.environment !== firstEnv) scene.environment = firstEnv as Scene['environment'];
    if (p.timeOfDay === 'day' || p.timeOfDay === 'dusk' || p.timeOfDay === 'night') scene.timeOfDay = p.timeOfDay;
    if (typeof p.shot === 'string' && SHOTS.has(p.shot)) scene.camera.shot = p.shot as Scene['camera']['shot'];
    if (typeof p.move === 'string' && MOVES.has(p.move)) scene.camera.move = p.move as Scene['camera']['move'];
    const lead = scene.actors.find((a) => a.characterId === 'lead') ?? scene.actors[0];
    if (lead) {
      scene.camera.focusX = lead.x;
      scene.camera.focusY = scene.camera.shot === 'closeup' ? 1.3 : 1.16;
    }
    const actorId = p.actor === 'ally' && board.characters.some((c) => c.id === 'ally') ? 'ally' : 'lead';
    if (typeof p.action === 'string' && ACTIONS.has(p.action)) {
      scene.actions = [{ characterId: actorId, action: p.action as Scene['actions'][number]['action'], start: 0.15, duration: Math.max(2, scene.duration - 0.5), loop: false }];
    }
    if (typeof p.expression === 'string' && EXPRS.has(p.expression)) {
      scene.expressions = [{ characterId: actorId, expression: p.expression as Scene['expressions'][number]['expression'], start: 0.15, duration: Math.max(2, scene.duration - 0.5) }];
    }
    const kind = typeof p.prop === 'string' ? PROP_ALIASES[p.prop.toLowerCase()] : undefined;
    if (kind && !scene.props.some((pr) => pr.kind === kind)) {
      scene.props = [{ id: `p-${scene.id}`, kind, x: (lead?.x ?? 0) + 0.55, y: 0, z: (lead?.z ?? 0) + 0.15, rotation: 0, scale: 1 }];
    }
  });
}

function movesInLine(line: string): boolean {
  return /\b(walk|walks|walked|goes|went|enters|leaves|arrives|runs|towards|into|outside|across)\b/i.test(line);
}

/** Convenience for the CLI/tests: concepts → script → storyboard without the UI. */
export async function writeWholeStory(idea: string, opts: { seed?: number; cfg?: AiConfig; useAi?: boolean } = {}) {
  const concepts = generateConcepts(idea, opts.seed);
  const concept = concepts[0];
  const script = await writeScript(idea, concept, opts);
  const { storyboard, issues } = await buildStoryboardFromScript(idea, concept, script, opts);
  return { concepts, concept, script, storyboard, issues };
}
