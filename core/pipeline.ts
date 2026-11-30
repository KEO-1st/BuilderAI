import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Concept, Storyboard } from './schema';
import { validateStoryboard } from './schema';
import { conceptToStoryboard, generateConcepts, normalizeIdea, validateConceptList } from './story/engine';
import { llmJson, probeLlm } from './story/llm';
import { ConceptsPrompt, StoryboardPrompt } from './story/prompts';
import { listVoices } from './audio/tts';
import { readWav, toMono, writeWav } from './audio/wav';
import { SapiProvider, providerFor, type NarrationProviderId } from './audio/providers';
import { mixAudio, NARRATION_LEAD, type MixResult } from './audio/mix';
import { renderFrames } from './render/driver';
import type { RenderPayload, RenderResult, SceneTiming } from './render/types';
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
  signal?: AbortSignal;
  narrationProvider?: NarrationProviderId;
  apiKey?: string;
  /** speech rate multiplier applied to the provider request */
  narrationRate?: number;
  /** sceneId -> audio file the user supplied for that line */
  manualFiles?: Record<string, string>;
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
    const probe = await probeLlm(1500);
    if (probe.available) {
      try {
        emit(opts, 'concepts', 40, `Asking ${probe.model} for five angles`);
        const raw = await llmJson<unknown>(ConceptsPrompt.system, ConceptsPrompt.user(idea));
        const concepts = validateConceptList(raw);
        if (concepts) {
          emit(opts, 'concepts', 100, 'Five concepts ready');
          return { concepts, provider: 'local-llm', detail: probe.detail };
        }
      } catch {
        /* fall through to the deterministic engine */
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
  opts: PipelineOptions,
): Promise<{ storyboard: Storyboard; provider: 'local-engine' | 'local-llm'; issues: string[] }> {
  emit(opts, 'script', 15, 'Writing the script');
  const issues: string[] = [];
  if (opts.useLlm !== false) {
    const probe = await probeLlm(1200);
    if (probe.available) {
      try {
        emit(opts, 'script', 40, 'Drafting the storyboard');
        const raw = await llmJson<unknown>(
          StoryboardPrompt.system,
          StoryboardPrompt.user(idea, concept, conceptToStoryboard(concept, idea, { seed: opts.seed })),
        );
        const check = validateStoryboard(raw);
        if (check.ok) {
          emit(opts, 'script', 100, 'Storyboard validated');
          return { storyboard: check.data!, provider: 'local-llm', issues };
        }
        issues.push(...check.issues.map((i) => `${i.path}: ${i.message}`).slice(0, 6));
      } catch (err) {
        issues.push(err instanceof Error ? err.message : String(err));
      }
    }
  }
  const storyboard = conceptToStoryboard(concept, idea, { seed: opts.seed });
  emit(opts, 'script', 100, `${storyboard.scenes.length} scenes, ${storyboard.characters.length} characters`);
  return { storyboard, provider: 'local-engine', issues };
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
    emit(opts, 'narration', 5 + (i / scenes.length) * 45, `Narrating scene ${i + 1} of ${scenes.length}`);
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
      warnings.push(`Narration failed for scene ${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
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
      ? [{ text: scene.narration.text, start: NARRATION_LEAD, end: NARRATION_LEAD + d }]
      : [{ text: scene.narration.text, start: 0.35, end: Math.max(1.2, duration - 0.5) }];
    timings.push({ sceneId: scene.id, start: cursor, duration: scene.duration, captions: cues, envelope: [] });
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
      qa = await reviewRender({ videoPath, storyboard, timings, mix, outDir: projectDir });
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
