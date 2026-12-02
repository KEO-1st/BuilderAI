import * as THREE from 'three';
import type { EnvironmentId, TimeOfDay } from '../schema';
import { toonMaterial } from './character';
import { plasterTexture, posterTexture, screenTexture, signTexture, tileTexture, woodTexture } from './textures';
import { buildNewSet, buildSetProp } from './sets';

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
    fog: 0.018,
    wall: '#d9d4c8',
    wallAlt: '#c6bfae',
    floor: '#a4937a',
    trim: '#6b6152',
    accent: '#8c6a48',
    ambient: '#dfe8f0',
    key: '#fff3e0',
    keyIntensity: 2.6,
  },
  dusk: {
    sky: '#8a5b62',
    fog: 0.026,
    wall: '#a2837a',
    wallAlt: '#8a6d63',
    floor: '#6b5443',
    trim: '#463429',
    accent: '#d98a5b',
    ambient: '#d7a08a',
    key: '#ffc596',
    keyIntensity: 3.4,
  },
  night: {
    sky: '#0e1626',
    fog: 0.026,
    wall: '#39414d',
    wallAlt: '#2e3540',
    floor: '#2b2f38',
    trim: '#1a1f28',
    accent: '#6b8fb0',
    ambient: '#8aa3c4',
    key: '#dce9ff',
    keyIntensity: 2.8,
  },
};

const box = (
  w: number,
  h: number,
  d: number,
  color: string | THREE.Texture,
  x = 0,
  y = 0,
  z = 0,
  opts: { receive?: boolean; cast?: boolean; emissive?: string; emissiveIntensity?: number; repeat?: [number, number] } = {},
): THREE.Mesh => {
  let mat: THREE.Material;
  if (color instanceof THREE.Texture) {
    mat = new THREE.MeshToonMaterial({ map: color });
  } else if (opts.emissive) {
    mat = new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(opts.emissive),
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      roughness: 0.7,
    });
  } else {
    mat = toonMaterial(color);
  }
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = opts.cast ?? false;
  mesh.receiveShadow = opts.receive ?? true;
  return mesh;
};

function texturedPlane(
  w: number,
  h: number,
  tex: THREE.Texture,
  x = 0,
  y = 0,
  z = 0,
  opts: { basic?: boolean; rotate?: number } = {},
): THREE.Mesh {
  const mat = opts.basic
    ? new THREE.MeshBasicMaterial({ map: tex, transparent: true })
    : new THREE.MeshToonMaterial({ map: tex });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, z);
  if (opts.rotate) mesh.rotation.x = opts.rotate;
  mesh.receiveShadow = true;
  return mesh;
}

function floorMesh(group: THREE.Group, size: number, texture: THREE.Texture, repeat = 6) {
  const tex = texture.clone();
  tex.repeat.set(repeat, repeat);
  tex.needsUpdate = true;
  const mesh = texturedPlane(size, size, tex, 0, 0, 0, { rotate: -Math.PI / 2 });
  mesh.receiveShadow = true;
  group.add(mesh);
}

function wallPanels(group: THREE.Group, t: Theme, w: number, h: number, d: number) {
  const plaster = plasterTexture(t.wall, [3, 2]);
  group.add(box(w, h, 0.14, t.wall, 0, h / 2, -d / 2));
  texturedPlane(w, h, plasterTexture(t.wall, [3, 2]), 0, h / 2, -d / 2 + 0.08);
  group.add(box(0.14, h, d, t.wallAlt, -w / 2, h / 2, 0));
  group.add(box(0.14, h, d, t.wallAlt, w / 2, h / 2, 0));
  // baseboard + chair rail + crown
  group.add(box(w, 0.16, 0.1, t.trim, 0, 0.08, -d / 2 + 0.1));
  group.add(box(w, 0.045, 0.06, t.trim, 0, 0.92, -d / 2 + 0.12));
  group.add(box(w, 0.12, 0.14, t.trim, 0, h - 0.06, -d / 2 + 0.08));
  // wainscot panels
  const panelW = w / 4;
  for (let i = 0; i < 4; i++) {
    group.add(box(panelW * 0.9, 0.62, 0.02, t.wallAlt, -w / 2 + panelW * (i + 0.5), 0.5, -d / 2 + 0.13));
  }
}

function windowPanel(group: THREE.Group, w: number, h: number, x: number, y: number, z: number, glow: string) {
  group.add(box(w + 0.14, h + 0.14, 0.07, '#2c2a28', x, y, z));
  const glass = texturedPlane(w, h, new THREE.CanvasTexture(makeSky(glow)), x, y, z + 0.05);
  group.add(glass);
  group.add(box(0.04, h, 0.03, '#3c3a36', x, y, z + 0.07));
  group.add(box(w, 0.04, 0.03, '#3c3a36', x, y, z + 0.07));
  group.add(box(w + 0.24, 0.06, 0.14, '#4a463f', x, y - h / 2 - 0.06, z + 0.02));
}

function makeSky(glow: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grd = ctx.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, glow);
  grd.addColorStop(0.65, '#1d2a38');
  grd.addColorStop(1, '#0d141c');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(255,240,200,${0.15 + (i % 5) * 0.08})`;
    ctx.fillRect((i * 53) % 256, 150 + ((i * 31) % 80), 4, 3);
  }
  return c;
}

function poster(group: THREE.Group, x: number, y: number, z: number, title: string, sub: string, bg: string, fg: string, w = 0.62, h = 0.84) {
  group.add(box(w + 0.06, h + 0.06, 0.025, '#26221e', x, y, z));
  group.add(texturedPlane(w, h, posterTexture(title, sub, bg, fg), x, y, z + 0.018));
}

function shelfWithProducts(group: THREE.Group, x: number, y: number, z: number, w: number, colors: string[]) {
  group.add(box(w, 0.04, 0.32, '#5a4632', x, y, z));
  const count = Math.floor(w / 0.075);
  for (let i = 0; i < count; i++) {
    const h = 0.12 + ((i * 37) % 5) * 0.02;
    group.add(box(0.058, h, 0.2, colors[i % colors.length], x - w / 2 + 0.05 + i * 0.072, y + h / 2, z));
  }
}

function lamp(group: THREE.Group, x: number, y: number, z: number, color = '#ffe0a8') {
  group.add(box(0.02, 0.42, 0.02, '#2b2b2b', x, y + 0.22, z));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 18, 1, true), toonMaterial('#efe8d6'));
  shade.position.set(x, y + 0.4, z);
  shade.rotation.x = Math.PI;
  group.add(shade);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 12, 10),
    new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 2.4 }),
  );
  bulb.position.set(x, y + 0.33, z);
  group.add(bulb);
  const light = new THREE.PointLight(color, 3.4, 4.2, 2);
  light.position.set(x, y + 0.32, z);
  group.add(light);
}

function stars(group: THREE.Group, count = 520) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 24 + Math.random() * 26;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.cos(ph) * 0.7 + 8;
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, sizeAttenuation: true, transparent: true, opacity: 0.95 });
  group.add(new THREE.Points(geo, mat));
}

export interface EnvironmentBuild {
  group: THREE.Group;
  theme: Theme;
  setScale: number;
  stageY: number;
  stageX: number;
  stageZ: number;
  cameraMinLift?: number;
}

export function createEnvironment(id: EnvironmentId, tod: TimeOfDay, variation: number, mood: string): EnvironmentBuild {
  const cinematic = buildNewSet(id, tod, variation, mood);
  if (cinematic) return cinematic;
  const t = { ...THEMES[tod] };
  if (mood === 'dramatic') t.wall = shade(t.wall, -12);
  if (mood === 'clinical') t.wall = shade(t.wall, 8);
  if (mood === 'sunset') t.key = '#ffb27a';
  const g = new THREE.Group();
  g.name = `env-${id}`;
  const v = variation % 4;

  switch (id) {
    case 'elevator': {
      // enclosed car: metal walls, mirrored back, panel, indicator, handrail
      floorMesh(g, 12, woodTexture('#4a3b2c', [3, 3]), 4);
      wallPanels(g, { ...t, wall: '#5b636d', wallAlt: '#4a515a', trim: '#33383f' }, 4.6, 3.0, 5.2);
      // brushed metal lower wall band
      g.add(box(4.4, 1.05, 0.05, '#6c7480', 0, 0.55, -2.5));
      g.add(box(4.4, 0.06, 0.12, '#8a9099', 0, 1.1, -2.45));
      // mirror back panel
      const mirrorMat = new THREE.MeshStandardMaterial({ color: '#9aa4b0', metalness: 0.85, roughness: 0.25 });
      const mirror = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.9), mirrorMat);
      mirror.position.set(1.1, 1.65, -2.42);
      g.add(mirror);
      // handrail
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 4.0, 12), new THREE.MeshStandardMaterial({ color: '#b8bec6', metalness: 0.8, roughness: 0.3 }));
      rail.rotation.z = Math.PI / 2;
      rail.position.set(0, 1.05, -2.32);
      g.add(rail);
      // elevator doors (front-left of frame)
      g.add(box(1.9, 2.4, 0.1, '#787f88', -1.45, 1.2, -2.38));
      g.add(box(0.03, 2.4, 0.12, '#3a4048', -1.45, 1.2, -2.32));
      // floor indicator above doors
      const ind = signTexture(['▲', '7'], { bg: '#101418', fg: '#ffb45a', border: '#2a2f36', size: 96 }, 256, 160);
      g.add(texturedPlane(0.5, 0.3, ind, -1.45, 2.55, -2.31));
      // ceiling with recessed light
      g.add(box(4.6, 0.1, 5.2, '#2f343b', 0, 2.99, 0));
      g.add(texturedPlane(1.2, 0.5, new THREE.CanvasTexture(makeLightPanel()), 0, 2.93, -0.6, { rotate: Math.PI / 2 }));
      // door track + ceiling vent for depth (the button panel is a prop so it
      // can sit wherever the current shot needs it)
      g.add(box(0.4, 0.9, 0.06, '#3b4048', 1.2, 1.4, -2.38));
      g.add(box(0.06, 2.4, 0.08, '#232830', -0.5, 1.2, -2.33));
      g.add(box(0.06, 2.4, 0.08, '#232830', 2.4, 1.2, -2.33));
      break;
    }
    case 'store': {
      floorMesh(g, 14, tileTexture('#d8d3c4', '#b9b3a2', [6, 6]), 5);
      wallPanels(g, { ...t, wall: '#c9d3c2', wallAlt: '#b4bfae', trim: '#6f7a68' }, 7, 3.1, 8);
      // counter
      g.add(box(4.2, 0.9, 0.9, '#6f5a44', 0, 0.45, -1.3, { cast: true }));
      g.add(box(4.3, 0.08, 1.0, '#d8d2c2', 0, 0.94, -1.3));
      g.add(box(4.2, 0.1, 0.06, '#3f3a32', 0, 0.9, -0.86));
      // register
      g.add(box(0.55, 0.38, 0.45, '#2f343a', 0.62, 1.17, -1.3, { cast: true }));
      g.add(texturedPlane(0.32, 0.16, screenTexture('$1,000,000', '#8fe08f'), 0.62, 1.26, -1.06));
      g.add(box(0.16, 0.03, 0.12, '#d8d2c2', 0.85, 1.36, -1.2));
      // shelving with products
      for (let i = 0; i < 3; i++) {
        shelfWithProducts(g, -2.2 + i * 1.6, 1.35, -3.6, 1.4, ['#c0492f', '#3d6ea8', '#d9a63a', '#5f8a4a']);
        shelfWithProducts(g, -2.2 + i * 1.6, 1.75, -3.6, 1.4, ['#8a4a9a', '#3f8a8a', '#c06a3a', '#4a5f9a']);
      }
      // lottery ticket rack
      const rackTex = new THREE.CanvasTexture(makeTicketRack());
      g.add(box(0.8, 1.0, 0.06, '#3a3630', -2.6, 1.6, -3.7));
      g.add(texturedPlane(0.72, 0.92, rackTex, -2.6, 1.6, -3.66));
      poster(g, 2.35, 1.85, -3.7, 'EMPLOYEE', 'OF THE MONTH', '#e8e2cf', '#3d3a32', 0.66, 0.86);
      // ceiling strip lights
      for (const x of [-1.8, 0, 1.8]) {
        g.add(box(1.3, 0.05, 0.24, '#f3efe2', x, 2.94, -1.0, { emissive: '#fff6dd', emissiveIntensity: 1.4 }));
      }
      break;
    }
    case 'room': {
      floorMesh(g, 14, woodTexture('#8a6a48', [5, 5]), 5);
      wallPanels(g, t, 7, 3.3, 8);
      windowPanel(g, 2.2, 1.6, v > 1 ? -1.7 : 1.7, 1.95, -3.9, tod === 'night' ? '#2b4a6b' : '#a8c8dc');
      // desk
      g.add(box(1.7, 0.07, 0.8, '#7a5c3f', 1.25, 0.76, -2.5, { cast: true }));
      for (const sx of [-0.72, 0.72]) for (const sz of [-0.3, 0.3]) g.add(box(0.07, 0.76, 0.07, '#4e3b28', 1.25 + sx, 0.38, -2.5 + sz));
      g.add(texturedPlane(0.44, 0.3, screenTexture('FLOOR 7', '#7fc8e8'), 1.5, 1.0, -2.58));
      g.add(box(0.2, 0.05, 0.26, '#d9d0bd', 0.95, 0.81, -2.4));
      lamp(g, 1.25, 0.8, -2.5);
      // shelf + books
      shelfWithProducts(g, -2.4, 1.5, -3.82, 1.5, ['#7b3f36', '#3d5a80', '#6b705c', '#c9a227', '#5c4d7d']);
      shelfWithProducts(g, -2.4, 1.92, -3.82, 1.5, ['#5c4d7d', '#7b3f36', '#2f4a5a', '#8a6a3a']);
      poster(g, 2.45, 2.05, -3.84, 'NOTICE', 'FLOOR 7', '#dcd6c4', '#33302a');
      poster(g, 2.45, 1.05, -3.84, 'SAFETY', 'FIRST', '#4a5a6a', '#e8e4d6', 0.52, 0.7);
      // rug + ottoman
      g.add(box(2.0, 0.02, 1.3, '#5a4a3c', -0.7, 0.012, -0.9));
      g.add(box(0.95, 0.42, 0.85, '#3b3b42', 0.4, 0.21, -0.4, { cast: true }));
      g.add(box(0.9, 0.12, 0.8, '#4d4d55', 0.4, 0.46, -0.4));
      break;
    }
    case 'lab': {
      floorMesh(g, 12, tileTexture('#a9afb2', '#8d9396', [8, 8]), 6);
      wallPanels(g, { ...t, wall: tod === 'night' ? '#3f4750' : '#d2d6d3', wallAlt: tod === 'night' ? '#333a42' : '#bcc1be' }, 7, 3.2, 8);
      // workbench
      g.add(box(2.8, 0.09, 0.95, '#8f9598', 0, 1.0, -2.3, { cast: true }));
      g.add(box(2.8, 0.05, 0.95, '#6f7578', 0, 0.94, -2.3));
      for (const x of [-1.3, 1.3]) g.add(box(0.09, 1.0, 0.85, '#5f6467', x, 0.5, -2.3));
      // equipment rack
      g.add(box(1.3, 2.3, 0.75, '#454c52', 2.55, 1.15, -2.5, { cast: true }));
      for (let i = 0; i < 6; i++) {
        g.add(box(1.0, 0.17, 0.04, '#262c31', 2.55, 0.35 + i * 0.34, -2.1));
        const led = new THREE.Mesh(
          new THREE.SphereGeometry(0.03, 8, 6),
          new THREE.MeshStandardMaterial({ color: i % 2 ? '#8fd18a' : '#d1b06a', emissive: new THREE.Color(i % 2 ? '#8fd18a' : '#d1b06a'), emissiveIntensity: 1.8 }),
        );
        led.position.set(2.95, 0.35 + i * 0.34, -2.06);
        g.add(led);
      }
      // monitors on the bench
      g.add(texturedPlane(0.9, 0.56, screenTexture('PRESSURE 4.2 BAR', '#8fd18a'), -0.5, 1.34, -2.72));
      g.add(box(0.98, 0.64, 0.05, '#151a1f', -0.5, 1.34, -2.75));
      g.add(texturedPlane(0.7, 0.44, screenTexture('FLOOR 7', '#7fc8e8'), 0.6, 1.3, -2.7));
      g.add(box(0.78, 0.52, 0.05, '#151a1f', 0.6, 1.3, -2.73));
      // gauges
      for (let i = 0; i < 4; i++) {
        const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 20), toonMaterial('#d8d2c0'));
        gauge.rotation.x = Math.PI / 2;
        gauge.position.set(-1.2 + i * 0.34, 0.72, -2.78);
        g.add(gauge);
        const needle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.01), toonMaterial('#b23a2a'));
        needle.position.set(-1.2 + i * 0.34, 0.75, -2.74);
        needle.rotation.z = -0.6 + i * 0.3;
        g.add(needle);
      }
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 6.4, 12), toonMaterial('#7a8085'));
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, 3.0, -2.86);
      g.add(pipe);
      break;
    }
    case 'street': {
      floorMesh(g, 30, tileTexture('#4a4d52', '#43464b', [8, 8]), 14);
      const walk = texturedPlane(30, 6, plasterTexture('#6a6a66', [10, 2]), 0, 0.02, -2.4, { rotate: -Math.PI / 2 });
      g.add(walk);
      g.add(box(30, 0.18, 0.22, '#8a8a82', 0, 0.1, 0.2));
      for (let i = 0; i < 5; i++) {
        const w = 2.4 + ((i + v) % 2) * 0.9;
        const hgt = 5.5 + ((i * 7 + v) % 4);
        const x = -9 + i * 4.6;
        g.add(box(w, hgt, 3, i % 2 ? '#3a3f47' : '#46423b', x, hgt / 2, -5.6));
        // cornice
        g.add(box(w + 0.2, 0.2, 3.2, '#2c3037', x, hgt, -5.6));
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 2; c++) {
            const lit = (r + c + i + v) % 3 === 0;
            g.add(
              texturedPlane(
                0.44,
                0.54,
                lit ? new THREE.CanvasTexture(makeSky('#e8c37a')) : new THREE.CanvasTexture(makeSky('#16202c')),
                x - w * 0.22 + c * 0.95,
                1.7 + r * 1.15,
                -4.08,
              ),
            );
          }
        }
        if (i === 2) {
          g.add(texturedPlane(1.6, 0.5, signTexture(['FLOOR 7'], { bg: '#20252b', fg: '#e8e2cf', size: 84 }, 512, 160), x, 3.3, -4.04));
        }
      }
      // streetlight + bin
      g.add(box(0.11, 3.6, 0.11, '#22252a', 2.0, 1.8, -1.7, { cast: true }));
      g.add(box(1.0, 0.09, 0.14, '#22252a', 1.6, 3.56, -1.7));
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 12, 10),
        new THREE.MeshStandardMaterial({ color: '#ffe6b0', emissive: new THREE.Color('#ffe6b0'), emissiveIntensity: 2.6 }),
      );
      head.position.set(1.18, 3.5, -1.7);
      g.add(head);
      const light = new THREE.PointLight('#ffd9a0', 6, 6, 2);
      light.position.set(1.18, 3.4, -1.7);
      g.add(light);
      g.add(box(0.52, 0.92, 0.52, '#2f4a3a', -2.3, 0.46, -1.4, { cast: true }));
      for (let i = 0; i < 4; i++) g.add(box(0.12, 0.72, 0.12, '#8a8a86', -3.7 + i * 1.3, 0.36, 0.7));
      break;
    }
    case 'train': {
      floorMesh(g, 14, woodTexture('#6b4f3a', [4, 4]), 4);
      // carriage walls
      g.add(box(6.4, 2.7, 0.16, '#8a6a4e', 0, 1.35, -2.8));
      g.add(box(0.16, 2.7, 5.6, '#7c5d44', -3.2, 1.35, 0));
      g.add(box(0.16, 2.7, 5.6, '#7c5d44', 3.2, 1.35, 0));
      g.add(box(6.4, 0.18, 5.6, '#5c4534', 0, 2.68, 0));
      for (let i = 0; i < 3; i++) {
        const z = -1.9 + i * 1.9;
        windowPanel(g, 1.15, 0.9, -3.12, 1.6, z, tod === 'night' ? '#1a2b3f' : '#9dc3d6');
        windowPanel(g, 1.15, 0.9, 3.12, 1.6, z, tod === 'night' ? '#1a2b3f' : '#9dc3d6');
        // benches with upholstery
        for (const side of [-1, 1] as const) {
          g.add(box(0.72, 0.13, 1.55, '#7d3f3a', side * 2.6, 0.55, z, { cast: true }));
          g.add(box(0.18, 0.55, 1.45, '#7d3f3a', side * 2.95, 0.82, z));
          g.add(box(0.72, 0.36, 1.5, '#4a2a28', side * 2.6, 0.36, z));
        }
        g.add(box(0.55, 0.07, 0.26, '#e8dfc6', 0, 2.55, z, { emissive: '#ffe9c0', emissiveIntensity: 1.1 }));
      }
      // luggage rack + door
      g.add(box(3.0, 0.06, 0.5, '#5a4632', 0, 2.2, -2.3));
      g.add(box(0.2, 0.6, 0.4, '#3f3128', -1.2, 2.5, -2.3));
      g.add(box(1.1, 2.3, 0.08, '#4a3a2c', 2.55, 1.2, -2.7));
      break;
    }
    case 'stage': {
      floorMesh(g, 16, woodTexture('#4a3528', [6, 6]), 6);
      g.add(texturedPlane(10, 6, new THREE.CanvasTexture(makeCurtain()), 0, 3, -3.4));
      g.add(box(7, 0.22, 4.2, '#5a4638', 0, 0.11, -1, { cast: true }));
      for (const x of [-2.6, 2.6]) g.add(box(0.14, 3.2, 0.14, '#1b1b1b', x, 1.6, -2.2));
      g.add(box(5.3, 0.12, 0.14, '#1b1b1b', 0, 3.2, -2.2));
      for (const x of [-1.6, 0, 1.6]) {
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.3, 14), toonMaterial('#2a2a2a'));
        can.position.set(x, 3.0, -2.2);
        can.rotation.x = 0.5;
        g.add(can);
        const light = new THREE.SpotLight('#fff2d8', 8, 9, 0.5, 0.5, 1.4);
        light.position.set(x, 3.0, -2.2);
        light.target.position.set(x * 0.4, 0, 0.4);
        g.add(light);
        g.add(light.target);
      }
      break;
    }
    case 'space': {
      stars(g, 760);
      floorMesh(g, 14, tileTexture('#2c3542', '#253040', [6, 6]), 6);
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(3.4, 40, 28),
        new THREE.MeshStandardMaterial({ color: '#2f5d7c', emissive: new THREE.Color('#16344a'), emissiveIntensity: 0.8, roughness: 0.9 }),
      );
      planet.position.set(-4.6, 3.8, -11);
      g.add(planet);
      const atmo = new THREE.Mesh(new THREE.SphereGeometry(3.55, 32, 24), new THREE.MeshBasicMaterial({ color: '#7fb6d8', transparent: true, opacity: 0.18, side: THREE.BackSide }));
      atmo.position.copy(planet.position);
      g.add(atmo);
      // station interior
      g.add(box(6.8, 0.2, 5.8, '#2a3340', 0, 0, -0.5));
      for (let i = 0; i < 3; i++) g.add(box(0.18, 2.2, 0.18, '#3b4653', -2.9 + i * 2.9, 1.1, -2.7));
      g.add(box(6.9, 0.16, 0.22, '#4a5763', 0, 2.2, -2.7));
      // console bank
      g.add(box(2.0, 0.9, 0.65, '#37414d', -0.3, 0.62, -1.6, { cast: true }));
      g.add(texturedPlane(1.5, 0.5, screenTexture('COURSE OK', '#79b36a'), -0.3, 1.04, -1.94));
      for (let i = 0; i < 6; i++) {
        const led = new THREE.Mesh(
          new THREE.SphereGeometry(0.035, 8, 6),
          new THREE.MeshStandardMaterial({ color: i % 2 ? '#c0554d' : '#79b36a', emissive: new THREE.Color(i % 2 ? '#c0554d' : '#79b36a'), emissiveIntensity: 1.6 }),
        );
        led.position.set(-1.1 + i * 0.22, 0.8, -1.27);
        g.add(led);
      }
      // porthole
      const port = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 10, 28), toonMaterial('#5a6572'));
      port.position.set(2.5, 1.7, -2.6);
      g.add(port);
      g.add(texturedPlane(1.18, 1.18, new THREE.CanvasTexture(makeSky('#16324a')), 2.5, 1.7, -2.64));
      break;
    }
    case 'desert': {
      const sand = plasterTexture('#c08a52', [8, 8]);
      floorMesh(g, 44, sand, 10);
      for (let i = 0; i < 7; i++) {
        const r = 0.9 + ((i * 3 + v) % 5) * 0.5;
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), toonMaterial(i % 2 ? '#8e5230' : '#7a4526'));
        rock.position.set(-9 + i * 3.2, r * 0.45 - 0.2, -6 - ((i + v) % 3) * 1.8);
        rock.rotation.set(0.4 * i, 0.9 * i, 0.2 * i);
        rock.castShadow = true;
        rock.receiveShadow = true;
        g.add(rock);
      }
      g.add(box(11, 5.5, 4, '#6d3f26', -7, 2.75, -14));
      g.add(box(8, 3.6, 4, '#7d4a2c', 6, 1.8, -15));
      g.add(box(18, 0.12, 0.16, '#8d9196', 1.2, 0.3, -1.2));
      g.add(box(18, 0.12, 0.16, '#8d9196', -0.3, 0.3, -1.2));
      for (let i = 0; i < 16; i++) g.add(box(0.22, 0.1, 1.5, '#5c3d28', -8 + i * 1.1, 0.2, -1.2));
      g.add(box(3.4, 1.0, 1.8, '#8a3b2e', 0.5, 0.75, -1.2, { cast: true }));
      g.add(box(3.3, 1.2, 1.7, '#a2402f', 0.5, 1.85, -1.2, { cast: true }));
      break;
    }
    case 'kitchen':
    default: {
      floorMesh(g, 12, tileTexture('#d8d2c2', '#a8a294', [8, 8]), 6);
      wallPanels(g, t, 6.4, 3.1, 7);
      g.add(box(3.4, 0.9, 0.75, '#8a7a62', -1.2, 0.45, -2.55, { cast: true }));
      g.add(box(3.5, 0.08, 0.85, '#e8e2d2', -1.2, 0.94, -2.53));
      g.add(box(0.6, 0.06, 0.42, '#b8b2a2', -1.8, 0.99, -2.45));
      g.add(box(0.95, 1.95, 0.75, '#c9c3b4', 2.45, 0.97, -2.55, { cast: true }));
      for (let i = 0; i < 3; i++) g.add(box(0.1, 1.95, 0.06, '#9a9484', 2.1 + i * 0.25, 0.97, -2.17));
      // upper cabinets + tiles
      g.add(box(3.0, 0.9, 0.55, '#7a6a52', -1.3, 2.3, -2.7, { cast: true }));
      g.add(box(3.0, 0.04, 0.56, '#5f5340', -1.3, 2.74, -2.7));
      for (let i = 0; i < 4; i++) g.add(texturedPlane(0.5, 0.6, new THREE.CanvasTexture(makeSky('#3d4a52')), -2.3 + i * 0.7, 1.6, -3.42));
      lamp(g, 0.5, 1.95, -1.6);
      g.add(box(1.5, 0.07, 0.85, '#8a6a48', 0.6, 0.78, -1.3, { cast: true }));
      for (const sx of [-0.6, 0.6]) for (const sz of [-0.3, 0.3]) g.add(box(0.07, 0.78, 0.07, '#584434', 0.6 + sx, 0.39, -1.3 + sz));
      break;
    }
  }

  return {
    group: g,
    theme: t,
    setScale: id === 'space' || id === 'desert' || id === 'street' ? 1.15 : 1,
    stageY: 0,
    stageX: 0,
    stageZ: 0,
  };
}

/* ------------------------------- props ------------------------------- */

export function createProp(kind: string): THREE.Group {
  const cinematic = buildSetProp(kind);
  if (cinematic) return cinematic;
  const g = new THREE.Group();
  switch (kind) {
    case 'elevator-panel': {
      g.add(box(0.36, 0.54, 0.07, '#2f343b', 0, 1.35, 0, { cast: true }));
      const panel = new THREE.CanvasTexture(makeElevatorPanel());
      // unlit texture: illuminated buttons should not be blown out by the key light
      g.add(texturedPlane(0.3, 0.46, panel, 0, 1.35, 0.045, { basic: true }));
      const glow = new THREE.PointLight('#ffb45a', 0.7, 1.4, 2);
      glow.position.set(0, 1.3, 0.3);
      g.add(glow);
      break;
    }
    case 'floor-indicator':
      g.add(box(0.44, 0.28, 0.05, '#14181e', 0, 2.2, 0, { cast: true }));
      g.add(texturedPlane(0.4, 0.24, signTexture(['▲ 7'], { bg: '#101418', fg: '#ffb45a', border: '#2a2f36', size: 84 }, 256, 160), 0, 2.2, 0.03, { basic: true }));
      break;
    case 'gauge': {
      g.add(box(0.3, 0.3, 0.08, '#2f3438', 0, 1.1, 0, { cast: true }));
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 20), toonMaterial('#ded8c6'));
      dial.rotation.x = Math.PI / 2;
      dial.position.set(0, 1.1, 0.05);
      g.add(dial);
      const needle = box(0.01, 0.08, 0.008, '#b23a2a');
      needle.position.set(0, 1.12, 0.07);
      needle.rotation.z = 0.5;
      g.add(needle);
      break;
    }
    case 'register': {
      g.add(box(0.5, 0.34, 0.42, '#2f343a', 0, 1.2, 0, { cast: true }));
      g.add(texturedPlane(0.3, 0.15, screenTexture('$1,000,000', '#8fe08f'), 0, 1.3, 0.22));
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) g.add(box(0.06, 0.02, 0.05, '#c9c3b4', -0.1 + i * 0.1, 1.05, 0.1 + j * 0.08));
      break;
    }
    case 'ticket':
      g.add(box(0.22, 0.3, 0.01, '#f0e6c8', 0, 1.2, 0.02, { cast: true }));
      g.add(texturedPlane(0.2, 0.28, posterTexture('BIG CASH', 'SCRATCH', '#f0e6c8', '#a02a2a'), 0, 1.2, 0.04));
      break;
    case 'shelf':
      shelfWithProducts(g, 0, 1.2, 0, 0.9, ['#c0492f', '#3d6ea8', '#d9a63a']);
      break;
    case 'wheel': {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 28), new THREE.MeshStandardMaterial({ color: '#3a3a3f', metalness: 0.6, roughness: 0.4 }));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(0, 0.45, 0);
      g.add(wheel);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 10, 30), new THREE.MeshStandardMaterial({ color: '#9a3a2a', metalness: 0.5, roughness: 0.5 }));
      rim.rotation.y = Math.PI / 2;
      rim.position.set(0, 0.45, 0);
      g.add(rim);
      for (let i = 0; i < 6; i++) {
        const spoke = box(0.05, 0.34, 0.04, '#55504a');
        spoke.position.set(0, 0.45, 0);
        spoke.rotation.x = (i / 6) * Math.PI * 2;
        g.add(spoke);
      }
      break;
    }
    case 'clipboard':
      g.add(box(0.26, 0.34, 0.015, '#6a5a44', 0, 1.15, 0.03, { cast: true }));
      g.add(box(0.22, 0.28, 0.006, '#f0ece0', 0, 1.15, 0.04));
      g.add(box(0.08, 0.02, 0.02, '#8a8a8a', 0, 1.3, 0.05));
      break;
    case 'lamp':
      lamp(g, 0, 0.8, 0);
      break;
    case 'monitor':
      g.add(box(0.8, 0.5, 0.05, '#151a1f', 0, 1.3, 0, { cast: true }));
      g.add(texturedPlane(0.72, 0.42, screenTexture('FLOOR 7', '#7fc8e8'), 0, 1.3, 0.03));
      break;
    case 'console':
      g.add(box(1.1, 0.85, 0.55, '#37414d', 0, 0.55, 0, { cast: true }));
      g.add(texturedPlane(0.9, 0.36, screenTexture('COURSE OK', '#79b36a'), 0, 0.9, 0.3));
      break;
    case 'helmet': {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), new THREE.MeshStandardMaterial({ color: '#dfe4e8', metalness: 0.2, roughness: 0.3 }));
      dome.position.set(0, 1.4, 0);
      g.add(dome);
      const visor = new THREE.Mesh(new THREE.SphereGeometry(0.155, 20, 16, -0.7, 1.4, 0.7, 0.9), new THREE.MeshStandardMaterial({ color: '#f2b23a', metalness: 0.6, roughness: 0.2 }));
      visor.position.copy(dome.position);
      g.add(visor);
      break;
    }
    case 'cup':
      g.add(box(0.07, 0.09, 0.07, '#e8e2d4', 0, 1.0, 0, { cast: true }));
      break;
    case 'bin':
      g.add(box(0.4, 0.7, 0.4, '#2f4a3a', 0, 0.36, 0, { cast: true }));
      break;
    case 'streetlight':
      g.add(box(0.12, 3.4, 0.12, '#26292e', 0, 1.7, 0));
      g.add(box(0.85, 0.08, 0.14, '#26292e', 0.36, 3.4, 0));
      g.add(box(0.16, 0.1, 0.16, '#ffe6b0', 0.74, 3.34, 0, { emissive: '#ffe6b0', emissiveIntensity: 2 }));
      break;
    case 'rock': {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), toonMaterial('#7a4a2a'));
      rock.position.y = 0.28;
      rock.rotation.set(0.6, 1.1, 0.3);
      g.add(rock);
      break;
    }
    case 'mic':
      g.add(box(0.03, 1.3, 0.03, '#2a2a2a', 0, 0.65, 0));
      g.add(box(0.06, 0.16, 0.06, '#1d1d1d', 0, 1.36, 0));
      break;
    case 'spotlight':
      g.add(box(0.1, 2.8, 0.1, '#222', 0, 1.4, 0));
      g.add(box(0.3, 0.24, 0.3, '#333', 0, 2.8, 0));
      break;
    case 'bench':
      g.add(box(1.6, 0.1, 0.5, '#7d3f3a', 0, 0.46, 0, { cast: true }));
      g.add(box(0.1, 0.46, 0.45, '#5c2d2a', -0.6, 0.23, 0));
      g.add(box(0.1, 0.46, 0.45, '#5c2d2a', 0.6, 0.23, 0));
      break;
    case 'desk':
      g.add(box(1.3, 0.07, 0.65, '#7a5c3f', 0, 0.76, 0, { cast: true }));
      g.add(box(0.07, 0.76, 0.6, '#4e3b28', -0.55, 0.38, 0));
      g.add(box(0.07, 0.76, 0.6, '#4e3b28', 0.55, 0.38, 0));
      g.add(texturedPlane(0.34, 0.24, screenTexture('FLOOR 7', '#7fc8e8'), 0.2, 0.95, -0.1));
      break;
    case 'workbench':
      g.add(box(1.5, 0.08, 0.75, '#8f9598', 0, 0.98, 0, { cast: true }));
      g.add(box(0.08, 0.98, 0.7, '#5f6467', -0.65, 0.49, 0));
      g.add(box(0.08, 0.98, 0.7, '#5f6467', 0.65, 0.49, 0));
      break;
    case 'rail-segment':
      g.add(box(2.4, 0.08, 0.1, '#8d9196', 0, 0.1, 0));
      g.add(box(2.4, 0.08, 0.1, '#8d9196', 0, 0.1, 0.6));
      for (let i = 0; i < 5; i++) g.add(box(0.18, 0.08, 0.9, '#5c3d28', -1 + i * 0.5, 0.04, 0.3));
      break;
    case 'counter':
      g.add(box(1.6, 0.88, 0.65, '#8a7a62', 0, 0.44, 0, { cast: true }));
      g.add(box(1.7, 0.07, 0.75, '#e8e2d2', 0, 0.92, 0));
      break;
    default:
      g.add(box(0.4, 0.4, 0.4, '#6b6b6b', 0, 0.2, 0));
      break;
  }
  return g;
}

/* ---------------------------- canvas helpers ---------------------------- */

function makeElevatorPanel(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b9bec4';
  ctx.fillRect(0, 0, 256, 384);
  ctx.strokeStyle = '#7c8288';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 378);
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < 3; col++) {
      const x = 44 + col * 84;
      const y = 44 + r * 54;
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#e6e2d8';
      ctx.fill();
      ctx.strokeStyle = '#6d7378';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#3d4247';
      ctx.font = '700 20px "Segoe UI", Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(8 - r), x, y + 1);
    }
  }
  // emergency button
  ctx.beginPath();
  ctx.arc(128, 356, 20, 0, Math.PI * 2);
  ctx.fillStyle = '#b23a2a';
  ctx.fill();
  return c;
}

function makeLightPanel(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grd = ctx.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#fff8e6');
  grd.addColorStop(1, '#e8dfc8');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(12, 10, 232, 108);
  return c;
}

function makeTicketRack(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2c2924';
  ctx.fillRect(0, 0, 384, 512);
  const colors = ['#c0392b', '#2980b9', '#f39c12', '#27ae60', '#8e44ad'];
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 3; col++) {
      const x = 22 + col * 118;
      const y = 22 + r * 122;
      ctx.fillStyle = '#f2e8c8';
      ctx.fillRect(x, y, 104, 104);
      ctx.fillStyle = colors[(r * 3 + col) % colors.length];
      ctx.fillRect(x, y, 104, 34);
      ctx.fillStyle = '#2c2924';
      ctx.font = '700 15px "Segoe UI", Arial';
      ctx.textAlign = 'center';
      ctx.fillText('BIG CASH', x + 52, y + 58);
      ctx.fillText('$1,000,000', x + 52, y + 78);
    }
  }
  return c;
}

function makeCurtain(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3a2321';
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(90,50,48,0.85)' : 'rgba(48,28,28,0.85)';
    ctx.fillRect(i * 32, 0, 26, 256);
  }
  return c;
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
