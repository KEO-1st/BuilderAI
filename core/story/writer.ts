import type { Concept, Scene, Storyboard } from '../schema';
import { validateStoryboard } from '../schema';
import { conceptToStoryboard, generateConcepts } from './engine';
import { DirectorPrompt, ScriptPrompt } from './prompts';
import { directProduction, directWithBeats, sceneCoverageIssues, type AiBeat, type DirectionResult } from './director';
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
    let lines = normalizeLines(raw.lines);
    if (!lines) {
      issues.push('model returned a script with the wrong number or shape of lines');
      return { ...fallbackScript(idea, concept), detail: 'The model answer failed validation; the built-in script was used instead.', issues };
    }
    // the product targets 45-60 s; local models often stop at 6-8 lines, so
    // ask once for the missing beats instead of shipping a 20 s short
    if (lines.length < 9) {
      try {
        const longer = await aiJson<ScriptJson>(ScriptPrompt.system, ScriptPrompt.expand(idea, concept, lines), {
          cfg: { ...cfg, model: status.model },
          temperature: 0.7,
          timeoutMs: 150_000,
        });
        const expanded = normalizeLines(longer.lines);
        if (expanded && expanded.length > lines.length) {
          issues.push(`script expanded from ${lines.length} to ${expanded.length} lines to fill the target runtime`);
          lines = expanded;
        }
      } catch (err) {
        issues.push(`script expansion failed: ${err instanceof Error ? err.message : String(err)}`);
      }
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

interface DirectorJson {
  beats?: AiBeat[];
}

/** Storyboard from the approved lines: the director plans shots, the engine guarantees validity. */
export async function buildStoryboardFromScript(
  idea: string,
  concept: Concept,
  draft: ScriptDraft,
  opts: { seed?: number; cfg?: AiConfig; useAi?: boolean; characters?: Storyboard['characters'] } = {},
): Promise<StoryboardResult> {
  const seed = opts.seed ?? 1;
  const base = conceptToStoryboard(concept, idea, { seed, characters: opts.characters });
  applyLines(base, draft.lines);
  const lines = draft.lines.map((text) => ({ text }));
  const issues: string[] = [];
  let direction: DirectionResult = directProduction(concept, idea, lines, base.characters, seed);
  let source: ScriptSource = 'built-in';
  let provider = 'built-in director';

  const cfg = opts.cfg ?? aiConfig();
  if (opts.useAi !== false) {
    let status;
    try {
      status = await probeAi(cfg, 2500);
    } catch {
      status = null;
    }
    if (!status?.reachable) {
      issues.push(status?.detail ?? 'AI unreachable');
    } else {
      try {
        const cast = base.characters
          .map((c) => `${c.id} (${c.role}: ${c.name}, ${c.appearance.bodyType}, ${c.appearance.costume})`)
          .join('; ');
        // Direct in small batches: a 7B model cannot emit 40 shots in one
        // answer before the request times out, and a partial answer must not
        // be mistaken for a complete plan.
        const GROUPS = 5;
        const aiBeats: AiBeat[] = [];
        let failed: string | null = null;
        for (let start = 0; start < lines.length; start += GROUPS) {
          const group = lines.slice(start, start + GROUPS).map((l, i) => ({ index: start + i, text: l.text }));
          try {
            const raw = await aiJson<DirectorJson>(
              DirectorPrompt.system,
              DirectorPrompt.user(group, cast, idea),
              { cfg: { ...cfg, model: status.model }, temperature: 0.7, timeoutMs: 120_000, maxTokens: 1600 },
            );
            const beats = Array.isArray(raw.beats) ? raw.beats : [];
            if (!beats.length) throw new Error('model returned no beats for this batch');
            aiBeats.push(...beats);
          } catch (err) {
            const msg = err instanceof AiError ? `${err.message}${err.detail ? ` (${err.detail})` : ''}` : String(err);
            failed = `lines ${start + 1}-${Math.min(lines.length, start + GROUPS)}: ${msg}`;
            break;
          }
        }
        if (failed) {
          issues.push(`AI direction stopped at ${failed}; the built-in director planned the whole shot list`);
        } else {
          const directed = directWithBeats(concept, idea, lines, base.characters, aiBeats, seed);
          if (directed.result) {
            direction = directed.result;
            source = 'ai';
            provider = status.model;
          } else {
            issues.push(`AI direction was rejected — ${directed.issues.join('; ')}. The built-in director planned the shots.`);
          }
        }
      } catch (err) {
        const msg = err instanceof AiError ? `${err.message}${err.detail ? ` (${err.detail})` : ''}` : String(err);
        issues.push(`AI direction failed: ${msg}; the built-in director planned the shots`);
      }
    }
  }

  attachDirection(base, direction);
  const check = validateStoryboard(base);
  const coverage = base.scenes.flatMap(sceneCoverageIssues);
  if (coverage.length) issues.push(...coverage.slice(0, 5));
  if (!check.ok) {
    issues.push(...check.issues.slice(0, 5).map((i) => `${i.path}: ${i.message}`));
    // repair: re-plan deterministically and re-attach without trusting the AI's staging
    const repaired = directProduction(concept, idea, lines, base.characters, seed);
    attachDirection(base, repaired);
    source = 'built-in';
    provider = 'built-in director';
  }
  return { storyboard: base, source, provider, issues };
}

/** Copy the planned shots onto the narration scenes and keep legacy fields in sync. */
function attachDirection(board: Storyboard, direction: DirectionResult) {
  direction.byLine.forEach((shots, i) => {
    const scene = board.scenes[i];
    if (!scene || shots.length === 0) return;
    scene.shots = shots;
    const first = shots[0];
    scene.environment = first.environment;
    scene.timeOfDay = first.timeOfDay;
    scene.camera = first.camera;
    scene.actors = first.actors;
    scene.actions = first.actions;
    scene.expressions = first.expressions;
    scene.props = first.props;
    scene.objective = shots.map((s) => s.objective).filter(Boolean).join(' / ').slice(0, 300);
  });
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



/** Convenience for the CLI/tests: concepts → script → storyboard without the UI. */
export async function writeWholeStory(idea: string, opts: { seed?: number; cfg?: AiConfig; useAi?: boolean } = {}) {
  const concepts = generateConcepts(idea, opts.seed);
  const concept = concepts[0];
  const script = await writeScript(idea, concept, opts);
  const { storyboard, issues } = await buildStoryboardFromScript(idea, concept, script, opts);
  return { concepts, concept, script, storyboard, issues };
}
