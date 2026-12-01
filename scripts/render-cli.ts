import path from 'node:path';
import fs from 'node:fs';
import { generateConceptsPipeline, buildStoryboard, renderStoryboard } from '../core/pipeline';
import { renderStill } from '../core/render/driver';

/**
 * Headless pipeline check (no Electron window):
 *   node scripts/render-cli.mjs "idea" [--concept 0] [--stills 1,4,8] [--out media/test]
 */
async function main() {
  const argv = process.argv.slice(2);
  const idea = argv[0] || 'why elevators hum at night';
  const getFlag = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const conceptIdx = Number(getFlag('concept') ?? 0);
  const dataDir = path.resolve(getFlag('out') || 'media/cli');
  const width = Number(getFlag('width') ?? 1080);
  const height = Number(getFlag('height') ?? 1920);
  const stills = getFlag('stills');
  const narrationProvider = (getFlag('provider') as 'piper' | 'sapi' | 'elevenlabs' | 'manual') ?? 'piper';
  const narrationRate = Number(getFlag('rate') ?? 1.1);
  const useAi = argv.includes('--ai');

  fs.mkdirSync(dataDir, { recursive: true });
  const projectId = `cli-${Date.now().toString(36)}`;
  const opts = {
    dataDir,
    projectId,
    width,
    height,
    seed: Number(getFlag('seed') ?? 7),
    useLlm: useAi,
    narrationProvider,
    narrationRate,
    apiKey: process.env.ELEVENLABS_API_KEY,
    onEvent: (e: { stage: string; percent: number; message: string }) => {
      process.stdout.write(`\r[${e.stage}] ${Math.round(e.percent)}% ${e.message}`.padEnd(110).slice(0, 110));
      if (e.stage === 'done') process.stdout.write('\n');
    },
  };

  console.log(`Idea: ${idea}`);
  const { concepts, provider } = await generateConceptsPipeline(idea, opts);
  console.log(`Concepts via ${provider}:`);
  concepts.forEach((c, i) => console.log(`  ${i}: ${c.title} — ${c.logline}`));

  const concept = concepts[conceptIdx] ?? concepts[0];
  const { storyboard, script } = await buildStoryboard(idea, concept, opts);
  console.log(`Script (${script.source === 'ai' ? script.provider : 'built-in engine'}):`);
  script.lines.forEach((l, i) => console.log(`  ${i + 1}. ${l}`));
  console.log(`\nStoryboard: ${storyboard.scenes.length} scenes, ${storyboard.characters.map((c) => c.name).join(' & ')}`);

  if (stills) {
    const times = stills.split(',').map(Number);
    const { timings } = makeTimings(storyboard);
    const payload = {
      storyboard,
      timings,
      width,
      height,
      fps: storyboard.meta.fps,
      seed: 7,
    };
    for (const t of times) {
      const out = path.join(dataDir, `still-${t}.png`);
      await renderStill(payload, t, out);
      console.log(`still @${t}s -> ${out}`);
    }
    return;
  }

  const result = await renderStoryboard(idea, storyboard, opts);
  console.log(`\nVideo: ${result.videoPath}`);
  console.log(`Duration: ${result.qa.metrics.duration.toFixed(2)}s  frames=${result.renderResult.frames}`);
  console.log(`QA: ${result.qa.passed}/${result.qa.total} passed, ok=${result.qa.ok}`);
  for (const c of result.qa.checks) console.log(`  [${c.status}] ${c.name}: ${c.detail}`);
  for (const w of result.warnings) console.log(`  ! ${w}`);
}

function makeTimings(sb: { scenes: Array<{ id: string; duration: number; narration: { text: string } }> }) {
  let cursor = 0;
  const timings = sb.scenes.map((s) => {
    const t = { sceneId: s.id, start: cursor, duration: s.duration, captions: [{ text: s.narration.text, start: 0.3, end: s.duration - 0.3 }], envelope: [] as number[] };
    cursor += s.duration;
    return t;
  });
  return { timings, total: cursor };
}

main().catch((err) => {
  console.error('\nFAILED:', err);
  process.exit(1);
});
