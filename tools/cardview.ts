import * as THREE from 'three';
import { CardCharacter } from '../core/anim/card/rig';
import { registerCharacter } from '../core/anim/card/fromspec';
import { generateConcepts, conceptToStoryboard } from '../core/story/engine';

const idea = 'the night shift cashier who found a message in the receipt roll';
const board = conceptToStoryboard(generateConcepts(idea)[0], idea);
const spec = board.characters[0];
const who = registerCharacter(spec);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(480, 640); renderer.setClearColor('#cfd6dd');
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(36, 480 / 640, 0.05, 50);
cam.position.set(0, 1.15, 3.4); cam.lookAt(0, 1.0, 0);
scene.add(new THREE.HemisphereLight('#ffffff', '#888888', 2.2));
const rig = new CardCharacter(spec, who, {});
scene.add(rig.root);
const v = new THREE.Vector3();
let n = 0;
const acts = ['idle', 'talk', 'point', 'walk'] as const;
const loop = () => {
  const t = performance.now() / 1000;
  const act = acts[Math.min(3, Math.floor(t / 1.2))];
  const walking = act === 'walk';
  rig.root.position.x = walking ? -0.8 + ((t % 1.2) / 1.2) * 1.6 : 0;
  rig.update({
    t, actionT: t, action: act, expr: 'neutral', talking: act === 'talk' ? 1 : 0,
    velocity: new THREE.Vector3(walking ? 1.3 : 0, 0, 0),
    cameraPosition: cam.position, gaze: cam.position, blend: 1,
  });
  renderer.render(scene, cam);
  n++;
  if (n === 1) {
    let meshes = 0; rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
    console.log('meshes', meshes, 'pos', rig.root.position.toArray().join(','));
  }
  if (n < 240) requestAnimationFrame(loop); else (window as any).__done = true;
};
loop();
void v;
