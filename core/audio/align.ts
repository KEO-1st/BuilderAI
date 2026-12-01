/**
 * Word-level alignment of a known script to recorded narration.
 *
 * No speech model is required: we detect voiced regions from the energy
 * envelope (adaptive threshold, hysteresis, minimum pause/segment lengths) and
 * distribute the script's words over those regions by syllable weight. This is
 * exact enough for word-by-word captions and mouth movement because the text is
 * known — it never guesses words, only where each one lands.
 */
import type { WordCue } from '../anim/captions';

export interface AlignedScript {
  words: WordCue[];
  /** first and last voiced sample, seconds */
  speechStart: number;
  speechEnd: number;
  /** 0..1, how much of the clip is voiced */
  voicedRatio: number;
  segments: Array<{ start: number; end: number }>;
}

const FRAME = 0.01; // 10 ms analysis hop

function rmsFrames(samples: Float32Array, sampleRate: number) {
  const hop = Math.max(1, Math.round(sampleRate * FRAME));
  const n = Math.ceil(samples.length / hop);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i * hop;
    const b = Math.min(samples.length, a + hop);
    let sum = 0;
    for (let j = a; j < b; j++) sum += samples[j] * samples[j];
    out[i] = Math.sqrt(sum / Math.max(1, b - a));
  }
  return out;
}

function percentile(values: Float32Array, p: number): number {
  if (values.length === 0) return 0;
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)))];
}

/** Voiced speech segments, ignoring breaths and room tone. */
export function speechSegments(samples: Float32Array, sampleRate: number): Array<{ start: number; end: number }> {
  const frames = rmsFrames(samples, sampleRate);
  const loud = percentile(frames, 0.95);
  if (loud <= 0) return [];
  const on = Math.max(0.008, loud * 0.16);
  const off = on * 0.62;
  const segments: Array<{ start: number; end: number }> = [];
  let active = false;
  let start = 0;
  let quiet = 0;
  for (let i = 0; i < frames.length; i++) {
    const v = frames[i];
    if (!active) {
      if (v > on) { active = true; start = i; quiet = 0; }
    } else {
      if (v < off) {
        quiet++;
        if (quiet > 18) { // 180 ms of quiet closes a segment
          const end = i - quiet;
          if ((end - start) * FRAME >= 0.06) segments.push({ start: start * FRAME, end: end * FRAME });
          active = false;
          quiet = 0;
        }
      } else quiet = 0;
    }
  }
  if (active) {
    const end = frames.length;
    if ((end - start) * FRAME >= 0.06) segments.push({ start: start * FRAME, end: end * FRAME });
  }
  // bridge very short gaps (stops inside a sentence)
  const merged: Array<{ start: number; end: number }> = [];
  for (const s of segments) {
    const prev = merged[merged.length - 1];
    if (prev && s.start - prev.end < 0.12) prev.end = s.end;
    else merged.push({ ...s });
  }
  return merged;
}

const syllables = (word: string) => {
  const w = word.toLowerCase().replace(/[^a-z0-9']/g, '');
  if (!w) return 1;
  const groups = w.replace(/[^aeiouy]+/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.min(6, groups || 1));
};

/**
 * Align the script words to the clips's voiced segments. Words are spread across
 * segments by syllable count and across each segment by the same weights, so a
 * long word occupies more of the audio than "a" does.
 */
export function alignScript(text: string, samples: Float32Array, sampleRate: number): AlignedScript {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const segments = speechSegments(samples, sampleRate);
  const voiced = segments.reduce((a, s) => a + (s.end - s.start), 0);
  const total = samples.length / sampleRate;
  if (words.length === 0 || segments.length === 0) {
    // fall back to an even spread over the clip so captions still work
    const start = 0.12;
    const end = Math.max(start + 0.4, total - 0.08);
    return {
      words: evenWords(words, start, end),
      speechStart: start,
      speechEnd: end,
      voicedRatio: 0,
      segments,
    };
  }
  const weights = words.map(syllables);
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  // assign words to segments, in order, by share of the voiced duration
  const perSegment: Array<{ seg: { start: number; end: number }; from: number; to: number }> = [];
  let wi = 0;
  let acc = 0;
  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si];
    acc += (seg.end - seg.start) / Math.max(1e-6, voiced);
    const target = si === segments.length - 1 ? weights.length : Math.max(1, Math.round(acc * totalWeight));
    let sum = 0;
    const from = wi;
    while (wi < weights.length && (wi - from === 0 || sum < target - 0.5) && wi < weights.length) {
      sum += weights[wi];
      wi++;
      if (sum >= target - 0.5) break;
    }
    const to = wi;
    perSegment.push({ seg, from, to });
  }
  // any leftover words go to the last segment
  const last = perSegment[perSegment.length - 1];
  if (last && last.to < words.length) last.to = words.length;

  const out: WordCue[] = [];
  for (const { seg, from, to } of perSegment) {
    if (to <= from) continue;
    const chunk = words.slice(from, to);
    const w = weights.slice(from, to);
    const span = seg.end - seg.start;
    const sum = w.reduce((a, b) => a + b, 0) || 1;
    let t = seg.start;
    chunk.forEach((word, i) => {
      const d = (w[i] / sum) * span;
      out.push({ word, start: +t.toFixed(3), end: +(t + d).toFixed(3) });
      t += d;
    });
  }
  return {
    words: out,
    speechStart: segments[0].start,
    speechEnd: segments[segments.length - 1].end,
    voicedRatio: voiced / Math.max(1e-6, total),
    segments,
  };
}

function evenWords(words: string[], start: number, end: number): WordCue[] {
  const span = Math.max(0.2, end - start);
  const weights = words.map(syllables);
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  let t = start;
  return words.map((word, i) => {
    const d = (weights[i] / sum) * span;
    const cue = { word, start: +t.toFixed(3), end: +(t + d).toFixed(3) };
    t += d;
    return cue;
  });
}
