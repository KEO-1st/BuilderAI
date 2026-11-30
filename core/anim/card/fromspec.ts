import type { CharacterSpec } from '../../schema';
import { registerLook, type Look } from './parts';

/** Map a storyboard CharacterSpec onto the cut-out cast vocabulary. */
export function cardKeyFor(spec: CharacterSpec): string {
  return `ai_${spec.id}`;
}

export function registerCharacter(spec: CharacterSpec): string {
  const a = spec.appearance;
  const p = a.palette;
  const costume = a.costume;
  const outfit: Look['outfit'] =
    costume === 'casual' ? 'vest'
    : costume === 'worker' ? 'overalls'
    : costume === 'astronaut' ? 'suit'
    : costume === 'cashier' ? 'vest'
    : 'suit';
  const hairStyle: Look['hairStyle'] =
    a.hair === 'bun' ? 'bun' : a.hair === 'bob' ? 'bob' : a.hair === 'spiky' ? 'wave'
    : a.hair === 'crop' ? 'slick' : a.hair === 'none' ? 'part' : 'part';
  const hat: Look['hat'] | undefined =
    a.hat === 'cap' || a.hat === 'hardhat' || a.hat === 'beanie' ? 'cap'
    : a.accessory === 'hat' ? 'fedora'
    : a.hat === 'conductor' ? 'cap'
    : a.accessory === 'cap' ? 'cap'
    : undefined;
  const scale =
    a.height >= 1.12 ? 1.06 : a.height <= 0.88 ? 0.82 : a.bodyType === 'tall' ? 1.04 : a.bodyType === 'small' ? 0.86 : 1;
  const look: Look = {
    skin: p.skin || '#f7e4d2',
    hair: p.hair || '#3a2a22',
    hairStyle,
    hat,
    hatCol: hat ? p.outfit : undefined,
    hatBand: hat ? p.accent : undefined,
    outfit,
    main: p.outfit || '#3d4a66',
    second: p.accent || '#f4ead6',
    accent: p.accent || '#d0532f',
    pants: shade(p.outfit || '#3d4a66', -0.22),
    glasses: a.accessory === 'glasses',
    mustache: a.hasMoustache,
    bigArms: false,
    wide: a.bodyType === 'sturdy' ? 1.1 : 1,
    scale,
    headK: a.headShape === 'boxy' ? 1.06 : a.headShape === 'heart' ? 0.97 : 1,
    shoe: '#2a1d1a',
    apron: costume === 'cashier',
  };
  const shape = {
    w: a.headShape === 'boxy' ? 1.05 : a.headShape === 'oval' ? 0.92 : a.headShape === 'heart' ? 0.98 : 1,
    h: a.headShape === 'oval' ? 1.08 : a.headShape === 'boxy' ? 0.96 : 1,
    jaw: a.headShape === 'boxy' ? 0.12 : a.headShape === 'heart' ? -0.1 : 0,
    sq: a.headShape === 'boxy' ? 2.4 : a.headShape === 'heart' ? 1.9 : 2.1,
    sk: 0, lean: 0, tilt: 0,
  };
  const key = cardKeyFor(spec);
  registerLook(key, look, shape);
  return key;
}

function shade(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * (1 + k)))));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
