import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { visionReview } from '../core/qa/vision';
import { generateConcepts, conceptToStoryboard } from '../core/story/engine';

const video = process.argv[2];
const dir = path.join('media', 'visionframes');
fs.mkdirSync(dir, { recursive: true });
const frames = [4, 12].map((t) => {
  const out = path.join(dir, `f${t}.jpg`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', video, '-frames:v', '1', '-vf', 'scale=384:-2', out]);
  return { at: t, jpeg: fs.readFileSync(out) };
});
const concepts = generateConcepts('the night shift cashier who found a message in the receipt roll');
const board = conceptToStoryboard(concepts[0], 'the night shift cashier who found a message in the receipt roll');
visionReview({ frames, storyboard: board, timeoutMs: 600000 }).then((r) => {
  console.log(r.status, r.provider, r.detail);
  r.findings.forEach((f) => console.log(' -', f.code, f.message));
});
