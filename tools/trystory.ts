// Verification helper: run script + director without rendering.
//   node media/trystory.js "idea"
import { writeWholeStory } from '../core/story/writer';

const idea = process.argv[2] ?? 'a king defends his fortress from an approaching army';

writeWholeStory(idea)
  .then((r) => {
    console.log(`script: ${r.script.source} (${r.script.provider})`);
    r.script.lines.forEach((l, i) => console.log(`  ${i + 1}. ${l}`));
    console.log(`\nshots: ${r.storyboard.scenes.reduce((n, s) => n + s.shots.length, 0)}`);
    const envs = new Set<string>();
    const setups = new Set<string>();
    r.storyboard.scenes.forEach((s) => {
      console.log(`\n${s.id} line="${s.narration.text.slice(0, 70)}"`);
      s.shots.forEach((sh) => {
        envs.add(sh.environment);
        setups.add(`${sh.environment}|${sh.camera.shot}|${sh.camera.angle}|${sh.camera.move}`);
        console.log(
          `  ${sh.id} words ${sh.wordStart}-${sh.wordEnd} ${sh.environment} ${sh.camera.shot}/${sh.camera.angle}/${sh.camera.move}` +
          ` ${sh.actions.map((a) => `${a.characterId}:${a.action}`).join(',')} props=${sh.props.map((p) => p.kind).join(',') || '-'}`,
        );
      });
    });
    console.log(`\nsets (${envs.size}): ${[...envs].join(', ')}`);
    console.log(`distinct camera setups: ${setups.size}`);
    console.log('issues:', r.issues.length ? r.issues : 'none');
  })
  .catch((e) => {
    console.error('FAIL', e);
    process.exit(1);
  });
