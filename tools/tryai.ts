import { writeWholeStory } from '../core/story/writer';
const idea = 'the night shift cashier who found a message in the receipt roll';
writeWholeStory(idea).then((r) => {
  console.log('script source:', r.script.source, r.script.provider);
  console.log(r.script.detail);
  r.script.lines.forEach((l, i) => console.log(` ${i + 1}. ${l}`));
  console.log('storyboard source:', r.storyboard.meta.title);
  r.storyboard.scenes.forEach((s) => console.log(` ${s.id} ${s.environment} ${s.camera.shot} ${s.actions[0]?.action} :: ${s.narration.text.slice(0, 70)}`));
  console.log('issues', r.issues);
}).catch((e) => console.error('FAIL', e));
