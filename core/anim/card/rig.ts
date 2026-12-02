// Vanilla Three.js port of PremKit's cut-out character rig
// (Refs/PremKit/animated-shorts-kit/code/src/engine/chars/rig.tsx, MIT).
// React/@react-three-fiber removed: the part hierarchy is built once and driven
// per frame. Animation poses, view selection, ground solve and step phasing are
// ported behaviour-for-behaviour so the cast keeps the reference language
// (painted cards, ink under the fill, ball heads, stick limbs, 3/4 faces).
import * as THREE from 'three';
import {
  SK, FACE,
  lookOf, limbTex, handTex, footTex, bodyTex, headTex, hatTex,
  eyesTex, browsTex, mouthTex, accTex, sweatTex, basketTex, EXPR,
  type Expr, type Vis, type HandK, type View, type PartTex, type InkFill,
} from './parts';

const TAU = Math.PI * 2;
const cl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sm = (t: number) => { t = cl(t); return t * t * (3 - 2 * t); };
const backOut = (t: number) => { t = cl(t); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const pos = (x: number) => Math.max(0, x);
function ik(tx: number, ty: number, sx: number, sy: number, L1: number, L2: number, bend: 1 | -1): [number, number] {
  const dx = tx - sx, dy = ty - sy, d = cl(Math.hypot(dx, dy), Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
  const base = Math.atan2(dx, -dy);
  const A = Math.acos(cl((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const B = Math.acos(cl((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
  return [base + bend * A, -bend * (Math.PI - B)];
}

export type CardAction =
  | 'idle' | 'walk' | 'talk' | 'point' | 'wave' | 'shrug' | 'cheer' | 'think' | 'present'
  | 'proud' | 'eureka' | 'slump' | 'flex' | 'bounce' | 'cross' | 'pull' | 'wink' | 'lookSide'
  | 'run' | 'sit' | 'kneel' | 'fight' | 'carry' | 'grab' | 'build' | 'drive' | 'throw' | 'climb' | 'row';

type Arm = [number, number, number];
type Leg = [number, number, number, number];
type Pose = {
  x: number; y: number; sq: number; lean: number; tilt: number; tsy: number; sh: number;
  hd: number; hy: number; turn: number; look: number; lookY: number; brow: number; hat: number;
  aL: Arm; aR: Arm; lL: Leg; lR: Leg; stL: number; stR: number; hL: HandK; hR: HandK;
  expr: Expr; vis: Vis; blink: boolean; sweat: number; swing: number;
};
const NUM: (keyof Pose)[] = ['x', 'y', 'sq', 'lean', 'tilt', 'tsy', 'sh', 'hd', 'hy', 'turn', 'look', 'lookY', 'brow', 'hat', 'stL', 'stR', 'sweat', 'swing'];
const basePose = (): Pose => ({
  x: 0, y: 0, sq: 1, lean: 0, tilt: 0, tsy: 1, sh: 0, hd: 0, hy: 0, turn: 0, look: 0, lookY: 0, brow: 0, hat: 0,
  aL: [0.08, 0.06, 0], aR: [0.08, 0.06, 0], lL: [0.03, 0, 0, 0], lR: [0.03, 0, 0, 0],
  stL: 1, stR: 1, hL: 'fist', hR: 'fist', expr: 'neutral', vis: 'M', blink: false, sweat: 0, swing: 0,
});
function blend(a: Pose, b: Pose, k: number): Pose {
  const o = { ...(k < 0.5 ? a : b) } as Pose;
  for (const n of NUM) (o as unknown as Record<string, number>)[n] = lerp(a[n] as number, b[n] as number, k);
  const la = <T extends number[]>(x: T, y: T) => x.map((v, i) => lerp(v, y[i], k)) as unknown as T;
  o.aL = la(a.aL, b.aL); o.aR = la(a.aR, b.aR); o.lL = la(a.lL, b.lL); o.lR = la(a.lR, b.lR);
  return o;
}

type Ctx = { f: number; t: number; lf: number; s: number; view: View; pace: number; dir: number; pointUp: boolean; scale: number };
const blinkAt = (f: number, s: number) => {
  const per = 78 + Math.floor(hash(s * 3.1) * 64), ph = (f + Math.floor(hash(s + 9) * per)) % per, cyc = Math.floor((f + Math.floor(hash(s + 9) * per)) / per);
  return ph < 3 || (hash(cyc * 1.7 + s) > 0.65 && ph >= 6 && ph < 8);
};
const armIK = (tx: number, ty: number, bend: 1 | -1, side: View = 'front'): Arm => {
  const sx = side === 'side' ? 0.02 : SK.SX;
  const [a, b] = ik(tx, ty, sx, SK.SY, SK.UA, SK.FA, bend);
  return [a, b, 0];
};
const HIP_HAND: Arm = armIK(0.2, 0.03, 1);

function legSide(ph: number, amp: number, knee = 0.9): Leg {
  const th = amp * Math.sin(ph), sw = pos(Math.cos(ph));
  return [th, -(0.05 + knee * sw * sw), -0.45 * pos(-Math.sin(ph)) * pos(Math.cos(ph) + 0.2), 0];
}
const legFront = (ph: number, lift = 0.3): Leg => [0.035, 0, 0, lift * Math.pow(pos(Math.cos(ph)), 2)];

function idle(c: Ctx): Pose {
  const p = basePose(), t = c.t, s = c.s;
  const br = Math.sin((TAU * t) / 3.3 + s), ws = Math.sin((TAU * t) / 6.4 + s * 2.3);
  p.tsy = 1 + 0.014 * br; p.sh = 0.005 * br; p.hy = 0.004 * br;
  p.x = 0.01 * ws; p.tilt = -0.02 * ws; p.hd = 0.03 * Math.sin((TAU * t) / 4.7 + s * 1.7) + 0.02 * ws;
  const la = Math.sin((TAU * t) / 3.3 + s - 0.7);
  p.aL = [0.09 + 0.02 * la, 0.08 + 0.02 * la, 0]; p.aR = [0.09 + 0.02 * la, 0.08 + 0.02 * la, 0];
  p.lL = [0.035, 0, 0, 0.035 * pos(ws)]; p.lR = [0.035, 0, 0, 0.035 * pos(-ws)];
  if (c.view === 'side') { p.lL = [0.06, -0.06, 0, 0]; p.lR = [-0.05 + 0.02 * ws, -0.04, 0, 0]; p.aL = [-0.08, 0.15, 0]; p.aR = [0.06 + 0.02 * la, 0.18, 0]; }
  const g = Math.floor((c.f + s * 40) / 70); p.look = (hash(g + s) - 0.5) * 0.8 * (hash(g * 3 + s) > 0.5 ? 1 : 0);
  p.blink = blinkAt(c.f, s);
  return p;
}

function walk(c: Ctx, amp = 1, pace = c.pace): Pose {
  const p = idle(c), ph = TAU * pace * c.t + c.s * 2;
  p.look = 0;
  if (c.view === 'side') {
    p.lR = legSide(ph, 0.44 * amp); p.lL = legSide(ph + Math.PI, 0.44 * amp);
    p.aR = [-0.55 * amp * Math.sin(ph - 0.3), 0.18 + 0.45 * pos(-Math.sin(ph - 0.7)), 0];
    p.aL = [0.55 * amp * Math.sin(ph - 0.3), 0.18 + 0.45 * pos(Math.sin(ph - 0.7)), 0];
    p.lean = 0.06 * amp; p.hd = -0.035 * Math.sin(2 * ph - 0.9);
  } else {
    p.lR = legFront(ph, 0.3 * amp); p.lL = legFront(ph + Math.PI, 0.3 * amp);
    p.x = 0.018 * Math.sin(ph); p.tilt = -0.035 * Math.sin(ph);
    p.aR = [0.12 + 0.07 * Math.sin(ph - 0.3), 0.22 + 0.18 * Math.sin(ph + 0.2), 0];
    p.aL = [0.12 - 0.07 * Math.sin(ph - 0.3), 0.22 - 0.18 * Math.sin(ph + 0.2), 0];
    p.hd = 0.045 * Math.sin(ph - 0.6);
  }
  p.y = 0.014 * amp * pos(Math.cos(2 * ph));
  p.hat = 0.012 * Math.sin(2 * ph - 1.5);
  p.hy = -0.006 * Math.cos(2 * ph - 0.8);
  p.tsy = 1 + 0.018 * Math.cos(2 * ph + 0.4);
  return p;
}

function blendArm(a: Arm, b: Arm, k: number): Arm { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }

const ACTS: Record<CardAction, (c: Ctx) => Pose> = {
  idle,
  walk: (c) => walk(c),
  wave: (c) => { const p = idle(c), e = backOut(c.lf / 8); p.aR = blendArm(p.aR, [2.3, 0.35 + 0.4 * Math.sin(c.f * 0.55), 0], e); p.hR = 'open'; p.hd = 0.05; return p; },
  pull: (c) => { const p = walk(c); if (c.view !== 'side') { p.aR = [0.42, -0.08, 0]; p.hR = 'fist'; } else p.aL = [-0.7, 0.1, 0]; return p; },
  talk: (c) => {
    const p = idle(c), B = 16, q = c.f + c.s * 7, bi = Math.floor(q / B), bt = (q % B) / B;
    const G: [number, number][] = [[0.35, 1.3], [0.65, 1.75], [0.25, 0.8], [0.5, 1.05], [0.8, 2.0], [0.4, 1.55]];
    const g0 = G[Math.floor(hash(bi - 1 + c.s) * G.length)], g1 = G[Math.floor(hash(bi + c.s) * G.length)], e = backOut(bt * 2.4);
    p.aR = [lerp(g0[0], g1[0], e), lerp(g0[1], g1[1], e), 0.25]; p.hR = 'open';
    const h2 = Math.sin(q * 0.11);
    p.aL = h2 > 0.3 ? HIP_HAND : [0.2 + 0.15 * pos(Math.sin(q * 0.17)), 0.6 + 0.6 * pos(Math.sin(q * 0.17)), 0];
    p.hL = h2 > 0.3 ? 'fist' : 'open';
    p.lean = 0; p.tilt += 0.02 * Math.sin(q * 0.09);
    return p;
  },
  point: (c) => {
    const p = idle(c), e = backOut(c.lf / 9), jab = 0.07 * Math.pow(pos(Math.sin(c.f * 0.26 + c.s)), 6);
    p.aR = c.pointUp ? [2.75 * e + jab, 0.05, 0] : [1.52 * e + jab, 0.04 + 0.1 * (1 - e), 0]; p.hR = 'point';
    p.aL = HIP_HAND; p.turn = 0.25 * e; p.look = 0.8 * e; p.tilt -= 0.03 * e; p.brow = 0.008;
    return p;
  },
  cross: (c) => {
    const p = idle(c), e = sm(c.lf / 8);
    p.aR = blendArm(p.aR, armIK(-0.11, 0.24, 1), e); p.aL = blendArm(p.aL, armIK(-0.08, 0.21, 1), e);
    p.hd = 0.07 + 0.02 * Math.sin(c.t * 2); p.tilt = 0.025;
    p.lR = [0.06, 0, 0, 0.07 * Math.pow(pos(Math.sin(c.f * 0.55)), 2)];
    return p;
  },
  flex: (c) => {
    const p = idle(c), e = backOut(c.lf / 8), pumpL = Math.pow(pos(Math.sin(c.f * 0.2)), 2), pumpR = Math.pow(pos(Math.sin(c.f * 0.2 + Math.PI)), 2);
    p.aL = blendArm(p.aL, [1.4 + 0.08 * pumpL, 1.9 - 0.25 * pumpL, 0], e); p.aR = blendArm(p.aR, [1.4 + 0.08 * pumpR, 1.9 - 0.25 * pumpR, 0], e);
    p.tilt = 0.04 * (pumpL - pumpR); p.tsy = 1.03 + 0.015 * (pumpL + pumpR); p.hd = -0.05 * (pumpL - pumpR);
    p.lL = [0.12, 0, 0, 0]; p.lR = [0.12, 0, 0, 0]; p.y = 0.008 * (pumpL + pumpR);
    return p;
  },
  shrug: (c) => {
    const p = idle(c), u = (c.lf % 40) / 40, k = sm(u / 0.2) * (1 - sm((u - 0.7) / 0.25));
    p.sh = 0.045 * k; p.hy = -0.03 * k; p.hd = 0.13 * k; p.brow = 0.02 * k;
    p.aL = [0.35 + 0.3 * k, 0.4 + 1.0 * k, 0.3]; p.aR = [0.35 + 0.3 * k, 0.4 + 1.0 * k, 0.3]; p.hL = p.hR = 'open';
    return p;
  },
  slump: (c) => {
    const p = idle(c), sigh = Math.pow(pos(Math.sin((TAU * c.t) / 2.8 + c.s)), 4);
    p.tsy = 0.96 + 0.025 * sigh; p.sh = -0.025 + 0.02 * sigh; p.hy = -0.03; p.lookY = -0.025; p.hd = 0.05;
    p.aL = [0.02, 0.03, 0]; p.aR = [0.02, 0.03, 0]; p.stL = p.stR = 1.05;
    p.lL = [0.04, 0, 0, 0.05]; p.lR = [0.04, 0, 0, 0.05]; p.tilt = 0.02 * Math.sin(c.t);
    return p;
  },
  bounce: (c) => {
    const p = idle(c), P = 17, u = ((c.f + c.s * 5) % P) / P, air = u < 0.72 ? Math.sin((Math.PI * u) / 0.72) : 0, land = u >= 0.72 ? Math.sin((Math.PI * (u - 0.72)) / 0.28) : 0;
    p.y = 0.13 * air; p.sq = 1 + 0.07 * air - 0.12 * land;
    const arm = 2.35 + 0.25 * Math.sin(TAU * u - 0.8);
    p.aL = [arm, 0.25 + 0.2 * land, 0]; p.aR = [arm, 0.25 + 0.2 * land, 0]; p.hL = p.hR = 'open';
    p.lL = [0.06, 0, 0, 0.18 * air]; p.lR = [0.06, 0, 0, 0.18 * air]; p.hat = 0.025 * land; p.brow = 0.012;
    return p;
  },
  cheer: (c) => {
    const p = idle(c), w = Math.sin(c.f * 0.4 + c.s), e = backOut(c.lf / 8);
    p.aL = blendArm(p.aL, [2.5 + 0.12 * w, 0.3, 0], e); p.aR = blendArm(p.aR, [2.5 - 0.12 * w, 0.3, 0], e); p.hL = p.hR = 'open';
    p.y = 0.02 * pos(Math.sin(c.f * 0.4)); p.hd = 0.05 * w;
    return p;
  },
  wink: (c) => {
    const p = idle(c), e = backOut(c.lf / 7);
    p.aR = blendArm(p.aR, [0.8, 1.55, 0], e); p.hR = e > 0.4 ? 'thumb' : 'fist'; p.aL = HIP_HAND;
    p.hd = 0.11 * sm(c.lf / 6) + 0.02 * Math.sin(c.t * 2); p.turn = 0.12; p.look = 0.25; p.tilt = 0.03;
    p.y = 0.03 * Math.sin(Math.PI * cl(c.lf / 7)) * (c.lf < 7 ? 1 : 0);
    return p;
  },
  lookSide: (c) => { const p = idle(c), d = c.dir; p.turn = 0.4 * d; p.look = 0.9 * d; p.hd = -0.05 * d + 0.02 * Math.sin(c.t * 1.3); return p; },
  think: (c) => {
    const p = idle(c), e = sm(c.lf / 8);
    p.aR = blendArm(p.aR, armIK(0.04, SK.NECK + SK.HC - SK.RY * 0.92, 1), e); p.aL = blendArm(p.aL, armIK(-0.13, 0.17, 1), e);
    p.hd = 0.09 + 0.025 * Math.sin(c.f * 0.15); p.look = 0.7; p.lookY = 0.012; p.turn = 0.12;
    return p;
  },
  present: (c) => {
    const p = idle(c), e = backOut(c.lf / 9), w = Math.sin(c.f * 0.18 + c.s);
    p.aL = blendArm(p.aL, [1.05 + 0.08 * w, 0.5, 0.2], e); p.aR = blendArm(p.aR, [1.05 - 0.08 * w, 0.5, 0.2], e); p.hL = p.hR = 'open';
    p.tsy = 1.02; p.hd = 0.06 * w; p.y = 0.04 * Math.sin(Math.PI * cl(c.lf / 9)) * (c.lf < 9 ? 1 : 0);
    return p;
  },
  proud: (c) => {
    const p = idle(c), b = pos(Math.sin((TAU * c.t) / 1.3 + c.s));
    p.aL = HIP_HAND; p.aR = HIP_HAND; p.tsy = 1.03 + 0.01 * b; p.y = 0.012 * b; p.hd = 0.06;
    p.lL = [0.09, 0, 0, 0]; p.lR = [0.09, 0, 0, 0];
    return p;
  },
  eureka: (c) => {
    const p = idle(c), e = backOut(c.lf / 7);
    p.aR = blendArm(p.aR, [2.95, 0.05, 0], e); p.hR = 'point'; p.aL = HIP_HAND;
    p.y = 0.09 * Math.sin(Math.PI * cl(c.lf / 9)) * (c.lf < 9 ? 1 : 0); p.sq = 1 + 0.06 * Math.sin(Math.PI * cl(c.lf / 9));
    p.lookY = 0.015; p.look = 0.4; p.brow = 0.015; p.hat = 0.03 * Math.sin(Math.PI * cl((c.lf - 4) / 8));
    return p;
  },
  run: (c) => {
    const p = walk({ ...c, pace: c.pace * 1.45 }, 1.4);
    p.lean = 0.2; p.hd = 0.03 * Math.sin(c.f * 0.9);
    p.aR = [-0.9 * Math.sin(c.t * 11), 0.3 + 0.35 * pos(-Math.sin(c.t * 11)), 0];
    p.aL = [0.9 * Math.sin(c.t * 11), 0.3 + 0.35 * pos(Math.sin(c.t * 11)), 0];
    return p;
  },
  sit: (c) => {
    const p = idle(c);
    // thighs horizontal, shins down: the ground solve puts the hips at seat height
    p.lL = [1.45, -1.45, 0.32, 0]; p.lR = [1.42, -1.42, 0.32, 0];
    p.tsy = 1.01; p.lean = -0.05; p.hd = 0.02;
    p.aL = [0.55, 0.25, 0]; p.aR = [0.55, 0.25, 0];
    return p;
  },
  kneel: (c) => {
    const p = idle(c);
    p.lL = [1.5, -1.5, 0.42, 0]; p.lR = [0.2, -1.75, 0, 1];
    p.y = -0.1; p.lean = 0.16; p.hd = 0.06; p.sh = -0.02;
    p.aL = [0.75, 0.35, 0]; p.aR = [0.7, 0.3, 0]; p.hR = 'open';
    return p;
  },
  fight: (c) => {
    const p = idle(c), jab = c.f * 0.42;
    const hit = Math.pow(pos(Math.sin(jab)), 3);
    p.lean = 0.14; p.lL = [-0.15, 0, 0, 0]; p.lR = [0.15, 0, 0, 0]; p.tilt = 0.04;
    p.aR = armIK(0.34 + 0.12 * hit, 1.18, 1);
    p.aL = armIK(0.16, 1.28, 1);
    p.hR = 'fist'; p.hL = 'fist'; p.hd = 0.04; p.brow = 0.015;
    p.turn = 0.2;
    return p;
  },
  carry: (c) => {
    const p = walk(c, 0.6);
    p.aL = [1.34 + 0.02 * Math.sin(c.t * 3), 0.52, 0]; p.aR = [1.34 - 0.02 * Math.sin(c.t * 3), 0.52, 0];
    p.hL = 'fist'; p.hR = 'fist'; p.lean = -0.05; p.hd = 0.03;
    return p;
  },
  grab: (c) => {
    const p = idle(c), e = sm(c.lf / 7);
    p.aR = armIK(0.24, -0.12, 1); p.aL = armIK(0.1, 0.1, 1);
    p.hR = 'open'; p.hL = 'open'; p.lean = 0.3 * e; p.hd = 0.12 * e; p.lookY = -0.03;
    p.lL = [0.12, 0, 0, 0]; p.lR = [-0.08, 0, 0, 0.05];
    return p;
  },
  build: (c) => {
    const p = idle(c), swing = Math.sin(c.f * 0.33), lift = pos(swing);
    p.aR = armIK(0.2 + 0.1 * lift, 1.85 - 0.75 * lift, 1);
    p.aL = armIK(0.12, 0.95, 1); p.hR = 'fist'; p.hL = 'fist';
    p.lean = 0.12 + 0.1 * lift; p.hd = 0.06; p.lL = [-0.1, 0, 0, 0]; p.lR = [0.1, 0, 0, 0];
    return p;
  },
  drive: (c) => {
    const p = ACTS.sit(c);
    p.aL = [1.5, 0.25, 0]; p.aR = [1.5, 0.25, 0]; p.hL = 'fist'; p.hR = 'fist';
    p.hd = 0.04; p.turn = 0.05 + 0.05 * Math.sin(c.t * 0.8);
    return p;
  },
  throw: (c) => {
    const p = idle(c), u = cl(c.lf / 12);
    const wind = u < 0.45 ? 1 - u / 0.45 : 0;
    const rel = u >= 0.45 ? (u - 0.45) / 0.55 : 0;
    p.aR = armIK(0.05, 1.9 * wind + 1.35 * rel, 1);
    p.aL = armIK(-0.1, 0.9, 1); p.hR = 'fist';
    p.lean = -0.12 * wind + 0.18 * rel; p.turn = 0.25 - 0.3 * rel; p.tilt = -0.04 * rel;
    p.lL = [0.1, 0, 0, 0]; p.lR = [-0.12, 0, 0, 0];
    return p;
  },
  climb: (c) => {
    const p = idle(c), ph = c.f * 0.22;
    p.aR = [2.6 + 0.25 * Math.sin(ph), 0.12, 0]; p.aL = [2.6 - 0.25 * Math.sin(ph), 0.12, 0];
    p.hR = 'fist'; p.hL = 'fist'; p.lean = 0.1; p.hd = 0.08;
    p.lR = [0.55 + 0.3 * Math.sin(ph), -0.7, 0, 0]; p.lL = [0.55 - 0.3 * Math.sin(ph), -0.7, 0, 0];
    p.y = 0.04 * Math.sin(ph) + 0.06;
    return p;
  },
  row: (c) => {
    const p = ACTS.sit(c), ph = c.f * 0.16;
    p.aR = [1.15 + 0.4 * Math.sin(ph), 0.4, 0]; p.aL = [1.15 - 0.4 * Math.sin(ph), 0.4, 0];
    p.lean = -0.16 + 0.2 * pos(Math.sin(ph)); p.turn = 0.1 + 0.25 * Math.sin(ph);
    return p;
  },
};

function viseme(f: number, s: number): Vis {
  const k = Math.floor((f + s * 5) / 3), h = hash(k * 7.13 + s);
  if (Math.floor((f + s * 11) / 3) % 6 === 5) return 'M';
  return h < 0.12 ? 'M' : h < 0.55 ? 'A' : h < 0.8 ? 'E' : 'O';
}

export type CardFrame = {
  /** local seconds in the scene */
  t: number;
  /** duration of the active action, seconds */
  actionT: number;
  action: CardAction;
  expr: Expr;
  /** 0..1 speaking weight (drives visemes) */
  talking: number;
  /** world velocity (m/s), used for side/front/back view + walk phase */
  velocity: THREE.Vector3;
  cameraPosition: THREE.Vector3;
  /** optional world gaze target */
  gaze?: THREE.Vector3;
  pointUp?: boolean;
  sit?: boolean;
  /** 0..1 blend from the previous action */
  blend: number;
  prevAction?: CardAction;
  /** head yaw in radians, independent of the body (look at a prop/partner) */
  headYaw?: number;
};

const ZT: Record<View, { lL: number; lR: number; body: number; aL: number; aR: number; head: number }> = {
  front: { lL: 0, lR: 0.0004, body: 0.012, aL: 0.02, aR: 0.026, head: 0.036 },
  side: { lL: -0.009, lR: 0.004, body: 0.012, aL: -0.004, aR: 0.026, head: 0.036 },
  back: { lL: 0, lR: 0.0004, body: 0.012, aL: 0.003, aR: 0.006, head: 0.036 },
};

const UNIT = new THREE.PlaneGeometry(1, 1);
const BLOB_GEO = new THREE.CircleGeometry(1, 28);
const BLOB_MAT = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.24, depthWrite: false });
const MATS = new Map<string, THREE.MeshBasicMaterial>();
const FACE_PARTS = /^(head|eyes|brows|mouth|acc)/;

function materialFor(p: PartTex): THREE.MeshBasicMaterial {
  let m = MATS.get(p.key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      map: p.tex, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: !FACE_PARTS.test(p.key),
    });
    MATS.set(p.key, m);
  }
  return m;
}

/** One alpha-tested card. Part textures already contain their own ink outline,
 *  so a body/head/hat/face part is a single plane. */
function card(p: PartTex, z = 0): THREE.Group {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(UNIT, materialFor(p));
  mesh.position.z = z;
  g.add(mesh);
  placeCard(mesh, p, 1, 1);
  g.userData.part = p;
  return g;
}
function placeCard(mesh: THREE.Mesh, p: PartTex, sx: number, sy: number) {
  mesh.position.x = (p.w / 2 - p.ax) * sx;
  mesh.position.y = (p.ay - p.h / 2) * sy;
  mesh.scale.set(p.w * sx, p.h * sy, 1);
}
function cardMesh(g: THREE.Group): THREE.Mesh { return g.children[0] as THREE.Mesh; }
function setCard(g: THREE.Group, p: PartTex, sx = 1, sy = 1) {
  const m = cardMesh(g);
  m.material = materialFor(p);
  placeCard(m, p, sx, sy);
}
function inkFill(t: InkFill, z = 0): THREE.Group {
  const g = new THREE.Group();
  const ink = new THREE.Mesh(UNIT, materialFor(t.ink));
  const fill = new THREE.Mesh(UNIT, materialFor(t.fill));
  ink.position.z = z; fill.position.z = z + 0.0015;
  g.add(ink, fill);
  g.userData.inkFill = t;
  return g;
}
function placeIF(g: THREE.Group, t: InkFill, sx: number, sy: number) {
  const [ink, fill] = g.children as THREE.Mesh[];
  for (const m of [ink, fill]) {
    m.position.x = (t.ink.w / 2 - t.ink.ax) * sx;
    m.position.y = (t.ink.ay - t.ink.h / 2) * sy;
    m.scale.set(t.ink.w * sx, t.ink.h * sy, 1);
  }
}

export const CARD_ACTIONS: Record<string, CardAction> = {
  idle: 'idle', talk: 'talk', point: 'point', wave: 'point', shrug: 'shrug', walk: 'walk', run: 'run',
  reach: 'present', hold: 'carry', inspect: 'think', celebrate: 'cheer', panic: 'bounce', sit: 'sit',
  kneel: 'kneel', fall: 'slump', lift: 'carry', press: 'point', type: 'talk', fight: 'fight',
  carry: 'carry', grab: 'grab', build: 'build', drive: 'drive', throw: 'throw', climb: 'climb', row: 'row',
};
export const CARD_EXPRESSIONS: Record<string, Expr> = {
  neutral: 'neutral', happy: 'happy', sad: 'sad', angry: 'angry', surprised: 'surprised',
  scared: 'worried', confused: 'smirk', determined: 'proud',
};

export class CardCharacter {
  readonly root = new THREE.Group();
  readonly head = new THREE.Object3D();
  private who: string;
  private hk: number;
  private faceGroup = new THREE.Group();
  private headGroup = new THREE.Group();
  private hips = new THREE.Group();
  private scaler = new THREE.Group();
  private torso = new THREE.Group();
  private neck = new THREE.Group();
  private legs: { g: THREE.Group; shin: THREE.Group; foot: THREE.Group; thigh: THREE.Group; shinPart: THREE.Group; footPart: THREE.Group }[] = [];
  private arms: { g: THREE.Group; fore: THREE.Group; hand: THREE.Group; ua: THREE.Group; fa: THREE.Group; handPart: THREE.Group }[] = [];
  private bodyCard: THREE.Group;
  private headCard: THREE.Group;
  private eyes: THREE.Group;
  private brows: THREE.Group;
  private mouth: THREE.Group;
  private acc: THREE.Group;
  private hat: THREE.Group | null = null;
  private sweat: THREE.Group;
  private hatRest = 0;
  private view: View = 'front';
  private dir = 1;

  constructor(private spec: { id: string; name: string }, who: string, private opts: { basket?: boolean } = {}) {
    this.who = who;
    const L = lookOf(who);
    const S = L.scale ?? 1;
    this.hk = L.headK ?? 1;
    const big = !!L.bigArms;
    this.root.name = `card-${spec.id}`;
    const blob = new THREE.Mesh(BLOB_GEO, BLOB_MAT);
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.006; blob.scale.set(0.27 * S, 0.15 * S, 1);
    this.root.add(blob);
    this.root.add(this.scaler);
    this.scaler.add(this.hips);
    this.hips.add(this.torso);

    const thigh = limbTex('leg', SK.T), shin = limbTex('shin', SK.S);
    const footFront = footTex('front', L.shoe ?? '#2a1d1a', L.outfit === 'dress');
    const footSide = footTex('side', L.shoe ?? '#2a1d1a', L.outfit === 'dress');
    const ua = limbTex(big ? 'bigU' : 'arm', SK.UA, FACE), fa = limbTex(big ? 'bigF' : 'fore', SK.FA, FACE);
    this.footParts = { front: footFront, side: footSide };
    this.uaTex = ua; this.faTex = fa; this.thighTex = thigh; this.shinTex = shin;

    // legs (left is the far/side-shaded one)
    for (const side of ['L', 'R'] as const) {
      const g = new THREE.Group();
      const thighPart = inkFill(thigh);
      const shinG = new THREE.Group();
      const shinPart = inkFill(shin);
      const footG = new THREE.Group();
      const footPart = inkFill(footFront, 0.0002);
      shinG.add(shinPart); shinG.add(footG); footG.add(footPart);
      placeIF(shinPart, shin, 1, 1); placeIF(footPart, footFront, 1, 1);
      g.add(thighPart); g.add(shinG);
      placeIF(thighPart, thigh, 1, 1);
      this.hips.add(g);
      this.legs.push({ g, shin: shinG, foot: footG, thigh: thighPart, shinPart, footPart });
      void side;
    }

    this.bodyCard = card(bodyTex(who, 'front'));
    this.torso.add(this.bodyCard);

    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const uaPart = inkFill(ua);
      const foreG = new THREE.Group();
      const faPart = inkFill(fa);
      const handG = new THREE.Group();
      const handPart = inkFill(handTex('fist', big, FACE), 0.0004);
      handG.add(handPart); foreG.add(faPart); foreG.add(handG);
      placeIF(handPart, handTex('fist', big, FACE), 1, 1);
      placeIF(faPart, fa, 1, 1); placeIF(uaPart, ua, 1, 1);
      g.add(uaPart); g.add(foreG);
      this.torso.add(g);
      this.arms.push({ g, fore: foreG, hand: handG, ua: uaPart, fa: faPart, handPart });
    }

    this.torso.add(this.neck);
    this.neck.add(this.headGroup);
    this.head.position.y = 0;
    this.headGroup.add(this.head);
    this.headCard = card(headTex(who, 'front'));
    this.headGroup.add(this.headCard);
    this.headGroup.position.y = SK.HC * this.hk;

    this.faceGroup.position.z = 0.002;
    this.eyes = card(eyesTex(EXPR.neutral.e, 0), 0.001);
    this.brows = card(browsTex(EXPR.neutral.b), 0.0015);
    this.mouth = card(mouthTex(EXPR.neutral.m, 'M'), 0.001);
    this.acc = card(accTex(who), 0.002);
    this.faceGroup.add(this.eyes, this.brows, this.mouth, this.acc);
    this.headGroup.add(this.faceGroup);

    const hatTexPart = hatTex(who, 'front');
    if (hatTexPart) { this.hat = card(hatTexPart, 0.006); this.headGroup.add(this.hat); this.hatRest = 0; }
    this.sweat = card(sweatTex(), 0.008);
    this.sweat.visible = false;
    this.headGroup.add(this.sweat);
  }

  private footParts: { front: InkFill; side: InkFill };
  private uaTex: InkFill;
  private faTex: InkFill;
  private thighTex: InkFill;
  private shinTex: InkFill;
  private lastVis: Vis | null = null;
  private lastBlink = false;
  private lastHands: [HandK, HandK] = ['fist', 'fist'];

  /** Camera-facing yaw + view chosen from world velocity, as in the reference rig. */
  private orient(v: THREE.Vector3, cam: THREE.Vector3, world: THREE.Vector3) {
    const yaw = Math.atan2(cam.x - world.x, cam.z - world.z);
    this.root.rotation.y = yaw;
    const sp = Math.hypot(v.x, v.z);
    let view: View = 'front', dir = 1;
    if (sp > 0.02) {
      const vx = (v.x * Math.cos(yaw) - v.z * Math.sin(yaw)) / sp;
      const vz = (v.x * Math.sin(yaw) + v.z * Math.cos(yaw)) / sp;
      view = Math.abs(vx) > 0.6 ? 'side' : vz >= 0 ? 'front' : 'back';
      dir = vx >= 0 ? 1 : -1;
    }
    if (view !== this.view) {
      this.view = view;
      // swap view-dependent cards
      this.replaceCard(this.bodyCard, bodyTex(this.who, view));
      this.replaceCard(this.headCard, headTex(this.who, view));
      if (this.hat) { const h = hatTex(this.who, view); if (h) this.replaceCard(this.hat, h); }
      const foot = this.footParts[view === 'side' ? 'side' : 'front'];
      for (const leg of this.legs) this.replaceIF(leg.footPart, foot);
      this.faceGroup.visible = view !== 'back';
    }
    this.dir = dir;
  }
  private replaceCard(g: THREE.Group, p: PartTex) {
    const m = cardMesh(g);
    m.material = materialFor(p);
    placeCard(m, p, 1, 1);
  }
  private replaceIF(g: THREE.Group, t: InkFill, sy = 1) {
    const [ink, fill] = g.children as THREE.Mesh[];
    ink.material = materialFor(t.ink); fill.material = materialFor(t.fill);
    placeIF(g, t, 1, sy);
  }

  /** Drive the whole rig for one frame. */
  update(fr: CardFrame) {
    const S = lookOf(this.who).scale ?? 1;
    const world = this.root.position;
    this.orient(fr.velocity, fr.cameraPosition, world);
    const view = this.view, side = view === 'side', back = view === 'back';
    const sg = side ? 1 : -1;
    const s = this.spec.id.length * 1.37 + world.x * 3.1 + world.z * 1.7;
    // step phase follows distance travelled, not wall-clock, so feet do not skate
    const speed = Math.hypot(fr.velocity.x, fr.velocity.z);
    const pace = speed > 0.02 ? Math.max(0.9, speed / 0.9) : 1.45;
    const ctx: Ctx = { f: fr.t * 30, t: fr.t, lf: fr.actionT * 30, s, view, pace, dir: this.dir, pointUp: !!fr.pointUp, scale: S };
    let p = ACTS[fr.action](ctx);
    if (fr.prevAction && fr.blend < 1) {
      const q = ACTS[fr.prevAction]({ ...ctx, lf: 999 });
      p = blend(q, p, sm(fr.blend));
    }
    if (fr.sit) { p.lL = [0.16, 0, 0, 0.82]; p.lR = [0.16, 0, 0, 0.82]; p.y += 0.5 - (SK.T + SK.S + SK.FH); }
    p.expr = fr.expr;
    if (fr.talking > 0.02) {
      p.vis = viseme(fr.t * 30, s);
      p.hd += 0.03 * Math.sin(fr.t * 30 * 0.37 + s);
    }
    if (fr.gaze && view !== 'side') {
      const yaw = Math.atan2(fr.cameraPosition.x - world.x, fr.cameraPosition.z - world.z);
      const dx = (fr.gaze.x - world.x) * Math.cos(yaw) - (fr.gaze.z - world.z) * Math.sin(yaw);
      const g = cl(dx / 0.9, -1, 1) * this.dir * (back ? -1 : 1);
      p.look = lerp(p.look, g, 1); p.turn = lerp(p.turn, 0.55 * g, 1); p.hd += -0.13 * g;
    }

    // ---- ground solve: lowest foot on the floor
    const drop = (l: Leg) => SK.T * (1 - l[3]) * Math.cos(l[0]) + SK.S * Math.cos(l[0] + l[1]) + SK.FH;
    const hipY = Math.max(drop(p.lL), drop(p.lR)) + p.y;
    const torsoRot = -p.lean + p.tilt;
    this.scaler.scale.set(this.dir * S / Math.sqrt(p.sq), S * p.sq, S);
    this.hips.position.y = hipY;
    this.torso.position.x = p.x;
    this.torso.rotation.z = torsoRot;

    const Z = ZT[view];
    const hx = side ? [-0.012, 0.012] : [-SK.HX, SK.HX];
    this.legs.forEach((leg, i) => {
      const l = i === 0 ? p.lL : p.lR;
      const sgn = i === 0 ? sg : 1;
      leg.g.position.set(hx[i], 0, i === 0 ? Z.lL : Z.lR);
      leg.g.rotation.z = sgn * l[0];
      placeIF(leg.thigh, this.thighTex, 1, 1 - l[3]);
      leg.shin.position.y = -SK.T * (1 - l[3]);
      leg.shin.rotation.z = sgn * l[1];
      placeIF(leg.shinPart, this.shinTex, 1, 1);
      leg.foot.position.y = -SK.S;
      leg.foot.rotation.z = -sgn * (l[0] + l[1]) + sgn * l[2];
    });

    setCard(this.bodyCard, bodyTex(this.who, view), 1, p.tsy);
    this.bodyCard.position.z = Z.body;

    const shx = side ? [-0.025, 0.02] : [-SK.SX, SK.SX];
    const hands: HandK[] = [p.hL, p.hR];
    this.arms.forEach((arm, i) => {
      const a = i === 0 ? p.aL : p.aR;
      const sgn = i === 0 ? sg : 1;
      const st = i === 0 ? p.stL : p.stR;
      arm.g.position.set(shx[i], SK.SY * p.tsy + p.sh, i === 0 ? Z.aL : Z.aR);
      arm.g.rotation.z = sgn * a[0];
      placeIF(arm.ua, this.uaTex, 1, st);
      arm.fore.position.y = -SK.UA * st;
      arm.fore.rotation.z = sgn * a[1];
      placeIF(arm.fa, this.faTex, 1, st);
      arm.hand.position.y = -SK.FA * st;
      arm.hand.rotation.z = sgn * a[2];
      if (hands[i] !== this.lastHands[i]) {
        this.lastHands[i] = hands[i];
        this.replaceIF(arm.handPart, handTex(hands[i], !!lookOf(this.who).bigArms, FACE));
      }
    });

    this.neck.position.set(0, SK.NECK * p.tsy + p.sh * 0.6 + p.hy, Z.head);
    this.neck.rotation.z = p.hd;
    // head turns independently of the body; the face card is a child of the
    // head group so features and hair stay attached at every angle
    this.headGroup.rotation.y = cl(fr.headYaw ?? 0, -0.62, 0.62);
    const hk = this.hk;
    this.faceGroup.position.set((side ? 0.12 : 0.16) * p.turn * hk, p.lookY * hk, 0.002);
    this.faceGroup.scale.set(hk * (1 - 0.22 * Math.min(1, Math.abs(p.turn))), hk, 1);
    this.eyes.position.x = p.look * 0.024;
    this.brows.position.y = 0.066 + p.brow;
    this.brows.position.x = p.look * 0.014;
    this.mouth.position.y = -0.112;
    this.mouth.position.x = p.look * 0.016 + (side ? 0.012 : 0);
    const ex = EXPR[p.expr];
    const eyeK = p.blink && ex.e !== 'closed' && ex.e !== 'happy' ? (ex.e === 'wink' ? 'wink' : 'blink') : ex.e;
    const eyePart = eyesTex(eyeK, p.look * 2.2);
    setCard(this.eyes, eyePart);
    const browPart = browsTex(ex.b);
    setCard(this.brows, browPart);
    if (this.lastVis !== p.vis) {
      this.lastVis = p.vis;
      const mouthPart = mouthTex(ex.m, p.vis);
      setCard(this.mouth, mouthPart);
    }
    if (this.hat) this.hat.position.y = p.hat;
    this.sweat.visible = p.sweat > 0.5 && !back;
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && m.geometry !== UNIT && m.geometry !== BLOB_GEO) m.geometry.dispose();
    });
  }
}
