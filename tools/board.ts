import { generateConcepts, conceptToStoryboard } from '../core/story/engine';
const idea = 'the night shift cashier who found a message in the receipt roll';
const b = conceptToStoryboard(generateConcepts(idea)[0], idea);
let t = 0;
for (const s of b.scenes) {
  console.log(s.id, s.environment, s.camera.shot, 'actors', s.actors.map(a => `${a.characterId}@${a.x.toFixed(2)}`).join(','), 'beat', s.narration.text.slice(0, 60));
  console.log('   actions', s.actions.map(a => `${a.characterId}:${a.action}@${a.start.toFixed(1)}+${a.duration.toFixed(1)}`).join(' '));
  t += 1;
}
