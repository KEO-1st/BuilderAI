import path from 'node:path';
import fs from 'node:fs';
import { validateStoryboard, type Storyboard } from '../core/schema';
import { renderStoryboard, generatePublishing } from '../core/pipeline';
import type { Concept } from '../core/schema';

/**
 * Benchmark scene: a designed character in an elevator, acting on the panel,
 * changing expression, with a camera move and a second insert shot.
 *
 *   node scripts/benchmark.mjs [--width 1080 --height 1920] [--stills]
 */
const raw = {
  version: 1,
  meta: {
    title: 'The Hum in the Shaft',
    conceptId: 'benchmark',
    logline: 'An elevator mechanic explains the sound nobody notices.',
    aspect: 'shorts',
    width: 1080,
    height: 1920,
    fps: 30,
    style: { palette: 'night-city', lineArt: true, grain: 0.16, vignette: 0.3 },
    music: 'curious',
  },
  characters: [
    {
      id: 'lead',
      name: 'Dana',
      role: 'protagonist',
      appearance: {
        headShape: 'heart',
        bodyType: 'slim',
        height: 1.0,
        palette: { skin: '#e8b48b', outfit: '#2f4858', accent: '#d8a24a', hair: '#3a2418' },
        hair: 'tuft',
        accessory: 'glasses',
        eyeStyle: 'round',
        hasMoustache: false,
        hasBeard: false,
        costume: 'worker',
        hat: 'none',
      },
    },
    {
      id: 'ally',
      name: 'Otis',
      role: 'ally',
      appearance: {
        headShape: 'oval',
        bodyType: 'sturdy',
        height: 0.92,
        palette: { skin: '#8d5524', outfit: '#3d4a3a', accent: '#c9c0a4', hair: '#1c1410' },
        hair: 'crop',
        accessory: 'none',
        eyeStyle: 'round',
        hasMoustache: true,
        hasBeard: false,
        costume: 'conductor',
        hat: 'conductor',
      },
    },
  ],
  scenes: [
    {
      id: 's1',
      duration: 8,
      environment: 'elevator',
      timeOfDay: 'night',
      variation: 1,
      lighting: { mood: 'dramatic', keyIntensity: 1.6, ambientIntensity: 0.5, rimIntensity: 1.2 },
      camera: { move: 'push-in', shot: 'medium', focusX: 0.18, focusY: 1.16, focusZ: -0.2, fov: 36 },
      actors: [{ characterId: 'lead', x: -0.12, z: 0.3, facing: -0.3, scale: 1, focus: true }],
      actions: [
        { characterId: 'lead', action: 'press', start: 0.2, duration: 3.2, loop: true },
        { characterId: 'lead', action: 'inspect', start: 3.5, duration: 4.1, loop: false },
      ],
      expressions: [
        { characterId: 'lead', expression: 'confused', start: 0.2, duration: 2.6 },
        { characterId: 'lead', expression: 'surprised', start: 2.9, duration: 1.7 },
        { characterId: 'lead', expression: 'determined', start: 4.7, duration: 3.0 },
      ],
      props: [{ id: 'panel1', kind: 'elevator-panel', x: 0.5, y: 0, z: -0.9, rotation: -0.2, scale: 1 }],
      narration: { text: 'Every elevator hums for a reason, and it is not the motor.' },
      sfx: [{ sound: 'click', at: 0.9, gain: 0.5 }],
      transitionIn: 'cut',
      objective: 'Dana presses the panel and hears the hum change',
    },
    {
      id: 's2',
      duration: 8,
      environment: 'elevator',
      timeOfDay: 'night',
      variation: 1,
      lighting: { mood: 'dramatic', keyIntensity: 1.5, ambientIntensity: 0.5, rimIntensity: 1.2 },
      camera: { move: 'orbit', shot: 'medium', focusX: 0.28, focusY: 1.22, focusZ: -0.5, fov: 34 },
      actors: [{ characterId: 'lead', x: -0.1, z: 0.25, facing: -0.35, scale: 1, focus: true }],
      actions: [
        { characterId: 'lead', action: 'point', start: 0.3, duration: 3.4, loop: false },
        { characterId: 'lead', action: 'hold', start: 3.9, duration: 3.8, loop: false },
      ],
      expressions: [
        { characterId: 'lead', expression: 'determined', start: 0.2, duration: 3.4 },
        { characterId: 'lead', expression: 'happy', start: 3.8, duration: 4.0 },
      ],
      props: [
        { id: 'panel2', kind: 'elevator-panel', x: 0.5, y: 0, z: -0.9, rotation: -0.2, scale: 1 },
        { id: 'gauge2', kind: 'gauge', x: 0.95, y: 0, z: -1.1, rotation: -0.3, scale: 1 },
      ],
      narration: { text: 'It is the brake, letting go a hundred times a minute.' },
      sfx: [{ sound: 'rumble', at: 0.4, gain: 0.3 }],
      transitionIn: 'cut',
      objective: 'insert on the machinery that makes the sound',
    },
    {
      id: 's3',
      duration: 7,
      environment: 'lab',
      timeOfDay: 'dusk',
      variation: 2,
      lighting: { mood: 'warm', keyIntensity: 1.5, ambientIntensity: 0.6, rimIntensity: 0.9 },
      camera: { move: 'pull-out', shot: 'wide', focusX: 0.2, focusY: 1.1, focusZ: -0.3, fov: 40 },
      actors: [
        { characterId: 'lead', x: -0.25, z: 0.3, facing: -0.1, scale: 1, focus: true },
        { characterId: 'ally', x: 0.85, z: -0.1, facing: -0.3, scale: 1, focus: false },
      ],
      actions: [
        { characterId: 'lead', action: 'talk', start: 0.2, duration: 6.4, loop: true },
        { characterId: 'ally', action: 'inspect', start: 0.6, duration: 5.6, loop: false },
      ],
      expressions: [
        { characterId: 'lead', expression: 'happy', start: 0.3, duration: 6.0 },
        { characterId: 'ally', expression: 'determined', start: 0.5, duration: 5.8 },
      ],
      props: [{ id: 'bench3', kind: 'workbench', x: 0.55, y: 0, z: -0.6, rotation: 0, scale: 1 }],
      narration: { text: 'Nobody hears the brake. Everybody hears the hum.' },
      sfx: [{ sound: 'pop', at: 0.5, gain: 0.3 }],
      transitionIn: 'cut',
      objective: 'the two of them in the workshop, explaining the hum',
    },
  ],
  captions: { mode: 'word', y: 0.82, fontSize: 92, uppercase: true, strokeWidth: 13 },
};

const concept: Concept = {
  id: 'benchmark',
  title: 'The Hum in the Shaft',
  logline: raw.meta.logline,
  hook: 'Every elevator hums for a reason.',
  twist: 'It is the brake, not the motor.',
  tone: 'deadpan',
  visualStyle: 'night interior, practical panel light',
  beats: raw.scenes.map((s) => s.narration.text),
};

async function main() {
  const argv = process.argv.slice(2);
  const get = (k: string) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const width = Number(get('width') ?? 1080);
  const height = Number(get('height') ?? 1920);
  const dataDir = path.resolve(get('out') || 'media/benchmark');
  fs.mkdirSync(dataDir, { recursive: true });

  const check = validateStoryboard({ ...raw, meta: { ...raw.meta, width, height } });
  if (!check.ok) {
    console.error('Benchmark storyboard invalid:', check.issues);
    process.exit(1);
  }
  const board: Storyboard = check.data!;
  const projectId = 'benchmark';
  const opts = {
    dataDir,
    projectId,
    width,
    height,
    seed: 11,
    useLlm: false,
    narrationProvider: (get('provider') as 'piper' | 'sapi') ?? 'piper',
    voice: get('voice'),
    onEvent: (e: { stage: string; percent: number; message: string }) =>
      process.stdout.write(`\r[${e.stage}] ${Math.round(e.percent)}% ${e.message}`.padEnd(100).slice(0, 100)),
  };

  if (argv.includes('--inspect')) {
    // render narration + mix first so timings exist, then report framing
    const { inspectFrames } = await import('../core/render/driver');
    const { mixAudio } = await import('../core/audio/mix');
    const timings = board.scenes.map((s, i) => {
      const start = board.scenes.slice(0, i).reduce((a, x) => a + x.duration, 0);
      return {
        sceneId: s.id,
        start,
        duration: s.duration,
        captions: [{ text: s.narration.text, start: 0.25, end: Math.max(1, s.duration - 0.6) }],
        envelope: Array.from({ length: Math.round(s.duration * 30) }, () => 0.2),
      };
    });
    void mixAudio;
    const report = await inspectFrames(
      { storyboard: board, timings, width, height, fps: 30, seed: 1 },
      [1.5, 3, 4.5, 6.5, 9, 12, 14],
    );
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  const result = await renderStoryboard(raw.meta.title, board, opts);
  await generatePublishing('why elevators hum at night', concept, result, opts);
  console.log(`\nBenchmark video: ${result.videoPath}`);
  console.log(`Duration ${result.qa.metrics.duration.toFixed(2)}s  QA ${result.qa.passed}/${result.qa.total}`);
  for (const c of result.qa.checks) console.log(`  [${c.status}] ${c.name}: ${c.detail}`);
  for (const w of result.warnings) console.log(`  ! ${w}`);
}

main().catch((e) => {
  console.error('\nBENCHMARK FAILED', e);
  process.exit(1);
});
