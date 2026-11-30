import * as THREE from 'three';
import type { EnvironmentId, TimeOfDay } from '../schema';
import { toonMaterial } from './character';

interface Theme {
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

const THEMES: Record<TimeOfDay, Theme> = {
  day: {
    sky: '#b9d0dd',
    fog: 0.02,
    wall: '#d8d2c6',
    wallAlt: '#c2bbac',
    floor: '#a8987c',
    trim: '#6f6552',
    accent: '#8f6b4a',
    ambient: '#dbe6ef',
    key: '#fff2da',
    keyIntensity: 2.4,
  },
  dusk: {
    sky: '#8a5b62',
    fog: 0.028,
    wall: '#a2837a',
    wallAlt: '#8a6d63',
    floor: '#6b5443',
    trim: '#463429',
    accent: '#d98a5b',
    ambient: '#d7a08a',
    key: '#ffc596',
    keyIntensity: 3.2,
  },
  night: {
    sky: '#0e1626',
    fog: 0.03,
    wall: '#3a4250',
    wallAlt: '#2e3540',
    floor: '#2b2f38',
    trim: '#1a1f28',
    accent: '#6b8fb0',
    ambient: '#7d9ac2',
    key: '#dce9ff',
    keyIntensity: 2.4,
  },
};

const box = (
  w: number,
  h: number,
  d: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  opts: { receive?: boolean; cast?: boolean; emissive?: string; emissiveIntensity?: number } = {},
): THREE.Mesh => {
  const mat = opts.emissive
    ? new THREE.MeshStandardMaterial({
        color,
        emissive: new THREE.Color(opts.emissive),
        emissiveIntensity: opts.emissiveIntensity ?? 1,
        roughness: 0.7,
        metalness: 0,
      })
    : toonMaterial(color);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = opts.cast ?? false;
  mesh.receiveShadow = opts.receive ?? true;
  return mesh;
};

const plane = (
  w: number,
  h: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  emissive?: string,
): THREE.Mesh => {
  const mat = emissive
    ? new THREE.MeshStandardMaterial({
        color,
        emissive: new THREE.Color(emissive),
        emissiveIntensity: 0.9,
        roughness: 0.6,
      })
    : toonMaterial(color);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  return mesh;
};

function floor(group: THREE.Group, size: number, color: string, opts: { tiles?: number; tileColor?: string } = {}) {
  const base = plane(size, size, color, 0, 0, 0);
  base.rotation.x = -Math.PI / 2;
  group.add(base);
  if (opts.tiles) {
    const step = size / opts.tiles;
    for (let i = 0; i < opts.tiles; i++) {
      for (let j = 0; j < opts.tiles; j++) {
        if ((i + j) % 2 !== 0) continue;
        const t = plane(step * 0.98, step * 0.98, opts.tileColor || color, -size / 2 + step * (i + 0.5), 0.004, -size / 2 + step * (j + 0.5));
        t.rotation.x = -Math.PI / 2;
        group.add(t);
      }
    }
  }
}

function roomShell(group: THREE.Group, t: Theme, w = 7, h = 3.4, d = 8) {
  group.add(box(w, h, 0.16, t.wall, 0, h / 2, -d / 2));
  group.add(box(0.16, h, d, t.wallAlt, -w / 2, h / 2, 0));
  group.add(box(0.16, h, d, t.wallAlt, w / 2, h / 2, 0));
  group.add(box(w, 0.12, d, t.trim, 0, h - 0.06, 0));
  // wainscot
  group.add(box(w - 0.2, 0.9, 0.06, t.wallAlt, 0, 0.5, -d / 2 + 0.1));
  group.add(box(w - 0.2, 0.05, 0.1, t.trim, 0, 0.96, -d / 2 + 0.12));
}

function windowPanel(group: THREE.Group, w: number, h: number, x: number, y: number, z: number, glow: string) {
  const frame = box(w + 0.1, h + 0.1, 0.06, '#2b2a2a', x, y, z);
  group.add(frame);
  const glass = plane(w, h, '#0d1420', x, y, z + 0.04, glow);
  group.add(glass);
  group.add(box(0.035, h, 0.02, '#3a3a3a', x, y, z + 0.06));
  group.add(box(w, 0.035, 0.02, '#3a3a3a', x, y, z + 0.06));
}

function poster(group: THREE.Group, x: number, y: number, z: number, color: string, w = 0.7, h = 0.9) {
  group.add(box(w + 0.05, h + 0.05, 0.02, '#1d1d1d', x, y, z));
  const p = plane(w, h, color, x, y, z + 0.015);
  group.add(p);
  for (let i = 0; i < 3; i++) {
    group.add(plane(w * 0.6, 0.03, '#e8e4da', x, y + h * 0.22 - i * 0.07, z + 0.022));
  }
}

function shelf(group: THREE.Group, x: number, y: number, z: number, w: number, books: string[]) {
  group.add(box(w, 0.05, 0.32, '#4a3b2c', x, y, z));
  let bx = x - w / 2 + 0.06;
  for (let i = 0; i < 9; i++) {
    const b = box(0.05, 0.18 + (i % 3) * 0.03, 0.2, books[i % books.length], bx, y + 0.12, z);
    group.add(b);
    bx += 0.072;
  }
}

function desk(group: THREE.Group, x: number, z: number, color: string) {
  group.add(box(1.5, 0.06, 0.7, color, x, 0.74, z, { cast: true }));
  for (const sx of [-0.66, 0.66]) {
    for (const sz of [-0.26, 0.26]) {
      group.add(box(0.06, 0.74, 0.06, '#3a2f26', x + sx, 0.37, z + sz));
    }
  }
  group.add(box(0.44, 0.3, 0.03, '#20242b', x + 0.2, 0.94, z - 0.05, { emissive: '#5b86b0', emissiveIntensity: 0.55 }));
  group.add(box(0.12, 0.05, 0.16, '#d9d0bd', x - 0.45, 0.79, z + 0.1));
}

function lamp(group: THREE.Group, x: number, y: number, z: number, color = '#ffe0a8') {
  group.add(box(0.28, 0.03, 0.28, '#2b2b2b', x, y + 0.5, z));
  group.add(box(0.02, 0.5, 0.02, '#2b2b2b', x, y + 0.25, z));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.2, 16, 1, true), toonMaterial('#e8e2d0'));
  shade.position.set(x, y + 0.44, z);
  shade.rotation.x = Math.PI;
  group.add(shade);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 12, 10),
    new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 2.2 }),
  );
  bulb.position.set(x, y + 0.36, z);
  group.add(bulb);
}

function stars(group: THREE.Group, count = 500) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 26 + Math.random() * 30;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.cos(ph) * 0.7 + 6;
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, sizeAttenuation: true, transparent: true, opacity: 0.9 });
  group.add(new THREE.Points(geo, mat));
}

export interface EnvironmentBuild {
  group: THREE.Group;
  theme: Theme;
  /** recommended camera distance multiplier for the set */
  setScale: number;
}

export function createEnvironment(
  id: EnvironmentId,
  tod: TimeOfDay,
  variation: number,
  mood: string,
): EnvironmentBuild {
  const t = { ...THEMES[tod] };
  if (mood === 'dramatic') t.wall = shade(t.wall, -14);
  if (mood === 'moonlit') t.floor = shade(t.floor, -10);
  if (mood === 'clinical') t.wall = shade(t.wall, 10);

  const g = new THREE.Group();
  g.name = `env-${id}`;
  const v = variation % 4;

  switch (id) {
    case 'room': {
      roomShell(g, t, 7, 3.3, 8);
      floor(g, 12, t.floor, { tiles: 10, tileColor: shade(t.floor, 8) });
      windowPanel(g, 2.2, 1.6, v > 1 ? -1.6 : 1.6, 1.9, -3.9, tod === 'night' ? '#2b4a6b' : '#8fb4c9');
      desk(g, v > 2 ? -1.4 : 1.2, -2.4, shade(t.floor, 12));
      lamp(g, v > 2 ? -1.4 : 1.2, 0.78, -2.4);
      shelf(g, -2.4, 1.5, -3.86, 1.4, ['#7b3f36', '#3d5a80', '#6b705c', '#c9a227', '#5c4d7d']);
      poster(g, 2.3, 2.0, -3.86, v % 2 ? '#3d4b5c' : '#6b4f3a');
      poster(g, 2.3, 0.95, -3.86, '#514a3d');
      g.add(box(1.8, 0.02, 1.2, '#4a4038', -0.6, 0.012, -0.9));
      g.add(box(0.9, 0.42, 0.85, '#3b3b42', 0.4, 0.21, -0.4, { cast: true }));
      g.add(box(0.85, 0.12, 0.8, '#4d4d55', 0.4, 0.46, -0.4, { cast: true }));
      break;
    }
    case 'street': {
      floor(g, 26, '#3a3d42');
      const sidewalk = plane(26, 5, '#5a5a58', 0, 0.02, -2.6);
      sidewalk.rotation.x = -Math.PI / 2;
      g.add(sidewalk);
      g.add(box(26, 0.16, 0.2, '#7a7a76', 0, 0.1, -0.1));
      // buildings
      for (let i = 0; i < 4; i++) {
        const w = 2.4 + ((i + v) % 2) * 0.8;
        const hgt = 5 + ((i * 7 + v) % 4);
        const x = -7.5 + i * 4.4;
        g.add(box(w, hgt, 3, i % 2 ? '#3a3f47' : '#44403a', x, hgt / 2, -5.2));
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 2; c++) {
            const lit = (r + c + i + v) % 3 === 0;
            g.add(
              plane(0.42, 0.5, lit ? '#f2d18a' : '#1b2430', x - w * 0.2 + c * 0.85, 1.6 + r * 1.1, -3.68, lit ? '#f2d18a' : undefined),
            );
          }
        }
      }
      // streetlight
      g.add(box(0.1, 3.4, 0.1, '#22252a', 1.9, 1.7, -1.6, { cast: true }));
      g.add(box(0.9, 0.08, 0.12, '#22252a', 1.55, 3.36, -1.6));
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 12, 10),
        new THREE.MeshStandardMaterial({ color: '#ffe6b0', emissive: new THREE.Color('#ffe6b0'), emissiveIntensity: 2.4 }),
      );
      head.position.set(1.2, 3.3, -1.6);
      g.add(head);
      // bins + bollards
      g.add(box(0.5, 0.9, 0.5, '#2f4a3a', -2.2, 0.45, -1.4, { cast: true }));
      for (let i = 0; i < 4; i++) g.add(box(0.12, 0.7, 0.12, '#8a8a86', -3.6 + i * 1.3, 0.35, 0.6));
      break;
    }
    case 'space': {
      stars(g, 700);
      floor(g, 14, '#1b2330');
      // planet
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(3.2, 40, 28),
        new THREE.MeshStandardMaterial({ color: '#2f5d7c', emissive: new THREE.Color('#16344a'), emissiveIntensity: 0.7, roughness: 0.9 }),
      );
      planet.position.set(-4.4, 3.6, -10);
      g.add(planet);
      const atmo = new THREE.Mesh(
        new THREE.SphereGeometry(3.32, 32, 24),
        new THREE.MeshBasicMaterial({ color: '#7fb6d8', transparent: true, opacity: 0.16, side: THREE.BackSide }),
      );
      atmo.position.copy(planet.position);
      g.add(atmo);
      // station interior
      g.add(box(6.5, 0.18, 5.5, '#2a3340', 0, 0, -0.5, { receive: true }));
      g.add(box(6.5, 0.06, 0.1, '#7d8b99', 0, 0.02, 2.2));
      for (let i = 0; i < 3; i++) {
        g.add(box(0.16, 2.2, 0.16, '#3b4653', -2.8 + i * 2.8, 1.1, -2.6));
      }
      g.add(box(6.6, 0.14, 0.2, '#4a5763', 0, 2.2, -2.6));
      // console
      g.add(box(1.8, 0.85, 0.6, '#37414d', -0.2, 0.6, -1.5, { cast: true }));
      g.add(box(1.7, 0.5, 0.05, '#0d1620', -0.2, 1.0, -1.75, { emissive: '#3f7fb0', emissiveIntensity: 0.6 }));
      for (let i = 0; i < 6; i++) {
        g.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(0.035, 8, 6),
            new THREE.MeshStandardMaterial({
              color: i % 2 ? '#c0554d' : '#79b36a',
              emissive: new THREE.Color(i % 2 ? '#c0554d' : '#79b36a'),
              emissiveIntensity: 1.6,
            }),
          ).translateX(-1.0 + i * 0.18).translateY(0.78).translateZ(-1.18),
        );
      }
      // window ring
      g.add(box(0.2, 1.6, 0.2, '#4a5763', 2.9, 1.3, 1.2));
      g.add(box(0.2, 1.6, 0.2, '#4a5763', -2.9, 1.3, 1.2));
      break;
    }
    case 'train': {
      // carriage interior
      floor(g, 14, '#6b4f3a');
      for (let i = 0; i < 12; i++) {
        g.add(plane(14, 0.02, '#7a5b42', 0, 0.005, -6 + i * 1));
      }
      g.add(box(6.2, 2.6, 0.14, '#8a6a4e', 0, 1.3, -2.7));
      g.add(box(0.14, 2.6, 5.4, '#7c5d44', -3.1, 1.3, 0));
      g.add(box(0.14, 2.6, 5.4, '#7c5d44', 3.1, 1.3, 0));
      g.add(box(6.2, 0.18, 5.4, '#5c4534', 0, 2.62, 0));
      for (let i = 0; i < 3; i++) {
        const z = -1.8 + i * 1.8;
        windowPanel(g, 1.1, 0.85, -3.02, 1.55, z, tod === 'night' ? '#1a2b3f' : '#9dc3d6');
        windowPanel(g, 1.1, 0.85, 3.02, 1.55, z, tod === 'night' ? '#1a2b3f' : '#9dc3d6');
        // benches
        g.add(box(0.7, 0.12, 1.5, '#7d3f3a', 2.55, 0.52, z, { cast: true }));
        g.add(box(0.7, 0.12, 1.5, '#7d3f3a', -2.55, 0.52, z, { cast: true }));
        g.add(box(0.16, 0.5, 1.4, '#7d3f3a', 2.9, 0.78, z));
        g.add(box(0.16, 0.5, 1.4, '#7d3f3a', -2.9, 0.78, z));
      }
      // ceiling lamps
      for (let i = 0; i < 3; i++) {
        const z = -1.6 + i * 1.6;
        g.add(box(0.5, 0.06, 0.24, '#d9d2c0', 0, 2.5, z, { emissive: '#ffe9c0', emissiveIntensity: 0.8 }));
      }
      g.add(box(1.2, 1.2, 0.06, '#3d2c22', 3.06, 1.4, 1.6));
      break;
    }
    case 'stage': {
      floor(g, 16, '#241d1a');
      const backdrop = plane(10, 6, '#3a2321', 0, 3, -3.4);
      g.add(backdrop);
      for (let i = 0; i < 9; i++) {
        const fold = plane(1.1, 6, i % 2 ? '#43282a' : '#2f1d1d', -4.4 + i * 1.1, 3, -3.32);
        fold.rotation.y = (i % 2 ? 1 : -1) * 0.06;
        g.add(fold);
      }
      g.add(box(7, 0.22, 4.2, '#4a3a30', 0, 0.11, -1, { cast: true }));
      // spotlight rig
      g.add(box(0.14, 3.2, 0.14, '#1b1b1b', -2.6, 1.6, -2.2));
      g.add(box(0.14, 3.2, 0.14, '#1b1b1b', 2.6, 1.6, -2.2));
      g.add(box(5.3, 0.12, 0.14, '#1b1b1b', 0, 3.2, -2.2));
      for (const x of [-1.6, 0, 1.6]) {
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.3, 14), toonMaterial('#2a2a2a'));
        can.position.set(x, 3.0, -2.2);
        can.rotation.x = 0.5;
        g.add(can);
      }
      g.add(box(0.4, 0.9, 0.4, '#2b2b2b', -1.8, 0.45, -0.6, { cast: true }));
      break;
    }
    case 'lab': {
      roomShell(g, { ...t, wall: tod === 'night' ? '#394048' : '#cfd4d2' }, 7, 3.2, 8);
      floor(g, 12, '#9aa0a2', { tiles: 14, tileColor: '#888e90' });
      // workbench
      g.add(box(2.6, 0.08, 0.9, '#8a8f92', 0, 1.0, -2.4, { cast: true }));
      g.add(box(2.6, 0.06, 0.08, '#6d7275', 0, 0.92, -2.0));
      for (const x of [-1.2, 1.2]) g.add(box(0.08, 1.0, 0.8, '#5f6467', x, 0.5, -2.4));
      // equipment racks
      g.add(box(1.2, 2.2, 0.7, '#454c52', 2.5, 1.1, -2.6, { cast: true }));
      for (let i = 0; i < 5; i++) {
        g.add(box(0.9, 0.16, 0.04, '#262c31', 2.5, 0.4 + i * 0.36, -2.24));
        g.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(0.028, 8, 6),
            new THREE.MeshStandardMaterial({
              color: i % 2 ? '#8fd18a' : '#d1b06a',
              emissive: new THREE.Color(i % 2 ? '#8fd18a' : '#d1b06a'),
              emissiveIntensity: 1.8,
            }),
          ).translateX(2.86).translateY(0.4 + i * 0.36).translateZ(-2.2),
        );
      }
      // monitor + gauges
      g.add(box(0.8, 0.5, 0.05, '#151a1f', -0.9, 1.3, -2.9, { emissive: '#4d8fb0', emissiveIntensity: 0.7 }));
      g.add(box(0.8, 0.5, 0.05, '#151a1f', 0.0, 1.3, -2.9, { emissive: '#4d8fb0', emissiveIntensity: 0.4 }));
      for (let i = 0; i < 4; i++) {
        const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 18), toonMaterial('#d8d2c0'));
        gauge.position.set(-1.0 + i * 0.35, 0.75, -2.86);
        gauge.rotation.x = Math.PI / 2;
        g.add(gauge);
      }
      // pipe run
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 6.4, 12), toonMaterial('#7a8085'));
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, 3.05, -2.9);
      g.add(pipe);
      break;
    }
    case 'desert': {
      const ground = plane(40, 40, '#c08a52', 0, 0, 0);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      g.add(ground);
      // rocks / canyon
      for (let i = 0; i < 7; i++) {
        const r = 0.9 + ((i * 3 + v) % 5) * 0.5;
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), toonMaterial(i % 2 ? '#8e5230' : '#7a4526'));
        rock.position.set(-9 + i * 3.1, r * 0.45 - 0.2, -6 - ((i + v) % 3) * 1.8);
        rock.rotation.set(0.4 * i, 0.9 * i, 0.2 * i);
        rock.castShadow = true;
        rock.receiveShadow = true;
        g.add(rock);
      }
      // distant mesa
      g.add(box(10, 5, 4, '#6d3f26', -7, 2.5, -14));
      g.add(box(8, 3.6, 4, '#7d4a2c', 6, 1.8, -15));
      // rails for train shots
      g.add(box(18, 0.12, 0.16, '#8d9196', 1.2, 0.3, -1.2));
      g.add(box(18, 0.12, 0.16, '#8d9196', -0.3, 0.3, -1.2));
      for (let i = 0; i < 16; i++) {
        g.add(box(0.22, 0.1, 1.5, '#5c3d28', -8 + i * 1.1, 0.2, -1.2));
      }
      g.add(box(3.4, 1.0, 1.8, '#8a3b2e', 0.5, 0.75, -1.2, { cast: true }));
      g.add(box(3.3, 1.2, 1.7, '#a2402f', 0.5, 1.85, -1.2, { cast: true }));
      break;
    }
    case 'kitchen':
    default: {
      roomShell(g, t, 6.4, 3.1, 7);
      floor(g, 12, '#cfc9bb', { tiles: 12, tileColor: '#9a958a' });
      g.add(box(3.2, 0.9, 0.7, '#8a7a62', -1.2, 0.45, -2.6, { cast: true }));
      g.add(box(3.3, 0.08, 0.8, '#d8d2c2', -1.2, 0.92, -2.58));
      g.add(box(0.6, 0.06, 0.4, '#b8b2a2', -1.8, 0.95, -2.5));
      g.add(box(0.9, 1.9, 0.7, '#b9b3a4', 2.4, 0.95, -2.6, { cast: true }));
      for (let i = 0; i < 3; i++) g.add(box(0.1, 1.9, 0.06, '#8d8778', 2.05 + i * 0.25, 0.95, -2.24));
      for (let i = 0; i < 4; i++) {
        g.add(box(0.34, 0.34, 0.02, i % 2 ? '#6b4f3a' : '#4a5d6b', -2.4 + i * 0.4, 1.4, -3.44));
      }
      g.add(box(0.1, 2.9, 0.1, '#5f5545', 2.9, 1.45, -3.4));
      lamp(g, 0.4, 1.9, -1.6);
      g.add(box(1.4, 0.06, 0.8, '#7a5c3f', 0.6, 0.78, -1.3, { cast: true }));
      for (const sx of [-0.6, 0.6]) {
        for (const sz of [-0.3, 0.3]) g.add(box(0.06, 0.78, 0.06, '#4a3a2a', 0.6 + sx, 0.39, -1.3 + sz));
      }
      break;
    }
  }

  return { group: g, theme: t, setScale: id === 'space' || id === 'desert' ? 1.25 : 1 };
}

export function createProp(kind: string): THREE.Group {
  const g = new THREE.Group();
  switch (kind) {
    case 'desk':
      g.add(box(1.2, 0.06, 0.6, '#8a6a48', 0, 0.72, 0));
      g.add(box(0.08, 0.72, 0.5, '#6b5238', -0.5, 0.36, 0));
      g.add(box(0.08, 0.72, 0.5, '#6b5238', 0.5, 0.36, 0));
      g.add(box(0.3, 0.22, 0.02, '#1c2229', 0.1, 0.88, -0.1, { emissive: '#4f7fa0', emissiveIntensity: 0.7 }));
      break;
    case 'streetlight':
      g.add(box(0.12, 3.4, 0.12, '#26292e', 0, 1.7, 0));
      g.add(box(0.8, 0.08, 0.14, '#26292e', 0.34, 3.36, 0));
      g.add(box(0.16, 0.1, 0.16, '#ffe6b0', 0.7, 3.3, 0, { emissive: '#ffe6b0', emissiveIntensity: 2 }));
      break;
    case 'console':
      g.add(box(1.0, 0.8, 0.5, '#3a4450', 0, 0.4, 0));
      g.add(box(0.94, 0.45, 0.04, '#101820', 0, 0.82, -0.1, { emissive: '#4b8fb5', emissiveIntensity: 0.8 }));
      break;
    case 'bench':
      g.add(box(1.6, 0.1, 0.5, '#7d3f3a', 0, 0.46, 0, { cast: true }));
      g.add(box(0.1, 0.46, 0.45, '#5c2d2a', -0.6, 0.23, 0));
      g.add(box(0.1, 0.46, 0.45, '#5c2d2a', 0.6, 0.23, 0));
      break;
    case 'spotlight':
      g.add(box(0.1, 2.8, 0.1, '#222', 0, 1.4, 0));
      g.add(box(0.3, 0.24, 0.3, '#333', 0, 2.8, 0));
      break;
    case 'workbench':
      g.add(box(1.4, 0.07, 0.7, '#8a8f92', 0, 0.95, 0));
      g.add(box(0.08, 0.95, 0.65, '#5f6467', -0.6, 0.47, 0));
      g.add(box(0.08, 0.95, 0.65, '#5f6467', 0.6, 0.47, 0));
      break;
    case 'rock':
      {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), toonMaterial('#7a4a2a'));
        rock.position.y = 0.28;
        rock.rotation.set(0.6, 1.1, 0.3);
        g.add(rock);
      }
      break;
    case 'counter':
      g.add(box(1.5, 0.85, 0.6, '#8a7a62', 0, 0.42, 0, { cast: true }));
      g.add(box(1.6, 0.07, 0.7, '#d8d2c2', 0, 0.88, 0));
      break;
    default:
      g.add(box(0.4, 0.4, 0.4, '#6b6b6b', 0, 0.2, 0));
      break;
  }
  return g;
}

function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amount / 100)));
  return `#${c.getHexString()}`;
}

export function themeFor(tod: TimeOfDay) {
  return THEMES[tod];
}
