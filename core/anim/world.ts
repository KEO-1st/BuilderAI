import * as THREE from 'three';
import type { Scene } from '../schema';
import type { RenderPayload, SceneTiming } from '../render/types';
import { createCharacter, type RiggedCharacter } from './character';
import { CardCharacter, CARD_ACTIONS, CARD_EXPRESSIONS, type CardAction } from './card/rig';
import { registerCharacter } from './card/fromspec';
import { createEnvironment, createProp } from './environments';
import { cameraPose, gazeToward } from './camera';
import { actionPose, blendPose, emptyPose, blinkAt, type Pose } from './poses';
import { blendFace, expressionTarget, NEUTRAL_FACE, type FaceParams } from './face';
import { drawCaptions, drawGrade, wordsForCue, type WordCue } from './captions';
import { clamp, DEG } from './math';

interface Stage {
  index: number;
  scene: Scene;
  timing: SceneTiming;
  scene3d: THREE.Scene;
  env: THREE.Group;
  characters: Map<string, StageRig>;
  words: WordCue[];
  lights: { key: THREE.DirectionalLight; rim: THREE.DirectionalLight; hemi: THREE.HemisphereLight; fill: THREE.PointLight };
  setScale: number;
}

type StageRig = RiggedCharacter | CardCharacter;
const isCard = (rig: StageRig): rig is CardCharacter => rig instanceof CardCharacter;

/** Where an actor stands at scene time `t`. Walk cues move them across the set
 *  instead of looping in place; the travelled distance drives the step phase. */
function actorTransform(scene: Scene, characterId: string, t: number) {
  const placement = scene.actors.find((a) => a.characterId === characterId)!;
  const dirX = Math.cos(placement.facing);
  const dirZ = Math.sin(placement.facing);
  let dist = 0;
  let speed = 0;
  const cues = scene.actions.filter((c) => c.characterId === characterId).sort((a, b) => a.start - b.start);
  for (const cue of cues) {
    if (cue.action !== 'walk' && cue.action !== 'run') continue;
    const s = Math.min(Math.max(t - cue.start, 0), cue.duration);
    const v = cue.action === 'run' ? 1.55 : 0.72;
    if (s > 0) { dist += v * s; }
    if (t >= cue.start && t <= cue.start + cue.duration) speed = v;
  }
  // ease the first/last 0.35 s so they do not slide out of frame
  const active = cues.find((c) => (c.action === 'walk' || c.action === 'run') && t >= c.start && t <= c.start + c.duration);
  if (active) {
    const local = t - active.start;
    const ramp = Math.min(1, local / 0.35) * Math.min(1, (active.duration - local) / 0.35);
    speed *= Math.max(0, ramp);
  }
  dist = Math.min(2.6, dist);
  return {
    placement,
    x: Math.max(-3.1, Math.min(3.1, placement.x + dirX * dist)),
    z: Math.max(-2.8, Math.min(2.8, placement.z + dirZ * dist)),
    velocity: new THREE.Vector3(dirX * speed, 0, dirZ * speed),
  };
}

export class World {
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private ctx: CanvasRenderingContext2D;
  private overlay: HTMLCanvasElement;
  private stage: Stage | null = null;
  private builtScenes = new Set<number>();
  readonly duration: number;

  constructor(
    private canvas: HTMLCanvasElement,
    overlay: HTMLCanvasElement,
    private payload: RenderPayload,
  ) {
    this.overlay = overlay;
    overlay.width = payload.width;
    overlay.height = payload.height;
    const c2d = overlay.getContext('2d');
    if (!c2d) throw new Error('2D overlay context unavailable');
    this.ctx = c2d;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(payload.width, payload.height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = payload.options?.exposure ?? 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(36, payload.width / payload.height, 0.05, 120);
    this.duration = payload.timings.reduce((a, s) => a + s.duration, 0);
  }

  get webglInfo(): string {
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'WebGL2';
  }

  private buildStage(index: number): Stage {
    const timing = this.payload.timings[index];
    const scene = this.payload.storyboard.scenes[index];
    const scene3d = new THREE.Scene();

    const env = createEnvironment(scene.environment, scene.timeOfDay, scene.variation, scene.lighting.mood);

    // scale the set down a little so wide shots keep the bottom caption area clear
    env.group.scale.setScalar(1);
    scene3d.add(env.group);

    if (scene.environment === 'space' || scene.environment === 'desert') {
      scene3d.background = new THREE.Color(env.theme.sky);
    } else {
      scene3d.background = new THREE.Color(env.theme.sky);
    }
    scene3d.fog = new THREE.FogExp2(env.theme.sky, env.theme.fog);

    const hemi = new THREE.HemisphereLight(env.theme.ambient, env.theme.floor, scene.lighting.ambientIntensity * 0.62);
    scene3d.add(hemi);

    const key = new THREE.DirectionalLight(env.theme.key, scene.lighting.keyIntensity * 1.85);
    key.position.set(3.4, 5.6, 4.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 24;
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -3;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.target.position.set(0, 1, 0);
    scene3d.add(key);
    scene3d.add(key.target);

    const rim = new THREE.DirectionalLight('#8fb4d8', scene.lighting.rimIntensity);
    rim.position.set(-4, 3.2, -4.5);
    scene3d.add(rim);

    const fill = new THREE.PointLight(env.theme.key, 2.0, 7, 2);
    fill.position.set(0, 2.2, 2.4);
    scene3d.add(fill);

    const characters = new Map<string, StageRig>();
    const cardStyle = (this.payload.options?.characterStyle ?? 'card') === 'card';
    for (const spec of this.payload.storyboard.characters) {
      if (!scene.actors.some((a) => a.characterId === spec.id)) continue;
      const placement = scene.actors.find((a) => a.characterId === spec.id)!;
      if (cardStyle) {
        const who = registerCharacter(spec);
        const rig = new CardCharacter(spec, who, {});
        const tr = actorTransform(scene, spec.id, 0);
        rig.root.position.set(tr.x, 0, tr.z);
        scene3d.add(rig.root);
        characters.set(spec.id, rig);
      } else {
        const rig = createCharacter(spec);
        rig.root.position.set(placement.x, 0, placement.z);
        rig.root.rotation.y = placement.facing;
        rig.root.scale.setScalar(placement.scale);
        scene3d.add(rig.root);
        characters.set(spec.id, rig);
      }
    }

    for (const prop of scene.props) {
      const obj = createProp(prop.kind);
      obj.position.set(prop.x, prop.y, prop.z);
      obj.rotation.y = prop.rotation;
      obj.scale.setScalar(prop.scale);
      scene3d.add(obj);
    }

    const words = timing.captions.flatMap((cue) => wordsForCue(cue));
    return { index, scene, timing, scene3d, env: env.group, characters, words, lights: { key, rim, hemi, fill }, setScale: env.setScale };
  }

  private disposeStage(stage: Stage) {
    stage.scene3d.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    stage.characters.forEach((c) => c.dispose());
    this.renderer.shadowMap.needsUpdate = true;
  }

  private poseFor(stage: Stage, charId: string, t: number): Pose {
    const scene = stage.scene;
    const cues = scene.actions.filter((c) => c.characterId === charId).sort((a, b) => a.start - b.start);
    let pose: Pose | null = null;
    let active = cues.find((c) => t >= c.start && t <= c.start + c.duration);
    if (!active && cues.length) {
      const last = cues.filter((c) => c.start + c.duration < t).sort((a, b) => b.start - a.start)[0];
      if (last && t - (last.start + last.duration) < 0.3) {
        // settle back from the last action instead of snapping
        const w = clamp((t - (last.start + last.duration)) / 0.3, 0, 1);
        pose = blendPose(actionPose(last.action, last.duration, last.duration), emptyPose(), w);
      }
    }
    if (active) {
      const local = t - active.start;
      pose = actionPose(active.action, local, active.duration, charId === 'lead' ? 0 : 7);
      const prev = cues
        .filter((c) => c.start + c.duration <= t && c !== active)
        .sort((a, b) => b.start - a.start)[0];
      if (prev && local < 0.28) {
        const from = actionPose(prev.action, prev.duration, prev.duration);
        pose = blendPose(from, pose, clamp(local / 0.28, 0, 1));
      }
    }
    if (!pose) {
      pose = emptyPose();
      pose.j.neck[1] += Math.sin(t * 0.9) * 2;
    }
    // speaking character gets a small emphatic nod while talking
    if (charId === 'lead' && pose) {
      pose.j.neck[0] += Math.sin(t * 6.2) * 1.1;
    }
    return pose;
  }

  private faceFor(stage: Stage, charId: string, t: number): FaceParams {
    const cues = stage.scene.expressions.filter((c) => c.characterId === charId).sort((a, b) => a.start - b.start);
    const active = cues.find((c) => t >= c.start && t <= c.start + c.duration);
    let base: FaceParams = { ...NEUTRAL_FACE, mouthCurve: 0.22 };
    if (active) {
      const target = expressionTarget(active.expression);
      const local = t - active.start;
      const prev = cues.filter((c) => c.start + c.duration <= t && c !== active).sort((a, b) => b.start - a.start)[0];
      if (prev && local < 0.3) {
        const from = expressionTarget(prev.expression);
        base = blendFace(from, target, local / 0.3);
      } else {
        base = blendFace(NEUTRAL_FACE, target, clamp(local / 0.45, 0, 1));
      }
    } else {
      const last = cues.filter((c) => c.start + c.duration < t).sort((a, b) => b.start - a.start)[0];
      if (last && t - (last.start + last.duration) < 0.5) {
        base = blendFace(expressionTarget(last.expression), NEUTRAL_FACE, (t - (last.start + last.duration)) / 0.5);
      }
    }
    return base;
  }

  /** Projected framing data for QA: where heads and props land on screen. */
  diagnostics() {
    if (!this.stage) return null;
    const stage = this.stage;
    const width = this.payload.width;
    const height = this.payload.height;
    const project = (v: THREE.Vector3) => {
      const p = v.clone().project(this.camera);
      return { x: (p.x * 0.5 + 0.5) * width, y: (-p.y * 0.5 + 0.5) * height, z: p.z };
    };
    const heads: Array<{ id: string; x: number; y: number; radius: number }> = [];
    for (const [id, rig] of stage.characters) {
      const headPos = new THREE.Vector3();
      rig.head.getWorldPosition(headPos);
      const p = project(headPos);
      const edge = project(headPos.clone().add(new THREE.Vector3(0.27, 0, 0)));
      heads.push({ id, x: Math.round(p.x), y: Math.round(p.y), radius: Math.round(Math.abs(edge.x - p.x)) });
    }
    const props = stage.scene.props.map((prop) => {
      const p = project(new THREE.Vector3(prop.x, 1.1, prop.z));
      return { id: prop.id, kind: prop.kind, x: Math.round(p.x), y: Math.round(p.y), inFrame: p.x > 0 && p.x < width && p.y > 0 && p.y < height && p.z < 1 };
    });
    const camTarget = project(new THREE.Vector3(stage.scene.camera.focusX, stage.scene.camera.focusY, stage.scene.camera.focusZ));
    return {
      sceneId: stage.scene.id,
      camera: {
        position: this.camera.position.toArray().map((n) => Number(n.toFixed(2))),
        fov: this.camera.fov,
        targetScreen: { x: Math.round(camTarget.x), y: Math.round(camTarget.y) },
      },
      heads,
      props,
      width,
      height,
    };
  }

  renderAt(globalTime: number) {
    const t = clamp(globalTime, 0, this.duration - 1e-4);
    let acc = 0;
    let index = 0;
    for (let i = 0; i < this.payload.timings.length; i++) {
      const tm = this.payload.timings[i];
      if (t < acc + tm.duration || i === this.payload.timings.length - 1) {
        index = i;
        acc = acc;
        break;
      }
      acc += tm.duration;
    }
    if (!this.stage || this.stage.index !== index) {
      if (this.stage) this.disposeStage(this.stage);
      this.stage = this.buildStage(index);
    }
    const stage = this.stage;
    const local = clamp(t - this.payload.timings[index].start, 0, stage.timing.duration);

    // Long scenes get a second camera angle (same shot size, different position)
    // so pacing stays around 3s per shot without ever re-cropping the subject.
    const cutAt = 0.55;
    const useAlt = stage.timing.duration > 5.6 && local > stage.timing.duration * cutAt;
    const base = stage.scene.camera;
    const camCue = useAlt
      ? { ...base, move: 'handheld' as const, focusX: base.focusX - 0.55, focusZ: base.focusZ, fov: base.fov ? base.fov + 3 : base.fov }
      : base;
    const camLocal = useAlt ? local - stage.timing.duration * cutAt : local;
    const camDuration = useAlt ? stage.timing.duration * (1 - cutAt) : stage.timing.duration;
    const pose = cameraPose(camCue, camLocal, camDuration, stage.setScale);
    this.camera.position.copy(pose.position);
    this.camera.fov = pose.fov;
    this.camera.aspect = this.payload.width / this.payload.height;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(pose.target);

    // place key light relative to the stage for consistent modelling
    stage.lights.key.target.position.copy(pose.target);
    stage.lights.fill.position.set(pose.target.x + 0.6, 2.3, pose.target.z + 2.0);

    const framesPerScene = Math.max(1, stage.timing.envelope.length);
    const frameIdx = Math.floor((local / Math.max(0.001, stage.timing.duration)) * framesPerScene);
    const envValue = stage.timing.envelope[clamp(frameIdx, 0, framesPerScene - 1)] ?? 0;

    for (const [id, rig] of stage.characters) {
      const talking = id === 'lead' ? clamp(envValue * 1.6, 0, 1) : 0;
      if (isCard(rig)) {
        const tr = actorTransform(stage.scene, id, local);
        rig.root.position.set(tr.x, 0, tr.z);
        const cue = stage.scene.actions
          .filter((c) => c.characterId === id && local >= c.start && local <= c.start + c.duration)
          .sort((a, b) => b.start - a.start)[0];
        const prev = cue
          ? stage.scene.actions.filter((c) => c.characterId === id && c.start + c.duration <= cue.start).sort((a, b) => b.start - a.start)[0]
          : undefined;
        const action = (CARD_ACTIONS[cue?.action ?? 'idle'] ?? 'idle') as CardAction;
        const prevAction = prev ? ((CARD_ACTIONS[prev.action] ?? 'idle') as CardAction) : undefined;
        const exprCue = stage.scene.expressions
          .filter((c) => c.characterId === id && local >= c.start && local <= c.start + c.duration)
          .sort((a, b) => b.start - a.start)[0];
        const expr = CARD_EXPRESSIONS[exprCue?.expression ?? 'neutral'] ?? 'neutral';
        const actionT = cue ? local - cue.start : local;
        rig.update({
          t: local,
          actionT,
          action,
          expr,
          talking,
          velocity: tr.velocity,
          cameraPosition: this.camera.position,
          gaze: this.camera.position,
          blend: cue ? clamp(actionT / 0.3, 0, 1) : 1,
          prevAction,
          sit: false,
        });
        continue;
      }
      const p = this.poseFor(stage, id, local);
      rig.applyPose(p);
      const f = this.faceFor(stage, id, local);
      const placement = stage.scene.actors.find((a) => a.characterId === id)!;
      const headWorld = new THREE.Vector3();
      rig.head.getWorldPosition(headWorld);
      const gaze = gazeToward(this.camera.position, headWorld, placement.facing);
      const blink = blinkAt(local + (id === 'lead' ? 0 : 1.7), id === 'lead' ? 2 : 9);
      const mouthFlutter = talking > 0.02 ? 0.06 * Math.sin(local * 27) : 0;
      rig.updateFace({ ...f, pupilX: gaze.x * 0.75, pupilY: gaze.y * 0.5 }, blink, clamp(talking + mouthFlutter, 0, 1), gaze.x, gaze.y);
    }

    this.renderer.render(stage.scene3d, this.camera);

    // --- 2D overlay: captions, grade, transition -------------------------
    const ctx = this.ctx;
    const { width, height } = this.payload;
    ctx.clearRect(0, 0, width, height);
    const style = this.payload.storyboard.meta.style;
    const transitions = this.payload.options?.transitions !== false;
    const fadeIn = transitions && stage.scene.transitionIn !== 'cut' ? clamp(1 - local / 0.35, 0, 1) : 0;
    const fadeOut = transitions && stage.scene.transitionIn !== 'cut' && local > stage.timing.duration - 0.25 ? clamp((local - (stage.timing.duration - 0.25)) / 0.25, 0, 1) : 0;
    const fade = Math.max(fadeIn, fadeOut);
    drawGrade(ctx, width, height, t, { vignette: style.vignette, grain: style.grain, fade });
    drawCaptions(ctx, stage.words, local, this.payload.storyboard.captions, width, height);
    drawSafeAreaHints(ctx, width, height, false);
  }
}

/** Debug-only staging markers; disabled in production renders. */
function drawSafeAreaHints(ctx: CanvasRenderingContext2D, width: number, height: number, on: boolean) {
  if (!on) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,0,0,0.4)';
  ctx.lineWidth = 2;
  ctx.strokeRect(width * 0.05, height * 0.05, width * 0.9, height * 0.9);
  ctx.restore();
}

export { DEG };
