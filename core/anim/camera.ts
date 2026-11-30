import * as THREE from 'three';
import type { CameraCue } from '../schema';
import { clamp, easeInOut, noise1, smoothNoise, DEG } from './math';

export interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

const SHOT_DIST: Record<string, number> = {
  wide: 5.4,
  medium: 4.3,
  closeup: 2.6,
  'extreme-closeup': 1.9,
};

/**
 * Cinematic camera rig: shot size + movement + a permanent subtle handheld
 * drift so no shot is ever fully static (the reference videos never are).
 */
export function cameraPose(cue: CameraCue, t: number, duration: number, setScale = 1): CameraPose {
  const u = clamp(duration > 0 ? t / duration : 0, 0, 1);
  const e = easeInOut(u);
  const fov = cue.fov ?? (cue.shot === 'wide' ? 42 : cue.shot === 'closeup' ? 30 : cue.shot === 'extreme-closeup' ? 26 : 36);
  let dist = (SHOT_DIST[cue.shot] ?? 4.5) * setScale;
  const target = new THREE.Vector3(cue.focusX, cue.focusY, cue.focusZ);
  let orbit = 0;
  let lateral = 0;
  // eye-level camera at character head height, slightly below the focus point
  let height = target.y - (cue.shot === 'wide' ? 0.05 : 0.14);

  switch (cue.move) {
    case 'push-in':
      dist *= 1 - 0.30 * e;
      break;
    case 'pull-out':
      dist *= 0.72 + 0.28 * e;
      break;
    case 'pan-left':
      lateral = 1.5 * (1 - 2 * e);
      target.x += 0.5 * (1 - 2 * e);
      break;
    case 'pan-right':
      lateral = -1.5 * (1 - 2 * e);
      target.x -= 0.5 * (1 - 2 * e);
      break;
    case 'tilt-up':
      target.y += 1.0 * e;
      break;
    case 'tilt-down':
      target.y -= 0.75 * e;
      break;
    case 'orbit':
      orbit = (-24 + 48 * e) * DEG;
      break;
    case 'crane-up':
      height = 1.05 + 1.7 * e;
      target.y += 0.5 * e;
      break;
    case 'handheld':
      height += 0.02;
      break;
    case 'static':
    default:
      break;
  }

  // handheld drift, always on, never a lock-off
  const drift = 0.5;
  const dx = smoothNoise(t * 0.9 + 3.1, 1) * 0.035 * drift;
  const dy = smoothNoise(t * 0.75 + 8.7, 2) * 0.022 * drift;
  const x = target.x + Math.sin(orbit) * dist + lateral + dx;
  const z = target.z + Math.cos(orbit) * dist;
  const y = height + dy;

  return { position: new THREE.Vector3(x, y, z), target, fov };
}

/** Look-behind-camera gaze hint for characters: -1..1 in face space. */
export function gazeToward(cam: THREE.Vector3, headWorld: THREE.Vector3, facingY: number): { x: number; y: number } {
  const toCam = cam.clone().sub(headWorld);
  const angle = Math.atan2(toCam.x, toCam.z) - facingY;
  const x = clamp(angle / (0.9), -1, 1);
  const y = clamp((toCam.y / Math.max(1, toCam.length())) * -1.6, -1, 1);
  return { x, y };
}

export const cameraNoise = noise1;
