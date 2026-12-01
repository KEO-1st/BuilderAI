import type { CaptionStyle } from '../schema';
import { clamp } from './math';

export interface CaptionCue {
  text: string;
  start: number;
  end: number;
  /** measured word timings from the narration audio (absolute scene time) */
  words?: WordCue[];
}

export interface WordCue {
  word: string;
  start: number;
  end: number;
}

/** Split a caption cue into word-level timings proportional to word length. */
export function wordsForCue(cue: CaptionCue): WordCue[] {
  if (cue.words?.length) {
    // keep only words still present after the user edits a line
    const edited = cue.text.trim().split(/\s+/).filter(Boolean);
    if (edited.length === cue.words.length) return cue.words;
  }
  const words = cue.text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const weights = words.map((w) => Math.max(2, w.replace(/[^a-zA-Z0-9]/g, '').length) + 1);
  const total = weights.reduce((a, b) => a + b, 0);
  const span = Math.max(0.2, cue.end - cue.start);
  let cursor = cue.start;
  return words.map((word, i) => {
    const d = (weights[i] / total) * span;
    const w: WordCue = { word, start: cursor, end: cursor + d };
    cursor += d;
    return w;
  });
}

/**
 * Word-by-word captions in the reference style: bold uppercase, heavy black
 * outline and a hard drop shadow, bottom-centre, 1-2 words on screen.
 */
export function drawCaptions(
  ctx: CanvasRenderingContext2D,
  words: WordCue[],
  t: number,
  style: CaptionStyle,
  width: number,
  height: number,
) {
  if (style.mode === 'none' || words.length === 0) return;
  const active = words.filter((w) => t >= w.start - 0.03 && t <= w.end + 0.06);
  if (active.length === 0) return;
  const text = active
    .slice(style.mode === 'word' ? 0 : 0)
    .map((w) => (style.uppercase ? w.word.toUpperCase() : w.word))
    .join(' ');

  const scale = height / 1920;
  const size = style.fontSize * scale;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${size}px "Arial Black", "Segoe UI Black", Impact, Arial, sans-serif`;
  const x = width / 2;
  const y = height * style.y;
  const stroke = style.strokeWidth * scale;

  // hard shadow
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.fillText(text, x + stroke * 0.55, y + stroke * 0.6);
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = stroke;
  ctx.strokeStyle = '#000000';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Film grain + vignette + fade overlay, drawn after the 3D frame. */
export function drawGrade(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  opts: { vignette: number; grain: number; fade: number },
) {
  const { vignette, grain, fade } = opts;
  if (vignette > 0.01) {
    const grd = ctx.createRadialGradient(width / 2, height * 0.45, height * 0.18, width / 2, height * 0.5, height * 0.78);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, `rgba(0,0,0,${clamp(vignette, 0, 1) * 0.85})`);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, width, height);
  }
  if (grain > 0.01) {
    // cheap deterministic grain: sparse noise tiles, avoids per-pixel JS cost
    const count = Math.floor(220 * clamp(grain, 0, 1));
    ctx.save();
    ctx.globalAlpha = 0.05 + grain * 0.06;
    for (let i = 0; i < count; i++) {
      const n = (i * 9301 + Math.floor(time * 37) * 233 + 49297) % 233280;
      const r = n / 233280;
      const x = (r * width * 7.13 + i * 53) % width;
      const y = (r * height * 3.71 + i * 97 + time * 61) % height;
      ctx.fillStyle = i % 2 ? '#ffffff' : '#000000';
      ctx.fillRect(x, y, 2.5, 2.5);
    }
    ctx.restore();
  }
  if (fade > 0.001) {
    ctx.fillStyle = `rgba(0,0,0,${clamp(fade, 0, 1)})`;
    ctx.fillRect(0, 0, width, height);
  }
}
