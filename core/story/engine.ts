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
  /** 8 beats: narration lines. {s} = subject, {p} = protagonist. */
  beats: Array<(s: string, p: string) => string>;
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
      (s) => `This is ${s}. It looks simple, and that is exactly the problem.`,
      (_s, p) => `${p} has used it a thousand times, and never once asked why it works.`,
      () => `Then one afternoon, it makes a noise it is not supposed to make.`,
      (_s, p) => `${p} finds the manual. It is forty pages long, and thirty-nine are warnings.`,
      () => `So it grinds through the night shift, quietly, and waits.`,
      () => `The maintenance crew has a name for the sound. They call it the ghost hour.`,
      () => `One crew tried to remove it. The replacement part cost more than the building.`,
      (_s, p) => `${p} does the one thing the manual forbids: read the actual rule.`,
      () => `The rule says the whole thing was engineered around a secret nobody wanted to explain.`,
      () => `Now it makes perfect sense. And it still does not help anyone in line.`,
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
    twist: (s) => `Fixing it makes everything spectacularly worse.`,
    visualStyle: 'Bright saturated absurdism, wide lenses, exaggerated physics and big reactions.',
    beats: [
      () => `At 9:14 in the morning, it breaks. Not dramatically. Slightly.`,
      (_s, p) => `${p} notices, decides it is fine, and carries on with the day.`,
      () => `By noon, it is making a sound like a metal door learning to sing.`,
      (_s, p) => `${p} tries the obvious fix. It works for eleven glorious seconds.`,
      () => `Then it does the thing it has never done before, in front of everybody.`,
      () => `The footage is online before the fire crew even arrives.`,
      () => `Three other buildings report the exact same sound within the hour.`,
      (_s, p) => `${p} runs. ${p} is not fast enough to outrun a decision like that.`,
      () => `By evening, everyone has heard about it, and the news crew will not stop calling.`,
      () => `They fix it by Tuesday. The bill is still arriving.`,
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
      (s) => `The whole argument about ${s} comes down to two people who cannot agree on anything.`,
      (_s, p) => `${p} has done it the old way for thirty years and sees no reason to stop.`,
      () => `The challenger has a diagram, a theory, and absolutely no patience.`,
      (_s, p) => `${p} listens for four seconds, then rolls up both sleeves.`,
      () => `They work all night. It ends up in pieces across the entire floor.`,
      () => `By midnight the table is covered in parts that all look identical.`,
      () => `The old method and the new diagram agree on exactly one thing.`,
      (_s, p) => `${p} finally admits the diagram is not stupid. It is just not finished.`,
      () => `Together, they build it the way nobody had thought to describe it.`,
      () => `It works. Neither of them will ever say the other one was right.`,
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
      () => `Attempt one hundred. It lasts less than a second.`,
      (_s, p) => `${p} writes the number in a notebook and starts again.`,
      () => `Attempt two hundred. It almost, almost, almost works.`,
      (_s, p) => `The neighbours have stopped asking what ${p} is doing in there.`,
      () => `Attempt three hundred. It finally holds for one whole minute.`,
      (_s, p) => `The notebook runs out of pages in March, so ${p} starts a second one.`,
      (_s, p) => `At attempt three hundred and sixty, the neighbours bring food and stay.`,
      (_s, p) => `${p} cries a little, checks the clock, and goes again.`,
      () => `Attempt four hundred and one. It holds. Nobody moves.`,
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
      () => `Look closely, and it is just a small thing in a very large room.`,
      () => `But pull back, and it is holding up more than you would believe.`,
      (_s, p) => `${p} has spent a career checking the parts nobody photographs.`,
      () => `Because underneath it sits a system built to fail in safety.`,
      () => `Two hundred people monitor it, and none of them ever see it.`,
      () => `The part that fails last is the part nobody replaces.`,
      () => `Every twenty seconds, it makes a decision nobody notices.`,
      (_s, p) => `${p} watches the gauge move, and says a number out loud.`,
      () => `That number is why it keeps going, quietly, for decades.`,
      () => `Up close it is ordinary. From out here, it is a small miracle.`,
    ],
    envs: ['space', 'space', 'lab', 'space', 'lab', 'space', 'lab', 'space', 'space', 'lab'],
    times: ['night', 'night', 'night', 'night', 'night', 'night', 'night', 'night', 'night', 'night'],
  },
];

const PROTAGONISTS = [
  { name: 'Milo', skin: '#f2c9a0', outfit: '#3d5a80', accent: '#e0a458', hair: '#3a2a20', hairStyle: 'tuft' },
  { name: 'Nora', skin: '#8d5524', outfit: '#6b705c', accent: '#d8b4a0', hair: '#1c1410', hairStyle: 'bun' },
  { name: 'Ives', skin: '#e8b48b', outfit: '#5c4d7d', accent: '#dcd6c8', hair: '#6b4b2a', hairStyle: 'crop' },
  { name: 'Tess', skin: '#c68642', outfit: '#9c4a3c', accent: '#f0e2c8', hair: '#241a14', hairStyle: 'bob' },
  { name: 'Rook', skin: '#d9a066', outfit: '#2f4858', accent: '#c9d6df', hair: '#141414', hairStyle: 'spiky' },
  { name: 'Juno', skin: '#f5d0b0', outfit: '#4a5d23', accent: '#e8d8a0', hair: '#8a3b1e', hairStyle: 'bun' },
] as const;

const ALLY_NAMES = ['Pax', 'Leni', 'Odell', 'Sana', 'Bram', 'Kit'] as const;

const HAIR_STYLES = ['tuft', 'bun', 'crop', 'spiky', 'bob'] as const;

function makeCharacters(seed: number, angleId: string): CharacterSpec[] {
  const rng = mulberry32(seed + hashString(angleId));
  const p = pick(rng, PROTAGONISTS);
  const allyName = pick(rng, ALLY_NAMES);
  const allyPalette = pick(rng, PROTAGONISTS.filter((x) => x.name !== p.name));
  return [
    {
      id: 'lead',
      name: p.name,
      role: 'protagonist',
      appearance: {
        headShape: pick(rng, ['round', 'oval', 'boxy'] as const),
        bodyType: pick(rng, ['slim', 'sturdy', 'tall'] as const),
        height: 0.94 + rng() * 0.12,
        palette: { skin: p.skin, outfit: p.outfit, accent: p.accent, hair: p.hair },
        hair: (p.hairStyle as (typeof HAIR_STYLES)[number]) ?? 'tuft',
        accessory: pick(rng, ['none', 'glasses', 'cap', 'headphones'] as const),
        eyeStyle: 'round',
        hasMoustache: false,
        hasBeard: false,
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
        accessory: pick(rng, ['none', 'badge', 'glasses'] as const),
        eyeStyle: pick(rng, ['dot', 'oval'] as const),
        hasMoustache: false,
        hasBeard: false,
      },
    },
  ];
}

/** Five distinct concepts for one idea (different narrative angles). */
export function generateConcepts(idea: string, seed = hashString(idea)): Concept[] {
  const subject = normalizeIdea(idea);
  return ANGLES.map((angle, i) => {
    const rng = mulberry32(seed + i * 7919);
    const protagonist = pick(rng, PROTAGONISTS).name;
    const lines = angle.beats.map((beat) => beat(subject, protagonist));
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

const PROP_BY_ENV: Record<EnvironmentId, string> = {
  room: 'desk',
  street: 'streetlight',
  space: 'console',
  train: 'bench',
  stage: 'spotlight',
  lab: 'workbench',
  desert: 'rock',
  kitchen: 'counter',
};

/** Build the validated storyboard for a chosen concept. */
export function conceptToStoryboard(
  concept: Concept,
  idea: string,
  opts: { seed?: number; title?: string } = {},
): Storyboard {
  const seed = opts.seed ?? hashString(idea + concept.id);
  const rng = mulberry32(seed);
  const subject = normalizeIdea(idea);
  const angle = ANGLES.find((a) => a.id === concept.id) ?? ANGLES[0];
  const characters = makeCharacters(seed, angle.id);

  // Slight per-run variation keeps regenerated videos from looking identical.
  const drift = 0.85 + rng() * 0.3;

  const scenes: Scene[] = concept.beats.slice(0, 10).map((line, i) => {
    const role = BEAT_ROLE[Math.min(i, BEAT_ROLE.length - 1)];
    const plan = STAGE[role];
    const env = angle.envs[i % angle.envs.length];
    const tod = angle.times[i % angle.times.length];
    const duration = 5.5 + (i === 0 ? 0.4 : 0) + (i === 6 ? 0.8 : 0) + rng() * 0.9;

    const actors = [{ characterId: 'lead', x: -0.55 * drift, z: 0.2, facing: 0.12, scale: 1, focus: true }];
    const secondary: ActionCue[] = [];
    const exprs: ExpressionCue[] = [
      { characterId: 'lead', expression: plan.expr, start: 0.1, duration: Math.max(1, duration - 0.2) },
    ];

    // Allies appear from the middle of the story onward to keep staging alive.
    if (i >= 3) {
      actors.push({ characterId: 'ally', x: 0.75 * drift, z: -0.1, facing: -0.15, scale: 1, focus: false });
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

    const camera: CameraCue = {
      move: plan.move,
      shot: plan.shot,
      focusX: actors[0].x,
      focusY: plan.shot === 'extreme-closeup' ? 1.38 : plan.shot === 'closeup' ? 1.3 : plan.shot === 'wide' ? 1.0 : 1.14,
      focusZ: 0,
      fov: plan.shot === 'wide' ? 46 : plan.shot === 'closeup' ? 30 : 38,
      toX: plan.move === 'push-in' ? actors[0].x : plan.move === 'pull-out' ? actors[0].x : undefined,
      toY: plan.move === 'crane-up' ? 2.4 : undefined,
    };

    const props =
      role === 'payoff' || role === 'turn'
        ? [{ id: `${env}-${i}`, kind: PROP_BY_ENV[env], x: 0.15, y: 0, z: -0.2, rotation: 0, scale: 1 }]
        : [];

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
          action: plan.action,
          start: 0.15,
          duration: Math.max(1, duration - 0.3),
          loop: plan.action === 'walk' || plan.action === 'run' || plan.action === 'talk',
        },
        ...secondary,
      ],
      expressions: exprs,
      props,
      narration: { text: line, speaker: undefined },
      sfx: plan.sfx ? [{ sound: plan.sfx, at: 0.25, gain: 0.35 }] : [],
      transitionIn: i === 0 ? 'cut' : i % 3 === 2 ? 'dip' : 'cut',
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
    captions: { mode: 'word', y: 0.8, fontSize: 78, uppercase: true, strokeWidth: 11 },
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

