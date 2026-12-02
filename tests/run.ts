import assert from 'node:assert/strict';
import { generateConcepts, conceptToStoryboard, normalizeIdea } from '../core/story/engine';
import { alignScript } from '../core/audio/align';
import { validateStoryboard, type Storyboard } from '../core/schema';
import { buildStoryboardFromScript } from '../core/story/writer';
import { wordsForCue } from '../core/anim/captions';
import { actionPose } from '../core/anim/poses';
import { joinSafe, JOINT_COUNT } from './helpers';
import { readWav, writeWav, envelope } from '../core/audio/wav';

let passed = 0;
const failures: string[] = [];

function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  ok  ${name}`);
    })
    .catch((err) => {
      failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
      console.log(`  FAIL ${name}`);
    });
}

async function main() {
  console.log('Story engine');
  await test('five distinct concepts per idea', () => {
    const concepts = generateConcepts('why elevators hum at night');
    assert.equal(concepts.length, 5);
    assert.equal(new Set(concepts.map((c) => c.id)).size, 5);
    assert.equal(new Set(concepts.map((c) => c.title)).size, 5);
    for (const c of concepts) assert.ok(c.beats.length === 10, 'ten beats');
    for (const c of concepts) assert.ok(c.hook.length > 3 && c.hook.length < 120, 'sane hook');
    assert.ok(concepts.every((c) => c.beats.every((b) => b.split(' ').length >= 5)));
  });

  await test('same idea is deterministic', () => {
    const a = generateConcepts('why elevators hum at night');
    const b = generateConcepts('why elevators hum at night');
    assert.deepEqual(a, b);
  });

  await test('different idea yields different story', () => {
    const a = conceptToStoryboard(generateConcepts('trains in the desert')[0], 'trains in the desert');
    const b = conceptToStoryboard(generateConcepts('why elevators hum at night')[0], 'why elevators hum at night');
    assert.notDeepEqual(a.scenes.map((s) => s.narration.text), b.scenes.map((s) => s.narration.text));
  });

  await test('normalizes idea surfaces', () => {
    assert.equal(normalizeIdea('  The   thing!  '), 'thing');
    assert.ok(normalizeIdea('x'.repeat(200)).length <= 64);
  });

  await test('one story keeps the subject in the script', () => {
    const idea = 'the night shift cashier who found a message in the receipt roll';
    const board = conceptToStoryboard(generateConcepts(idea)[0], idea);
    const mentioning = board.scenes.filter((s) => /receipt|cashier/i.test(s.narration.text)).length;
    assert.ok(mentioning >= 4, `narration keeps returning to the subject (got ${mentioning})`);
  });

  await test('director plans many shots across multiple sets', async () => {
    const idea = 'a king defends his fortress from an approaching army';
    const concept = generateConcepts(idea)[0];
    const board = await buildStoryboardFromScript(
      idea,
      concept,
      { title: concept.title, lines: concept.beats.slice(0, 10), source: 'built-in', provider: 'test', detail: '', issues: [] },
      { useAi: false },
    );
    const shots = board.storyboard.scenes.flatMap((s) => s.shots);
    assert.ok(shots.length >= 24, `expected a real shot list, got ${shots.length}`);
    const envs = new Set(shots.map((s) => s.environment));
    assert.ok(envs.size >= 3, `expected several environments, got ${envs.size}`);
    const setups = new Set(shots.map((s) => `${s.camera.shot}|${s.camera.angle}|${s.camera.move}`));
    assert.ok(setups.size >= 6, `expected varied camera grammar, got ${setups.size}`);
    assert.ok(validateStoryboard(board.storyboard).ok, 'directed board validates');
    for (const scene of board.storyboard.scenes) {
      const n = scene.narration.text.trim().split(/\s+/).filter(Boolean).length;
      const covered = new Array<number>(n).fill(0);
      for (const shot of scene.shots) for (let w = shot.wordStart; w < Math.min(shot.wordEnd, n); w++) covered[w]++;
      assert.ok(covered.every((c) => c > 0), `${scene.id} shots cover every narration word`);
      assert.ok(!/["“”]/.test(scene.narration.text), `${scene.id} is voiceover, not dialogue`);
    }
  });

  await test('a close-up is never cropped to one side of the frame', () => {
    const board = conceptToStoryboard(generateConcepts('elevator panel at midnight')[0], 'elevator panel at midnight');
    for (const s of board.scenes) {
      if (s.camera.shot === 'closeup') assert.equal(s.camera.focusX, s.actors[0].x);
    }
  });

  await test('words align to real speech, not to silence', () => {
    const rate = 16000;
    const total = 2.4;
    const samples = new Float32Array(Math.round(rate * total));
    // two voiced bursts with a pause between them, like a real sentence
    const burst = (from: number, to: number) => {
      for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) {
        samples[i] = 0.35 * Math.sin((2 * Math.PI * 180 * i) / rate) * (0.7 + 0.3 * Math.sin(i * 0.01));
      }
    };
    burst(0.3, 1.0); burst(1.35, 2.05);
    const line = 'the register printed a message in the receipt roll';
    const aligned = alignScript(line, samples, rate);
    assert.equal(aligned.words.length, line.split(' ').length);
    assert.ok(aligned.words[0].start >= 0.25, 'first word starts with the first burst');
    assert.ok(aligned.words[aligned.words.length - 1].end <= 2.2, 'last word ends with the last burst');
    const inGap = aligned.words.filter((w) => w.start > 1.02 && w.end < 1.33);
    assert.ok(inGap.length <= 1, 'words do not pile up in the pause');
    const cue = wordsForCue({ text: line, start: 0.2, end: 2.2, words: aligned.words });
    assert.equal(cue, aligned.words);
  });

  console.log('Storyboard validation');
  const board = conceptToStoryboard(generateConcepts('ocean pressure')[0], 'ocean pressure');
  await test('generated board validates', () => {
    const res = validateStoryboard(board);
    assert.ok(res.ok, JSON.stringify(res.issues.filter((i) => i.level === 'error')));
    assert.ok(res.data);
  });

  await test('unknown character reference is rejected', () => {
    const broken = JSON.parse(JSON.stringify(board)) as Storyboard;
    broken.scenes[0].actors[0].characterId = 'ghost';
    const res = validateStoryboard(broken);
    assert.equal(res.ok, false);
    assert.ok(res.issues.some((i) => i.message.includes('Unknown character')));
  });

  await test('duplicate scene ids are rejected', () => {
    const broken = JSON.parse(JSON.stringify(board)) as Storyboard;
    broken.scenes[1].id = broken.scenes[0].id;
    assert.equal(validateStoryboard(broken).ok, false);
  });

  await test('storyboard has animation, not static staging', () => {
    for (const scene of board.scenes) {
      assert.ok(scene.actions.length > 0, `${scene.id} has actions`);
      assert.ok(scene.expressions.length > 0, `${scene.id} has expressions`);
      assert.ok(scene.actors.length > 0, `${scene.id} has characters`);
      assert.ok(scene.camera.move.length > 0);
    }
  });

  await test('planned runtime is Shorts length', () => {
    const total = board.scenes.reduce((a, s) => a + s.duration, 0);
    assert.ok(total > 45 && total < 85, `total ${total}`);
  });

  console.log('Animation math');
  await test('every action produces distinct joint motion', () => {
    const actions = ['idle', 'walk', 'run', 'wave', 'point', 'celebrate', 'panic', 'sit', 'inspect'] as const;
    const poses = actions.map((a) => actionPose(a, 0.8, 2));
    assert.equal(JOINT_COUNT, Object.keys(poses[0].j).length);
    for (let i = 0; i < poses.length; i++) {
      assert.ok(joinSafe(poses[i]) > 0.01, `${actions[i]} moves the rig`);
    }
    assert.notDeepEqual(poses[1].j.thighL, poses[1].j.thighR, 'walk has leg swing');
    assert.ok(poses[2].lean[0] > poses[1].lean[0], 'run leans forward more than walk');
  });

  console.log('Timing and audio');
  await test('caption words cover the cue span', () => {
    const words = wordsForCue({ text: 'This is a test of caption timing', start: 1, end: 3 });
    assert.equal(words.length, 7);
    assert.ok(Math.abs(words[0].start - 1) < 1e-6);
    assert.ok(Math.abs(words[words.length - 1].end - 3) < 1e-4);
    for (let i = 1; i < words.length; i++) assert.ok(words[i].start >= words[i - 1].start);
  });

  await test('wav round-trips and envelope tracks loudness', () => {
    const samples = new Float32Array(44100);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((i / 44100) * 2 * Math.PI * 220) * 0.5;
    const buf = writeWav({ sampleRate: 44100, channels: 1, samples });
    const back = readWav(buf);
    assert.equal(back.sampleRate, 44100);
    assert.ok(Math.abs(back.samples[100] - samples[100]) < 0.001);
    const env = envelope(back.samples, 44100, 30);
    assert.ok(Math.max(...env) > 0.3, 'envelope reflects audible speech');
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
}

main();
