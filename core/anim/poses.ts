import type { ActionId } from '../schema';
import { clamp, easeInOut, noise1, smoothNoise } from './math';

export const JOINTS = [
  'hips',
  'spine',
  'neck',
  'shoulderL',
  'shoulderR',
  'elbowL',
  'elbowR',
  'wristL',
  'wristR',
  'thighL',
  'thighR',
  'kneeL',
  'kneeR',
  'ankleL',
  'ankleR',
] as const;

export type Joint = (typeof JOINTS)[number];
export type Vec3 = [number, number, number];

export interface Pose {
  j: Record<Joint, Vec3>;
  /** vertical hip offset in metres (negative = crouch) */
  hip: number;
  /** whole-body lean (degrees) around X and Z */
  lean: Vec3;
  /** root forward movement in metres (used by walk/run in place) */
  stride: number;
  /** 0..1 finger curl, so hands can grip a prop or press a button */
  grip?: number;
}

const zero = (): Record<Joint, Vec3> =>
  Object.fromEntries(JOINTS.map((n) => [n, [0, 0, 0] as Vec3])) as Record<Joint, Vec3>;

export function emptyPose(): Pose {
  const j = zero();
  // Arms rest slightly away from the body and bent at the elbow.
  j.shoulderL = [2, 0, -7];
  j.shoulderR = [2, 0, 7];
  j.elbowL = [-8, 0, 0];
  j.elbowR = [-8, 0, 0];
  return { j, hip: 0, lean: [0, 0, 0], stride: 0, grip: 0 };
}

function set(p: Pose, joint: Joint, x: number, y: number, z: number) {
  p.j[joint] = [x, y, z];
}

/** Breathing / weight-shift layer added to every action. */
function idleLayer(p: Pose, t: number, energy: number) {
  const breath = Math.sin(t * 2.1) * (0.9 + energy * 0.6);
  p.j.spine[0] += breath;
  p.j.neck[0] += -breath * 0.4 + smoothNoise(t * 0.8, 3) * 1.6;
  p.j.neck[1] += smoothNoise(t * 0.55, 9) * 3.2;
  p.hip += Math.sin(t * 2.1) * 0.004;
  p.j.shoulderL[2] += smoothNoise(t * 1.2, 1) * 2;
  p.j.shoulderR[2] += smoothNoise(t * 1.2, 2) * 2;
  p.lean[2] += smoothNoise(t * 0.4, 5) * 1.2;
}

function walkCycle(p: Pose, phase: number, speed: number) {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const stride = 34 * speed;
  set(p, 'thighL', -stride * s, 0, 2);
  set(p, 'thighR', stride * s, 0, -2);
  const kneeL = Math.max(0, s) * 45 * speed + 6;
  const kneeR = Math.max(0, -s) * 45 * speed + 6;
  set(p, 'kneeL', kneeL, 0, 0);
  set(p, 'kneeR', kneeR, 0, 0);
  set(p, 'ankleL', -kneeL * 0.35, 0, 0);
  set(p, 'ankleR', -kneeR * 0.35, 0, 0);
  // arms swing opposite to legs, bent
  set(p, 'shoulderL', 6 - stride * 0.85 * s, 0, -8);
  set(p, 'shoulderR', 6 + stride * 0.85 * s, 0, 8);
  set(p, 'elbowL', -22 - 10 * Math.max(0, -s), 0, 0);
  set(p, 'elbowR', -22 - 10 * Math.max(0, s), 0, 0);
  p.hip = Math.abs(c) * 0.026 - 0.02;
  p.j.spine[2] = s * 2.2;
  p.j.neck[1] = -s * 4;
  p.stride = 0;
}

/**
 * Pose for an action at local time `t` within a cue of `duration` seconds.
 * Angles are degrees; character faces +Z.
 */
export function actionPose(action: ActionId, t: number, duration: number, seed = 0): Pose {
  const p = emptyPose();
  const u = clamp(duration > 0 ? t / duration : 0, 0, 1);
  const energy = action === 'run' || action === 'panic' ? 1.6 : 1;

  switch (action) {
    case 'idle': {
      const shift = smoothNoise(t * 0.5, seed + 4);
      p.j.thighL[2] += shift * 1.2;
      p.j.thighR[2] += shift * 1.2;
      p.j.shoulderL[2] += shift * 2;
      p.j.shoulderR[2] += shift * 2;
      p.hip -= 0.004;
      break;
    }
    case 'talk': {
      const beat = Math.sin(t * 5.4 + seed);
      const beat2 = Math.sin(t * 3.1 + seed * 2);
      // conversational right-hand gestures
      set(p, 'shoulderR', -18 - beat * 10, 0, 16 + beat2 * 6);
      set(p, 'elbowR', -58 - beat * 18, 0, 0);
      set(p, 'wristR', 0, beat * 12, 0);
      set(p, 'shoulderL', -6 - beat2 * 5, 0, -10);
      set(p, 'elbowL', -30 - beat * 8, 0, 0);
      p.j.neck[0] += beat * 2.5;
      p.j.spine[0] += beat2 * 1.4;
      break;
    }
    case 'press': {
      const push = Math.max(0, Math.sin(t * 5.5));
      set(p, 'shoulderR', -74, 0, 10);
      set(p, 'elbowR', -34 + push * 20, 0, 0);
      set(p, 'wristR', 0, 0, -4);
      set(p, 'shoulderL', 0, 0, -10);
      set(p, 'elbowL', -18, 0, 0);
      p.grip = 0.55 + push * 0.4;
      p.j.neck[0] += -4;
      p.j.neck[1] -= 7;
      p.lean[0] = -3;
      break;
    }
    case 'type': {
      const tap = Math.sin(t * 22);
      set(p, 'shoulderR', -58, 0, 12);
      set(p, 'elbowR', -66 + tap * 5, 0, 0);
      set(p, 'wristR', tap * 8, 0, 0);
      set(p, 'shoulderL', -58, 0, -12);
      set(p, 'elbowL', -66 - tap * 5, 0, 0);
      set(p, 'wristL', -tap * 8, 0, 0);
      p.grip = 0.35;
      p.lean[0] = -5;
      p.j.spine[0] = -4;
      p.j.neck[0] = -8;
      break;
    }
    case 'point': {
      const raise = easeInOut(clamp(t / 0.35, 0, 1));
      set(p, 'shoulderR', (-88 * raise), 0, (8 + 12 * raise));
      set(p, 'elbowR', (-6 * raise) - 6, 0, 0);
      set(p, 'wristR', 0, 0, -6);
      set(p, 'shoulderL', 0, 0, -10);
      set(p, 'elbowL', -18, 0, 0);
      p.j.neck[1] -= 12 * raise;
      p.j.spine[1] -= 4 * raise;
      p.lean[0] = -2 * raise;
      break;
    }
    case 'wave': {
      const w = Math.sin(t * 9) * 16;
      set(p, 'shoulderR', -30, 0, 96);
      set(p, 'elbowR', -20, 0, 24 + w);
      set(p, 'wristR', 0, 0, w * 0.6);
      set(p, 'shoulderL', 2, 0, -9);
      p.j.neck[2] += 4;
      break;
    }
    case 'shrug': {
      const s = easeInOut(clamp(t / 0.4, 0, 1));
      set(p, 'shoulderL', -12 * s, 0, -22 * s);
      set(p, 'shoulderR', -12 * s, 0, 22 * s);
      set(p, 'elbowL', -66 * s, 0, -10 * s);
      set(p, 'elbowR', -66 * s, 0, 10 * s);
      set(p, 'wristL', 0, 0, -30 * s);
      set(p, 'wristR', 0, 0, 30 * s);
      p.j.neck[0] += 4 * s;
      p.j.spine[0] -= 3 * s;
      break;
    }
    case 'walk':
      walkCycle(p, t * 5.2, 0.8);
      break;
    case 'run': {
      walkCycle(p, t * 9.4, 1.5);
      p.lean[0] = 13;
      p.j.spine[0] += 4;
      p.hip += 0.01;
      break;
    }
    case 'reach': {
      const r = easeInOut(clamp(t / 0.5, 0, 1));
      set(p, 'shoulderR', -78 * r, 0, 6);
      set(p, 'elbowR', -8, 0, 0);
      set(p, 'shoulderL', -10, 0, -8);
      set(p, 'elbowL', -20, 0, 0);
      p.lean[0] = -7 * r;
      p.j.spine[0] += -4 * r;
      p.j.neck[0] += -6 * r;
      break;
    }
    case 'hold': {
      set(p, 'shoulderR', -62, 0, 12);
      set(p, 'elbowR', -62, 0, 0);
      set(p, 'shoulderL', -62, 0, -12);
      set(p, 'elbowL', -62, 0, 0);
      p.j.spine[0] += -2;
      p.grip = 1;
      break;
    }
    case 'inspect': {
      const lean = easeInOut(clamp(t / 0.5, 0, 1));
      p.lean[0] = -16 * lean;
      p.j.spine[0] = -8 * lean;
      p.j.neck[0] = -10 * lean + Math.sin(t * 1.6) * 2;
      p.j.shoulderR = [-34 * lean, 0, 14];
      p.j.elbowR = [-70 * lean, 0, 0];
      p.j.shoulderL = [8, 0, -12];
      p.j.elbowL = [-46 * lean, 0, 0];
      p.grip = 0.8;
      break;
    }
    case 'celebrate': {
      const up = easeInOut(clamp(t / 0.4, 0, 1));
      const bounce = Math.max(0, Math.sin(t * 6.5)) * 0.05;
      set(p, 'shoulderL', -20, 0, -150 * up);
      set(p, 'shoulderR', -20, 0, 150 * up);
      set(p, 'elbowL', -18, 0, 0);
      set(p, 'elbowR', -18, 0, 0);
      p.hip += bounce;
      p.j.neck[0] += -6 * up;
      p.j.spine[0] += -4 * up;
      break;
    }
    case 'panic': {
      const shake = Math.sin(t * 26) * 3;
      set(p, 'shoulderL', -30, 0, -118 + shake);
      set(p, 'shoulderR', -30, 0, 118 - shake);
      set(p, 'elbowL', -46, 0, 0);
      set(p, 'elbowR', -46, 0, 0);
      p.j.spine[0] += 4 + shake * 0.4;
      p.j.neck[0] += 6;
      p.j.kneeL = [12, 0, 6];
      p.j.kneeR = [12, 0, -6];
      p.lean[2] = shake;
      p.hip -= 0.03;
      break;
    }
    case 'sit': {
      const s = easeInOut(clamp(t / 0.5, 0, 1));
      p.hip -= 0.36 * s;
      set(p, 'thighL', -88 * s, 0, 4);
      set(p, 'thighR', -88 * s, 0, -4);
      set(p, 'kneeL', 92 * s, 0, 0);
      set(p, 'kneeR', 92 * s, 0, 0);
      set(p, 'ankleL', -4 * s, 0, 0);
      set(p, 'ankleR', -4 * s, 0, 0);
      set(p, 'shoulderL', -18 * s, 0, -10);
      set(p, 'shoulderR', -18 * s, 0, 10);
      set(p, 'elbowL', -52 * s, 0, 0);
      set(p, 'elbowR', -52 * s, 0, 0);
      p.lean[0] = -3 * s;
      break;
    }
    case 'fall': {
      const f = easeInOut(clamp(t / 0.7, 0, 1));
      p.lean[2] = 78 * f;
      p.hip -= 0.14 * f;
      set(p, 'shoulderL', -20, 0, -80 * f);
      set(p, 'shoulderR', -20, 0, 80 * f);
      set(p, 'thighL', -20 * f, 0, 14 * f);
      set(p, 'thighR', -30 * f, 0, -14 * f);
      break;
    }
    case 'lift': {
      const l = easeInOut(clamp(t / 0.6, 0, 1));
      p.hip -= 0.08 * l;
      p.lean[0] = -10 * l;
      set(p, 'shoulderL', -96 * l, 0, -10);
      set(p, 'shoulderR', -96 * l, 0, 10);
      set(p, 'elbowL', -14, 0, 0);
      set(p, 'elbowR', -14, 0, 0);
      p.grip = 0.9;
      p.j.kneeL = [24 * l, 0, 3];
      p.j.kneeR = [24 * l, 0, -3];
      break;
    }
    default:
      break;
  }

  idleLayer(p, t + seed * 3.1, energy);
  // subtle settle at cue edges keeps cuts from snapping
  const settle = Math.min(1, Math.min(u, 1 - u) * 8 + 0.35);
  for (const k of JOINTS) {
    p.j[k][0] *= settle * (p.j[k][0] === 0 ? 1 : 1);
  }
  return p;
}

export function blendPose(a: Pose, b: Pose, w: number): Pose {
  const t = clamp(w, 0, 1);
  const out = emptyPose();
  for (const k of JOINTS) {
    out.j[k] = [
      a.j[k][0] + (b.j[k][0] - a.j[k][0]) * t,
      a.j[k][1] + (b.j[k][1] - a.j[k][1]) * t,
      a.j[k][2] + (b.j[k][2] - a.j[k][2]) * t,
    ];
  }
  out.hip = a.hip + (b.hip - a.hip) * t;
  out.lean = [
    a.lean[0] + (b.lean[0] - a.lean[0]) * t,
    a.lean[1] + (b.lean[1] - a.lean[1]) * t,
    a.lean[2] + (b.lean[2] - a.lean[2]) * t,
  ];
  out.stride = a.stride + (b.stride - a.stride) * t;
  out.grip = (a.grip ?? 0) + ((b.grip ?? 0) - (a.grip ?? 0)) * t;
  return out;
}

/** Deterministic blink schedule: ~2.6 s interval, 0.14 s blink. */
export function blinkAmount(t: number, seed: number): number {
  const interval = 2.4 + noise1(seed) * 1.4;
  const phase = (t + noise1(seed * 3.7) * interval) % interval;
  const d = 0.13;
  if (phase > d) return 0;
  const x = phase / d;
  return Math.sin(x * Math.PI); // 0 -> 1 -> 0
}

export function blinkAt(t: number, seed: number): number {
  // hard blink plus a second faster cadence for variety
  return Math.max(blinkAmount(t, seed), blinkAmount(t + 0.7, seed + 11) * 0.85);
}
