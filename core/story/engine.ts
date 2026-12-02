import type {
  ActionCue,
  ActionId,
  CameraCue,
  CharacterSpec,
  Concept,
  EnvironmentId,
  ExpressionCue,
  ExpressionId,
  Scene,
  SfxCue,
  Storyboard,
  TimeOfDay,
} from '../schema';
import { ConceptSchema, validateStoryboard } from '../schema';
import { analyzeLine, shotForIntent, type Topic } from './semantics';

/* ------------------------------------------------------------------ */
/* Deterministic creativity: seeded RNG so a given idea always yields  */
/* the same five concepts (regenerate explicitly changes the seed).    */
/* ------------------------------------------------------------------ */

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(rng: () => number, arr: readonly T[]): T => arr[Math.floor(rng() * arr.length) % arr.length];

/** Turn a raw user idea into a concise on-screen/narration subject. */
export function normalizeIdea(raw: string): string {
  let s = raw.trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '');
  s = s.replace(/^(a|an|the)\s+/i, '');
  if (s.length > 64) {
    const cut = s.slice(0, 64);
    const space = cut.lastIndexOf(' ');
    s = (space > 30 ? cut.slice(0, space) : cut).replace(/[,;:]$/, '');
  }
  return s;
}

const A_TITLE = ['The Rule Nobody Reads', 'Instructions Not Included', 'The Quiet Catch'] as const;
const B_TITLE = ['When It All Goes Sideways', 'The Day It Broke', 'Worse Than Expected'] as const;
const C_TITLE = ['Two People, One Answer', 'The Rival Approach', 'A Very Public Argument'] as const;
const D_TITLE = ['One More Try', 'The Record Attempt', 'Just One More Time'] as const;
const E_TITLE = ['A Smaller View', 'From Up Here', 'The Long Way Around'] as const;

interface AngleTemplate {
  id: string;
  tone: Concept['tone'];
  titles: readonly string[];
  logline: (s: string) => string;
  hook: (s: string) => string;
  twist: (s: string) => string;
  visualStyle: string;
  /** narration lines. s = subject, p = protagonist, n = the story's key object */
  beats: Array<(s: string, p: string, n: string) => string>;
  envs: EnvironmentId[];
  times: TimeOfDay[];
}

const ANGLES: AngleTemplate[] = [
  {
    id: 'hidden-rule',
    tone: 'deadpan',
    titles: A_TITLE,
    logline: (s) => `One hidden rule explains ${s}. Almost nobody knows it.`,
    hook: (s) => `One rule explains ${s}. Nobody tells you.`,
    twist: (s) => `The rule was never about safety. It was about money.`,
    visualStyle: 'Deadpan documentary framing, muted office interiors, one warm practical light.',
    beats: [
      (s) => `This is ${s}. It looks ordinary, which is the whole trick.`,
      (_s, p) => `${p} has walked past it a thousand times without asking why.`,
      (s) => `Then one night, ${s} does something it should never do.`,
      (_s, p, n) => `${p} checks the ${n} first. Nothing. Then checks again.`,
      (s) => `The sound keeps going, patient, like ${s} is waiting for an answer.`,
      () => `Everyone who works here has a name for it, and nobody explains.`,
      () => `One person tried to fix it. The fix cost more than the problem.`,
      (s, p) => `${p} finally reads the one page about ${s} that nobody reads.`,
      (s) => `It turns out ${s} was never broken. It was keeping something else alive.`,
      (s) => `Now it makes sense. And ${s} is still doing it, every single night.`,
    ],
    envs: ['room', 'room', 'lab', 'street', 'lab', 'kitchen', 'lab', 'street', 'lab', 'room'],
    times: ['day', 'day', 'dusk', 'dusk', 'night', 'night', 'night', 'day', 'day', 'dusk'],
  },
  {
    id: 'sideways',
    tone: 'absurd',
    titles: B_TITLE,
    logline: () => `A tiny flaw turns it into a full disaster nobody can stop.`,
    hook: () => `It fails for the dumbest possible reason.`,
    twist: (s) => `Fixing ${s} makes everything spectacularly worse.`,
    visualStyle: 'Bright saturated absurdism, wide lenses, exaggerated physics and big reactions.',
    beats: [
      (s) => `At 9:14, ${s} breaks. Not dramatically. Slightly.`,
      (s, p) => `${p} sees it, decides it can wait, and carries on.`,
      (s) => `By noon, ${s} is making a sound like a door learning to sing.`,
      (s, p) => `${p} tries the obvious fix. It holds for eleven glorious seconds.`,
      (s) => `Then ${s} does the one thing it has never done before, in front of everyone.`,
      (s) => `Someone films ${s}. By dinner the whole street has opinions.`,
      (s) => `Three other places report the exact same noise within the hour.`,
      (_s, p) => `${p} runs. It is hard to outrun a decision like that.`,
      () => `The news crew calls twice. The second call is not friendly.`,
      (s) => `They fix ${s} by Tuesday. The bill is still arriving.`,
    ],
    envs: ['street', 'kitchen', 'street', 'lab', 'street', 'lab', 'stage', 'street', 'room', 'street'],
    times: ['day', 'day', 'day', 'dusk', 'dusk', 'night', 'night', 'night', 'dusk', 'day'],
  },
  {
    id: 'rivals',
    tone: 'tense',
    titles: C_TITLE,
    logline: (s) => `Two people with opposite ideas about ${s} have to share one room.`,
    hook: () => `Two experts. One problem. No way to agree.`,
    twist: () => `The person everyone dismissed had the only answer.`,
    visualStyle: 'Symmetrical two-shot compositions, strong key lights, theatrical staging.',
    beats: [
      (s) => `Everything about ${s} comes down to two people who agree on nothing.`,
      (_s, p) => `${p} has done it the old way for thirty years.`,
      () => `The new hire has a diagram, a theory and no patience.`,
      (_s, p) => `${p} listens for four seconds, then rolls up both sleeves.`,
      (_s, _p, n) => `They work all night. The ${n} ends up in pieces on the floor.`,
      () => `By midnight there are two piles of parts that look identical.`,
      () => `The old method and the new diagram agree on exactly one thing.`,
      (_s, p) => `${p} admits the diagram is not stupid. Just unfinished.`,
      (s) => `Together they build ${s} the way nobody had described it.`,
      () => `It works. Neither of them will ever say the other was right.`,
    ],
    envs: ['stage', 'lab', 'stage', 'lab', 'room', 'street', 'lab', 'stage', 'lab', 'stage'],
    times: ['dusk', 'dusk', 'night', 'night', 'night', 'day', 'dusk', 'night', 'night', 'dusk'],
  },
  {
    id: 'obsession',
    tone: 'warm',
    titles: D_TITLE,
    logline: (s) => `One person refuses to give up on ${s}, and the attempts get ridiculous.`,
    hook: () => `It has failed four hundred times. Tonight it fails again.`,
    twist: () => `The 401st attempt was never supposed to work.`,
    visualStyle: 'Montage energy, repeated angles with escalating detail, warm lamp light and rain.',
    beats: [
      (s) => `Attempt one hundred on ${s}. It lasts less than a second.`,
      (_s, p) => `${p} writes the number down and starts again.`,
      (s) => `Attempt two hundred. ${s} almost, almost, almost works.`,
      (_s, p) => `The neighbours stop asking what ${p} is doing in there.`,
      (s) => `Attempt three hundred. ${s} holds for one whole minute.`,
      (_s, p) => `The notebook runs out of pages, so ${p} starts another.`,
      () => `The neighbours bring food and stay to watch.`,
      (_s, p) => `${p} cries a little, checks the clock, and goes again.`,
      (s) => `Attempt four hundred and one. ${s} holds. Nobody moves.`,
      (_s, p) => `Nobody saw it. ${p} does it again anyway, just to be sure.`,
    ],
    envs: ['lab', 'room', 'lab', 'street', 'lab', 'room', 'lab', 'stage', 'room', 'stage'],
    times: ['night', 'night', 'night', 'dusk', 'night', 'night', 'day', 'dusk', 'dusk', 'night'],
  },
  {
    id: 'cosmic',
    tone: 'wonder',
    titles: E_TITLE,
    logline: (s) => `Pulling back from ${s} reveals an enormous system quietly keeping it alive.`,
    hook: () => `Every second, it depends on something you would never guess.`,
    twist: () => `The smallest part does the heaviest work.`,
    visualStyle: 'Epic scale contrast, wide space vistas, slow reveals, deep blue atmosphere.',
    beats: [
      (s) => `Look closely and ${s} is one small thing in a very large room.`,
      (s) => `Pull back, and ${s} is holding up more than you would believe.`,
      (_s, p) => `${p} has spent a career checking the parts nobody photographs.`,
      () => `Underneath it sits a system built to fail safely.`,
      () => `Two hundred people watch it. None of them ever see it.`,
      () => `The part that fails last is the one nobody replaces.`,
      () => `Every twenty seconds it makes a decision nobody notices.`,
      (_s, p, n) => `${p} watches the ${n} and says the number out loud.`,
      (s) => `That number is why ${s} keeps going, quietly, for decades.`,
      (s) => `Up close it is ordinary. From out here, ${s} is a small miracle.`,
    ],
    envs: ['space', 'space', 'lab', 'space', 'lab', 'space', 'lab', 'space', 'space', 'lab'],
    times: ['night', 'night', 'night', 'night', 'night', 'night', 'night', 'night', 'night', 'night'],
  },
];

const PROTAGONISTS = [
  { name: 'Milo', skin: '#f2c9a0', outfit: '#4f74a8', accent: '#f0b45c', hair: '#3a2a20', hairStyle: 'tuft' },
  { name: 'Nora', skin: '#8d5524', outfit: '#7f8f6a', accent: '#e8cba8', hair: '#1c1410', hairStyle: 'bun' },
  { name: 'Ives', skin: '#e8b48b', outfit: '#7a6aa0', accent: '#e6dcc0', hair: '#6b4b2a', hairStyle: 'crop' },
  { name: 'Tess', skin: '#c68642', outfit: '#b8553f', accent: '#f5e2c0', hair: '#241a14', hairStyle: 'bob' },
  { name: 'Rook', skin: '#d9a066', outfit: '#4a7180', accent: '#d8e4ec', hair: '#141414', hairStyle: 'spiky' },
  { name: 'Juno', skin: '#f5d0b0', outfit: '#6a8a3a', accent: '#f0e0a8', hair: '#8a3b1e', hairStyle: 'bun' },
] as const;

const ALLY_NAMES = ['Pax', 'Leni', 'Odell', 'Sana', 'Bram', 'Kit'] as const;

const HAIR_STYLES = ['tuft', 'bun', 'crop', 'spiky', 'bob'] as const;

type Costume = 'casual' | 'worker' | 'conductor' | 'scientist' | 'cashier' | 'astronaut' | 'uniform';
type Hat = 'none' | 'cap' | 'conductor' | 'hardhat' | 'beanie';

/** Casting: the topic of the idea decides what these people do for a living. */
function castingFor(topicId: string | undefined): { lead: Costume; hat: Hat; ally: Costume; allyHat: Hat } {
  switch (topicId) {
    case 'elevator':
    case 'office':
      return { lead: 'worker', hat: 'cap', ally: 'uniform', allyHat: 'none' };
    case 'money':
      return { lead: 'cashier', hat: 'none', ally: 'worker', allyHat: 'cap' };
    case 'train':
      return { lead: 'conductor', hat: 'conductor', ally: 'worker', allyHat: 'cap' };
    case 'space':
      return { lead: 'astronaut', hat: 'none', ally: 'scientist', allyHat: 'none' };
    case 'science':
      return { lead: 'scientist', hat: 'none', ally: 'worker', allyHat: 'cap' };
    case 'desert':
      return { lead: 'worker', hat: 'hardhat', ally: 'casual', allyHat: 'beanie' };
    case 'stage':
      return { lead: 'uniform', hat: 'none', ally: 'casual', allyHat: 'none' };
    case 'kitchen':
      return { lead: 'casual', hat: 'none', ally: 'worker', allyHat: 'cap' };
    case 'street':
      return { lead: 'worker', hat: 'cap', ally: 'casual', allyHat: 'none' };
    default:
      return { lead: 'casual', hat: 'none', ally: 'worker', allyHat: 'cap' };
  }
}

function makeCharacters(seed: number, angleId: string, topicId?: string): CharacterSpec[] {
  const rng = mulberry32(seed + hashString(angleId));
  const p = pick(rng, PROTAGONISTS);
  const allyName = pick(rng, ALLY_NAMES);
  const allyPalette = pick(rng, PROTAGONISTS.filter((x) => x.name !== p.name));
  const cast = castingFor(topicId);
  return [
    {
      id: 'lead',
      name: p.name,
      role: 'protagonist',
      appearance: {
        headShape: pick(rng, ['round', 'oval', 'heart'] as const),
        bodyType: pick(rng, ['slim', 'sturdy', 'tall'] as const),
        height: 0.95 + rng() * 0.1,
        palette: { skin: p.skin, outfit: p.outfit, accent: p.accent, hair: p.hair },
        hair: (p.hairStyle as (typeof HAIR_STYLES)[number]) ?? 'tuft',
        accessory: pick(rng, ['none', 'glasses'] as const),
        eyeStyle: 'round',
        hasMoustache: topicId === 'train' && rng() > 0.45,
        hasBeard: topicId !== 'astronaut' && rng() > 0.8,
        costume: cast.lead,
        hat: cast.hat,
      },
    },
    {
      id: 'ally',
      name: allyName,
      role: 'ally',
      appearance: {
        headShape: 'oval',
        bodyType: pick(rng, ['small', 'sturdy', 'tall'] as const),
        height: 0.86 + rng() * 0.1,
        palette: { skin: allyPalette.skin, outfit: allyPalette.outfit, accent: allyPalette.accent, hair: allyPalette.hair },
        hair: pick(rng, ['crop', 'bob', 'bun'] as const),
        accessory: pick(rng, ['none', 'glasses'] as const),
        eyeStyle: pick(rng, ['oval', 'round'] as const),
        hasMoustache: false,
        hasBeard: false,
        costume: cast.ally,
        hat: cast.allyHat,
      },
    },
  ];
}

/** Five distinct concepts for one idea (different narrative angles). */
export function generateConcepts(idea: string, seed = hashString(idea)): Concept[] {
  const subject = normalizeIdea(idea);
  const noun = analyzeLine(idea).topic?.noun ?? 'machine';
  return ANGLES.map((angle, i) => {
    const rng = mulberry32(seed + i * 7919);
    const protagonist = pick(rng, PROTAGONISTS).name;
    const lines = angle.beats.map((beat) => beat(subject, protagonist, noun));
    const concept: Concept = {
      id: angle.id,
      title: angularTitle(pick(rng, angle.titles), subject),
      logline: angle.logline(subject),
      hook: angle.hook(subject),
      twist: angle.twist(subject),
      tone: angle.tone,
      visualStyle: angle.visualStyle,
      beats: lines,
    };
    return concept;
  });
}

function angularTitle(base: string, subject: string): string {
  // Keep titles short for the concept cards; append subject only when short enough.
  const short = subject.length <= 26 ? `: ${titleCase(subject)}` : '';
  return `${base}${short}`;
}

function titleCase(s: string): string {
  return s
    .split(' ')
    .map((w, i) => (i === 0 || w.length > 3 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function validateConceptList(raw: unknown): Concept[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Concept[] = [];
  for (const item of raw) {
    const parsed = ConceptSchema.safeParse(item);
    if (!parsed.success) return null;
    out.push(parsed.data);
  }
  return out.length === 5 ? out : null;
}

/* ------------------------------------------------------------------ */
/* Staging tables: narration beat -> visual plan                        */
/* ------------------------------------------------------------------ */

const BEAT_ROLE = [
  'hook',
  'setup',
  'turn',
  'complication',
  'escalation',
  'escalation2',
  'lowpoint',
  'payoff',
  'payoff2',
  'button',
] as const;
type BeatRole = (typeof BEAT_ROLE)[number];

interface StagePlan {
  shot: 'wide' | 'medium' | 'closeup' | 'extreme-closeup';
  move: CameraCue['move'];
  action: ActionId;
  secondaryAction?: ActionId;
  expr: ExpressionId;
  secondaryExpr?: ExpressionId;
  prop?: string;
  sfx?: SfxCue['sound'];
}

const STAGE: Record<BeatRole, StagePlan> = {
  hook: { shot: 'closeup', move: 'push-in', action: 'talk', expr: 'surprised', sfx: 'whoosh' },
  setup: { shot: 'wide', move: 'pan-right', action: 'walk', expr: 'neutral', sfx: 'pop' },
  turn: { shot: 'medium', move: 'orbit', action: 'inspect', expr: 'confused', sfx: 'click' },
  complication: { shot: 'closeup', move: 'handheld', action: 'panic', expr: 'scared', sfx: 'alarm' },
  escalation: { shot: 'wide', move: 'crane-up', action: 'run', expr: 'determined', sfx: 'rumble' },
  escalation2: { shot: 'wide', move: 'orbit', action: 'point', expr: 'surprised', sfx: 'whoosh' },
  lowpoint: { shot: 'medium', move: 'tilt-down', action: 'shrug', expr: 'sad', sfx: 'thud' },
  payoff: { shot: 'medium', move: 'pull-out', action: 'celebrate', expr: 'happy', sfx: 'sparkle' },
  payoff2: { shot: 'medium', move: 'push-in', action: 'inspect', expr: 'determined', sfx: 'click' },
  button: { shot: 'closeup', move: 'static', action: 'talk', expr: 'neutral', sfx: 'hit' },
};

const PROP_BY_ENV: Partial<Record<EnvironmentId, string>> = {
  room: 'desk',
  street: 'streetlight',
  space: 'console',
  train: 'bench',
  stage: 'spotlight',
  lab: 'workbench',
  desert: 'rock',
  kitchen: 'counter',
  elevator: 'elevator-panel',
  store: 'register',
};

/** Where a prop sits relative to the actor, by prop type. */
function propPlacement(kind: string, index: number): { x: number; y: number; z: number; rotation: number } {
  const wall = ['elevator-panel', 'floor-indicator', 'monitor', 'shelf', 'gauge'].includes(kind);
  if (wall) return { x: 0.52, y: 0, z: -0.95, rotation: -0.18 };
  if (kind === 'register' || kind === 'counter' || kind === 'workbench' || kind === 'desk') {
    return { x: 0.52, y: 0, z: -0.45, rotation: 0 };
  }
  if (kind === 'streetlight' || kind === 'spotlight' || kind === 'mic') return { x: 0.95, y: 0, z: -1.3, rotation: 0 };
  if (kind === 'wheel' || kind === 'rail-segment' || kind === 'rock') return { x: 0.72, y: 0, z: -0.5, rotation: 0.3 };
  if (kind === 'ticket' || kind === 'clipboard' || kind === 'cup') return { x: 0.34, y: 0, z: -0.25, rotation: 0 };
  return { x: 0.62 + index * 0.12, y: 0, z: -0.6, rotation: 0 };
}

/** Build the validated storyboard for a chosen concept. */
export function conceptToStoryboard(
  concept: Concept,
  idea: string,
  opts: { seed?: number; title?: string; characters?: Storyboard['characters'] } = {},
): Storyboard {
  const seed = opts.seed ?? hashString(idea + concept.id);
  const rng = mulberry32(seed);
  const subject = normalizeIdea(idea);
  const angle = ANGLES.find((a) => a.id === concept.id) ?? ANGLES[0];
  const subjectIntent = analyzeLine(idea);
  const characters = opts.characters ?? makeCharacters(seed, angle.id, subjectIntent.topic?.id);

  // Slight per-run variation keeps regenerated videos from looking identical.
  const drift = 0.85 + rng() * 0.3;

  const scenes: Scene[] = concept.beats.slice(0, 10).map((line, i) => {
    const role = BEAT_ROLE[Math.min(i, BEAT_ROLE.length - 1)];
    const plan = STAGE[role];
    // The line decides the props and action; the story's subject decides the
    // location, so one short stays in one coherent world instead of teleporting.
    const intent = analyzeLine(line);
    const env: EnvironmentId = subjectIntent.environment ?? intent.environment ?? angle.envs[i % angle.envs.length];
    const tod = angle.times[i % angle.times.length];
    const duration = 5.5 + (i === 0 ? 0.4 : 0) + (i === 6 ? 0.8 : 0) + rng() * 0.9;
    const shot = shotForIntent(intent, role);
    const propKinds = intent.props.length ? intent.props : role === 'turn' || role === 'payoff' ? [PROP_BY_ENV[env] ?? 'crate'] : [];

    const actorX = propKinds.length ? -0.12 : -0.2 * drift;
    const actors = [{ characterId: 'lead', x: actorX, z: 0.3, facing: propKinds.length ? -0.3 : 0.1, scale: 1, focus: true }];
    const secondary: ActionCue[] = [];
    const action: ActionId = intent.action ?? plan.action;
    const expr: ExpressionId = intent.expression ?? plan.expr;
    const exprs: ExpressionCue[] = [
      { characterId: 'lead', expression: expr, start: 0.1, duration: Math.max(1, duration - 0.2) },
    ];

    // A second character only enters when the narration talks about someone
    // else; otherwise a lone founder reacts alone instead of a mute extra.
    const mentionsOther = /\b(they|them|their|we|us|our|he|she|his|her|customer|boss|friend|partner|stranger|neighbour|neighbor|crew|team|people)\b/i.test(
      line,
    );
    if (i >= 3 && mentionsOther) {
      actors.push({ characterId: 'ally', x: 0.92 * drift, z: -0.1, facing: -0.28, scale: 1, focus: false });
      secondary.push({
        characterId: 'ally',
        action: plan.secondaryAction ?? (role === 'payoff' ? 'celebrate' : 'idle'),
        start: 0.2,
        duration: Math.max(1, duration - 0.4),
        loop: false,
      });
      exprs.push({
        characterId: 'ally',
        expression: role === 'complication' ? 'surprised' : role === 'payoff' ? 'happy' : 'neutral',
        start: 0.2,
        duration: Math.max(1, duration - 0.4),
      });
    }

    // never crop a two-subject (character + prop) beat into a close-up
    const framedShot = propKinds.length && shot.shot === 'closeup' ? 'medium' : shot.shot;
    const camera: CameraCue = {
      move: shot.move,
      shot: framedShot,
      angle: 'eye',
      azimuth: 0,
      subject: 'lead',
      // prop scenes frame the prop and the character together, but a close-up
      // must centre the face or it crops the head at the edge of frame
      focusX: framedShot === 'closeup' || framedShot === 'extreme-closeup' ? actors[0].x : propKinds.length ? 0.2 : actors[0].x,
      focusY: framedShot === 'extreme-closeup' ? 1.34 : framedShot === 'closeup' ? 1.26 : framedShot === 'wide' ? 1.1 : 1.16,
      focusZ: propKinds.length ? -0.25 : 0,
      fov: framedShot === 'wide' ? 44 : framedShot === 'closeup' ? 32 : 37,
      toX: framedShot === 'closeup' ? actors[0].x : propKinds.length ? 0.2 : actors[0].x,
      toY: shot.move === 'crane-up' ? 2.2 : undefined,
    };

    const props = propKinds.slice(0, 2).map((kind, k) => {
      const at = propPlacement(kind, k);
      return {
        id: `${kind}-${i}-${k}`,
        kind,
        x: at.x,
        y: at.y,
        z: at.z,
        rotation: at.rotation,
        scale: 1,
      };
    });

    return {
      id: `s${i + 1}`,
      duration: Number(duration.toFixed(2)),
      environment: env,
      timeOfDay: tod,
      variation: Math.floor(rng() * 4),
      lighting: {
        mood: tod === 'night' ? (env === 'space' ? 'moonlit' : 'dramatic') : tod === 'dusk' ? 'sunset' : 'neutral',
        keyIntensity: 1.1 + rng() * 0.4,
        ambientIntensity: 0.5 + rng() * 0.2,
        rimIntensity: 0.7 + rng() * 0.5,
      },
      camera,
      actors,
      actions: [
        {
          characterId: 'lead',
          action,
          start: 0.15,
          duration: Math.max(1, duration - 0.3),
          loop: action === 'walk' || action === 'run' || action === 'talk',
        },
        ...secondary,
      ],
      expressions: exprs,
      props,
      objective: intent.objective || `${plan.action} during: ${line}`,
      narration: { text: line },
      sfx: plan.sfx ? [{ sound: plan.sfx, at: 0.25, gain: 0.35 }] : [],
      transitionIn: i === 0 ? 'cut' : i % 3 === 2 ? 'dip' : 'cut',
      shots: [],
    } satisfies Scene;
  });

  // Hook must land at 0:00 — the first line is the shortest and most direct.
  const board: Storyboard = {
    version: 1,
    meta: {
      title: opts.title || concept.title,
      conceptId: concept.id,
      logline: concept.logline,
      aspect: 'shorts',
      width: 1080,
      height: 1920,
      fps: 30,
      style: {
        palette: concept.tone === 'wonder' ? 'clinical' : concept.tone === 'warm' ? 'sunset-warm' : 'night-city',
        lineArt: true,
        grain: 0.18,
        vignette: 0.3,
      },
      music: concept.tone === 'tense' ? 'tense' : concept.tone === 'warm' ? 'warm' : 'curious',
    },
    characters,
    scenes,
    captions: { mode: 'word', y: 0.82, fontSize: 92, uppercase: true, strokeWidth: 13 },
  };

  const check = validateStoryboard(board);
  if (!check.ok) {
    const detail = check.issues.map((i) => `${i.path}: ${i.message}`).join('; ');
    throw new Error(`Generated storyboard failed validation: ${detail}`);
  }
  return check.data!;
}

/** Rough word budget check used by the script generator. */
export function narrationWordCount(sb: Storyboard): number {
  return sb.scenes.reduce((n, s) => n + s.narration.text.trim().split(/\s+/).length, 0);
}

