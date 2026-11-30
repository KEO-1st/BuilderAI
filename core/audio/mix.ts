import fs from 'node:fs';
import path from 'node:path';
import type { SfxId } from '../schema';
import { resample, writeWav, envelope as rmsEnvelope, type AudioData } from './wav';
import { SR, generateMusic, generateSfx } from './synth';

export const NARRATION_LEAD = 0.22;

export interface SceneAudioInput {
  sceneId: string;
  /** scene start on the master timeline */
  start: number;
  duration: number;
  narration?: AudioData;
}

export interface SfxInput {
  sound: SfxId;
  at: number;
  gain: number;
}

export interface MixInput {
  scenes: SceneAudioInput[];
  sfx: SfxInput[];
  music: string;
  totalDuration: number;
  fps: number;
  outWav: string;
  seed?: number;
}

export interface MixResult {
  path: string;
  duration: number;
  sampleRate: number;
  peak: number;
  rms: number;
  narrationRms: number;
  envelopes: Record<string, number[]>;
}

export function mixAudio(input: MixInput): MixResult {
  const rate = SR;
  const total = Math.max(0.5, input.totalDuration);
  const n = Math.ceil(total * rate);
  const narration = new Float32Array(n);
  const sfxBus = new Float32Array(n);

  let narrationSum = 0;
  let narrationCount = 0;

  for (const scene of input.scenes) {
    if (!scene.narration) continue;
    const mono = resample(scene.narration.samples, scene.narration.sampleRate, rate);
    const start = Math.floor((scene.start + NARRATION_LEAD) * rate);
    for (let i = 0; i < mono.length; i++) {
      const j = start + i;
      if (j < 0 || j >= n) continue;
      narration[j] += mono[i] * 1.0;
      narrationSum += Math.abs(mono[i]);
      narrationCount++;
    }
  }

  for (const cue of input.sfx) {
    const clip = generateSfx(cue.sound, 17 + cue.sound.length);
    const start = Math.floor(cue.at * rate);
    for (let i = 0; i < clip.length; i++) {
      const j = start + i;
      if (j < 0 || j >= n) continue;
      sfxBus[j] += clip[i] * cue.gain * 0.8;
    }
  }

  const music = input.music === 'none' ? new Float32Array(n) : generateMusic(input.music, total, input.seed ?? 5);
  const musicBus = new Float32Array(n);
  // smooth narration activity used to duck the bed
  let duck = 1;
  const duckCoef = 1 - Math.exp(-1 / (0.25 * rate));
  for (let i = 0; i < n; i++) {
    const target = Math.abs(narration[i]) > 0.02 ? 0.35 : 1;
    duck += (target - duck) * duckCoef;
    musicBus[i] = (music[i] ?? 0) * 0.95 * duck;
  }

  const master = new Float32Array(n);
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    // gentle tanh saturation keeps dialogue clear while avoiding digital clipping
    const v = Math.tanh((narration[i] * 1.0 + sfxBus[i] * 0.6 + musicBus[i] * 0.55) * 1.05);
    master[i] = v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
    sumSq += v * v;
  }
  const norm = peak > 0.0001 ? 0.92 / peak : 1;
  for (let i = 0; i < n; i++) master[i] = Math.tanh(master[i] * norm * 1.02) * 0.95;

  fs.mkdirSync(path.dirname(input.outWav), { recursive: true });
  fs.writeFileSync(input.outWav, writeWav({ sampleRate: rate, channels: 1, samples: master }));

  // per-scene mouth envelopes, measured from the narration track only
  const envelopes: Record<string, number[]> = {};
  for (const scene of input.scenes) {
    const s0 = Math.floor(scene.start * rate);
    const s1 = Math.min(n, Math.floor((scene.start + scene.duration) * rate));
    const slice = narration.subarray(Math.max(0, s0), Math.max(1, s1));
    envelopes[scene.sceneId] = rmsEnvelope(slice, rate, input.fps);
  }

  return {
    path: input.outWav,
    duration: total,
    sampleRate: rate,
    peak,
    rms: Math.sqrt(sumSq / n),
    narrationRms: narrationCount ? narrationSum / narrationCount : 0,
    envelopes,
  };
}
