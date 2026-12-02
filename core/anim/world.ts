import * as THREE from 'three';
import type { Scene, Shot } from '../schema';
import type { RenderPayload, SceneTiming, ShotTiming } from '../render/types';
import { createCharacter, type RiggedCharacter } from './character';
import { CardCharacter, CARD_ACTIONS, CARD_EXPRESSIONS, type CardAction } from './card/rig';
import { registerCharacter } from './card/fromspec';
import { createEnvironment, createProp } from './environments';
import { cameraPose, gazeToward, type CameraSubject } from './camera';
import { actionPose, blendPose, emptyPose, blinkAt, type Pose } from './poses';
import { blendFace, expressionTarget, NEUTRAL_FACE, type FaceParams } from './face';
import { drawCaptions, drawGrade, wordsForCue, type WordCue } from './captions';
import { clamp, DEG } from './math';

interface Stage {
  sceneIndex: number;
  shotIndex: number;
  scene: Scene;
  shot: Shot;
  timing: SceneTiming;
  shotTiming: ShotTiming;
  scene3d: THREE.Scene;
  env: THREE.Group;
  characters: Map<string, StageRig>;
  words: WordCue[];
  lights: { key: THREE.DirectionalLight; rim: THREE.DirectionalLight; hemi: THREE.HemisphereLight; fill: THREE.PointLight };
  setScale: number;
  setRadius: number;
  stageY: number;
  minCameraY?: number;
  /** environment and prop meshes that must not sit between the lens and the cast */
  occluders: THREE.Object3D[];
}

type StageRig = RiggedCharacter | CardCharacter;
const isCard = (rig: StageRig): rig is CardCharacter => rig instanceof CardCharacter;

// Camera distance for an establishing set shot. Interior rooms must stay inside
// their walls, otherwise the shot shows the outside of the set (a blank wall).
const occlusionRay = new THREE.Raycaster();

/** True when set geometry or a prop sits between the lens and the subject. */
function lineBlocked(pose: { position: THREE.Vector3; target: THREE.Vector3 }, occluders: THREE.Object3D[]): boolean {
  const dir = pose.target.clone().sub(pose.position);
  const dist = dir.length();
  if (dist < 0.5) return false;
  dir.normalize();
  occlusionRay.set(pose.position, dir);
  occlusionRay.near = 0.12;
  occlusionRay.far = dist - 0.3;
  return occlusionRay.intersectObjects(occluders, true).length > 0;
}

const SET_RADIUS: Record<string, number> = {
  castle: 12, 'castle-wall': 11, village: 12, market: 10, harbor: 11, battlefield: 16,
  'throne-hall': 7, workshop: 5.5, forest: 12, bridge: 9, house: 4.5, temple: 8,
  street: 10, store: 4.5, room: 4.5, lab: 4.5, kitchen: 4, elevator: 2.4, train: 5,
  desert: 16, space: 9, stage: 7,
};

/** The fallback shot used by hand-authored or legacy boards. */
function legacyShot(scene: Scene): Shot {
  return {
    id: `legacy-${scene.id}`,
    wordStart: 0,
    wordEnd: 1,
    environment: scene.environment,
    timeOfDay: scene.timeOfDay,
    variation: scene.variation,
    lighting: scene.lighting,
    camera: scene.camera,
    actors: scene.actors,
    actions: scene.actions,
    expressions: scene.expressions,
    props: scene.props,
    objective: scene.objective,
    sfx: scene.sfx,
    transitionIn: scene.transitionIn,
  };
}

function shotTimingsFor(timing: SceneTiming, scene: Scene): ShotTiming[] {
  const shots = scene.shots.length ? scene.shots : [legacyShot(scene)];
  if (timing.shots?.length === shots.length) return timing.shots;
  return shots.map((s, i) => ({
    shotId: s.id,
    start: (i / shots.length) * timing.duration,
    duration: timing.duration / shots.length,
  }));
}

/**
 * Where an actor stands at shot time `t`. Walk/run cues travel to explicit
 * destinations in set space; the card rig's step phase is driven by the
 * travelled distance, so the feet plant and do not skate in place.
 */
function actorTransform(shot: Shot, characterId: string, t: number, dt = 1 / 60) {
  const placement = shot.actors.find((a) => a.characterId === characterId) ?? {
    characterId, x: 0, z: 0, facing: 0, scale: 1, focus: false,
  };
  const cues = shot.actions
    .filter((c) => c.characterId === characterId && (c.action === 'walk' || c.action === 'run' || c.action === 'row'))
    .sort((a, b) => a.start - b.start);
  const dirX = Math.cos(placement.facing);
  const dirZ = Math.sin(placement.facing);

  const positionAt = (time: number) => {
    let x = placement.x;
    let z = placement.z;
    let speed = 0;
    let facing = placement.facing;
    for (const cue of cues) {
      const v = cue.action === 'run' ? 1.6 : 0.78;
      const end = cue.start + cue.duration;
      if (time < cue.start) break;
      const local = Math.min(time, end) - cue.start;
      if (cue.toX !== undefined || cue.toZ !== undefined) {
        const tx = cue.toX ?? x;
        const tz = cue.toZ ?? z;
        const d = Math.hypot(tx - x, tz - z);
        const dur = Math.max(0.2, d / v);
        const u = clamp(local / dur, 0, 1);
        const eased = u * u * (3 - 2 * u);
        const nx = x + (tx - x) * eased;
        const nz = z + (tz - z) * eased;
        if (time < end) {
          speed = u < 1 ? v * Math.min(1, local / 0.25) * Math.min(1, (cue.duration - local) / 0.25) : 0;
          facing = Math.atan2(tx - placement.x, tz - placement.z);
        }
        x = nx;
        z = nz;
        if (time < end) break;
      } else {
        const d = v * local;
        x = placement.x + dirX * d;
        z = placement.z + dirZ * d;
        if (time < end) {
          speed = v * Math.min(1, local / 0.25) * Math.min(1, (cue.duration - local) / 0.25);
          break;
        }
      }
    }
    return { x, z, speed, facing };
  };

  const p = positionAt(t);
  const n = positionAt(t + dt);
  return {
    placement,
    x: clamp(p.x, -7, 7),
    z: clamp(p.z, -5, 5),
    velocity: new THREE.Vector3((n.x - p.x) / dt, 0, (n.z - p.z) / dt),
    facing: p.facing,
  };
}

export class World {
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private ctx: CanvasRenderingContext2D;
  private overlay: HTMLCanvasElement;
  private stage: Stage | null = null;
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

    this.camera = new THREE.PerspectiveCamera(36, payload.width / payload.height, 0.05, 160);
    this.duration = payload.timings.reduce((a, s) => a + s.duration, 0);
  }

  get webglInfo(): string {
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'WebGL2';
  }

  private buildStage(sceneIndex: number, shotIndex: number): Stage {
    const timing = this.payload.timings[sceneIndex];
    const scene = this.payload.storyboard.scenes[sceneIndex];
    const shots = scene.shots.length ? scene.shots : [legacyShot(scene)];
    const shot = shots[Math.min(shotIndex, shots.length - 1)];
    const shotTiming = shotTimingsFor(timing, scene)[Math.min(shotIndex, shots.length - 1)];
    const scene3d = new THREE.Scene();

    const env = createEnvironment(shot.environment, shot.timeOfDay, shot.variation, shot.lighting.mood);
    // put the set's clear staging area at the world origin so the staged actors
    // (which always start at 0,0) are never behind a stall or off the rampart
    env.group.position.set(-env.stageX, 0, -env.stageZ);
    scene3d.add(env.group);
    scene3d.background = new THREE.Color(env.theme.sky);
    scene3d.fog = new THREE.FogExp2(env.theme.sky, env.theme.fog);

    const hemi = new THREE.HemisphereLight(env.theme.ambient, env.theme.floor, shot.lighting.ambientIntensity * 0.62);
    scene3d.add(hemi);

    const key = new THREE.DirectionalLight(env.theme.key, shot.lighting.keyIntensity * 1.85);
    key.position.set(4.2, 7.2, 5.0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 34;
    key.shadow.camera.left = -9;
    key.shadow.camera.right = 9;
    key.shadow.camera.top = 9;
    key.shadow.camera.bottom = -5;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.target.position.set(0, 1, 0);
    scene3d.add(key);
    scene3d.add(key.target);

    const rim = new THREE.DirectionalLight('#8fb4d8', shot.lighting.rimIntensity);
    rim.position.set(-5, 4.2, -5.5);
    scene3d.add(rim);

    const fill = new THREE.PointLight(env.theme.key, 2.0, 9, 2);
    fill.position.set(0, 2.4, 3.0);
    scene3d.add(fill);

    const characters = new Map<string, StageRig>();
    const cardStyle = (this.payload.options?.characterStyle ?? 'card') === 'card';
    for (const spec of this.payload.storyboard.characters) {
      const placement = shot.actors.find((a) => a.characterId === spec.id);
      if (!placement) continue;
      if (cardStyle) {
        const who = registerCharacter(spec);
        const rig = new CardCharacter(spec, who, {});
        const tr = actorTransform(shot, spec.id, 0);
        rig.root.position.set(tr.x, env.stageY, tr.z);
        scene3d.add(rig.root);
        characters.set(spec.id, rig);
      } else {
        const rig = createCharacter(spec);
        rig.root.position.set(placement.x, env.stageY, placement.z);
        rig.root.rotation.y = placement.facing;
        rig.root.scale.setScalar(placement.scale);
        scene3d.add(rig.root);
        characters.set(spec.id, rig);
      }
    }

    const occluders: THREE.Object3D[] = [env.group];
    for (const prop of shot.props) {
      const obj = createProp(prop.kind);
      obj.position.set(prop.x, env.stageY + prop.y, prop.z);
      obj.rotation.y = prop.rotation;
      obj.scale.setScalar(prop.scale);
      scene3d.add(obj);
      occluders.push(obj);
    }

    const words = timing.captions.flatMap((cue) => wordsForCue(cue));
    return {
      sceneIndex, shotIndex, scene, shot, timing, shotTiming, scene3d, env: env.group, characters, words,
      lights: { key, rim, hemi, fill }, setScale: env.setScale, setRadius: SET_RADIUS[shot.environment] ?? 10,
      stageY: env.stageY, minCameraY: env.cameraMinLift !== undefined ? env.stageY + env.cameraMinLift : undefined,
      occluders,
    };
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
    const cues = stage.shot.actions.filter((c) => c.characterId === charId).sort((a, b) => a.start - b.start);
    let pose: Pose | null = null;
    const active = cues.find((c) => t >= c.start && t <= c.start + c.duration);
    if (!active && cues.length) {
      const last = cues.filter((c) => c.start + c.duration < t).sort((a, b) => b.start - a.start)[0];
      if (last && t - (last.start + last.duration) < 0.3) {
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
    return pose;
  }

  private faceFor(stage: Stage, charId: string, t: number): FaceParams {
    const cues = stage.shot.expressions.filter((c) => c.characterId === charId).sort((a, b) => a.start - b.start);
    const active = cues.find((c) => t >= c.start && t <= c.start + c.duration);
    let base: FaceParams = { ...NEUTRAL_FACE, mouthCurve: 0.22 };
    if (active) {
      const target = expressionTarget(active.expression);
      const local = t - active.start;
      const prev = cues.filter((c) => c.start + c.duration <= t && c !== active).sort((a, b) => b.start - a.start)[0];
      if (prev && local < 0.3) base = blendFace(expressionTarget(prev.expression), target, local / 0.3);
      else base = blendFace(NEUTRAL_FACE, target, clamp(local / 0.45, 0, 1));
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
    const props = stage.shot.props.map((prop) => {
      const p = project(new THREE.Vector3(prop.x, 1.1, prop.z));
      return { id: prop.id, kind: prop.kind, x: Math.round(p.x), y: Math.round(p.y), inFrame: p.x > 0 && p.x < width && p.y > 0 && p.y < height && p.z < 1 };
    });
    return {
      sceneId: stage.scene.id,
      shotId: stage.shot.id,
      environment: stage.shot.environment,
      camera: {
        size: stage.shot.camera.shot,
        angle: stage.shot.camera.angle,
        move: stage.shot.camera.move,
        position: this.camera.position.toArray().map((n) => Number(n.toFixed(2))),
        fov: this.camera.fov,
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
    let sceneIndex = 0;
    for (let i = 0; i < this.payload.timings.length; i++) {
      const tm = this.payload.timings[i];
      if (t < acc + tm.duration || i === this.payload.timings.length - 1) {
        sceneIndex = i;
        break;
      }
      acc += tm.duration;
    }
    const timing = this.payload.timings[sceneIndex];
    const scene = this.payload.storyboard.scenes[sceneIndex];
    const sceneLocal = clamp(t - acc, 0, timing.duration);
    const shotTimings = shotTimingsFor(timing, scene);
    let shotIndex = shotTimings.findIndex((s) => sceneLocal < s.start + s.duration);
    if (shotIndex < 0) shotIndex = shotTimings.length - 1;
    const shotTiming = shotTimings[shotIndex];

    if (!this.stage || this.stage.sceneIndex !== sceneIndex || this.stage.shotIndex !== shotIndex) {
      if (this.stage) this.disposeStage(this.stage);
      this.stage = this.buildStage(sceneIndex, shotIndex);
    }
    const stage = this.stage;
    const local = clamp(sceneLocal - shotTiming.start, 0, shotTiming.duration);
    const shot = stage.shot;

    // ---- camera: subjects are measured from the actual staged cast ----
    const subjects: CameraSubject[] = [];
    for (const placement of shot.actors) {
      const tr = actorTransform(shot, placement.characterId, local);
      subjects.push({ id: placement.characterId, x: tr.x, z: tr.z, facing: tr.facing, scale: placement.scale, headY: 1.12 * placement.scale });
    }
    const cameraCtx = {
      subjects,
      setRadius: stage.setRadius,
      stageY: stage.stageY,
      minY: stage.minCameraY,
    };
    let pose = cameraPose(shot.camera, local, shotTiming.duration, cameraCtx);
    // An actor close-up must actually see the actor: if a banner, stall or wall
    // crosses the lens, try nearby azimuths before accepting the composition.
    if (shot.camera.subject && shot.camera.subject !== 'set' && shot.actors.length > 0) {
      stage.scene3d.updateMatrixWorld(true);
      for (const off of [0, 24, -24, 48, -48, 75, -75, 105, -105]) {
        const candidate = off === 0 ? pose : cameraPose({ ...shot.camera, azimuth: shot.camera.azimuth + off }, local, shotTiming.duration, cameraCtx);
        if (!lineBlocked(candidate, stage.occluders)) {
          pose = candidate;
          break;
        }
      }
    }
    this.camera.position.copy(pose.position);
    this.camera.fov = pose.fov;
    this.camera.aspect = this.payload.width / this.payload.height;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(pose.target);

    stage.lights.key.target.position.set(pose.target.x, 0.8, pose.target.z);
    stage.lights.fill.position.set(pose.target.x + 0.8, 2.6, pose.target.z + 2.4);

    for (const [id, rig] of stage.characters) {
      const tr = actorTransform(shot, id, local);
      const cue = shot.actions
        .filter((c) => c.characterId === id && local >= c.start && local <= c.start + c.duration)
        .sort((a, b) => b.start - a.start)[0];
      const prev = cue
        ? shot.actions.filter((c) => c.characterId === id && c.start + c.duration <= cue.start).sort((a, b) => b.start - a.start)[0]
        : undefined;
      const exprCue = shot.expressions
        .filter((c) => c.characterId === id && local >= c.start && local <= c.start + c.duration)
        .sort((a, b) => b.start - a.start)[0];
      const expr = exprCue?.expression ?? 'neutral';

      // gaze target: the prop this actor handles, the partner they face, or the camera
      const gazeTarget = new THREE.Vector3(this.camera.position.x, 1.45, this.camera.position.z);
      const targetProp = shot.props.find((p) => Math.hypot(p.x - tr.x, p.z - tr.z) < 2.2);
      if (targetProp && ['inspect', 'point', 'grab', 'build', 'press', 'hold', 'lift', 'carry', 'throw'].includes(cue?.action ?? '')) {
        gazeTarget.set(targetProp.x, 1.1, targetProp.z);
      }
      const headWorld = new THREE.Vector3(tr.x, 1.12 * tr.placement.scale, tr.z);
      const camDir = Math.atan2(this.camera.position.x - tr.x, this.camera.position.z - tr.z);
      const tgtDir = Math.atan2(gazeTarget.x - tr.x, gazeTarget.z - tr.z);
      let headYaw = Math.atan2(Math.sin(tgtDir - camDir), Math.cos(tgtDir - camDir));
      headYaw = clamp(headYaw, -0.62, 0.62);

      if (isCard(rig)) {
        rig.root.position.set(tr.x, 0, tr.z);
        const action = (CARD_ACTIONS[cue?.action ?? 'idle'] ?? 'idle') as CardAction;
        const prevAction = prev ? ((CARD_ACTIONS[prev.action] ?? 'idle') as CardAction) : undefined;
        rig.update({
          t: local,
          actionT: cue ? local - cue.start : local,
          action,
          expr: CARD_EXPRESSIONS[expr] ?? 'neutral',
          talking: 0, // characters are silent: the narrator is not in the scene
          velocity: tr.velocity,
          cameraPosition: this.camera.position,
          gaze: gazeTarget,
          blend: cue ? clamp((local - cue.start) / 0.3, 0, 1) : 1,
          prevAction,
          headYaw,
          sit: action === 'sit' || action === 'drive' || action === 'row',
        });
        continue;
      }

      const p = this.poseFor(stage, id, local);
      rig.applyPose(p);
      const f = this.faceFor(stage, id, local);
      const gaze = gazeToward(this.camera.position, headWorld, tr.facing);
      const blink = blinkAt(local + (id === 'lead' ? 0 : 1.7), id === 'lead' ? 2 : 9);
      rig.updateFace({ ...f, pupilX: gaze.x * 0.75, pupilY: gaze.y * 0.5 }, blink, 0, gaze.x, gaze.y);
    }

    this.renderer.render(stage.scene3d, this.camera);

    // --- 2D overlay: captions are timed to the narration line, not the shot ---
    const ctx = this.ctx;
    const { width, height } = this.payload;
    ctx.clearRect(0, 0, width, height);
    const style = this.payload.storyboard.meta.style;
    const transitions = this.payload.options?.transitions !== false;
    const soft = shot.transitionIn !== 'cut';
    const fadeIn = transitions && soft ? clamp(1 - local / 0.28, 0, 1) : 0;
    const fadeOut = transitions && soft && local > shotTiming.duration - 0.22 ? clamp((local - (shotTiming.duration - 0.22)) / 0.22, 0, 1) : 0;
    const fade = Math.max(fadeIn, fadeOut);
    drawGrade(ctx, width, height, t, { vignette: style.vignette, grain: style.grain, fade });
    drawCaptions(ctx, stage.words, sceneLocal, this.payload.storyboard.captions, width, height);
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
