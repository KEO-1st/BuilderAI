import * as THREE from 'three';
import type { CharacterSpec } from '../schema';
import { FaceTexture, type FaceParams } from './face';
import type { Joint, Pose } from './poses';
import { DEG } from './math';
import { fabricTexture, signTexture } from './textures';

/** Shared stepped gradient keeps every character in the same toon lighting. */
let gradientMap: THREE.DataTexture | null = null;
function toonGradient(): THREE.DataTexture {
  if (gradientMap) return gradientMap;
  const steps = new Uint8Array([42, 108, 176, 236]);
  const tex = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  gradientMap = tex;
  return tex;
}

export function toonMaterial(color: string): THREE.Material {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
}

function fabricMaterial(color: string): THREE.Material {
  return new THREE.MeshToonMaterial({ color, map: fabricTexture(color), gradientMap: toonGradient() });
}

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x100c0a, side: THREE.BackSide });
const OUTLINE = 0.013;

function addOutline(mesh: THREE.Mesh, thickness = OUTLINE) {
  const geo = mesh.geometry.clone();
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * thickness, pos.getY(i) + nor.getY(i) * thickness, pos.getZ(i) + nor.getZ(i) * thickness);
  }
  pos.needsUpdate = true;
  const hull = new THREE.Mesh(geo, outlineMat);
  hull.renderOrder = -1;
  mesh.add(hull);
}

function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amount)));
  return `#${c.getHexString()}`;
}

function capsule(r: number, len: number, material: THREE.Material, outline = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (outline) addOutline(mesh);
  return mesh;
}

function sphere(r: number, material: THREE.Material, outline = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (outline) addOutline(mesh);
  return mesh;
}

function box(w: number, h: number, d: number, material: THREE.Material, outline = false): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (outline) addOutline(mesh, 0.008);
  return mesh;
}

/** Open-front garment: a cylinder with a wedge removed at +Z so the shirt shows. */
function garment(rTop: number, rBottom: number, height: number, gap: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, height, 26, 1, true, gap / 2, Math.PI * 2 - gap);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  addOutline(mesh, 0.01);
  return mesh;
}

export interface HandRig {
  wrist: THREE.Group;
  fingers: THREE.Group;
  grip(amount: number): void;
}

export interface RiggedCharacter {
  spec: CharacterSpec;
  root: THREE.Group;
  height: number;
  joints: Record<Joint, THREE.Object3D>;
  head: THREE.Object3D;
  face: FaceTexture;
  faceTexture: THREE.Texture;
  applyPose(pose: Pose): void;
  updateFace(params: FaceParams, blink: number, talk: number, gazeX: number, gazeY: number): void;
  dispose(): void;
}

export function createCharacter(spec: CharacterSpec): RiggedCharacter {
  const pal = spec.appearance.palette;
  const costume = spec.appearance.costume ?? 'casual';
  const hat = spec.appearance.hat ?? 'none';
  const S = spec.appearance.height * (spec.appearance.bodyType === 'tall' ? 1.06 : spec.appearance.bodyType === 'small' ? 0.93 : 1);
  const sturdy = spec.appearance.bodyType === 'sturdy' ? 1.16 : 1;

  const skinMat = toonMaterial(pal.skin);
  const outfitMat = fabricMaterial(pal.outfit);
  const accentMat = toonMaterial(pal.accent);
  const darkMat = toonMaterial('#241f1c');
  const hairMat = toonMaterial(pal.hair);
  const shoeMat = toonMaterial('#1b181b');

  const root = new THREE.Group();
  root.name = `char-${spec.id}`;
  const hips = new THREE.Group();
  hips.position.y = 0.78 * S;
  root.add(hips);
  const spine = new THREE.Group();
  hips.add(spine);

  // --- torso silhouette (shirt) -----------------------------------------
  const torsoProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.1 * S, 0.0),
    new THREE.Vector2(0.118 * S * sturdy, 0.07 * S),
    new THREE.Vector2(0.104 * S, 0.17 * S),
    new THREE.Vector2(0.112 * S * sturdy, 0.27 * S),
    new THREE.Vector2(0.122 * S * sturdy, 0.34 * S),
    new THREE.Vector2(0.09 * S, 0.395 * S),
    new THREE.Vector2(0.05 * S, 0.41 * S),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 26), outfitMat);
  torso.scale.z = 0.82;
  torso.castShadow = true;
  torso.receiveShadow = true;
  addOutline(torso, 0.011);
  spine.add(torso);

  // --- costume layers ----------------------------------------------------
  const coatColor = shade(pal.outfit, -0.1);
  const shirtColor = pal.accent;

  if (costume === 'worker' || costume === 'cashier') {
    // open vest over a lighter shirt
    // the shirt is the brighter layer so the open vest reads at a glance
    const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * S, 0.116 * S, 0.3 * S, 20), toonMaterial(shade(pal.accent, 0.06)));
    shirt.position.y = 0.21 * S;
    shirt.scale.z = 0.8;
    spine.add(shirt);
    const vest = garment(0.134 * S, 0.132 * S, 0.31 * S, 1.35, fabricMaterial(coatColor));
    vest.position.y = 0.212 * S;
    vest.scale.z = 0.86;
    spine.add(vest);
    // lapels framing the opening
    for (const side of [-1, 1] as const) {
      const lapel = box(0.042 * S, 0.2 * S, 0.016 * S, toonMaterial(shade(coatColor, 0.07)), true);
      lapel.position.set(side * 0.062 * S, 0.255 * S, 0.104 * S);
      lapel.rotation.z = side * 0.24;
      spine.add(lapel);
    }
    // two visible buttons on the vest edge
    for (let i = 0; i < 2; i++) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.009 * S, 0.009 * S, 0.006 * S, 10), toonMaterial('#d8b35a'));
      btn.rotation.x = Math.PI / 2;
      btn.position.set(0.045 * S, 0.16 * S + i * 0.06 * S, 0.115 * S);
      spine.add(btn);
    }
    // vest pockets
    for (const side of [-1, 1]) {
      const pocket = box(0.055 * S, 0.05 * S, 0.01 * S, toonMaterial(shade(coatColor, 0.06)));
      pocket.position.set(side * 0.07 * S, 0.16 * S, 0.104 * S);
      spine.add(pocket);
    }
  } else if (costume === 'conductor' || costume === 'uniform') {
    const jacket = garment(0.132 * S, 0.128 * S, 0.33 * S, 0.5, fabricMaterial(coatColor));
    jacket.position.y = 0.225 * S;
    jacket.scale.z = 0.86;
    spine.add(jacket);
    // gold trim + buttons
    for (let i = 0; i < 4; i++) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.008 * S, 0.008 * S, 0.006 * S, 10), toonMaterial('#d8b35a'));
      btn.rotation.x = Math.PI / 2;
      btn.position.set(0.042 * S, 0.13 * S + i * 0.055 * S, 0.108 * S);
      spine.add(btn);
    }
  } else if (costume === 'scientist') {
    const coat = garment(0.135 * S, 0.14 * S, 0.37 * S, 1.6, fabricMaterial('#e9e6dd'));
    coat.position.y = 0.215 * S;
    coat.scale.z = 0.88;
    spine.add(coat);
    // lapels
    for (const side of [-1, 1]) {
      const lapel = box(0.05 * S, 0.13 * S, 0.012 * S, toonMaterial('#f3f0e8'), true);
      lapel.position.set(side * 0.055 * S, 0.3 * S, 0.108 * S);
      lapel.rotation.z = side * 0.22;
      spine.add(lapel);
    }
  } else if (costume === 'astronaut') {
    const suit = garment(0.14 * S, 0.145 * S, 0.34 * S, 0.02, fabricMaterial('#e7e9ea'));
    suit.position.y = 0.225 * S;
    suit.scale.z = 0.9;
    spine.add(suit);
    const chest = box(0.08 * S, 0.06 * S, 0.02 * S, toonMaterial('#3c4a58'), true);
    chest.position.set(-0.05 * S, 0.27 * S, 0.115 * S);
    spine.add(chest);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.012 * S, 8, 6), new THREE.MeshStandardMaterial({ color: '#ff6b5a', emissive: new THREE.Color('#ff6b5a'), emissiveIntensity: 2 }));
    light.position.set(-0.05 * S, 0.29 * S, 0.128 * S);
    spine.add(light);
  } else {
    // casual: hoodie / tee with a collar and chest pocket
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.088 * S, 0.1 * S, 0.05 * S, 18), toonMaterial(shade(pal.outfit, 0.1)));
    collar.position.y = 0.375 * S;
    spine.add(collar);
    const pocket = box(0.07 * S, 0.055 * S, 0.012 * S, toonMaterial(shade(pal.outfit, 0.08), ), true);
    pocket.position.set(0, 0.18 * S, 0.104 * S);
    spine.add(pocket);
  }

  // tie / scarf accent
  if (costume === 'conductor' || costume === 'uniform' || costume === 'scientist') {
    const tie = box(0.022 * S, 0.15 * S, 0.012 * S, accentMat, true);
    tie.position.set(0, 0.25 * S, 0.112 * S);
    spine.add(tie);
    const knot = box(0.032 * S, 0.026 * S, 0.014 * S, accentMat);
    knot.position.set(0, 0.325 * S, 0.114 * S);
    spine.add(knot);
  }
  if (costume === 'worker') {
    const scarf = box(0.075 * S, 0.035 * S, 0.02 * S, accentMat, true);
    scarf.position.set(0, 0.355 * S, 0.09 * S);
    spine.add(scarf);
  }

  // belt
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.116 * S * sturdy, 0.116 * S * sturdy, 0.04 * S, 22), darkMat);
  belt.position.y = 0.055 * S;
  belt.scale.z = 0.84;
  spine.add(belt);
  const buckle = box(0.03 * S, 0.026 * S, 0.012 * S, toonMaterial('#c9a55a'));
  buckle.position.set(0, 0.055 * S, 0.1 * S);
  spine.add(buckle);

  // name tag for cashiers
  if (costume === 'cashier') {
    const tagTex = signTexture(['KYLE'], { bg: '#f5f2e8', fg: '#232323', border: '#c9c3b4', size: 120 }, 240, 120);
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.055 * S, 0.028 * S), new THREE.MeshBasicMaterial({ map: tagTex, transparent: false }));
    tag.position.set(-0.062 * S, 0.255 * S, 0.112 * S);
    spine.add(tag);
  }

  // --- neck + head -------------------------------------------------------
  const neck = new THREE.Group();
  neck.position.y = 0.395 * S;
  spine.add(neck);
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.062 * S, 0.074 * S, 0.11 * S, 16), skinMat);
  neckMesh.position.y = 0.03 * S;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.y = 0.24 * S;
  neck.add(head);
  // face features sit on a scaled shell so the head reads as an egg, not a ball
  const headShell = new THREE.Group();
  headShell.scale.set(1, 1.09, 0.97);
  head.add(headShell);

  const headR = 0.262 * S;
  const headGeo =
    spec.appearance.headShape === 'boxy'
      ? new THREE.BoxGeometry(0.46 * S, 0.5 * S, 0.42 * S, 3, 3, 3)
      : new THREE.SphereGeometry(headR, 40, 30);
  if (spec.appearance.headShape === 'oval') headGeo.scale(1, 1.06, 0.96);
  if (spec.appearance.headShape === 'heart') headGeo.scale(1.04, 0.98, 0.97);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  addOutline(headMesh, 0.012);
  headShell.add(headMesh);

  // ears
  for (const side of [-1, 1]) {
    const ear = sphere(0.058 * S, skinMat, false);
    ear.position.set(side * 0.245 * S, -0.005 * S, 0);
    ear.scale.set(0.65, 1, 0.9);
    headShell.add(ear);
  }

  // face cap
  const face = new FaceTexture({
    ink: '#191210',
    skin: pal.skin,
    skinShadow: shade(pal.skin, -0.12),
    moustache: spec.appearance.hasMoustache,
    beard: spec.appearance.hasBeard,
    eyeStyle: spec.appearance.eyeStyle,
    glasses: spec.appearance.accessory === 'glasses',
    freckles: spec.appearance.headShape === 'heart',
    earrings: false,
  });
  const faceTex = new THREE.CanvasTexture(face.canvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 8;
  faceTex.generateMipmaps = false;
  const capR = (spec.appearance.headShape === 'boxy' ? 0.232 : headR * 1.006);
  const faceGeo = new THREE.SphereGeometry(capR, 40, 30, Math.PI / 2 - 0.8, 1.6, 0.8, 1.44);
  const faceMesh = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, depthWrite: false, alphaTest: 0.02 }));
  faceMesh.renderOrder = 3;
  headShell.add(faceMesh);

  // --- hair --------------------------------------------------------------
  const hairR = headR * 1.015;
  const addHair = (mesh: THREE.Mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    headShell.add(mesh);
  };
  switch (spec.appearance.hair) {
    case 'tuft': {
      const back = new THREE.Mesh(new THREE.SphereGeometry(hairR, 26, 18, 0, Math.PI * 2, 0.1, 0.85), hairMat);
      addHair(back);
      for (const [cx, cz, lean] of [
        [0.05, 0.06, -0.4],
        [-0.06, 0.02, 0.5],
        [0.0, 0.1, -0.1],
      ] as const) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.045 * S, 0.13 * S, 7), hairMat);
        tuft.position.set(cx * S, headR * 0.98, cz * S);
        tuft.rotation.z = lean;
        tuft.rotation.x = -0.35;
        addHair(tuft);
      }
      break;
    }
    case 'bun': {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(hairR, 26, 18, 0, Math.PI * 2, 0, 0.95), hairMat);
      addHair(cap);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.095 * S, 16, 12), hairMat);
      bun.position.set(0, 0.16 * S, -0.21 * S);
      addHair(bun);
      break;
    }
    case 'crop': {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(hairR, 26, 18, 0, Math.PI * 2, 0.12, 1.0), hairMat);
      addHair(cap);
      // sideburns keep the hairline readable without a plank across the brow
      for (const side of [-1, 1] as const) {
        const burn = new THREE.Mesh(new THREE.CapsuleGeometry(0.026 * S, 0.05 * S, 4, 8), hairMat);
        burn.position.set(side * 0.235 * S, 0.09 * S, 0.03 * S);
        addHair(burn);
      }
      break;
    }
    case 'spiky': {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(hairR, 26, 18, 0, Math.PI * 2, 0.25, 0.95), hairMat);
      addHair(cap);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.042 * S, 0.15 * S, 5), hairMat);
        spike.position.set(Math.cos(a) * 0.12 * S, 0.235 * S, Math.sin(a) * 0.1 * S);
        spike.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
        addHair(spike);
      }
      break;
    }
    case 'bob': {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(hairR, 26, 18, 0, Math.PI * 2, 0.1, 1.5), hairMat);
      cap.scale.set(1.03, 1.02, 1.04);
      addHair(cap);
      // hair falls beside the cheeks
      for (const side of [-1, 1] as const) {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.05 * S, 0.16 * S, 4, 10), hairMat);
        lock.position.set(side * 0.235 * S, -0.04 * S, -0.02 * S);
        lock.rotation.z = side * 0.08;
        addHair(lock);
      }
      break;
    }
    default:
      break;
  }

  // --- hat ---------------------------------------------------------------
  const hatColor = pal.accent;
  if (hat === 'cap' || spec.appearance.accessory === 'cap') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(headR * 1.02, 22, 14, 0, Math.PI * 2, 0, 1.0), fabricMaterial(hatColor));
    dome.position.y = 0.045 * S;
    addHair(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * S, 0.2 * S, 0.016 * S, 20, 1, false, -Math.PI / 2, Math.PI), fabricMaterial(hatColor));
    brim.position.set(0, 0.06 * S, 0.12 * S);
    brim.rotation.x = -0.12;
    addHair(brim);
  } else if (hat === 'conductor') {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(headR * 0.92, headR * 0.98, 0.12 * S, 22), fabricMaterial(hatColor));
    cap.position.y = 0.14 * S;
    addHair(cap);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(headR * 0.93, headR * 0.93, 0.035 * S, 22), toonMaterial('#d8b35a'));
    band.position.y = 0.09 * S;
    addHair(band);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(headR * 0.86, headR * 0.86, 0.014 * S, 22), toonMaterial('#1d1d22'));
    brim.position.y = 0.082 * S;
    brim.rotation.x = 0.02;
    addHair(brim);
    const badge = new THREE.Mesh(new THREE.SphereGeometry(0.022 * S, 10, 8), toonMaterial('#e6c766'));
    badge.position.set(0, 0.115 * S, 0.235 * S);
    addHair(badge);
  } else if (hat === 'hardhat') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(headR * 1.03, 22, 14, 0, Math.PI * 2, 0, 1.05), fabricMaterial(hatColor));
    dome.position.y = 0.05 * S;
    addHair(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(headR * 1.22, headR * 1.22, 0.016 * S, 24), fabricMaterial(hatColor));
    brim.position.y = 0.06 * S;
    addHair(brim);
  } else if (hat === 'beanie') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(headR * 1.03, 22, 14, 0, Math.PI * 2, 0, 1.15), fabricMaterial(hatColor));
    dome.position.y = 0.04 * S;
    addHair(dome);
    const fold = new THREE.Mesh(new THREE.TorusGeometry(headR * 0.95, 0.026 * S, 8, 22), fabricMaterial(hatColor));
    fold.rotation.x = Math.PI / 2;
    fold.position.y = 0.09 * S;
    addHair(fold);
  }

  // --- arms --------------------------------------------------------------
  const joints = {} as Record<Joint, THREE.Object3D>;
  joints.hips = hips;
  joints.spine = spine;
  joints.neck = neck;

  const hands: HandRig[] = [];

  const buildArm = (side: 'L' | 'R') => {
    const sx = side === 'L' ? -1 : 1;
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * 0.165 * S * sturdy, 0.335 * S, 0);
    spine.add(shoulder);
    // shoulder cap smooths the join to the torso
    const capMesh = sphere(0.062 * S, outfitMat, false);
    capMesh.position.set(0, 0, 0);
    shoulder.add(capMesh);

    const upperLen = 0.225 * S;
    const sleeveMat = costume === 'casual' ? outfitMat : outfitMat;
    const upper = capsule(0.052 * S, upperLen, sleeveMat);
    upper.position.y = -upperLen / 2;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -upperLen;
    shoulder.add(elbow);
    const foreLen = 0.215 * S;
    const foreMat = costume === 'casual' || costume === 'worker' ? skinMat : outfitMat;
    const fore = capsule(0.046 * S, foreLen, foreMat);
    fore.position.y = -foreLen / 2;
    elbow.add(fore);
    // cuff
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * S, 0.05 * S, 0.03 * S, 14), accentMat);
    cuff.position.y = -foreLen + 0.02 * S;
    elbow.add(cuff);

    const wrist = new THREE.Group();
    wrist.position.y = -foreLen;
    elbow.add(wrist);
    const palm = sphere(0.056 * S, skinMat, false);
    palm.scale.set(1, 1.05, 0.72);
    wrist.add(palm);

    const fingers = new THREE.Group();
    fingers.position.y = -0.045 * S;
    wrist.add(fingers);
    const fingerJoints: THREE.Group[] = [];
    for (let f = 0; f < 3; f++) {
      const base = new THREE.Group();
      base.position.set((f - 1) * 0.026 * S, 0, 0.012 * S);
      const finger = capsule(0.0125 * S, 0.038 * S, skinMat, false);
      finger.position.y = -0.022 * S;
      base.add(finger);
      const tip = new THREE.Group();
      tip.position.y = -0.042 * S;
      const seg = capsule(0.011 * S, 0.026 * S, skinMat, false);
      seg.position.y = -0.014 * S;
      tip.add(seg);
      base.add(tip);
      fingers.add(base);
      fingerJoints.push(base);
      fingerJoints.push(tip);
    }
    const thumb = new THREE.Group();
    thumb.position.set(sx * -0.045 * S, -0.005 * S, 0.02 * S);
    thumb.rotation.z = sx * 0.9;
    const thumbMesh = capsule(0.014 * S, 0.036 * S, skinMat, false);
    thumbMesh.position.y = -0.02 * S;
    thumb.add(thumbMesh);
    wrist.add(thumb);

    hands.push({
      wrist,
      fingers,
      grip(amount: number) {
        fingerJoints.forEach((j, i) => {
          j.rotation.x = (i % 2 === 0 ? -1 : -1.4) * amount;
        });
        thumb.rotation.z = sx * (0.9 + amount * 0.35);
      },
    });

    joints[`shoulder${side}` as Joint] = shoulder;
    joints[`elbow${side}` as Joint] = elbow;
    joints[`wrist${side}` as Joint] = wrist;
  };
  buildArm('L');
  buildArm('R');

  // --- legs --------------------------------------------------------------
  const buildLeg = (side: 'L' | 'R') => {
    const sx = side === 'L' ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sx * 0.085 * S, -0.03 * S, 0);
    hips.add(thigh);
    const thighLen = 0.335 * S;
    const pant = capsule(0.066 * S * sturdy, thighLen, outfitMat);
    pant.position.y = -thighLen / 2;
    thigh.add(pant);
    const knee = new THREE.Group();
    knee.position.y = -thighLen;
    thigh.add(knee);
    const shinLen = 0.315 * S;
    const shin = capsule(0.056 * S, shinLen, outfitMat);
    shin.position.y = -shinLen / 2;
    knee.add(shin);
    const ankle = new THREE.Group();
    ankle.position.y = -shinLen;
    knee.add(ankle);
    // shoe with a toe cap reads far better than a box
    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.052 * S, 0.12 * S, 6, 12), shoeMat);
    shoe.rotation.x = Math.PI / 2;
    shoe.position.set(0, 0.005 * S, 0.045 * S);
    shoe.scale.set(1.05, 1, 0.75);
    shoe.castShadow = true;
    addOutline(shoe, 0.008);
    ankle.add(shoe);
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.05 * S, 12, 10), shoeMat);
    toe.scale.set(1.05, 0.7, 1);
    toe.position.set(0, 0.0, 0.11 * S);
    ankle.add(toe);

    joints[`thigh${side}` as Joint] = thigh;
    joints[`knee${side}` as Joint] = knee;
    joints[`ankle${side}` as Joint] = ankle;
  };
  buildLeg('L');
  buildLeg('R');

  const applyPose = (pose: Pose) => {
    for (const key of Object.keys(joints) as Joint[]) {
      const [x, y, z] = pose.j[key];
      joints[key].rotation.set(x * DEG, y * DEG, z * DEG);
    }
    hips.position.y = 0.78 * S + pose.hip;
    root.rotation.set(pose.lean[0] * DEG, pose.lean[1] * DEG, pose.lean[2] * DEG);
    const grip = pose.grip ?? 0;
    for (const h of hands) h.grip(grip);
  };

  const updateFace = (params: FaceParams, blink: number, talk: number, gazeX: number, gazeY: number) => {
    face.draw(params, blink, talk, gazeX, gazeY);
    faceTex.needsUpdate = true;
  };

  applyPose(emptyPoseForRig());

  return {
    spec,
    root,
    height: 1.68 * S,
    joints,
    head,
    face,
    faceTexture: faceTex,
    applyPose,
    updateFace,
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      faceTex.dispose();
    },
  };
}

function emptyPoseForRig(): Pose {
  const names: Joint[] = [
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
  ];
  return {
    j: Object.fromEntries(names.map((n) => [n, [0, 0, 0] as [number, number, number]])) as Record<Joint, [number, number, number]>,
    hip: 0,
    lean: [0, 0, 0],
    stride: 0,
    grip: 0,
  };
}
