import type { SfxId } from '../schema';

/** Procedural audio: every sound and music bed is generated here, so the
 *  project needs no licensed audio assets and no network access. */

export const SR = 44100;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function noise(n: number, rand: () => number): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rand() * 2 - 1;
  return out;
}

function lowpass(input: Float32Array, cutoff: number): Float32Array {
  const out = new Float32Array(input.length);
  const rc = 1 / (2 * Math.PI * cutoff);
  const dt = 1 / SR;
  const a = dt / (rc + dt);
  let y = 0;
  for (let i = 0; i < input.length; i++) {
    y += a * (input[i] - y);
    out[i] = y;
  }
  return out;
}

function highpass(input: Float32Array, cutoff: number): Float32Array {
  const lp = lowpass(input, cutoff);
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) out[i] = input[i] - lp[i];
  return out;
}

function env(t: number, attack: number, decay: number): number {
  if (t < attack) return t / Math.max(1e-5, attack);
  return Math.exp(-(t - attack) / Math.max(1e-5, decay));
}

function addInto(target: Float32Array, src: Float32Array, atSec: number, gain = 1) {
  const start = Math.floor(atSec * SR);
  for (let i = 0; i < src.length; i++) {
    const j = start + i;
    if (j < 0 || j >= target.length) continue;
    target[j] += src[i] * gain;
  }
}

function tone(freq: number, dur: number, type: 'sine' | 'saw' | 'square' = 'sine'): Float32Array {
  const n = Math.floor(dur * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const ph = (t * freq) % 1;
    out[i] = type === 'sine' ? Math.sin(2 * Math.PI * freq * t) : type === 'saw' ? ph * 2 - 1 : ph < 0.5 ? 0.8 : -0.8;
  }
  return out;
}

export function generateSfx(kind: SfxId, seed = 1): Float32Array {
  const rand = rng(seed * 7919 + kind.length * 104729);
  switch (kind) {
    case 'whoosh': {
      const dur = 0.42;
      const n = Math.floor(dur * SR);
      let src = noise(n, rand);
      src = highpass(src, 500);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const k = Math.sin(Math.PI * Math.min(1, t / dur));
        // moving band emphasis
        const mod = 0.5 + 0.5 * Math.sin(2 * Math.PI * (2 + 8 * t) * t);
        out[i] = src[i] * k * (0.35 + 0.5 * mod);
      }
      return lowpass(out, 5200);
    }
    case 'pop': {
      const dur = 0.14;
      const n = Math.floor(dur * SR);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const f = 720 - 380 * Math.min(1, t / dur);
        out[i] = Math.sin(2 * Math.PI * f * t) * env(t, 0.004, 0.05) * 0.6;
      }
      return out;
    }
    case 'thud': {
      const dur = 0.36;
      const n = Math.floor(dur * SR);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        out[i] = (Math.sin(2 * Math.PI * (72 - 28 * Math.min(1, t / dur)) * t) * 0.8 + (rand() * 2 - 1) * 0.12) * env(t, 0.006, 0.12);
      }
      return lowpass(out, 400);
    }
    case 'sparkle': {
      const dur = 0.8;
      const out = new Float32Array(Math.floor(dur * SR));
      const notes = [1046, 1318, 1568, 2093];
      notes.forEach((f, i) => addInto(out, tone(f, 0.35).map((v, j) => v * env(j / SR, 0.003, 0.09) * 0.22), i * 0.075));
      return out;
    }
    case 'alarm': {
      const dur = 0.9;
      const n = Math.floor(dur * SR);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const f = Math.floor(t / 0.22) % 2 === 0 ? 660 : 880;
        out[i] = Math.sin(2 * Math.PI * f * t) * 0.28 * (Math.floor(t / 0.22) < 4 ? 1 : 0);
      }
      return lowpass(out, 2400);
    }
    case 'door': {
      const dur = 1.0;
      const n = Math.floor(dur * SR);
      const src = lowpass(noise(n, rand), 1400);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const creak = Math.sin(2 * Math.PI * (180 + 60 * Math.sin(t * 7)) * t) * 0.13;
        out[i] = (src[i] * 0.28 + creak) * env(t, 0.05, 0.5);
      }
      return out;
    }
    case 'rumble': {
      const dur = 1.6;
      const n = Math.floor(dur * SR);
      const src = lowpass(lowpass(noise(n, rand), 120), 120);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = src[i] * 3.2 * Math.min(1, i / (0.2 * SR)) * Math.min(1, (n - i) / (0.4 * SR));
      return out;
    }
    case 'click': {
      const n = Math.floor(0.06 * SR);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = (rand() * 2 - 1) * Math.exp(-i / (0.006 * SR)) * 0.5;
      return highpass(out, 1600);
    }
    case 'cash': {
      const out = new Float32Array(Math.floor(0.65 * SR));
      addInto(out, tone(1568, 0.5).map((v, j) => v * env(j / SR, 0.002, 0.16) * 0.24), 0);
      addInto(out, tone(2093, 0.5).map((v, j) => v * env(j / SR, 0.002, 0.2) * 0.18), 0.08);
      addInto(out, lowpass(noise(Math.floor(0.08 * SR), rand), 3000).map((v) => v * 0.12), 0.02);
      return out;
    }
    case 'engine': {
      const dur = 2.0;
      const n = Math.floor(dur * SR);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const f = 54 + Math.sin(t * 2.2) * 3;
        const ph = (t * f) % 1;
        out[i] = (ph * 2 - 1) * 0.14 * Math.min(1, i / (0.3 * SR)) * Math.min(1, (n - i) / (0.5 * SR));
      }
      return lowpass(out, 320);
    }
    case 'hit': {
      const n = Math.floor(0.25 * SR);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        out[i] = ((rand() * 2 - 1) * 0.35 + Math.sin(2 * Math.PI * 110 * t) * 0.4) * env(t, 0.003, 0.06);
      }
      return lowpass(out, 2600);
    }
    case 'crowd': {
      const dur = 2.2;
      const n = Math.floor(dur * SR);
      const src = highpass(lowpass(noise(n, rand), 2200), 300);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const wobble = 0.6 + 0.4 * Math.sin(t * 9) * Math.sin(t * 2.3);
        out[i] = src[i] * 0.16 * wobble * Math.min(1, i / (0.3 * SR)) * Math.min(1, (n - i) / (0.6 * SR));
      }
      return out;
    }
    default:
      return new Float32Array(Math.floor(0.1 * SR));
  }
}

const PROGRESSIONS: Record<string, number[][]> = {
  curious: [
    [0, 3, 7, 10],
    [5, 8, 12, 15],
    [3, 7, 10, 14],
    [-2, 2, 5, 9],
  ],
  driving: [
    [0, 3, 7, 10],
    [0, 3, 7, 10],
    [-4, 0, 3, 7],
    [-2, 2, 5, 9],
  ],
  warm: [
    [0, 4, 7, 11],
    [-3, 2, 5, 9],
    [-5, 0, 4, 7],
    [-1, 2, 7, 11],
  ],
  tense: [
    [0, 1, 7, 8],
    [0, 1, 7, 8],
    [-2, 5, 6, 12],
    [-2, 3, 6, 10],
  ],
  none: [[0, 0, 0, 0]],
};

/** Sparse atmospheric bed: pad + plucked arpeggio, no percussion. */
export function generateMusic(mood: string, durationSec: number, seed = 3): Float32Array {
  const n = Math.max(1, Math.floor(durationSec * SR));
  const out = new Float32Array(n);
  const prog = PROGRESSIONS[mood] ?? PROGRESSIONS.curious;
  const root = 110; // A2
  const chordLen = 4.0;
  const barCount = Math.ceil(durationSec / chordLen);
  const rand = rng(seed * 31 + 7);

  for (let bar = 0; bar < barCount; bar++) {
    const chord = prog[bar % prog.length];
    const at = bar * chordLen;
    // pad
    for (const semi of chord) {
      const f = root * Math.pow(2, semi / 12);
      const pad = tone(f, chordLen + 0.6, 'sine');
      const pad2 = tone(f * 1.003, chordLen + 0.6, 'sine');
      const mix = new Float32Array(pad.length);
      for (let i = 0; i < pad.length; i++) {
        const t = i / SR;
        const a = Math.min(1, t / 0.9);
        const d = Math.min(1, (chordLen + 0.6 - t) / 0.9);
        mix[i] = (pad[i] * 0.5 + pad2[i] * 0.5) * a * d * 0.055;
      }
      addInto(out, lowpass(mix, 900), at);
    }
    // arpeggio plucks on the beat
    for (let beat = 0; beat < 8; beat++) {
      if (rand() > (mood === 'tense' ? 0.42 : 0.62)) continue;
      const semi = chord[beat % chord.length] + 12;
      const f = root * Math.pow(2, semi / 12);
      const dur = 0.5;
      const pluck = tone(f, dur, 'sine');
      for (let i = 0; i < pluck.length; i++) {
        const t = i / SR;
        pluck[i] *= env(t, 0.004, 0.14) * 0.055;
      }
      addInto(out, pluck, at + beat * (chordLen / 8));
    }
  }
  // global fade in/out
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const fade = Math.min(1, t / 1.2) * Math.min(1, (durationSec - t) / 1.6);
    out[i] *= Math.max(0, fade);
  }
  return out;
}
