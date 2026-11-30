import * as THREE from 'three';

/** Procedural set textures so surfaces read as materials rather than flat boxes. */

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable');
  return [c, ctx];
}

function finish(c: HTMLCanvasElement, repeat: [number, number] = [1, 1]): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 4;
  return tex;
}

function hash(x: number, y: number, seed = 0): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

export function woodTexture(base: string, repeat: [number, number] = [2, 2]): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  const plankH = 512 / 6;
  for (let p = 0; p < 6; p++) {
    const y = p * plankH;
    ctx.fillStyle = `rgba(0,0,0,${0.05 + hash(p, 1) * 0.09})`;
    ctx.fillRect(0, y, 512, plankH);
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    // grain
    for (let g = 0; g < 40; g++) {
      const gy = y + hash(g, p) * plankH;
      ctx.strokeStyle = `rgba(0,0,0,${0.03 + hash(g, p, 3) * 0.08})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      for (let x = 0; x <= 512; x += 32) {
        ctx.lineTo(x, gy + Math.sin(x * 0.02 + g) * 2.2);
      }
      ctx.stroke();
    }
    // plank seam
    const seam = hash(p, 9) * 512;
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.moveTo(seam, y);
    ctx.lineTo(seam, y + plankH);
    ctx.stroke();
  }
  return finish(c, repeat);
}

export function plasterTexture(base: string, repeat: [number, number] = [2, 2]): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const x = hash(i, 1) * 512;
    const y = hash(i, 2) * 512;
    ctx.fillStyle = `rgba(0,0,0,${hash(i, 3) * 0.05})`;
    ctx.fillRect(x, y, 2, 2);
  }
  return finish(c, repeat);
}

export function tileTexture(a: string, b: string, repeat: [number, number] = [4, 4]): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  const n = 4;
  const s = 512 / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      ctx.fillStyle = (i + j) % 2 ? a : b;
      ctx.fillRect(i * s, j * s, s, s);
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(i * s, j * s, s, s);
    }
  }
  return finish(c, repeat);
}

export function fabricTexture(base: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 3) {
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    ctx.fillRect(i, 0, 1, 256);
    ctx.fillStyle = 'rgba(0,0,0,0.03)';
    ctx.fillRect(0, i, 256, 1);
  }
  return finish(c);
}

export interface SignStyle {
  bg: string;
  fg: string;
  border?: string;
  font?: string;
  size?: number;
  align?: CanvasTextAlign;
}

/** Readable signage: the reference sets are full of labelled objects. */
export function signTexture(lines: string[], style: SignStyle, w = 512, h = 256): THREE.CanvasTexture {
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, w, h);
  if (style.border) {
    ctx.strokeStyle = style.border;
    ctx.lineWidth = Math.max(4, w * 0.02);
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
  }
  ctx.fillStyle = style.fg;
  ctx.textAlign = style.align ?? 'center';
  ctx.textBaseline = 'middle';
  const size = style.size ?? Math.min(h / (lines.length + 0.6), w / 9);
  ctx.font = `900 ${size}px "Arial Black", "Segoe UI Black", Impact, Arial, sans-serif`;
  const total = lines.length * size * 1.08;
  lines.forEach((line, i) => {
    const y = h / 2 - total / 2 + size * 0.62 + i * size * 1.08;
    ctx.fillText(line, style.align === 'left' ? w * 0.05 : w / 2, y, w * 0.9);
  });
  return finish(c);
}

export function screenTexture(title: string, accent = '#5aa9d8'): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 320);
  ctx.fillStyle = '#0b1319';
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = 'rgba(90,169,216,0.35)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 320; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  ctx.fillStyle = accent;
  ctx.font = '700 34px "Segoe UI", Arial, sans-serif';
  ctx.fillText(title, 24, 58);
  ctx.fillStyle = 'rgba(180,220,240,0.75)';
  ctx.fillRect(24, 92, 300, 8);
  ctx.fillRect(24, 116, 220, 8);
  ctx.fillRect(24, 140, 340, 8);
  ctx.fillStyle = 'rgba(90,169,216,0.8)';
  ctx.beginPath();
  ctx.moveTo(24, 240);
  for (let x = 0; x < 300; x += 12) {
    ctx.lineTo(24 + x, 240 - Math.abs(Math.sin(x * 0.08)) * 60);
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();
  return finish(c);
}

export function posterTexture(title: string, sub: string, bg: string, fg: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(384, 512);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 384, 512);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.font = '900 54px "Arial Black", Arial, sans-serif';
  const words = title.toUpperCase().split(' ');
  words.slice(0, 3).forEach((w, i) => ctx.fillText(w, 192, 120 + i * 62, 340));
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(40, 330, 304, 120);
  ctx.fillStyle = fg;
  ctx.font = '600 26px "Segoe UI", Arial, sans-serif';
  ctx.fillText(sub.slice(0, 34), 192, 400, 300);
  return finish(c);
}
