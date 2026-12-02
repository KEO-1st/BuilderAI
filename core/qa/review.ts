import fs from 'node:fs';
import path from 'node:path';
import type { Storyboard } from '../schema';
import type { SceneTiming } from '../render/types';
import type { MixResult } from '../audio/mix';
import { audioStats, contactSheet, freezeSegments, lumaSeries, probe, sceneChangeCount } from '../video/ffmpeg';
import type { VisionReview } from './vision';

export interface QaIssue {
  level: 'error' | 'warning' | 'info';
  code: string;
  message: string;
}

export interface QaCheck {
  name: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface QaReport {
  ok: boolean;
  passed: number;
  total: number;
  checks: QaCheck[];
  issues: QaIssue[];
  metrics: {
    duration: number;
    expectedDuration: number;
    width: number;
    height: number;
    fps: number;
    blackFrameRatio: number;
    meanLuma: number;
    sceneChanges: number;
    frozenSeconds: number;
    meanDb: number;
    maxDb: number;
    fileSizeMb: number;
  };
  contactSheet?: string;
  sampledAt?: string;
  vision?: VisionReview;
}

export interface ReviewInput {
  videoPath: string;
  storyboard: Storyboard;
  timings: SceneTiming[];
  mix: MixResult;
  outDir: string;
  vision?: VisionReview;
}

/**
 * Automatic review of the rendered file.
 *
 * This is frame/stream based inspection (pixel statistics, freeze detection,
 * audio levels, container metadata) plus storyboard-level staging checks. It is
 * not full semantic video understanding; the UI and docs say so plainly.
 */
export async function reviewRender(input: ReviewInput): Promise<QaReport> {
  const info = await probe(input.videoPath);
  const [luma, freezes, changes, audio] = await Promise.all([
    lumaSeries(input.videoPath).catch(() => [] as number[]),
    freezeSegments(input.videoPath).catch(() => [] as Array<{ start: number; end: number }>),
    sceneChangeCount(input.videoPath).catch(() => 0),
    audioStats(input.videoPath).catch(() => ({ meanDb: -99, maxDb: -99, clipped: false, silent: true })),
  ]);

  const sheetPath = path.join(input.outDir, 'contact-sheet.jpg');
  await contactSheet(input.videoPath, sheetPath, 16).catch(() => undefined);

  const expected = input.timings.reduce((a, s) => a + s.duration, 0);
  const black = luma.filter((v) => v < 10).length;
  const blackRatio = luma.length ? black / luma.length : 1;
  const meanLuma = luma.length ? luma.reduce((a, b) => a + b, 0) / luma.length : 0;
  const frozenSeconds = freezes.reduce((a, s) => a + Math.max(0, Math.min(s.end, expected) - s.start), 0);
  const checks: QaCheck[] = [];
  const issues: QaIssue[] = [];
  const add = (name: string, ok: boolean, detail: string, level: 'warn' | 'fail' = 'fail', code = name) => {
    checks.push({ name, status: ok ? 'pass' : level === 'warn' ? 'warn' : 'fail', detail });
    if (!ok) issues.push({ level: level === 'fail' ? 'error' : 'warning', code, message: detail });
  };

  add(
    'File and container',
    fs.existsSync(input.videoPath) && info.duration > 1,
    fs.existsSync(input.videoPath)
      ? `${info.videoCodec}/${info.audioCodec}, ${(fs.statSync(input.videoPath).size / 1_048_576).toFixed(1)} MB, ${info.duration.toFixed(2)}s`
      : 'Output file missing',
  );
  add(
    'Resolution and frame rate',
    info.width === input.storyboard.meta.width && info.height === input.storyboard.meta.height && Math.abs(info.fps - input.storyboard.meta.fps) < 0.6,
    `${info.width}x${info.height} @ ${info.fps.toFixed(1)}fps (expected ${input.storyboard.meta.width}x${input.storyboard.meta.height} @ ${input.storyboard.meta.fps})`,
  );
  add(
    'Duration',
    Math.abs(info.duration - expected) / Math.max(1, expected) < 0.06,
    `${info.duration.toFixed(2)}s rendered vs ${expected.toFixed(2)}s storyboard`,
  );
  add(
    'No black frames',
    blackRatio < 0.1,
    `${(blackRatio * 100).toFixed(1)}% of sampled frames near-black (mean luma ${meanLuma.toFixed(1)})`,
  );
  add('Overall exposure', meanLuma > 12, `mean luma ${meanLuma.toFixed(1)} (target 20-200)`, 'fail', 'exposure');
  if (meanLuma <= 30 && meanLuma > 12) {
    checks.push({ name: 'Brightness headroom', status: 'warn', detail: `mean luma ${meanLuma.toFixed(1)} is dark; consider a brighter scene mood` });
  }
  add('Audio present', !audio.silent, `mean ${audio.meanDb.toFixed(1)} dB, peak ${audio.maxDb.toFixed(1)} dB`);
  add('Audio not clipping', !audio.clipped, `peak ${audio.maxDb.toFixed(1)} dB`, 'warn');
  add(
    'Animation present',
    frozenSeconds < Math.max(3, expected * 0.25),
    `${frozenSeconds.toFixed(1)}s of frozen frames detected across ${freezes.length} segment(s)`,
    'warn',
  );
  const shots = input.storyboard.scenes.flatMap((s) =>
    s.shots.length
      ? s.shots
      : [{
          id: s.id, environment: s.environment, camera: s.camera, actors: s.actors, actions: s.actions, props: s.props,
          wordStart: 0, wordEnd: 1, timeOfDay: s.timeOfDay, variation: s.variation, lighting: s.lighting,
          expressions: s.expressions, objective: s.objective, sfx: s.sfx, transitionIn: s.transitionIn,
        }],
  );
  add(
    'Scene changes',
    changes >= Math.max(2, shots.length - 1) * 0.35,
    `${changes} hard cuts detected across ${shots.length} shots`,
    'warn',
  );
  const silentScenes = input.storyboard.scenes.filter((s) => !s.narration.text.trim()).length;
  add('Narration coverage', silentScenes === 0, `${input.storyboard.scenes.length - silentScenes}/${input.storyboard.scenes.length} lines have narration text`);
  const missingVoice = input.timings.filter((t) => t.narrated === false);
  add('Narration audio', missingVoice.length === 0, `${missingVoice.length} line(s) have no voice audio in the mix`, 'fail');
  add('Shot count', shots.length >= 12, `${shots.length} camera setups across ${input.storyboard.scenes.length} narration lines`);
  const underDirected = input.storyboard.scenes.filter((s) => s.shots.length > 0 && s.shots.length < 2).length;
  add('Shot coverage', underDirected === 0, `${underDirected} line(s) covered by a single shot`);
  const emptyStaging = shots.filter((s) => s.actors.length === 0).length;
  add('Characters staged', emptyStaging === 0, `${emptyStaging} shot(s) without characters`, 'warn');
  const envs = new Set(shots.map((s) => s.environment));
  add('Environment variety', envs.size >= 3, `${envs.size} distinct sets: ${[...envs].slice(0, 8).join(', ')}`);
  const setups = new Set(shots.map((s) => `${s.environment}|${s.camera.shot}|${s.camera.angle}|${s.camera.move}`));
  add('Camera variety', setups.size >= Math.min(10, shots.length), `${setups.size} distinct camera setups`);
  const repeated = shots.filter((s, i) => i > 0 &&
    shots[i - 1].environment === s.environment &&
    shots[i - 1].camera.shot === s.camera.shot &&
    shots[i - 1].camera.angle === s.camera.angle).length;
  add('Repeated compositions', repeated <= Math.max(2, shots.length * 0.15), `${repeated} consecutive shot(s) repeat the previous set, size and angle`, 'warn');
  const active = shots.filter((s) => s.actions.some((a) => a.action !== 'idle' && a.action !== 'talk')).length;
  add('Character action', active >= shots.length * 0.6, `${active}/${shots.length} shots stage a physical action`);
  const dialogue = input.storyboard.scenes.filter((s) => /["“”]|^\s*[A-Z][a-z]+:\s/.test(s.narration.text)).length;
  add('Narration is voiceover', dialogue === 0, dialogue ? `${dialogue} line(s) contain dialogue/quotes; characters must stay silent` : 'third-person voiceover only');
  const walking = shots.flatMap((s) => s.actions.filter((a) => a.action === 'walk' || a.action === 'run'));
  const inPlace = shots.filter((s) => s.actions.some((a) =>
    (a.action === 'walk' || a.action === 'run') && a.toX === undefined && a.toZ === undefined)).length;
  add('World-space walking', walking.length === 0 || inPlace === 0, walking.length ? `${walking.length} walk cue(s), ${inPlace} shot(s) with no travel destination` : 'no walking this short', 'warn');
  const uncovered = input.storyboard.scenes.filter((s) => {
    const n = s.narration.text.trim().split(/\s+/).filter(Boolean).length;
    const cover = new Array<number>(n).fill(0);
    for (const shot of s.shots) for (let w = shot.wordStart; w < Math.min(shot.wordEnd, n); w++) cover[w]++;
    return cover.some((c) => c === 0);
  }).length;
  add('Shots follow the voiceover', uncovered === 0, `${uncovered} line(s) with words no shot covers`);
  const wordIssues = input.timings.filter((t) => t.captions.some((c) => c.end > t.duration + 0.25));
  add('Caption timing', wordIssues.length === 0, `${wordIssues.length} scene(s) with captions past their end`);

  // Narration/visual agreement: every line should share vocabulary with what
  // the scene actually stages (props, objective, environment), so a line about
  // a receipt is not illustrated by unrelated exercise animation.
  const envWords: Record<string, string[]> = {
    store: ['shelf', 'register', 'counter', 'store', 'shop', 'ticket', 'price', 'cash', 'receipt', 'printer', 'till', 'aisle', 'mart'],
    elevator: ['elevator', 'lift', 'button', 'panel', 'floor', 'door'],
    lab: ['lab', 'machine', 'gauge', 'bench', 'monitor', 'pressure', 'valve', 'engineer'],
    train: ['train', 'rail', 'wheel', 'track', 'carriage', 'conductor'],
    space: ['space', 'station', 'orbit', 'airlock', 'capsule', 'gravity'],
    kitchen: ['kitchen', 'coffee', 'cup', 'counter', 'sink', 'fridge'],
    street: ['street', 'road', 'city', 'outside', 'traffic', 'news', 'crowd'],
    stage: ['stage', 'audience', 'mic', 'spotlight', 'speech'],
    room: ['room', 'desk', 'chair', 'lamp', 'window', 'office'],
    desert: ['desert', 'sand', 'canyon', 'horizon', 'rock', 'dust'],
    castle: ['castle', 'fortress', 'keep', 'gate', 'courtyard', 'knight', 'soldier', 'guard', 'king', 'queen', 'army'],
    'castle-wall': ['wall', 'walls', 'rampart', 'battlements', 'defenders', 'soldiers', 'army', 'siege', 'watch'],
    village: ['village', 'cottage', 'home', 'field', 'farm', 'barn', 'well', 'road'],
    market: ['market', 'square', 'stall', 'merchant', 'trade', 'goods', 'crowd'],
    harbor: ['harbor', 'harbour', 'port', 'ship', 'sail', 'dock', 'sea', 'crew', 'captain', 'deck', 'wave'],
    battlefield: ['battle', 'army', 'soldier', 'war', 'charge', 'spear', 'shield', 'smoke', 'siege'],
    'throne-hall': ['throne', 'king', 'queen', 'emperor', 'court', 'palace', 'crown', 'hall'],
    workshop: ['workshop', 'forge', 'anvil', 'smith', 'machine', 'gear', 'engine', 'hammer'],
    forest: ['forest', 'wood', 'woods', 'tree', 'trees', 'trail', 'path', 'leaf'],
    bridge: ['bridge', 'river', 'road', 'crossing', 'arch', 'water'],
    house: ['home', 'house', 'hearth', 'fire', 'room', 'table', 'chair', 'window'],
    temple: ['temple', 'shrine', 'altar', 'idol', 'priest', 'god', 'stone'],
  };
  const offTopic = input.storyboard.scenes.filter((s) => {
    const line = s.narration.text.toLowerCase();
    const lineShots = s.shots.length ? s.shots : [{ ...s, wordStart: 0, wordEnd: 1 }];
    const words = [
      ...lineShots.flatMap((sh) => [...(envWords[sh.environment] ?? []), ...sh.props.map((p) => p.kind.replace(/-/g, ' '))]),
      ...lineShots.map((sh) => sh.objective.toLowerCase()),
    ];
    if (words.length === 0) return false;
    return !words.some((w) => line.split(/\s+/).some((token) => w.includes(token.replace(/[^a-z]/g, '')) && token.length > 3));
  });
  add(
    'Visuals match narration',
    offTopic.length === 0,
    offTopic.length ? `${offTopic.length} line(s) never share a word with their sets or props: ${offTopic.map((s) => s.id).join(', ')}` : 'every line names its location or prop',
    'warn',
  );

  if (input.vision) {
    const v = input.vision;
    if (v.status === 'skipped') {
      add('Visual review (vision model)', true, `skipped — ${v.detail}`, 'warn', 'vision-skipped');
      checks[checks.length - 1].status = 'warn';
    } else if (v.status === 'error') {
      add('Visual review (vision model)', false, `could not run — ${v.detail}`, 'warn', 'vision-error');
    } else if (v.status === 'pass') {
      add('Visual review (vision model)', true, `${v.provider} saw no animation faults`, 'warn', 'vision-pass');
    } else {
      add(
        'Visual review (vision model)',
        false,
        `${v.provider}: ${v.findings.map((f) => f.message).join('; ')}`,
        'warn',
        'vision-issues',
      );
      issues.push(...v.findings.map((f) => ({ level: f.level, code: f.code, message: f.message })));
    }
  }

  const failed = checks.filter((c) => c.status === 'fail').length;
  return {
    ok: failed === 0,
    passed: checks.filter((c) => c.status === 'pass').length,
    total: checks.length,
    checks,
    issues,
    metrics: {
      duration: info.duration,
      expectedDuration: expected,
      width: info.width,
      height: info.height,
      fps: info.fps,
      blackFrameRatio: blackRatio,
      meanLuma,
      sceneChanges: changes,
      frozenSeconds,
      meanDb: audio.meanDb,
      maxDb: audio.maxDb,
      fileSizeMb: fs.existsSync(input.videoPath) ? fs.statSync(input.videoPath).size / 1_048_576 : 0,
    },
    contactSheet: fs.existsSync(sheetPath) ? sheetPath : undefined,
    sampledAt: new Date().toISOString(),
  };
}
