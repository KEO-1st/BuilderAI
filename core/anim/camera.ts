import * as THREE from 'three';
import type { CameraCue, ShotAngle } from '../schema';
import { clamp, easeInOut, smoothNoise, DEG } from './math';

/**
 * Cinematic camera rig.
 *
 * Adapted from PremKit's subject-solved framing camera
 * (Refs/PremKit/animated-shorts-kit/code/src/engine/camera/camera.ts, MIT):
 * a shot names a subject and a size, and the camera is solved from the
 * subject's real position and height instead of a fixed set of hard-coded
 * distances. Moves animate framing parameters (azimuth, distance, elevation,
 * field of view), never raw coordinates, so a move cannot drift the subject out
 * of frame. Elevation and framing give us establishing shots, low angles,
 * overheads and aerial shots from the same rig.
 */

export interface CameraSubject {
  id: string;
  x: number;
  z: number;
  facing: number;
  scale: number;
  /** head height in metres for this character */
  headY: number;
}

export interface CameraContext {
  subjects: CameraSubject[];
  setRadius?: number;
  /** floor height of the current set */
  stageY?: number;
  /** minimum world-space camera height (foreground walls, parapets) */
  minY?: number;
}

export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  distance: number;
}

// distances are tuned for the ~1.4 m cut-out cast (head centre ~1.1 m)
const SHOT: Record<string, { dist: number; fov: number; aim: number; fill: number }> = {
  wide: { dist: 8.0, fov: 46, aim: 0.82, fill: 0.26 },
  full: { dist: 3.4, fov: 40, aim: 0.85, fill: 0.62 },
  medium: { dist: 3.0, fov: 34, aim: 1.0, fill: 0.8 },
  closeup: { dist: 2.4, fov: 30, aim: 1.0, fill: 1.05 },
  'extreme-closeup': { dist: 1.6, fov: 26, aim: 1.0, fill: 1.3 },
};

const ANGLE_EL: Record<ShotAngle, number> = {
  eye: 5,
  low: -16,
  high: 19,
  overhead: 62,
  aerial: 34,
};

/** Solve a camera for one shot at scene-local time `t`. */
export function cameraPose(
  cue: CameraCue,
  t: number,
  duration: number,
  ctx: CameraContext = { subjects: [] },
): CameraPose {
  const u = clamp(duration > 0 ? t / duration : 0, 0, 1);
  const e = easeInOut(u);
  const base = SHOT[cue.shot] ?? SHOT.medium;
  const fov = cue.fov ?? base.fov;

  const subject = cue.subject && cue.subject !== 'set' ? ctx.subjects.find((s) => s.id === cue.subject) : undefined;
  const partner = cue.partner ? ctx.subjects.find((s) => s.id === cue.partner) : undefined;
  const setRadius = ctx.setRadius ?? 10;
  const stageY = ctx.stageY ?? 0;

  let target: THREE.Vector3;
  let distance: number;
  let height: number;
  let azimuth: number; // radians around the subject, 0 = camera on the +Z side

  if (subject) {
    const aimY = stageY + subject.headY * base.aim;
    target = new THREE.Vector3(subject.x, aimY, subject.z);
    distance = base.dist * Math.max(0.6, subject.scale);
    height = aimY + Math.tan(ANGLE_EL[cue.angle] * DEG) * distance;
    azimuth = cue.azimuth * DEG;
  } else {
    target = new THREE.Vector3(cue.focusX, stageY + cue.focusY + 0.5, cue.focusZ);
    const detail = (cue.shot === 'closeup' || cue.shot === 'extreme-closeup') && (Math.abs(cue.focusX) > 0.001 || Math.abs(cue.focusZ) > 0.001);
    if (detail) {
      // prop detail: a real insert, not a distant establishing framing
      distance = base.dist * 1.05;
    } else {
      // establish the location: wide enough to read the set architecture
      distance = Math.max(base.dist * 0.9, setRadius * (cue.shot === 'wide' ? 1.05 : 0.55));
    }
    height = target.y + Math.tan(ANGLE_EL[cue.angle] * DEG) * distance;
    azimuth = cue.azimuth * DEG;
    if (cue.shot === 'wide' || cue.angle === 'aerial' || cue.angle === 'overhead') {
      // frame the set from above its centre, not from the floor
      height = Math.max(height, stageY + (cue.angle === 'aerial' ? 12 : cue.angle === 'overhead' ? 8.5 : 3.2));
    }
  }
  if (ctx.minY !== undefined) height = Math.max(height, ctx.minY);

  // ---- in-shot moves: animate the framing, never the raw camera point ----
  switch (cue.move) {
    case 'push-in':
      distance *= 1 - 0.24 * e;
      break;
    case 'pull-out':
      distance *= 0.74 + 0.26 * e;
      break;
    case 'dolly-through':
      distance *= 1 - 0.42 * e;
      target.y += 0.2 * e;
      break;
    case 'pan-left':
      azimuth += (10 + 8 * e) * DEG;
      break;
    case 'pan-right':
      azimuth -= (10 + 8 * e) * DEG;
      break;
    case 'tilt-up':
      target.y += 0.85 * e;
      break;
    case 'tilt-down':
      target.y -= 0.7 * e;
      break;
    case 'orbit':
      azimuth += (-24 + 48 * e) * DEG;
      break;
    case 'crane-up':
      height += 2.6 * e;
      target.y += 0.35 * e;
      break;
    case 'crane-down':
      height -= 1.7 * e;
      target.y -= 0.25 * e;
      break;
    case 'tracking':
      azimuth += (8 - 16 * e) * DEG;
      distance *= 1 - 0.08 * e;
      break;
    case 'aerial-drift':
      azimuth += (-16 + 32 * e) * DEG;
      height += 2.0 * e;
      break;
    case 'whip-pan': {
      const w = Math.pow(e, 4);
      azimuth += (42 + 38 * w) * DEG;
      break;
    }
    case 'handheld':
      break;
    case 'static':
    default:
      // never a dead lock-off: a slow creep keeps the frame alive
      distance *= 1 - 0.035 * e;
      break;
  }

  // over-the-shoulder: sit behind and to the side of the partner, look past
  // their shoulder at the subject. Far enough back that neither head crops.
  let position: THREE.Vector3;
  if (partner && subject && cue.shot !== 'wide' && cue.angle === 'eye') {
    const toSubject = new THREE.Vector3(subject.x - partner.x, 0, subject.z - partner.z);
    if (toSubject.length() < 0.01) toSubject.set(0, 0, 1);
    toSubject.normalize();
    const side = new THREE.Vector3(-toSubject.z, 0, toSubject.x);
    position = new THREE.Vector3(partner.x, 0, partner.z)
      .addScaledVector(toSubject, -2.7)
      .addScaledVector(side, 0.95);
    position.y = stageY + partner.headY * 0.92;
    target = new THREE.Vector3(subject.x, stageY + subject.headY * 0.95, subject.z);
    distance = position.distanceTo(target);
  } else {
    position = new THREE.Vector3(
      target.x + Math.sin(azimuth) * distance,
      height,
      target.z + Math.cos(azimuth) * distance,
    );
  }

  // operator drift: small, continuous, so nothing is ever a completely static
  // frame (the reference shorts move 77 % of the time)
  const drift = 0.055;
  position.x += smoothNoise(t * 0.8 + 3.1, 1) * drift;
  position.y += smoothNoise(t * 0.7 + 8.7, 2) * drift * 0.5;
  position.y = Math.max(0.32, position.y);

  return { position, target, fov, distance };
}

/** Look-behind-camera gaze hint for characters: -1..1 in face space. */
export function gazeToward(cam: THREE.Vector3, headWorld: THREE.Vector3, facingY: number): { x: number; y: number } {
  const toCam = cam.clone().sub(headWorld);
  const angle = Math.atan2(toCam.x, toCam.z) - facingY;
  const x = clamp(angle / 0.9, -1, 1);
  const y = clamp((toCam.y / Math.max(1, toCam.length())) * -1.6, -1, 1);
  return { x, y };
}
