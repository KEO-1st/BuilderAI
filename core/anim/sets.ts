/**
 * Cinematic set bank.
 *
 * The production plan chooses a real location for every shot, so the renderer
 * needs full 3D worlds, not one wallpapered room. Each builder below constructs
 * a reusable location with depth layers the camera can travel through:
 * foreground set dressing, the playable middle ground where the cast stands,
 * architecture behind them and a distant backdrop. All geometry is flat-shaded
 * toon work with procedural canvas textures, matching the cut-out cast.
 *
 * Vocabulary and layout follow the PremKit environment bank
 * (Refs/PremKit/animated-shorts-kit/library/environments/ENVIRONMENTS.md, MIT):
 * warm/cool complementary palettes, ink-dark structural lines, and set dressing
 * that tells the story rather than filling space.
 */
import * as THREE from 'three';
import type { EnvironmentId, TimeOfDay } from '../schema';
import { toonMaterial } from './character';
import { plasterTexture, signTexture, tileTexture, woodTexture } from './textures';

export interface SetTheme {
  sky: string;
  fog: number;
  wall: string;
  wallAlt: string;
  floor: string;
  trim: string;
  accent: string;
  ambient: string;
  key: string;
  keyIntensity: number;
}

export interface SetBuild {
  group: THREE.Group;
  theme: SetTheme;
  setScale: number;
  /** floor height in metres; actors and props stand on this, not on y=0 */
  stageY: number;
  /** offset of a clear staging area from the set origin (world is shifted by -stageX/-stageZ) */
  stageX: number;
  stageZ: number;
  /** keep the camera above this height when the set has foreground parapets */
  cameraMinLift?: number;
}

const BASE: Record<TimeOfDay, SetTheme> = {
  day: {
    sky: '#a8c4d8', fog: 0.012, wall: '#cfc6b4', wallAlt: '#b8ad98', floor: '#9c8a70',
    trim: '#5f5546', accent: '#b06a3a', ambient: '#e2ecf4', key: '#fff2dc', keyIntensity: 2.7,
  },
  dusk: {
    sky: '#8a5560', fog: 0.02, wall: '#a07a6c', wallAlt: '#87655a', floor: '#6a5340',
    trim: '#40302a', accent: '#d98a52', ambient: '#d7a08a', key: '#ffc087', keyIntensity: 3.2,
  },
  night: {
    sky: '#0b1220', fog: 0.024, wall: '#333b47', wallAlt: '#2a323c', floor: '#262b33',
    trim: '#161c24', accent: '#6e93b8', ambient: '#7f9ac0', key: '#cfe0ff', keyIntensity: 2.6,
  },
};

const TINT: Partial<Record<EnvironmentId, { accent: string; ambient?: string; key?: string }>> = {
  castle: { accent: '#b4553b' },
  'castle-wall': { accent: '#c2763f' },
  village: { accent: '#c98a4b' },
  market: { accent: '#d9713f' },
  harbor: { accent: '#4f9aa8', key: '#dcecff' },
  battlefield: { accent: '#a8553a' },
  'throne-hall': { accent: '#c9a247', ambient: '#c9b184', key: '#ffe6b0' },
  workshop: { accent: '#e08a3c', key: '#ffd9a0' },
  forest: { accent: '#6f9a52', ambient: '#a9c09a' },
  bridge: { accent: '#b98b57' },
  house: { accent: '#d08a4a' },
  temple: { accent: '#c2a05a' },
};

export function setTheme(id: EnvironmentId, tod: TimeOfDay): SetTheme {
  const t = { ...BASE[tod] };
  const tint = TINT[id];
  if (tint) {
    t.accent = tint.accent;
    if (tint.ambient) t.ambient = tint.ambient;
    if (tint.key) t.key = tint.key;
  }
  if (id === 'forest') { t.sky = tod === 'night' ? '#081209' : tod === 'dusk' ? '#5c6350' : '#8fae8a'; t.fog = tod === 'day' ? 0.05 : 0.035; }
  if (id === 'battlefield') { t.sky = tod === 'night' ? '#101014' : tod === 'dusk' ? '#7d4e42' : '#a9a08e'; t.fog = 0.03; }
  if (id === 'harbor') { t.sky = tod === 'night' ? '#0b1626' : tod === 'dusk' ? '#7d5a63' : '#9fbccd'; }
  if (id === 'workshop') { t.fog = 0.02; }
  return t;
}

const bx = (
  w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0,
  opts: { cast?: boolean; emissive?: string; intensity?: number; tex?: THREE.Texture } = {},
): THREE.Mesh => {
  const mat = opts.emissive
    ? new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(opts.emissive), emissiveIntensity: opts.intensity ?? 1, roughness: 0.75 })
    : opts.tex
      ? new THREE.MeshToonMaterial({ map: opts.tex })
      : toonMaterial(color);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = true;
  return m;
};

const cyl = (r: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 10): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, h, seg), toonMaterial(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

const cone = (r: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 8): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), toonMaterial(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
};

const rock = (r: number, color: string, x: number, y: number, z: number, seed = 1): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), toonMaterial(color));
  m.position.set(x, y, z);
  m.rotation.set(seed * 0.7, seed * 1.3, seed * 0.4);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

const ground = (g: THREE.Group, size: number, color: string, tex?: THREE.Texture, repeat = 10) => {
  let map = tex;
  if (map) {
    map = map.clone();
    map.repeat.set(repeat, repeat);
    map.needsUpdate = true;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), map ? new THREE.MeshToonMaterial({ map }) : toonMaterial(color));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  g.add(m);
};

const glow = (g: THREE.Group, x: number, y: number, z: number, color: string, strength = 1.6, dist = 6) => {
  const light = new THREE.PointLight(color, strength, dist, 2);
  light.position.set(x, y, z);
  g.add(light);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 8),
    new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 2.4 }),
  );
  bulb.position.set(x, y, z);
  g.add(bulb);
  return light;
};

const banner = (g: THREE.Group, x: number, y: number, z: number, w: number, h: number, color: string, emblem = '#f0e2c0') => {
  g.add(bx(w, h, 0.04, color, x, y, z));
  g.add(bx(w * 0.82, 0.05, 0.05, '#3a2a1c', x, y + h / 2 - 0.04, z + 0.02));
  const emblemMesh = new THREE.Mesh(new THREE.CircleGeometry(Math.min(w, h) * 0.17, 6), toonMaterial(emblem));
  emblemMesh.position.set(x, y, z + 0.03);
  g.add(emblemMesh);
};

const torch = (g: THREE.Group, x: number, y: number, z: number) => {
  g.add(bx(0.08, 0.55, 0.08, '#3a2a1c', x, y - 0.27, z));
  g.add(flowerFlame(x, y + 0.06, z));
  glow(g, x, y + 0.08, z, '#ffb45a', 1.5, 5);
};

function flowerFlame(x: number, y: number, z: number) {
  const f = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 6),
    new THREE.MeshBasicMaterial({ color: '#ffcf6a' }),
  );
  f.position.set(x, y, z);
  f.scale.y = 1.6;
  return f;
}

function smoke(g: THREE.Group, x: number, y: number, z: number, scale = 1) {
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(0.5 * scale * (1 - i * 0.12), 8, 6),
      new THREE.MeshBasicMaterial({ color: '#5a5a58', transparent: true, opacity: 0.24 - i * 0.04 }),
    );
    s.position.set(x + i * 0.14 * scale, y + i * 0.55 * scale, z + i * 0.08);
    g.add(s);
  }
}

function tree(g: THREE.Group, x: number, z: number, h: number, seed: number, night: boolean) {
  const trunk = cyl(0.16 + (seed % 3) * 0.03, h, '#4a3424', x, h / 2, z, 7);
  trunk.rotation.z = ((seed % 5) - 2) * 0.02;
  g.add(trunk);
  for (let i = 0; i < 3; i++) {
    const r = 1.1 + ((seed + i) % 3) * 0.4;
    const leaf = new THREE.Mesh(
      new THREE.IcosahedronGeometry(r, 0),
      toonMaterial(night ? '#183421' : i % 2 ? '#2f5a34' : '#39683a'),
    );
    leaf.position.set(x + (i - 1) * 0.7, h - 0.4 + i * 0.5, z + ((seed + i) % 2 ? 0.3 : -0.3));
    leaf.castShadow = true;
    g.add(leaf);
  }
}

function pine(g: THREE.Group, x: number, z: number, h: number, seed: number) {
  g.add(cyl(0.11, h * 0.4, '#3f2f22', x, h * 0.2, z, 6));
  for (let i = 0; i < 3; i++) {
    const c = cone(0.9 - i * 0.2, 1.4, i % 2 ? '#22452a' : '#2b5230', x, h * 0.35 + i * 0.85, z, 7);
    c.rotation.y = seed + i;
    g.add(c);
  }
}

function crowd(g: THREE.Group, count: number, color: string, z: number, spread = 6, scale = 1) {
  for (let i = 0; i < count; i++) {
    const x = -spread / 2 + (i / Math.max(1, count - 1)) * spread + ((i * 37) % 7) * 0.1;
    const s = scale * (0.85 + ((i * 13) % 5) * 0.06);
    g.add(bx(0.42 * s, 1.1 * s, 0.28 * s, i % 3 ? color : '#3a3a3a', x, 0.62 * s, z + ((i * 19) % 5) * 0.25));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15 * s, 8, 6), toonMaterial('#c9a27f'));
    head.position.set(x, 1.3 * s, z + ((i * 19) % 5) * 0.25);
    g.add(head);
  }
}

function ship(g: THREE.Group, x: number, y: number, z: number, scale = 1, night = false) {
  const S = scale;
  const hull = bx(1.6 * S, 1.0 * S, 5.2 * S, '#5a3a26', x, y + 0.5 * S, z);
  g.add(hull);
  g.add(bx(1.7 * S, 0.18 * S, 5.3 * S, '#7a5236', x, y + 1.0 * S, z));
  g.add(bx(1.2 * S, 0.5 * S, 3.0 * S, '#4a2e1e', x, y + 1.25 * S, z + 0.5 * S));
  // bow
  const bow = cone(0.8 * S, 1.6 * S, '#5a3a26', x, y + 0.55 * S, z - 3.1 * S, 4);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  g.add(bow);
  for (const mz of [-1.6, 0.6, 2.2]) {
    g.add(cyl(0.07 * S, 5.4 * S, '#4a3424', x, y + 3.2 * S, z + mz * S, 6));
    g.add(bx(2.4 * S, 0.06 * S, 0.06 * S, '#3a2a1c', x, y + 4.2 * S, z + mz * S));
  }
  // sail
  const sail = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4 * S, 2.2 * S),
    new THREE.MeshToonMaterial({ color: night ? '#b8ae94' : '#e8dfc4', side: THREE.DoubleSide }),
  );
  sail.position.set(x, y + 4.4 * S, z + 0.4 * S);
  sail.rotation.y = 0.12;
  g.add(sail);
  g.add(bx(0.06 * S, 2.2 * S, 0.06 * S, '#4a3424', x, y + 4.4 * S, z - 0.8 * S));
}

function stall(g: THREE.Group, x: number, z: number, awning: string, seed: number) {
  const top = 2.3;
  for (const dx of [-1.0, 1.0]) for (const dz of [-0.7, 0.7]) g.add(bx(0.08, top, 0.08, '#4a3424', x + dx, top / 2, z + dz));
  g.add(bx(2.3, 0.08, 1.7, '#6b4a30', x, 1.0, z));
  g.add(bx(2.3, 0.45, 0.1, '#5a3a26', x, 1.22, z + 0.8));
  // striped awning
  for (let i = 0; i < 6; i++) {
    g.add(bx(0.39, 0.05, 1.9, i % 2 ? '#f0e2c0' : awning, x - 0.975 + i * 0.39, top + 0.12, z, { cast: false }));
  }
  const goods = ['#c0492f', '#d9a63a', '#5f8a4a', '#8a4a9a', '#3d6ea8'];
  for (let i = 0; i < 5; i++) {
    g.add(bx(0.22, 0.2 + ((seed + i) % 3) * 0.06, 0.22, goods[i % goods.length], x - 0.7 + i * 0.35, 1.15, z));
  }
}

function cart(g: THREE.Group, x: number, z: number, rotated = false) {
  const body = bx(1.5, 0.5, 0.9, '#7a5236', x, 0.75, z);
  if (rotated) body.rotation.y = Math.PI / 2;
  g.add(body);
  const wheelL = cyl(0.38, 0.1, '#3a2a1c', x - 0.55, 0.4, z + 0.5, 12);
  wheelL.rotation.x = Math.PI / 2;
  g.add(wheelL);
  const wheelR = cyl(0.38, 0.1, '#3a2a1c', x + 0.55, 0.4, z + 0.5, 12);
  wheelR.rotation.x = Math.PI / 2;
  g.add(wheelR);
  g.add(bx(0.08, 0.5, 1.6, '#5a3a26', x - 0.75, 0.45, z + 1.2));
}

function fence(g: THREE.Group, from: number, to: number, z: number, color = '#6b4a30') {
  for (let x = from; x <= to; x += 0.8) g.add(bx(0.08, 1.0, 0.08, color, x, 0.5, z));
  g.add(bx(to - from, 0.08, 0.06, color, (from + to) / 2, 0.72, z));
  g.add(bx(to - from, 0.08, 0.06, color, (from + to) / 2, 0.38, z));
}

function castleShell(g: THREE.Group, night: boolean, extent = 12) {
  const stone = night ? '#4a4a52' : '#8c8578';
  const stoneDark = night ? '#3a3a44' : '#716a5e';
  // curtain walls with crenellations
  const wallH = 5.2;
  g.add(bx(extent * 2, wallH, 0.7, stone, 0, wallH / 2, -extent * 0.7));
  for (let x = -extent; x <= extent; x += 1.5) g.add(bx(0.85, 0.7, 0.8, stoneDark, x, wallH + 0.35, -extent * 0.7));
  g.add(bx(0.7, wallH, extent * 1.6, stone, -extent, wallH / 2, 0));
  g.add(bx(0.7, wallH, extent * 1.6, stone, extent, wallH / 2, -2));
  // gate arch
  g.add(bx(3.2, 4.0, 1.0, stoneDark, 0, 2.0, -extent * 0.7 + 0.2));
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 1.1, 18, 1, false, 0, Math.PI), toonMaterial('#2a2620'));
  arch.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  arch.position.set(0, 4.0, -extent * 0.7 + 0.2);
  g.add(arch);
  g.add(bx(0.16, 3.2, 0.14, '#3a3a36', 0, 1.6, -extent * 0.7 + 0.85));
  // corner towers
  for (const [tx, tz] of [[-extent, -extent * 0.7], [extent, -extent * 0.7]] as const) {
    g.add(cyl(1.9, 9, stone, tx, 4.5, tz, 12));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.add(bx(0.55, 0.8, 0.55, stoneDark, tx + Math.cos(a) * 1.7, 9.3, tz + Math.sin(a) * 1.7));
    }
    const roof = cone(2.2, 2.4, night ? '#2a3440' : '#7a3b2c', tx, 10.6, tz, 12);
    g.add(roof);
  }
  // banners flanking the gate
  banner(g, -2.4, 3.3, -extent * 0.7 + 0.5, 1.0, 2.0, '#7a2f24');
  banner(g, 2.4, 3.3, -extent * 0.7 + 0.5, 1.0, 2.0, '#7a2f24');
  torch(g, -3.6, 2.4, -extent * 0.7 + 0.6);
  torch(g, 3.6, 2.4, -extent * 0.7 + 0.6);
  // distant keep
  g.add(bx(7, 12, 6, night ? '#3c3c46' : '#7d7668', -2, 6, -extent * 1.6));
  for (let x = -6; x <= 2; x += 1.2) g.add(bx(0.7, 0.6, 0.7, stoneDark, x, 12.2, -extent * 1.6 - 2.4));
}

/* ------------------------------------------------------------------ sets */

export function buildNewSet(id: EnvironmentId, tod: TimeOfDay, variation: number, mood: string): SetBuild | null {
  const theme = setTheme(id, tod);
  if (mood === 'dramatic') { theme.key = '#d8c8b0'; theme.keyIntensity = 2.3; }
  if (mood === 'sunset') theme.key = '#ffb27a';
  const g = new THREE.Group();
  g.name = `set-${id}`;
  const v = variation % 4;
  const night = tod === 'night';
  const dusty = tod === 'dusk';
  // Some sets have a raised walkable floor or a clear area away from the set
  // origin. Without this, actors in a rampart/quay stand buried to the chest.
  let stageY = 0;
  let stageX = 0;
  let stageZ = 0;
  let cameraMinLift: number | undefined;

  switch (id) {
    case 'castle': {
      ground(g, 40, '#8a7f6a', tileTexture(night ? '#4a4842' : '#8a8070', night ? '#3e3c38' : '#736a5c', [10, 10]), 12);
      { const courtyard = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), toonMaterial(dusty ? '#7a6a54' : '#9a8d74'));
        courtyard.rotation.x = -Math.PI / 2; courtyard.position.y = 0.01; courtyard.receiveShadow = true; g.add(courtyard); }
      castleShell(g, night);
      // well + barrels + hay
      g.add(cyl(0.75, 0.9, '#6d665a', 3.2, 0.45, 2.6, 12));
      g.add(cyl(0.05, 2.0, '#3a2a1c', 3.2, 1.4, 2.6, 6));
      g.add(bx(1.8, 0.12, 0.12, '#4a3424', 3.2, 1.9, 2.6));
      for (let i = 0; i < 4; i++) g.add(cyl(0.28, 0.75, '#6b4a30', -4.5 + i * 0.7, 0.38, 2.2 + (i % 2) * 0.5, 10));
      g.add(bx(1.6, 0.8, 1.0, '#b89a58', -3.4, 0.4, -4.2));
      // training dummies / carts
      cart(g, 4.6, -2.4);
      g.add(bx(0.12, 1.8, 0.12, '#4a3424', -1.2, 0.9, 4.0));
      g.add(bx(0.9, 0.9, 0.1, '#b89a58', -1.2, 1.35, 4.0));
      crowd(g, 4, '#4a4a52', -6, 5, 0.9);
      break;
    }
    case 'castle-wall': {
      stageY = 1.0;
      stageZ = -0.6;
      ground(g, 40, '#5a5448', night ? tileTexture('#3a3832', '#2e2c28', [8, 8]) : undefined, 8);
      // rampart walkway with the world beyond
      g.add(bx(20, 1.0, 6, night ? '#4a4740' : '#8a8172', 0, 0.5, 0));
      g.add(bx(20, 0.8, 0.5, night ? '#3c3a34' : '#736a5c', 0, 1.3, -2.9));
      for (let x = -10; x <= 10; x += 1.25) g.add(bx(0.7, 1.1, 0.6, night ? '#3c3a34' : '#7d7466', x, 2.1, -2.9));
      g.add(bx(0.8, 1.0, 6, '#736a5c', -10, 1.0, 0));
      // wooden hoarding + shields
      for (let i = 0; i < 5; i++) {
        g.add(bx(0.6, 1.1, 0.08, i % 2 ? '#7a3b2c' : '#3d4a66', -3.0 + i * 1.5, 1.9, -2.55));
        g.add(bx(0.1, 0.9, 0.1, '#5a4632', -3.0 + i * 1.5, 1.9, -2.7));
      }
      // distant army on the plain below
      crowd(g, 26, '#4a3a32', -14, 18, 1.0);
      for (let i = 0; i < 10; i++) {
        const x = -12 + i * 2.7;
        g.add(bx(0.1, 3.2, 0.1, '#3a2a1c', x, 1.6, -15.5));
        g.add(bx(1.4, 1.6, 0.05, i % 2 ? '#7a2f24' : '#3d4a66', x + 0.72, 2.6, -15.5));
      }
      for (let i = 0; i < 8; i++) smoke(g, -10 + i * 3, 0.6, -17, 1.6);
      // braziers
      for (const x of [-6, 6]) {
        g.add(cyl(0.45, 0.5, '#3a3a3a', x, 2.05, -1.8, 10));
        glow(g, x, 2.45, -1.8, '#ff9a4a', 1.8, 5);
      }
      // low foreground merlons to sell the height
      for (let x = -10; x < 10; x += 2) g.add(bx(0.8, 0.5, 0.4, '#5c574c', x, 0.25, 2.5));
      break;
    }
    case 'village': {
      ground(g, 44, dusty ? '#7a6a4e' : '#8a7a56', plasterTexture(dusty ? '#7a6a4e' : '#8a7a56', [10, 10]), 12);
      // dirt road
      const road = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 40), toonMaterial(dusty ? '#6d5a42' : '#9a8660'));
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0.012, 0);
      g.add(road);
      // cottages on both sides, receding
      const roofCol = night ? '#3a2e26' : v % 2 ? '#8a5a32' : '#7a4a2c';
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? 1 : -1;
        const x = side * (5.2 + (i % 3) * 0.7);
        const z = -10 + i * 3.4;
        const w = 3.6 + (i % 2) * 0.9;
        g.add(bx(w, 2.6, 4.2, night ? '#4a4238' : '#b8a284', x, 1.3, z));
        const roof = cone(w * 0.95, 1.8, roofCol, x, 3.5, z, 4);
        roof.rotation.y = Math.PI / 4;
        g.add(roof);
        g.add(bx(0.9, 1.7, 0.1, '#4a3424', x - side * 0.4, 0.85, z + 2.1));
        g.add(bx(0.7, 0.7, 0.1, night ? '#e8c37a' : '#6a7a84', x + side * 0.9, 1.6, z + 2.12));
        g.add(bx(0.55, 1.4, 0.55, '#6d665a', x + 1.2, 4.0, z));
        if (i % 2 === 0 && !night) smoke(g, x + 1.2, 4.6, z, 0.9);
      }
      // well, fence, hay, trees
      g.add(cyl(0.9, 1.0, '#6d665a', -3.4, 0.5, 1.8, 12));
      g.add(bx(2.4, 0.12, 0.12, '#4a3424', -3.4, 2.0, 1.8));
      g.add(bx(0.08, 1.6, 0.08, '#4a3424', -4.4, 1.1, 1.8));
      g.add(bx(0.08, 1.6, 0.08, '#4a3424', -2.4, 1.1, 1.8));
      fence(g, -7, -4.5, 4.2);
      g.add(bx(1.5, 1.2, 1.1, '#c9a45a', 4.8, 0.6, 2.2));
      for (let i = 0; i < 3; i++) tree(g, -7.5 + i * 1.3, -6 - i * 2.2, 4.5 + i * 0.5, i + v, night);
      g.add(bx(0.14, 2.4, 0.14, '#4a3424', 2.8, 1.2, 3.4));
      g.add(bx(0.9, 0.06, 0.06, '#4a3424', 3.2, 2.2, 3.4));
      banner(g, 2.8, 2.0, 3.4, 0.5, 0.9, '#7a2f24');
      break;
    }
    case 'market': {
      // stand in front of the stalls so foreground awnings never hide the cast
      stageZ = 3.7;
      ground(g, 36, '#9a8a6c', tileTexture(night ? '#4a443a' : '#b0a084', night ? '#3c3730' : '#96846a', [8, 8]), 10);
      // receding half-timber facades
      for (let i = 0; i < 5; i++) {
        const x = -9 + i * 4.6;
        const h = 6 + (i % 3);
        g.add(bx(4.2, h, 4, night ? '#3c3a38' : '#b8a98a', x, h / 2, -7));
        g.add(bx(4.4, 0.3, 4.2, night ? '#2a2826' : '#6b4a30', x, h + 0.15, -7));
        for (let beam = 0; beam < 3; beam++) g.add(bx(0.18, h * 0.8, 0.05, '#4a3424', x - 1.4 + beam * 1.4, h * 0.5, -4.94));
        if (i % 2 === 0) banner(g, x, h * 0.55, -4.9, 0.9, 2.0, '#7a2f24');
      }
      // stalls, awnings, barrels, carts
      const awnings = ['#b4553b', '#3d6e6a', '#c99a3a'];
      for (let i = 0; i < 4; i++) stall(g, -6.4 + i * 3.9, 1.2 + (i % 2) * 1.6, awnings[i % 3], v + i);
      cart(g, 3.2, 4.1, true);
      for (let i = 0; i < 6; i++) g.add(cyl(0.3, 0.7, i % 2 ? '#6b4a30' : '#5a3a26', -7 + i * 1.1, 0.35, 3.9, 9));
      // hanging lanterns
      for (let i = 0; i < 4; i++) {
        g.add(bx(0.03, 1.5, 0.03, '#2a2a2a', -6 + i * 4, 3.4, -1.2));
        glow(g, -6 + i * 4, 2.6, -1.2, '#ffcf7a', night ? 2.0 : 0.8, 4);
      }
      crowd(g, 9, '#5a4a3a', -2, 10, 0.95);
      break;
    }
    case 'harbor': {
      stageY = 1.06;
      stageZ = 3.1;
      ground(g, 46, '#3a4a56', undefined);
      // water
      const water = new THREE.Mesh(
        new THREE.PlaneGeometry(46, 30),
        new THREE.MeshStandardMaterial({ color: night ? '#102236' : dusty ? '#5a4a58' : '#3f6a80', roughness: 0.35, metalness: 0.25 }),
      );
      water.rotation.x = -Math.PI / 2;
      water.position.set(0, 0.03, 9);
      g.add(water);
      // quay
      g.add(bx(24, 1.0, 10, '#6b5a44', 0, 0.5, 1.5));
      g.add(bx(24, 0.18, 10, '#8a7658', 0, 1.05, 1.5));
      for (let i = 0; i < 20; i++) g.add(bx(0.9, 0.12, 0.14, '#5a4a34', -11.4 + i * 1.2, 1.15, 4.6));
      // bollards, crates, barrels, nets
      for (let i = 0; i < 5; i++) {
        g.add(cyl(0.18, 0.65, '#3a3a38', -8 + i * 4, 1.3, 4.4, 8));
        g.add(bx(0.9, 0.8, 0.9, i % 2 ? '#7a5a38' : '#6b4a30', -7.4 + i * 2.4, 1.4, 2.8));
        g.add(cyl(0.32, 0.75, '#5a3a26', -6.2 + i * 2.4, 1.4, 1.4, 9));
      }
      // warehouse row
      for (let i = 0; i < 4; i++) {
        const x = -12 + i * 8;
        g.add(bx(6.5, 5, 4, night ? '#3a3a40' : '#8a7356', x, 2.5, -6));
        const roof = cone(4.6, 2.2, night ? '#2a2e34' : '#6b4a30', x, 5.9, -6, 4);
        roof.rotation.y = Math.PI / 4;
        g.add(roof);
        g.add(bx(2.2, 3, 0.1, '#4a3424', x, 1.5, -3.96));
      }
      ship(g, 7.5, 0.1, 8, 1.15, night);
      ship(g, -9, 0.1, 13, 0.8, night);
      // masts, gulls
      for (let i = 0; i < 3; i++) g.add(cyl(0.06, 7, '#4a3424', -3 + i * 3, 4.5, -4, 6));
      for (let i = 0; i < 4; i++) {
        const gull = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.12), toonMaterial('#e8e2d2'));
        gull.position.set(-5 + i * 3, 7 + (i % 2) * 0.8, 3 + i);
        gull.rotation.z = 0.3;
        g.add(gull);
      }
      break;
    }
    case 'battlefield': {
      ground(g, 50, dusty ? '#6a5040' : '#7d6a50', plasterTexture(dusty ? '#6a5040' : '#7d6a50', [12, 12]), 14);
      // churned earth
      for (let i = 0; i < 12; i++) {
        const p = new THREE.Mesh(new THREE.CircleGeometry(0.8 + (i % 4) * 0.3, 7), toonMaterial('#5a4434'));
        p.rotation.x = -Math.PI / 2;
        p.position.set(-12 + (i * 5.3) % 24, 0.015, -8 + (i * 3.7) % 16);
        g.add(p);
      }
      // palisade
      for (let i = 0; i < 12; i++) g.add(bx(0.3, 1.8, 0.3, '#5a4632', -8 + i * 1.5, 0.9, -6));
      g.add(bx(17, 0.18, 0.18, '#4a3424', 0, 1.5, -6));
      // broken war machines / shields
      g.add(bx(3.2, 0.2, 0.2, '#4a3424', 3, 0.25, 1.5));
      g.add(cyl(0.7, 0.12, '#3a2a1c', 3.2, 0.55, 1.5, 12));
      for (let i = 0; i < 7; i++) {
        const shield = bx(0.7, 0.9, 0.08, i % 2 ? '#7a2f24' : '#3d4a66', -5 + i * 1.7, 0.45, 2 + (i % 3) * 0.8);
        shield.rotation.z = ((i % 3) - 1) * 0.3;
        g.add(shield);
      }
      // the approaching army: ranks of spears + banners, in fog
      for (let r = 0; r < 3; r++) {
        crowd(g, 22, '#40342c', -22 - r * 3, 26, 1.05);
        for (let i = 0; i < 12; i++) {
          const x = -14 + i * 2.5;
          g.add(bx(0.08, 3.6, 0.08, '#3a2a1c', x, 1.8, -22 - r * 3));
          g.add(bx(0.7, 0.5, 0.08, '#8a8070', x + 0.2, 3.4, -22 - r * 3));
        }
      }
      for (let i = 0; i < 5; i++) banner(g, -12 + i * 6, 3.4, -21 - i * 1.2, 1.6, 2.4, i % 2 ? '#7a2f24' : '#3d4a66');
      for (let i = 0; i < 10; i++) smoke(g, -14 + i * 3.2, 0.4, -18 - (i % 3), 2.2);
      // watch tower
      g.add(bx(0.2, 4, 0.2, '#4a3424', -7, 2, 3));
      g.add(bx(0.2, 4, 0.2, '#4a3424', -5.6, 2, 3));
      g.add(bx(2.0, 0.18, 1.6, '#5a4632', -6.3, 4.0, 3));
      break;
    }
    case 'throne-hall': {
      ground(g, 44, '#5a4e46', tileTexture(night ? '#3a3430' : '#6a5e52', night ? '#302b28' : '#574c42', [8, 8]), 9);
      // central runner
      const runner = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 26), toonMaterial('#8a2f2a'));
      runner.rotation.x = -Math.PI / 2;
      runner.position.set(0, 0.02, 1);
      g.add(runner);
      // colonnade
      for (let i = 0; i < 5; i++) {
        const z = -8 + i * 4;
        for (const x of [-5.4, 5.4]) {
          g.add(cyl(0.42, 6.4, night ? '#4a443c' : '#8a8070', x, 3.2, z, 12));
          g.add(bx(1.2, 0.3, 1.2, '#6a5e52', x, 6.4, z));
          g.add(bx(1.0, 0.2, 1.0, '#6a5e52', x, 0.1, z));
        }
      }
      // dais + throne
      g.add(bx(7, 0.7, 5, '#5a5048', 0, 0.35, -9));
      g.add(bx(5.4, 0.6, 3.8, '#6a5e52', 0, 0.9, -9));
      g.add(bx(2.0, 3.4, 1.4, night ? '#3a3630' : '#8a6a3a', 0, 2.6, -10.2));
      g.add(bx(2.6, 0.5, 1.8, '#6a4a2a', 0, 3.9, -10.2));
      for (const x of [-1.2, 1.2]) g.add(bx(0.4, 2.2, 0.4, '#6a4a2a', x, 2.2, -9.6));
      // giant banners + braziers
      banner(g, -4, 4.2, -12.6, 2.0, 4.0, '#7a2f24');
      banner(g, 4, 4.2, -12.6, 2.0, 4.0, '#7a2f24');
      for (const x of [-3.4, 3.4]) {
        g.add(cyl(0.5, 0.6, '#3a3a3a', x, 0.6, -6, 10));
        glow(g, x, 1.1, -6, '#ff8a3a', 2.2, 6);
      }
      // high windows
      for (let i = 0; i < 4; i++) {
        const win = bx(1.0, 3.0, 0.08, night ? '#1a2436' : '#c9dbe8', -8 + i * 5.3, 5.2, -13);
        g.add(win);
      }
      break;
    }
    case 'workshop': {
      ground(g, 30, '#4a3a2c', woodTexture('#5a4632', [8, 8]), 8);
      // timber walls
      g.add(bx(16, 4.4, 0.3, '#4a3a2c', 0, 2.2, -6));
      g.add(bx(16, 4.4, 0.3, '#3a2e24', 0, 2.2, 6));
      g.add(bx(0.3, 4.4, 12, '#4a3a2c', -8, 2.2, 0));
      for (let i = 0; i < 6; i++) g.add(bx(0.22, 4.4, 0.22, '#2e241c', -7 + i * 2.8, 2.2, -5.8));
      g.add(bx(16, 0.25, 0.4, '#2e241c', 0, 4.3, -5.8));
      // forge + chimney
      g.add(bx(3.2, 1.6, 2.4, '#6a5a4a', -4.5, 0.8, -4.2));
      g.add(bx(1.6, 0.9, 1.4, '#2a241e', -4.5, 1.15, -3.2));
      const coals = bx(1.0, 0.16, 1.0, '#ff8a3a', -4.5, 1.62, -3.2, { emissive: '#ff6a20', intensity: 2.2 });
      g.add(coals);
      glow(g, -4.5, 1.9, -3.2, '#ff7a2a', 2.4, 6);
      g.add(bx(1.0, 6, 1.0, '#4a4038', -4.5, 3, -4.8));
      smoke(g, -4.5, 4.6, -4.8, 1.3);
      // anvil + tool wall + bench
      g.add(bx(0.55, 0.4, 0.9, '#2f3438', 0.4, 0.7, -1.2));
      g.add(bx(0.4, 0.5, 0.5, '#3a3a3a', 0.4, 0.25, -1.2));
      g.add(bx(3.4, 0.12, 0.7, '#7a5a38', 3.8, 1.0, -5.4));
      for (const x of [2.2, 5.4]) g.add(bx(0.12, 1.0, 0.6, '#4a3424', x, 0.5, -5.4));
      for (let i = 0; i < 8; i++) {
        g.add(bx(0.06, 0.5 + (i % 3) * 0.15, 0.06, '#9aa0a4', -1.4 + i * 0.42, 2.2 + (i % 3) * 0.06, -5.7));
        g.add(bx(0.16, 0.06, 0.08, '#8a8a8a', -1.4 + i * 0.42, 1.95, -5.65));
      }
      // gears on the wall
      for (let i = 0; i < 3; i++) {
        const gear = new THREE.Mesh(new THREE.TorusGeometry(0.4 + i * 0.06, 0.1, 6, 14), toonMaterial('#6a5a42'));
        gear.position.set(2.2 + i * 0.75, 2.8 + i * 0.1, -5.65);
        g.add(gear);
      }
      // barrels, crates, hanging lamp
      for (let i = 0; i < 4; i++) g.add(cyl(0.34, 0.8, '#6b4a30', 5.4, 0.4, 2.0 + i * 0.8, 9));
      g.add(bx(1.1, 0.9, 1.0, '#7a5a38', -1.6, 0.45, 2.4));
      g.add(bx(0.04, 1.8, 0.04, '#2a2a2a', 0.4, 3.6, 0.2));
      glow(g, 0.4, 2.7, 0.2, '#ffcf8a', 1.8, 5);
      break;
    }
    case 'forest': {
      ground(g, 50, '#3f4a30', plasterTexture('#42502f', [14, 14]), 14);
      // winding path
      for (let i = 0; i < 9; i++) {
        const p = new THREE.Mesh(new THREE.CircleGeometry(1.4 - i * 0.06, 8), toonMaterial('#6d5d42'));
        p.rotation.x = -Math.PI / 2;
        p.position.set(Math.sin(i * 0.7) * 1.6, 0.02 + i * 0.001, 4 - i * 1.7);
        g.add(p);
      }
      // tree lines at several depths
      for (let i = 0; i < 9; i++) tree(g, -10 + i * 2.6, -4 - (i % 3) * 3.2, 6 + (i % 4), i + v, night);
      for (let i = 0; i < 7; i++) pine(g, -9 + i * 3.1, -14 - (i % 2) * 3, 7 + (i % 3), i);
      for (let i = 0; i < 5; i++) tree(g, 9 + (i % 2) * 2, 1 - i * 3.2, 5 + i * 0.4, i + 9, night);
      for (let i = 0; i < 6; i++) g.add(rock(0.3 + (i % 3) * 0.25, '#5a5a50', -4 + i * 2.2, 0.2, 1.5 + (i % 2) * 2, i));
      // ferns / undergrowth
      for (let i = 0; i < 14; i++) {
        const fern = cone(0.35, 0.6, i % 2 ? '#2f5228' : '#3c5e30', -8 + (i * 1.7) % 16, 0.3, -1 + (i * 2.3) % 8, 5);
        g.add(fern);
      }
      // shafts of light
      for (let i = 0; i < 4; i++) {
        const shaft = new THREE.Mesh(
          new THREE.ConeGeometry(0.5 + i * 0.2, 9, 6, 1, true),
          new THREE.MeshBasicMaterial({ color: night ? '#7fa0b8' : '#ffeec0', transparent: true, opacity: night ? 0.05 : 0.09, side: THREE.DoubleSide, depthWrite: false }),
        );
        shaft.position.set(-6 + i * 4, 4.5, -4 - i * 2);
        shaft.rotation.z = 0.18;
        g.add(shaft);
      }
      break;
    }
    case 'bridge': {
      stageY = 1.95;
      cameraMinLift = 1.45; // keep the lens above the bridge parapet
      ground(g, 50, '#5a5a48', undefined);
      // river
      const river = new THREE.Mesh(
        new THREE.PlaneGeometry(50, 18),
        new THREE.MeshStandardMaterial({ color: night ? '#122430' : dusty ? '#4a4a5a' : '#456f82', roughness: 0.3, metalness: 0.2 }),
      );
      river.rotation.x = -Math.PI / 2;
      river.position.set(0, 0.02, 0);
      g.add(river);
      // bridge deck + arches
      g.add(bx(22, 0.7, 3.4, '#8a8070', 0, 1.6, 0));
      for (let i = 0; i < 5; i++) {
        const arch = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 3.5, 14, 1, false, 0, Math.PI), toonMaterial('#6d665a'));
        arch.rotation.set(Math.PI / 2, 0, Math.PI / 2);
        arch.position.set(-8.8 + i * 4.4, 1.3, 0);
        g.add(arch);
      }
      // parapets
      for (const z of [-1.6, 1.6]) {
        g.add(bx(22, 1.0, 0.35, '#9a9080', 0, 2.4, z));
        for (let x = -11; x <= 11; x += 2.2) g.add(bx(0.5, 0.9, 0.5, '#8a8070', x, 3.0, z));
      }
      // riverbanks with trees + distant castle
      for (let i = 0; i < 5; i++) tree(g, -13 + i * 2.4, -6 - (i % 2) * 2, 4.5 + i * 0.4, i + v, night);
      for (let i = 0; i < 5; i++) tree(g, 8 + i * 1.8, 7 + (i % 2) * 2, 4 + i * 0.3, i + 4, night);
      g.add(bx(6, 10, 5, night ? '#3a3a44' : '#7d7668', -12, 5, -16));
      for (let i = 0; i < 4; i++) g.add(cyl(1.2, 6, '#7d7668', -15 + i * 2.2, 8, -16, 10));
      g.add(bx(2.6, 3.4, 0.4, '#5a4632', 0, 3.1, -1.6));
      break;
    }
    case 'house': {
      ground(g, 20, '#6b4f36', woodTexture('#7a5a3c', [6, 6]), 6);
      // plaster walls + timber beams
      g.add(bx(9, 3.4, 0.25, '#b8a98a', 0, 1.7, -6));
      g.add(bx(9, 3.4, 0.25, '#a89a7c', 0, 1.7, 6));
      g.add(bx(0.25, 3.4, 12, '#b8a98a', -4.5, 1.7, 0));
      for (let i = 0; i < 4; i++) g.add(bx(0.2, 3.4, 0.2, '#4a3424', -4.2 + i * 2.8, 1.7, -5.85));
      g.add(bx(9, 0.22, 0.3, '#4a3424', 0, 2.9, -5.85));
      // fireplace
      g.add(bx(2.6, 2.2, 1.0, '#6d665a', -2.8, 1.1, -5.2));
      g.add(bx(1.6, 1.3, 0.4, '#241c16', -2.8, 0.65, -4.6));
      const fire = bx(1.0, 0.4, 0.3, '#ff8a3a', -2.8, 0.3, -4.5, { emissive: '#ff5a20', intensity: 2.4 });
      g.add(fire);
      glow(g, -2.8, 0.8, -4.2, '#ff9a4a', 2.6, 6);
      g.add(bx(3.0, 0.3, 1.2, '#5a4632', -2.8, 2.35, -5.2));
      // table + chairs + candles
      g.add(bx(2.6, 0.1, 1.3, '#7a5a38', 1.2, 1.0, -2.0));
      for (const dx of [-1.1, 1.1]) for (const dz of [-0.5, 0.5]) g.add(bx(0.1, 1.0, 0.1, '#5a3a26', 1.2 + dx, 0.5, -2.0 + dz));
      for (const [cx, cz] of [[0.1, -2.0], [2.3, -2.0]] as const) {
        g.add(bx(0.5, 0.1, 0.5, '#5a3a26', cx, 0.55, cz));
        g.add(bx(0.5, 0.8, 0.1, '#5a3a26', cx, 0.9, cz - 0.3));
        for (const dx of [-0.2, 0.2]) for (const dz of [-0.2, 0.2]) g.add(bx(0.07, 0.55, 0.07, '#4a3424', cx + dx, 0.28, cz + dz));
      }
      g.add(cyl(0.05, 0.3, '#e8dfc0', 1.2, 1.2, -2.0, 8));
      glow(g, 1.2, 1.4, -2.0, '#ffcf8a', 0.9, 3);
      // bed alcove + shelves + rug + window
      g.add(bx(2.4, 0.6, 4.2, '#5a3a26', 3.0, 0.5, 2.0));
      g.add(bx(2.3, 0.25, 4.1, '#8a6a4a', 3.0, 0.9, 2.0));
      g.add(bx(2.3, 0.5, 0.8, '#c9bda0', 3.0, 1.15, 3.4));
      g.add(bx(3.6, 0.02, 2.6, '#7a3b2c', 0.6, 0.02, 1.0));
      g.add(bx(0.5, 0.9, 0.25, '#5a4632', -3.9, 2.1, 1.4));
      for (let i = 0; i < 5; i++) g.add(bx(0.12, 0.35, 0.2, i % 2 ? '#3d5a80' : '#7b3f36', -4.05 + i * 0.1, 2.1, 1.4));
      g.add(bx(1.4, 1.2, 0.1, night ? '#1a2436' : '#a8c8dc', 2.0, 2.0, 5.85));
      g.add(bx(1.6, 0.1, 0.3, '#4a3424', 2.0, 2.6, 5.8));
      for (let i = 0; i < 4; i++) g.add(bx(0.3, 0.5, 0.3, '#3a2a1c', -3.6 + i * 0.5, 2.6, -5.6));
      break;
    }
    case 'temple': {
      ground(g, 40, '#6a6258', tileTexture(night ? '#3a3630' : '#8a8074', night ? '#302c28' : '#736a5e', [8, 8]), 9);
      // colonnade receding + steps + giant idol
      for (let i = 0; i < 6; i++) {
        const z = -10 + i * 3.6;
        for (const x of [-6, 6]) {
          g.add(cyl(0.5, 7, night ? '#4a4640' : '#9a8f7c', x, 3.5, z, 12));
          g.add(bx(1.4, 0.3, 1.4, '#6a6258', x, 0.15, z));
          g.add(bx(1.4, 0.3, 1.4, '#6a6258', x, 7.0, z));
        }
        g.add(bx(13, 0.4, 0.6, '#7d7466', 0, 7.2, z));
      }
      // dais + idol + offerings
      g.add(bx(8, 0.6, 5, '#6a6258', 0, 0.3, -9));
      g.add(bx(6, 0.6, 4, '#7d7466', 0, 0.9, -9));
      g.add(cyl(1.0, 3.2, night ? '#3e3a34' : '#8a8068', 0, 2.8, -10.6, 8));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), toonMaterial('#8a8068'));
      head.position.set(0, 4.9, -10.6);
      g.add(head);
      for (const x of [-1.4, 1.4]) {
        g.add(cyl(0.35, 2.0, '#5a5248', x, 1.6, -10, 8));
        glow(g, x, 2.8, -10, '#ff9a4a', 1.8, 5);
      }
      for (let i = 0; i < 5; i++) g.add(cyl(0.16, 0.3, '#c9a247', -2 + i * 1.0, 0.3 + i * 0.02, -6.4, 8));
      // hanging censers + carved wall
      for (let i = 0; i < 4; i++) {
        g.add(bx(0.03, 2.4, 0.03, '#3a2a1c', -4.5 + i * 3, 4.8, -4));
        const censer = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), toonMaterial('#8a6a3a'));
        censer.position.set(-4.5 + i * 3, 3.5, -4);
        g.add(censer);
      }
      g.add(bx(16, 4, 0.4, '#3e3a34', 0, 2, -13.5));
      break;
    }
    default:
      return null;
  }

  // soft floor haze so the set does not end in a hard edge
  const haze = new THREE.Mesh(
    new THREE.CircleGeometry(30, 24),
    new THREE.MeshBasicMaterial({ color: theme.floor, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  haze.rotation.x = -Math.PI / 2;
  haze.position.y = -0.01;
  g.add(haze);

  return { group: g, theme, setScale: 1, stageY, stageX, stageZ, cameraMinLift };
}

/** Extra scene-specific prop builders used by the director. */
export function buildSetProp(kind: string): THREE.Group | null {
  const g = new THREE.Group();
  switch (kind) {
    case 'barrel':
      g.add(cyl(0.34, 0.85, '#6b4a30', 0, 0.42, 0, 10));
      for (const y of [0.2, 0.62]) g.add(cyl(0.36, 0.05, '#3a2a1c', 0, y, 0, 10));
      return g;
    case 'crate':
      g.add(bx(0.7, 0.7, 0.7, '#7a5a38', 0, 0.35, 0));
      g.add(bx(0.72, 0.06, 0.72, '#5a3a26', 0, 0.68, 0));
      return g;
    case 'hay':
      g.add(bx(1.4, 0.9, 1.0, '#c9a45a', 0, 0.45, 0));
      g.add(bx(1.42, 0.08, 1.02, '#a8863e', 0, 0.7, 0));
      return g;
    case 'banner':
      banner(g, 0, 1.8, 0, 0.9, 2.4, '#7a2f24');
      g.add(cyl(0.06, 3.0, '#4a3424', 0, 1.5, 0, 6));
      return g;
    case 'sword':
      g.add(bx(0.06, 1.0, 0.02, '#c9d0d6', 0, 0.9, 0));
      g.add(bx(0.3, 0.05, 0.05, '#8a6a3a', 0, 0.4, 0));
      g.add(bx(0.08, 0.22, 0.06, '#4a3424', 0, 0.28, 0));
      return g;
    case 'shield':
      g.add(bx(0.7, 0.9, 0.08, '#3d4a66', 0, 0.6, 0));
      g.add(bx(0.12, 0.5, 0.1, '#c9d0d6', 0, 0.6, 0.05));
      return g;
    case 'lantern':
      g.add(cyl(0.14, 0.24, '#6a5a42', 0, 1.2, 0, 8));
      glow(g, 0, 1.2, 0, '#ffcf7a', 1.4, 4);
      g.add(bx(0.03, 1.1, 0.03, '#3a3a3a', 0, 1.8, 0));
      return g;
    case 'anvil':
      g.add(bx(0.55, 0.4, 0.9, '#2f3438', 0, 0.75, 0));
      g.add(bx(0.4, 0.5, 0.45, '#3a3a3a', 0, 0.28, 0));
      return g;
    case 'forge':
      g.add(bx(1.6, 1.2, 1.2, '#6a5a4a', 0, 0.6, 0));
      g.add(bx(0.9, 0.3, 0.9, '#ff8a3a', 0, 0.85, 0, { emissive: '#ff6a20', intensity: 2 }));
      glow(g, 0, 1.0, 0, '#ff7a2a', 1.6, 4);
      return g;
    case 'chest':
      g.add(bx(1.0, 0.6, 0.6, '#7a5a38', 0, 0.3, 0));
      g.add(bx(1.02, 0.2, 0.62, '#8a6a3a', 0, 0.62, 0));
      g.add(bx(0.12, 0.3, 0.1, '#c9a247', 0, 0.45, 0.32));
      return g;
    case 'well':
      g.add(cyl(0.85, 0.9, '#6d665a', 0, 0.45, 0, 12));
      g.add(bx(0.1, 1.6, 0.1, '#4a3424', -0.6, 1.6, 0));
      g.add(bx(0.1, 1.6, 0.1, '#4a3424', 0.6, 1.6, 0));
      g.add(bx(1.4, 0.1, 0.1, '#4a3424', 0, 2.3, 0));
      return g;
    case 'column':
      g.add(cyl(0.42, 5.5, '#8a8070', 0, 2.75, 0, 12));
      g.add(bx(1.1, 0.25, 1.1, '#6a6258', 0, 5.6, 0));
      return g;
    case 'table':
      g.add(bx(1.6, 0.1, 0.9, '#7a5a38', 0, 0.95, 0));
      for (const dx of [-0.7, 0.7]) for (const dz of [-0.35, 0.35]) g.add(bx(0.08, 0.95, 0.08, '#5a3a26', dx, 0.48, dz));
      return g;
    case 'fire':
      g.add(bx(0.8, 0.35, 0.5, '#ff8a3a', 0, 0.2, 0, { emissive: '#ff5a20', intensity: 2.4 }));
      glow(g, 0, 0.6, 0, '#ff9a4a', 2, 5);
      return g;
    case 'gull':
      g.add(bx(0.3, 0.05, 0.12, '#e8e2d2', 0, 0, 0));
      return g;
    case 'spear':
      g.add(bx(0.07, 2.4, 0.07, '#4a3424', 0, 1.2, 0));
      g.add(bx(0.16, 0.4, 0.05, '#c9d0d6', 0, 2.5, 0));
      return g;
    case 'torch':
      g.add(bx(0.07, 1.1, 0.07, '#4a3424', 0, 0.55, 0));
      g.add(flowerFlame(0, 1.16, 0));
      glow(g, 0, 1.2, 0, '#ff9a4a', 1.5, 4);
      return g;
    case 'catapult':
      g.add(bx(1.8, 0.25, 1.0, '#5a3a26', 0, 0.35, 0));
      for (const x of [-0.7, 0.7]) {
        g.add(bx(0.16, 1.3, 0.16, '#6b4a30', x, 0.8, 0));
        const wheel = cyl(0.28, 0.1, '#3a2a1c', x, 0.3, 0.55, 10);
        wheel.rotation.x = Math.PI / 2;
        g.add(wheel);
      }
      g.add(bx(0.16, 2.4, 0.16, '#6b4a30', 0, 1.5, 0));
      const arm = bx(2.6, 0.16, 0.16, '#7a5a38', 1.1, 1.85, 0);
      arm.rotation.z = -0.5;
      g.add(arm);
      g.add(cyl(0.28, 0.3, '#3a2a1c', 2.3, 2.55, 0, 8));
      return g;
    case 'stone': {
      const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), toonMaterial('#8a8a82'));
      s.position.y = 0.3;
      s.castShadow = true;
      g.add(s);
      return g;
    }
    case 'map': {
      const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.5), new THREE.MeshToonMaterial({ color: '#e8dcb8', side: THREE.DoubleSide }));
      paper.rotation.x = -Math.PI / 2;
      paper.position.y = 0.96;
      g.add(bx(0.8, 0.9, 0.7, '#5a3a26', 0, 0.45, 0));
      g.add(paper);
      g.add(bx(0.06, 0.02, 0.4, '#8a2f2a', 0, 0.97, 0));
      return g;
    }
    case 'crown': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 8, 20), toonMaterial('#d9b24a'));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 1.4;
      g.add(ring);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        g.add(bx(0.05, 0.15, 0.05, '#d9b24a', Math.cos(a) * 0.18, 1.5, Math.sin(a) * 0.18));
      }
      g.add(bx(0.4, 0.7, 0.4, '#6a4a30', 0, 0.35, 0));
      return g;
    }
    case 'scroll':
      g.add(cyl(0.07, 0.7, '#e8dcb8', 0, 1.0, 0, 10).rotateZ(Math.PI / 2));
      g.add(bx(0.55, 0.02, 0.16, '#d8cba0', 0, 1.0, 0));
      return g;
    case 'key':
      g.add(bx(0.06, 0.5, 0.04, '#c9a247', 0, 0.35, 0));
      {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 8, 14), toonMaterial('#c9a247'));
        ring.position.y = 0.62;
        g.add(ring);
      }
      return g;
    case 'rope': {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 18), toonMaterial('#b89a62'));
      coil.rotation.x = Math.PI / 2;
      coil.position.y = 0.3;
      g.add(coil);
      return g;
    }
    default:
      return null;
  }
}

export const NEW_SET_IDS: EnvironmentId[] = [
  'castle', 'castle-wall', 'village', 'market', 'harbor', 'battlefield',
  'throne-hall', 'workshop', 'forest', 'bridge', 'house', 'temple',
];

export { signTexture };
