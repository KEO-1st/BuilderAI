import { headTex, bodyTex, eyesTex, browsTex, mouthTex, hatTex, accTex, EXPR, type PartTex } from '../core/anim/card/parts';
import { registerCharacter } from '../core/anim/card/fromspec';
import { generateConcepts, conceptToStoryboard } from '../core/story/engine';

const idea = 'the night shift cashier who found a message in the receipt roll';
const board = conceptToStoryboard(generateConcepts(idea)[0], idea);
const spec = board.characters[0];
const who = registerCharacter(spec);
const parts: PartTex[] = [
  bodyTex(who, 'front'), headTex(who, 'front'), eyesTex(EXPR.neutral.e), browsTex(EXPR.neutral.b),
  mouthTex(EXPR.neutral.m, 'M'), accTex(who),
];
const hat = hatTex(who, 'front');
if (hat) parts.push(hat);

const W = 1400, H = 1000;
const canvas = document.createElement('canvas');
canvas.width = W; canvas.height = H;
document.body.append(canvas);
const v = canvas.getContext('2d')!;
v.fillStyle = '#2b2b33'; v.fillRect(0, 0, W, H);
let x = 10;
for (const p of parts) {
  const img = p.tex.image as HTMLCanvasElement;
  const k = Math.min(260 / p.w, 300 / p.h) * 0.9;
  v.strokeStyle = '#666'; v.strokeRect(x, 20, p.w * k, p.h * k);
  v.drawImage(img, x, 20, p.w * k, p.h * k);
  v.fillStyle = '#fff'; v.font = '14px sans-serif';
  v.fillText(`${p.key.slice(0, 28)} ${p.w.toFixed(2)}x${p.h.toFixed(2)}`, x, 335);
  x += p.w * k + 12;
  if (x > W - 200) { x = 10; }
}
(window as any).__done = true;
