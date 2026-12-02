import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Concept, Storyboard } from './schema';
import { validateStoryboard } from './schema';
import { conceptToStoryboard, generateConcepts, normalizeIdea, validateConceptList } from './story/engine';
import { aiConfig, aiJson, probeAi, type AiConfig } from './story/llm';
import { ConceptsPrompt } from './story/prompts';
import { buildStoryboardFromScript, writeScript, type ScriptDraft } from './story/writer';
import { listVoices } from './audio/tts';
import { readWav, toMono, writeWav } from './audio/wav';
import { alignScript } from './audio/align';
import { visionReview } from './qa/vision';
import { frameAt } from './video/ffmpeg';
import { SapiProvider, providerFor, type NarrationProviderId } from './audio/providers';
import { mixAudio, NARRATION_LEAD, type MixResult } from './audio/mix';
import { renderFrames } from './render/driver';
import type { RenderPayload, RenderResult, SceneTiming, ShotTiming } from './render/types';
import { assembleVideo } from './video/ffmpeg';
import { reviewRender, type QaReport } from './qa/review';
import { buildPublishingAssets, type PublishingAssets } from './publish/assets';
import type { CaptionCue } from './anim/captions';

export type Stage =
  | 'concepts'
  | 'script'
  | 'narration'
  | 'audio'
  | 'render'
  | 'encode'
  | 'review'
  | 'publish'
  | 'done'
  | 'error';

export interface PipelineEvent {
  stage: Stage;
  percent: number;
  message: string;
  warnings?: string[];
}

export interface PipelineOptions {
  dataDir: string;
  projectId: string;
  seed?: number;
  onEvent?: (e: PipelineEvent) => void;
  voice?: string;
  width?: number;
  height?: number;
  fps?: number;
  chromePath?: string;
  useLlm?: boolean;
  /** AI endpoint overrides from Settings */
  ai?: Partial<AiConfig>;
  signal?: AbortSignal;
  narrationProvider?: NarrationProviderId;
  apiKey?: string;
  /** speech rate multiplier applied to the provider request */
  narrationRate?: number;
  /** sceneId -> audio file the user supplied for that line */
  manualFiles?: Record<string, string>;
  /** run the vision-model visual review (default: on when AI is enabled) */
  vision?: boolean;
}

const emit = (opts: PipelineOptions, stage: Stage, percent: number, message: string) =>
  opts.onEvent?.({ stage, percent, message });

/* ------------------------------------------------------------------ */
/* Concepts                                                            */
/* ------------------------------------------------------------------ */

export async function generateConceptsPipeline(
  idea: string,
  opts: PipelineOptions,
): Promise<{ concepts: Concept[]; provider: 'local-engine' | 'local-llm'; detail: string }> {
  const subject = normalizeIdea(idea);
  emit(opts, 'concepts', 10, 'Reading your idea');
  if (opts.useLlm !== false) {
    const cfg = aiConfig(opts.ai);
    const probe = await probeAi(cfg, 2500);
    if (probe.reachable) {
      try {
        emit(opts, 'concepts', 40, `Asking ${probe.model} for five angles`);
        const raw = await aiJson<unknown>(ConceptsPrompt.system, ConceptsPrompt.user(idea), {
          cfg: { ...cfg, model: probe.model }, temperature: 0.95,
        });
        const concepts = validateConceptList(raw);
        if (concepts) {
          emit(opts, 'concepts', 100, 'Five concepts ready');
          return { concepts, provider: 'local-llm', detail: probe.detail };
        }
      } catch {
        /* fall through to the deterministic engine, reported below */
      }
    }
  }
  const concepts = generateConcepts(subject, opts.seed);
  emit(opts, 'concepts', 100, 'Five concepts ready');
  return { concepts, provider: 'local-engine', detail: 'built-in story engine (no local model needed)' };
}

/* ------------------------------------------------------------------ */
/* Script + storyboard                                                 */
/* ------------------------------------------------------------------ */

export async function buildStoryboard(
  idea: string,
  concept: Concept,
  opts: PipelineOptions & { scriptLines?: string[]; script?: ScriptDraft; characters?: Storyboard['characters'] },
): Promise<{ storyboard: Storyboard; provider: 'local-engine' | 'local-llm'; issues: string[]; script: ScriptDraft }> {
  emit(opts, 'script', 15, 'Writing the script');
  const cfg = opts.ai ? aiConfig(opts.ai) : undefined;
  const draft = opts.script
    ?? (opts.scriptLines?.length
      ? { title: concept.title, lines: opts.scriptLines, source: 'ai' as const, provider: 'approved script', detail: 'script approved by the user', issues: [] }
      : await writeScript(idea, concept, { cfg, useAi: opts.useLlm !== false }));
  emit(opts, 'script', 55, `${draft.lines.length} lines (${draft.source === 'ai' ? draft.provider : 'built-in engine'})`);
  const result = await buildStoryboardFromScript(idea, concept, draft, {
    seed: opts.seed, cfg, useAi: opts.useLlm !== false, characters: opts.characters,
  });
  const provider = result.source === 'ai' || draft.source === 'ai' ? 'local-llm' : 'local-engine';
  const shots = result.storyboard.scenes.reduce((n, s) => n + s.shots.length, 0);
  const sets = new Set(result.storyboard.scenes.flatMap((s) => s.shots.map((sh) => sh.environment)));
  emit(opts, 'script', 100, `${shots} shots across ${sets.size} sets, ${result.storyboard.characters.length} characters`);
  return { storyboard: result.storyboard, provider, issues: result.issues, script: { ...draft, issues: [...draft.issues, ...result.issues] } };
}

/* ------------------------------------------------------------------ */
/* Full render                                                         */
/* ------------------------------------------------------------------ */

export interface RenderOutput {
  videoPath: string;
  audioPath: string;
  framesDir: string;
  payload: RenderPayload;
  renderResult: RenderResult;
  mix: MixResult;
  qa: QaReport;
  attempts: number;
  warnings: string[];
}

export async function renderStoryboard(
  idea: string,
  storyboard: Storyboard,
  opts: PipelineOptions,
): Promise<RenderOutput> {
  const fps = opts.fps ?? storyboard.meta.fps;
  const width = opts.width ?? storyboard.meta.width;
  const height = opts.height ?? storyboard.meta.height;
  const projectDir = path.join(opts.dataDir, 'projects', opts.projectId);
  const audioDir = path.join(projectDir, 'audio');
  fs.mkdirSync(audioDir, { recursive: true });
  const warnings: string[] = [];

  // --- narration -----------------------------------------------------
  const requestedProvider = opts.narrationProvider ?? 'piper';
  let provider = providerFor(requestedProvider, opts.dataDir);
  let providerInfo = await provider.info();
  if (!providerInfo.available) {
    warnings.push(`${providerInfo.label} unavailable (${providerInfo.detail}); using Windows voices.`);
    provider = new SapiProvider();
    providerInfo = await provider.info();
  }
  const voice = opts.voice || providerInfo.voices[0]?.id;
  if (!providerInfo.available) warnings.push('No narration voice available; rendering with captions and music only.');
  const voiceLabel = `${providerInfo.id}:${voice ?? 'default'}`;

  const narrationDurations = new Map<string, number>();
  const narrationPaths = new Map<string, string>();
  const scenes = storyboard.scenes.map((s) => ({ ...s }));
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    emit(opts, 'narration', 5 + (i / scenes.length) * 45, `Narrating line ${i + 1} of ${scenes.length}`);
    if (!providerInfo.available || !scene.narration.text.trim()) continue;
    const manual = opts.manualFiles?.[scene.id];
    const hash = crypto
      .createHash('sha1')
      .update(`${voiceLabel}|${opts.narrationRate ?? 1}|${manual ?? ''}|${scene.narration.text}`)
      .digest('hex')
      .slice(0, 12);
    const wav = path.join(audioDir, `${hash}.wav`);
    try {
      if (!fs.existsSync(wav)) {
        const audio = await provider.speak({
          text: scene.narration.text,
          outWav: wav,
          voice,
          apiKey: opts.apiKey,
          rate: opts.narrationRate,
          manualFile: opts.manualFiles?.[scene.id],
        });
        fs.writeFileSync(wav, writeWav({ sampleRate: audio.sampleRate, channels: 1, samples: audio.samples }));
        narrationDurations.set(scene.id, audio.samples.length / audio.sampleRate);
      } else {
        const d = readWav(fs.readFileSync(wav));
        narrationDurations.set(scene.id, toMono(d).length / d.sampleRate);
      }
      narrationPaths.set(scene.id, wav);
    } catch (err) {
      // one failed line must not leave the video silent: retry it with the
      // always-available Windows voice and say exactly what happened
      const first = err instanceof Error ? err.message : String(err);
      warnings.push(`Narration failed for line ${i + 1} (${first}); retrying with the Windows voice.`);
      fs.rmSync(wav, { force: true });
      try {
        const fallback = new SapiProvider();
        const audio = await fallback.speak({
          text: scene.narration.text,
          outWav: wav,
          rate: opts.narrationRate,
          manualFile: opts.manualFiles?.[scene.id],
        });
        fs.writeFileSync(wav, writeWav({ sampleRate: audio.sampleRate, channels: 1, samples: audio.samples }));
        narrationDurations.set(scene.id, audio.samples.length / audio.sampleRate);
        narrationPaths.set(scene.id, wav);
      } catch (err2) {
        fs.rmSync(wav, { force: true });
        warnings.push(`Narration still failed for line ${i + 1}: ${err2 instanceof Error ? err2.message : String(err2)}`);
      }
    }
  }

  // --- retime scenes to measured narration ---------------------------
  let cursor = 0;
  const timings: SceneTiming[] = [];
  for (const scene of scenes) {
    const d = narrationDurations.get(scene.id);
    const duration = d ? Math.max(2.6, NARRATION_LEAD + d + 0.55) : Math.max(3.2, scene.duration);
    scene.duration = Number(duration.toFixed(2));
    scene.actions = scene.actions.map((cue) => ({
      ...cue,
      start: Math.min(cue.start, Math.max(0, duration - 0.6)),
      duration: Math.min(cue.duration, Math.max(0.6, duration - cue.start - 0.1)),
    }));
    scene.expressions = scene.expressions.map((cue) => ({
      ...cue,
      start: Math.min(cue.start, Math.max(0, duration - 0.6)),
      duration: Math.min(cue.duration, Math.max(0.6, duration - cue.start - 0.1)),
    }));
    const cues: CaptionCue[] = d
      ? [alignedCue(scene, narrationPaths.get(scene.id), NARRATION_LEAD, d)]
      : [{ text: scene.narration.text, start: 0.35, end: Math.max(1.2, duration - 0.5) }];
    // The narration is the clock: shot boundaries snap to the measured word
    // timings, so a cut lands on the word that motivates it.
    const shotTimings = buildShotTimings(scene.duration, scene.shots, cues[0]?.words ?? []);
    scene.shots.forEach((shot, si) => {
      const st = shotTimings[si];
      if (!st) return;
      const fit = <T extends { start: number; duration: number }>(cue: T): T => ({
        ...cue,
        start: Math.min(cue.start, Math.max(0, st.duration - 0.25)),
        duration: Math.max(0.2, Math.min(cue.duration, st.duration - Math.min(cue.start, Math.max(0, st.duration - 0.25)))),
      });
      shot.actions = shot.actions.map(fit);
      shot.expressions = shot.expressions.map(fit);
    });
    timings.push({ sceneId: scene.id, start: cursor, duration: scene.duration, captions: cues, shots: shotTimings, narrated: !!narrationPaths.get(scene.id), envelope: [] });
    cursor += scene.duration;
  }
  const total = cursor;
  storyboard = { ...storyboard, scenes, meta: { ...storyboard.meta, fps, width, height } };

  // --- audio ---------------------------------------------------------
  emit(opts, 'audio', 55, 'Mixing narration, sound effects and music');
  const sfx = scenes.flatMap((s, i) =>
    s.sfx.map((cue) => ({
      sound: cue.sound,
      at: timings[i].start + cue.at,
      gain: cue.gain,
    })),
  );
  const sceneAudio = scenes.map((s, i) => {
    const wav = narrationPaths.get(s.id);
    if (!wav) return { sceneId: s.id, start: timings[i].start, duration: s.duration };
    const data = readWavSync(wav);
    return { sceneId: s.id, start: timings[i].start, duration: s.duration, narration: data };
  });
  const audioPath = path.join(projectDir, 'audio-mix.wav');
  const mix = mixAudio({
    scenes: sceneAudio,
    sfx,
    music: storyboard.meta.music,
    totalDuration: total,
    fps,
    outWav: audioPath,
    seed: opts.seed,
  });
  for (const t of timings) t.envelope = mix.envelopes[t.sceneId] ?? [];

  // --- frames + encode + review --------------------------------------
  const framesDir = path.join(projectDir, 'frames');
  const videoPath = path.join(projectDir, 'video.mp4');
  let attempts = 0;
  let lastError: Error | null = null;
  let renderResult: RenderResult | null = null;
  let qa: QaReport | null = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    attempts = attempt;
    if (opts.signal?.aborted) throw new Error('Render cancelled');
    const payload: RenderPayload = {
      storyboard,
      timings,
      width,
      height,
      fps,
      seed: opts.seed ?? 1,
      options: attempt === 1 ? undefined : { exposure: 1.25, transitions: false },
    };
    try {
      emit(opts, 'render', 58, attempt === 1 ? 'Rendering frames' : 'Re-rendering with corrected exposure');
      renderResult = await renderFrames(payload, {
        outDir: framesDir,
        signal: opts.signal,
        onLog: (line) => emit(opts, 'render', 60, line),
        onProgress: (done, totalFrames, eta) =>
          emit(
            opts,
            'render',
            60 + (done / totalFrames) * 26,
            `Frame ${done} of ${totalFrames}${eta > 1 ? ` — about ${Math.ceil(eta)}s left` : ''}`,
          ),
      });

      emit(opts, 'encode', 88, 'Encoding MP4');
      await assembleVideo({ framesDir, audioPath, outPath: videoPath, fps });

      emit(opts, 'review', 94, 'Reviewing the render');
      // vision review: sample three real frames and let a vision model judge them
      let vision;
      if (opts.vision !== false && opts.useLlm !== false) {
        emit(opts, 'review', 96, 'Asking a vision model to look at the frames');
        const frames = [];
        const picks = [0.3, 0.75].map((f) => Math.min(Math.max(0, total * f), Math.max(0, total - 0.2)));
        for (let fi = 0; fi < picks.length; fi++) {
          const file = path.join(projectDir, `vision-${fi + 1}.jpg`);
          try {
            frames.push({ at: picks[fi], jpeg: await frameAt(videoPath, picks[fi], file) });
          } catch {
            /* frame grab is best-effort */
          }
        }
        vision = await visionReview({ frames, storyboard, config: opts.ai });
      }
      qa = await reviewRender({ videoPath, storyboard, timings, mix, outDir: projectDir, vision });
      if (qa.ok) break;

      const hasRenderFault = qa.metrics.blackFrameRatio > 0.1 || qa.metrics.meanLuma < 12;
      if (!hasRenderFault || attempt === 2) break;
      warnings.push('Review found a dark/broken render; retrying once with corrected exposure.');
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt === 2) throw lastError;
      warnings.push(`Render attempt ${attempt} failed: ${lastError.message}`);
    }
  }

  if (!renderResult || !qa) throw lastError ?? new Error('Render produced no result');
  emit(opts, 'done', 100, qa.ok ? 'Render passed automatic review' : `Review flagged ${qa.issues.length} issue(s)`);

  return { videoPath, audioPath, framesDir, payload: { storyboard, timings, width, height, fps, seed: opts.seed ?? 1 }, renderResult, mix, qa, attempts, warnings };
}

function readWavSync(file: string) {
  const data = readWav(fs.readFileSync(file));
  return { sampleRate: data.sampleRate, channels: 1, samples: toMono(data) };
}

/**
 * Distribute one narration line's measured time across its shots. Each shot
 * starts on its first covered word, so cuts follow the voice instead of a
 * proportional guess. Falls back to an even split when no words were measured.
 */
function buildShotTimings(sceneDuration: number, shots: Array<{ id: string; wordStart: number; wordEnd: number }>, words: Array<{ start: number }>): ShotTiming[] {
  if (shots.length === 0) return [];
  if (shots.length === 1) return [{ shotId: shots[0].id, start: 0, duration: sceneDuration }];
  const totalWords = Math.max(1, shots[shots.length - 1].wordEnd);
  const bounds: number[] = [0];
  for (let i = 1; i < shots.length; i++) {
    const word = words[shots[i].wordStart];
    const start = word ? word.start - 0.08 : (shots[i].wordStart / totalWords) * sceneDuration;
    bounds.push(clamp(start, 0, sceneDuration));
  }
  bounds.push(sceneDuration);
  const minShot = Math.min(0.6, sceneDuration / shots.length);
  for (let i = 1; i < bounds.length - 1; i++) {
    bounds[i] = clamp(bounds[i], bounds[i - 1] + minShot, sceneDuration - (bounds.length - 1 - i) * minShot);
  }
  return shots.map((shot, i) => ({
    shotId: shot.id,
    start: Number(bounds[i].toFixed(3)),
    duration: Number(Math.max(0.1, bounds[i + 1] - bounds[i]).toFixed(3)),
  }));
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/* ------------------------------------------------------------------ */
/* Publishing pack                                                     */
/* ------------------------------------------------------------------ */

export async function generatePublishing(
  idea: string,
  concept: Concept,
  output: RenderOutput,
  opts: PipelineOptions,
): Promise<PublishingAssets> {
  emit(opts, 'publish', 50, 'Preparing titles, thumbnails and description');
  const dir = path.join(opts.dataDir, 'projects', opts.projectId, 'publish');
  const assets = await buildPublishingAssets(concept, output.payload.storyboard, output.videoPath, dir, idea);
  emit(opts, 'publish', 100, 'Publishing pack ready');
  return assets;
}

/** Word-accurate captions: align the known line to the measured narration. */
function alignedCue(scene: { narration: { text: string } }, wavPath: string | undefined, lead: number, duration: number): CaptionCue {
  if (!wavPath || !fs.existsSync(wavPath)) {
    return { text: scene.narration.text, start: lead, end: lead + duration };
  }
  try {
    const data = readWav(fs.readFileSync(wavPath));
    const aligned = alignScript(scene.narration.text, toMono(data), data.sampleRate);
    return {
      text: scene.narration.text,
      start: lead + Math.max(0, aligned.speechStart - 0.06),
      end: lead + Math.min(duration, aligned.speechEnd + 0.12),
      words: aligned.words.map((w) => ({ word: w.word, start: lead + w.start, end: lead + w.end })),
    };
  } catch {
    return { text: scene.narration.text, start: lead, end: lead + duration };
  }
}
