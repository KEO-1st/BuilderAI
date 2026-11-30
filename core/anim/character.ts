import * as THREE from 'three';
import type { CharacterSpec } from '../schema';
import { FaceTexture, type FaceParams } from './face';
import type { Joint, Pose } from './poses';
import { DEG } from './math';

/** Shared stepped gradient keeps every character in the same toon lighting. */
let gradientMap: THREE.DataTexture | null = null;
function toonGradient(): THREE.DataTexture {
  if (gradientMap) return gradientMap;
  const steps = new Uint8Array([48, 112, 178, 235]);
  const tex = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  gradientMap = tex;
  return tex;
}

export function toonMaterial(color: string, opts: { gradient?: boolean } = {}): THREE.Material {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: opts.gradient === false ? null : toonGradient(),
  });
}

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x0d0a09, side: THREE.BackSide });
const OUTLINE = 0.012;

function addOutline(mesh: THREE.Mesh) {
  let geo = mesh.geometry.clone();
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + nor.getX(i) * OUTLINE,
      pos.getY(i) + nor.getY(i) * OUTLINE,
      pos.getZ(i) + nor.getZ(i) * OUTLINE,
    );
  }
  pos.needsUpdate = true;
  const hull = new THREE.Mesh(geo, outlineMat);
  hull.castShadow = false;
  hull.receiveShadow = false;
  hull.renderOrder = -1;
  mesh.add(hull);
}

function capsule(r: number, len: number, color: string, outline = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 16), toonMaterial(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (outline) addOutline(mesh);
  return mesh;
}

function sphere(r: number, color: string, outline = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), toonMaterial(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (outline) addOutline(mesh);
  return mesh;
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
  const h = spec.appearance.height;
  const tall = spec.appearance.bodyType === 'tall' ? 1.06 : spec.appearance.bodyType === 'small' ? 0.92 : 1;
  const sturdy = spec.appearance.bodyType === 'sturdy' ? 1.18 : 1;
  const S = h * tall;

  const root = new THREE.Group();
  root.name = `char-${spec.id}`;

  const hips = new THREE.Group();
  hips.position.y = 0.78 * S;
  root.add(hips);

  const spine = new THREE.Group();
  spine.position.y = 0.0;
  hips.add(spine);

  // torso + hip block
  const torso = capsule(0.108 * S * sturdy, 0.235 * S, pal.outfit);
  torso.position.y = 0.16 * S;
  torso.scale.set(1.24, 1, 0.86);
  spine.add(torso);
  // neck
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.062 * S, 0.072 * S, 0.1 * S, 14), toonMaterial(pal.skin));
  neckMesh.position.y = 0.335 * S;
  spine.add(neckMesh);

  const pelvis = capsule(0.098 * S, 0.03 * S, pal.outfit);
  pelvis.position.y = 0.012 * S;
  pelvis.scale.set(1.08, 1, 0.82);
  spine.add(pelvis);

  // collar accent
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085 * S, 0.095 * S, 0.035 * S, 16), toonMaterial(pal.accent));
  collar.position.y = 0.30 * S;
  spine.add(collar);

  // outfit details: belt, pocket, placket — avoids a featureless body blob
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.126 * S * sturdy, 0.126 * S * sturdy, 0.045 * S, 18), toonMaterial(pal.accent));
  belt.position.y = 0.075 * S;
  belt.scale.z = 0.84;
  spine.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05 * S, 0.04 * S, 0.02 * S), toonMaterial('#d9d2c0'));
  buckle.position.set(0, 0.075 * S, 0.108 * S);
  spine.add(buckle);
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.075 * S, 0.06 * S, 0.012 * S), toonMaterial(pal.accent));
  pocket.position.set(-0.055 * S, 0.185 * S, 0.112 * S);
  spine.add(pocket);
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.018 * S, 0.19 * S, 0.01 * S), toonMaterial(pal.accent));
  placket.position.set(0, 0.19 * S, 0.116 * S);
  spine.add(placket);

  const neck = new THREE.Group();
  neck.position.y = 0.315 * S;
  spine.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.24 * S;
  neck.add(head);

  // ears give the silhouette a clearer read at small sizes
  for (const side of [-1, 1]) {
    const ear = sphere(0.055 * S, pal.skin, false);
    ear.position.set(side * 0.245 * S, -0.01 * S, 0);
    ear.scale.set(0.7, 1, 0.9);
    head.add(ear);
  }

  const headGeo =
    spec.appearance.headShape === 'boxy'
      ? new THREE.BoxGeometry(0.44 * S, 0.46 * S, 0.4 * S, 4, 4, 4)
      : new THREE.SphereGeometry(0.255 * S, 40, 28);
  if (spec.appearance.headShape === 'oval') headGeo.scale(1, 1.12, 0.95);
  if (spec.appearance.headShape === 'heart') headGeo.scale(1.05, 0.98, 0.96);
  const headMesh = new THREE.Mesh(
    spec.appearance.headShape === 'boxy' ? headGeo : headGeo,
    toonMaterial(pal.skin),
  );
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  addOutline(headMesh);
  head.add(headMesh);

  // face cap: a spherical front patch so features follow the head curvature
  const face = new FaceTexture({
    ink: '#17110e',
    skin: pal.skin,
    moustache: spec.appearance.hasMoustache,
    beard: spec.appearance.hasBeard,
    eyeStyle: spec.appearance.eyeStyle,
  });
  const faceTex = new THREE.CanvasTexture(face.canvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 4;
  faceTex.generateMipmaps = false;
  const capR = spec.appearance.headShape === 'boxy' ? 0.252 * S : 0.259 * S;
  const faceGeo = new THREE.SphereGeometry(capR, 32, 24, Math.PI / 2 - 0.78, 1.56, 0.92, 1.3);
  const faceMesh = new THREE.Mesh(
    faceGeo,
    new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, depthWrite: false, alphaTest: 0.02 }),
  );
  faceMesh.renderOrder = 2;
  head.add(faceMesh);

  // hair
  const hairR = 0.262 * S;
  const hairMat = toonMaterial(pal.hair);
  const addHair = (mesh: THREE.Mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    head.add(mesh);
  };
  switch (spec.appearance.hair) {
    case 'tuft': {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.055 * S, 0.16 * S, 8), hairMat);
      tuft.position.set(0.02 * S, 0.255 * S, 0.04 * S);
      tuft.rotation.z = -0.35;
      addHair(tuft);
      const tuft2 = new THREE.Mesh(new THREE.ConeGeometry(0.03 * S, 0.09 * S, 6), hairMat);
      tuft2.position.set(-0.04 * S, 0.25 * S, 0.02 * S);
      tuft2.rotation.z = 0.4;
      addHair(tuft2);
      break;
    }
    case 'bun': {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.11 * S, 16, 12), hairMat);
      bun.position.set(0, 0.2 * S, -0.16 * S);
      addHair(bun);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(hairR, 24, 16, 0, Math.PI * 2, 0, 0.86), hairMat);
      addHair(cap);
      break;
    }
    case 'crop': {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(hairR, 24, 16, 0, Math.PI * 2, 0, 0.94), hairMat);
      cap.scale.set(1.02, 1.03, 1.02);
      addHair(cap);
      break;
    }
    case 'spiky': {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.038 * S, 0.15 * S, 5), hairMat);
        spike.position.set(Math.cos(a) * 0.12 * S, 0.23 * S, Math.sin(a) * 0.12 * S);
        spike.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4);
        addHair(spike);
      }
      break;
    }
    case 'bob': {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(hairR, 24, 16, 0, Math.PI * 2, 0, 1.02), hairMat);
      cap.scale.set(1.03, 1.01, 1.03);
      addHair(cap);
      const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.3 * S, 0.05 * S, 0.08 * S), hairMat);
      fringe.position.set(0, 0.13 * S, 0.215 * S);
      addHair(fringe);
      break;
    }
    default:
      break;
  }

  // accessory
  switch (spec.appearance.accessory) {
    case 'glasses': {
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.4, roughness: 0.3 });
      for (const side of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058 * S, 0.011 * S, 8, 20), glassMat);
        ring.position.set(side * 0.085 * S, 0.005 * S, 0.245 * S);
        head.add(ring);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07 * S, 0.012 * S, 0.012 * S), glassMat);
      bridge.position.set(0, 0.01 * S, 0.25 * S);
      head.add(bridge);
      break;
    }
    case 'cap': {
      const capMat = toonMaterial(pal.accent);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.255 * S, 20, 12, 0, Math.PI * 2, 0, 1.0), capMat);
      dome.position.y = 0.05 * S;
      addHair(dome);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * S, 0.2 * S, 0.02 * S, 20, 1, false, 0, Math.PI), capMat);
      brim.position.set(0, 0.06 * S, 0.1 * S);
      brim.rotation.z = Math.PI / 2;
      brim.rotation.y = -Math.PI / 2;
      addHair(brim);
      break;
    }
    case 'headphones': {
      const hpMat = new THREE.MeshStandardMaterial({ color: 0x24242a, roughness: 0.5 });
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.24 * S, 0.018 * S, 8, 24, Math.PI), hpMat);
      band.position.y = 0.06 * S;
      band.rotation.z = 0;
      head.add(band);
      for (const side of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * S, 0.07 * S, 0.045 * S, 16), hpMat);
        cup.position.set(side * 0.255 * S, 0.0, 0);
        cup.rotation.z = Math.PI / 2;
        head.add(cup);
      }
      break;
    }
    case 'hat': {
      const hatMat = toonMaterial('#232019');
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * S, 0.34 * S, 0.016 * S, 24), hatMat);
      brim.position.y = 0.2 * S;
      addHair(brim);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * S, 0.18 * S, 0.16 * S, 20), hatMat);
      crown.position.y = 0.28 * S;
      addHair(crown);
      break;
    }
    case 'badge': {
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.05 * S, 0.03 * S, 0.008 * S), toonMaterial('#e8e2d0'));
      badge.position.set(-0.06 * S, 0.22 * S, 0.1 * S);
      spine.add(badge);
      break;
    }
    default:
      break;
  }

  // arms
  const joints = {} as Record<Joint, THREE.Object3D>;
  joints.hips = hips;
  joints.spine = spine;
  joints.neck = neck;

  const buildArm = (side: 'L' | 'R') => {
    const sx = side === 'L' ? -1 : 1;
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * 0.185 * S * sturdy, 0.275 * S, 0);
    spine.add(shoulder);
    const upperLen = 0.245 * S;
    const upper = capsule(0.055 * S, upperLen, pal.outfit);
    upper.position.y = -upperLen / 2;
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -upperLen;
    shoulder.add(elbow);
    const foreLen = 0.225 * S;
    const fore = capsule(0.048 * S, foreLen, pal.skin);
    fore.position.y = -foreLen / 2;
    elbow.add(fore);
    const wrist = new THREE.Group();
    wrist.position.y = -foreLen;
    elbow.add(wrist);
    const hand = sphere(0.07 * S, pal.skin);
    hand.scale.set(1, 1.05, 0.8);
    hand.position.y = -0.012 * S;
    wrist.add(hand);
    joints[`shoulder${side}` as Joint] = shoulder;
    joints[`elbow${side}` as Joint] = elbow;
    joints[`wrist${side}` as Joint] = wrist;
    return shoulder;
  };
  buildArm('L');
  buildArm('R');

  const buildLeg = (side: 'L' | 'R') => {
    const sx = side === 'L' ? -1 : 1;
    const thigh = new THREE.Group();
    thigh.position.set(sx * 0.088 * S, -0.03 * S, 0);
    hips.add(thigh);
    const thighLen = 0.33 * S;
    const upper = capsule(0.068 * S * sturdy, thighLen, pal.outfit);
    upper.position.y = -thighLen / 2;
    thigh.add(upper);
    const knee = new THREE.Group();
    knee.position.y = -thighLen;
    thigh.add(knee);
    const shinLen = 0.31 * S;
    const shin = capsule(0.058 * S, shinLen, pal.skin);
    shin.position.y = -shinLen / 2;
    knee.add(shin);
    const ankle = new THREE.Group();
    ankle.position.y = -shinLen;
    knee.add(ankle);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.115 * S, 0.065 * S, 0.2 * S), toonMaterial('#1c1a1f'));
    foot.position.set(0, 0.01 * S, 0.045 * S);
    foot.castShadow = true;
    ankle.add(foot);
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
  };

  const updateFace = (params: FaceParams, blink: number, talk: number, gazeX: number, gazeY: number) => {
    face.draw(params, blink, talk, gazeX, gazeY);
    faceTex.needsUpdate = true;
  };

  applyPose({
    j: Object.fromEntries(Object.keys(joints).map((k) => [k, [0, 0, 0]])) as Record<Joint, [number, number, number]>,
    hip: 0,
    lean: [0, 0, 0],
    stride: 0,
  });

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
