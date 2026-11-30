import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { Concept, Storyboard } from '../schema';
import { normalizeIdea } from '../story/engine';

export interface ThumbnailIdea {
  id: string;
  path: string;
  time: number;
  caption: string;
  rationale: string;
}

export interface PublishingAssets {
  titles: string[];
  description: string;
  tags: string[];
  thumbnails: ThumbnailIdea[];
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.BUILDERAI_FFMPEG || 'ffmpeg', args, { windowsHide: true });
    let err = '';
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.slice(-600)))));
  });
}

async function grabFrame(video: string, time: number, out: string): Promise<void> {
  await runFfmpeg([
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    time.toFixed(2),
    '-i',
    video,
    '-frames:v',
    '1',
    '-q:v',
    '2',
    out,
  ]);
}

/**
 * Publishing pack derived from the approved storyboard. Thumbnails are real
 * frames from the finished video, picked at the hook, the turn and the payoff.
 */
export async function buildPublishingAssets(
  concept: Concept,
  storyboard: Storyboard,
  videoPath: string,
  outDir: string,
  ideaText: string,
): Promise<PublishingAssets> {
  const subject = normalizeIdea(ideaText);
  fs.mkdirSync(outDir, { recursive: true });

  const hookBeat = concept.beats[0] ?? storyboard.scenes[0]?.narration.text ?? '';
  const turnBeat = concept.beats[4] ?? '';
  const titles = [
    concept.title.length <= 90 ? concept.title : `${concept.title.slice(0, 87)}...`,
    `Why ${subject} Works Exactly Like This`,
    `The ${subject.split(' ').slice(0, 4).join(' ')} Nobody Explains`,
  ].map((t) => t.replace(/\s+/g, ' ').trim());

  const description = [
    concept.logline,
    '',
    `${hookBeat}`,
    `${concept.twist}`,
    '',
    `An original animated short produced with BuilderAI.`,
  ]
    .filter((l) => l !== undefined)
    .join('\n');

  const stop = new Set(['the', 'a', 'an', 'and', 'of', 'in', 'on', 'to', 'why', 'how', 'with', 'for', 'this', 'that', 'is']);
  const keywords = Array.from(
    new Set(
      `${subject} ${concept.title} ${concept.tone} animated short explainer`
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2 && !stop.has(w)),
    ),
  );
  const tags = [...keywords.slice(0, 14), 'animated', 'shorts', 'explainer'];

  const times = storyboard.scenes.length
    ? [0.35, 0.55, 0.78].map((f) => {
        const total = storyboard.scenes.reduce((a, s) => a + s.duration, 0);
        return Math.min(total - 0.3, Math.max(0.4, total * f));
      })
    : [1, 2, 3];

  const thumbs: ThumbnailIdea[] = [];
  const labels = [concept.hook, concept.twist, concept.beats[concept.beats.length - 1] ?? concept.logline];
  const rationale = ['Hook frame', 'Turn frame', 'Payoff frame'];
  for (let i = 0; i < 3; i++) {
    const out = path.join(outDir, `thumbnail-${i + 1}.jpg`);
    try {
      await grabFrame(videoPath, times[i], out);
    } catch {
      continue;
    }
    if (!fs.existsSync(out)) continue;
    thumbs.push({
      id: `thumb-${i + 1}`,
      path: out,
      time: Number(times[i].toFixed(2)),
      caption: (labels[i] || concept.title).slice(0, 80),
      rationale: rationale[i],
    });
  }

  return { titles, description, tags, thumbnails: thumbs };
}
