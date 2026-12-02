/**
 * AI film director + deterministic shot planner.
 *
 * The unit of production is a SHOT, not a narration line. Each line of
 * voiceover is broken into 2-4 camera setups with their own location, cast
 * staging, action, props, lighting and camera grammar. The narration still
 * decides when every shot begins and ends (the pipeline snaps shot boundaries
 * to the measured word timings), so the visuals never drift away from the
 * voiceover.
 *
 * The deterministic planner is a real planner: it reads the line, infers the
 * world, chooses from twelve cinematic sets, picks an action from the verb, and
 * forces composition variety. When a language model is available it can replace
 * the plan (see applyAiShots); the caller reports which source was used.
 */
import type {
  ActionId,
  ActorPlacement,
  CameraCue,
  CameraMove,
  CharacterSpec,
  Concept,
  EnvironmentId,
  ExpressionId,
  LightingCue,
  Scene,
  Shot,
  ShotAngle,
  ShotSize,
  SfxId,
  Storyboard,
  TimeOfDay,
} from '../schema';
import { analyzeLine } from './semantics';

/* ------------------------------------------------------------------ */
/* Worlds and locations                                                */
/* ------------------------------------------------------------------ */

type World = 'medieval' | 'sea' | 'forest' | 'frontier' | 'industrial' | 'space' | 'modern';

const WORLD_WORDS: Array<{ world: World; words: string[] }> = [
  {
    world: 'medieval',
    words: ['king', 'queen', 'kingdom', 'castle', 'fortress', 'knight', 'sword', 'shield', 'army', 'soldier', 'battle',
      'emperor', 'empire', 'throne', 'palace', 'medieval', 'village', 'peasant', 'siege', 'dragon', 'lord', 'war', 'spear', 'wall'],
  },
  { world: 'sea', words: ['ship', 'sail', 'sea', 'ocean', 'port', 'harbor', 'harbour', 'dock', 'captain', 'pirate', 'crew', 'storm', 'wave', 'island'] },
  { world: 'forest', words: ['forest', 'woods', 'wood', 'tree', 'trees', 'hunter', 'wolf', 'cabin', 'trail', 'moss', 'wilderness'] },
  { world: 'frontier', words: ['desert', 'canyon', 'sand', 'railroad', 'rail', 'train', 'cowboy', 'frontier', 'dust', 'mesa', 'mine'] },
  { world: 'industrial', words: ['factory', 'forge', 'workshop', 'machine', 'engine', 'steam', 'gear', 'smith', 'anvil', 'mill', 'inventor', 'workshop'] },
  { world: 'space', words: ['space', 'orbit', 'planet', 'rocket', 'station', 'astronaut', 'cosmos', 'star', 'galaxy', 'moon'] },
];

const WORLD_SETS: Record<World, EnvironmentId[]> = {
  medieval: ['castle', 'market', 'village', 'forest', 'bridge', 'castle-wall', 'throne-hall', 'battlefield', 'workshop', 'harbor'],
  sea: ['harbor', 'market', 'castle-wall', 'bridge', 'village', 'battlefield', 'workshop'],
  forest: ['forest', 'village', 'bridge', 'market', 'castle', 'house'],
  frontier: ['desert', 'village', 'bridge', 'forest', 'workshop', 'street'],
  industrial: ['workshop', 'street', 'store', 'lab', 'room', 'train', 'village'],
  space: ['space', 'lab', 'room', 'stage'],
  modern: ['street', 'store', 'room', 'lab', 'kitchen', 'stage', 'train', 'elevator', 'workshop', 'house', 'market'],
};

export function inferWorld(text: string): World {
  const t = text.toLowerCase();
  let best: { world: World; score: number } | null = null;
  for (const entry of WORLD_WORDS) {
    let score = 0;
    for (const w of entry.words) if (new RegExp(`\\b${w}s?\\b`, 'i').test(t)) score += w.length >= 5 ? 2 : 1;
    if (score > 0 && (!best || score > best.score)) best = { world: entry.world, score };
  }
  return best?.world ?? 'modern';
}

const LOCATION_WORDS: Array<{ env: EnvironmentId; words: string[] }> = [
  { env: 'castle', words: ['castle', 'fortress', 'keep', 'courtyard', 'gate', 'battlement', 'stronghold'] },
  { env: 'castle-wall', words: ['wall', 'walls', 'rampart', 'battlements', 'parapet', 'defenders'] },
  { env: 'village', words: ['village', 'cottage', 'hamlet', 'farm', 'field', 'barn'] },
  { env: 'market', words: ['market', 'square', 'stall', 'stalls', 'merchant', 'bazaar'] },
  { env: 'harbor', words: ['harbor', 'harbour', 'port', 'dock', 'docks', 'ship', 'ships', 'sail', 'sea', 'deck', 'quay'] },
  { env: 'battlefield', words: ['battlefield', 'battle', 'army', 'armies', 'soldiers', 'charge', 'siege', 'war', 'troops'] },
  { env: 'throne-hall', words: ['throne', 'palace', 'court', 'emperor', 'king', 'queen', 'crown', 'hall'] },
  { env: 'workshop', words: ['workshop', 'forge', 'anvil', 'smith', 'factory', 'machine', 'gear', 'engine'] },
  { env: 'forest', words: ['forest', 'woods', 'wood', 'trees', 'trail', 'wildwood'] },
  { env: 'bridge', words: ['bridge', 'river', 'road', 'crossing'] },
  { env: 'house', words: ['home', 'house', 'hearth', 'fireplace', 'kitchen', 'bedroom', 'cottage'] },
  { env: 'temple', words: ['temple', 'shrine', 'altar', 'idol', 'priest', 'god'] },
  { env: 'street', words: ['street', 'city', 'town', 'road', 'traffic', 'neighbour', 'neighbor', 'news'] },
  { env: 'store', words: ['store', 'shop', 'counter', 'register', 'cashier', 'grocery'] },
  { env: 'room', words: ['room', 'office', 'desk', 'apartment', 'flat'] },
  { env: 'lab', words: ['lab', 'laboratory', 'experiment', 'scientist', 'engineer', 'gauge'] },
  { env: 'elevator', words: ['elevator', 'lift', 'shaft', 'cabin'] },
  { env: 'train', words: ['train', 'rail', 'carriage', 'locomotive', 'conductor'] },
  { env: 'desert', words: ['desert', 'sand', 'canyon', 'mesa', 'dust'] },
  { env: 'space', words: ['space', 'orbit', 'planet', 'station', 'capsule'] },
  { env: 'stage', words: ['stage', 'audience', 'spotlight', 'mic', 'speech'] },
  { env: 'kitchen', words: ['kitchen', 'sink', 'fridge', 'stove', 'coffee'] },
];

export function environmentInText(text: string): EnvironmentId | null {
  const t = text.toLowerCase();
  for (const entry of LOCATION_WORDS) {
    if (entry.words.some((w) => new RegExp(`\\b${w}s?\\b`, 'i').test(t))) return entry.env;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Action / prop vocabulary                                            */
/* ------------------------------------------------------------------ */

const ACTION_WORDS: Array<{ action: ActionId; words: string[] }> = [
  { action: 'fight', words: ['fight', 'fights', 'fought', 'clash', 'clashes', 'strike', 'strikes', 'attack', 'swing', 'duel'] },
  { action: 'run', words: ['run', 'runs', 'ran', 'sprint', 'sprints', 'charge', 'charges', 'flee', 'flees', 'rush', 'rushes'] },
  { action: 'walk', words: ['walk', 'walks', 'marched', 'marches', 'cross', 'crosses', 'enter', 'enters', 'leave', 'leaves', 'advance', 'advances', 'ride', 'rides'] },
  { action: 'carry', words: ['carry', 'carries', 'haul', 'hauls', 'drag', 'drags', 'lift', 'lifts', 'raise', 'raises'] },
  { action: 'build', words: ['build', 'builds', 'built', 'forge', 'forges', 'hammer', 'hammers', 'repair', 'repairs', 'construct', 'fix', 'fixes'] },
  { action: 'grab', words: ['grab', 'grabs', 'reach', 'reaches', 'pick', 'picks', 'seize', 'seizes', 'snatch', 'snatches'] },
  { action: 'throw', words: ['throw', 'throws', 'hurl', 'hurls', 'cast', 'casts', 'launch', 'launches'] },
  { action: 'climb', words: ['climb', 'climbs', 'scale', 'scales', 'crawl', 'crawls'] },
  { action: 'row', words: ['row', 'rows', 'rowed', 'paddle', 'paddles', 'sail', 'sails'] },
  { action: 'drive', words: ['drive', 'drives', 'drove', 'steer', 'steers', 'pilot', 'pilots'] },
  { action: 'kneel', words: ['kneel', 'kneels', 'knelt', 'bow', 'bows', 'pray', 'prays'] },
  { action: 'sit', words: ['sit', 'sits', 'sat', 'wait', 'waits', 'rest', 'rests'] },
  { action: 'point', words: ['point', 'points', 'signal', 'signals', 'show', 'shows', 'orders', 'command', 'commands'] },
  { action: 'inspect', words: ['inspect', 'inspects', 'study', 'studies', 'read', 'reads', 'watch', 'watches', 'check', 'checks', 'look', 'looks'] },
  { action: 'celebrate', words: ['celebrate', 'celebrates', 'cheer', 'cheers', 'win', 'wins', 'victory', 'rejoice'] },
  { action: 'panic', words: ['panic', 'panics', 'scream', 'screams', 'flee', 'alarm', 'terror', 'afraid'] },
  { action: 'kneel', words: ['kneel', 'kneels', 'knelt'] },
];

export function actionForLine(text: string, fallback: ActionId = 'idle'): ActionId {
  const t = text.toLowerCase();
  for (const entry of ACTION_WORDS) {
    if (entry.words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(t))) return entry.action;
  }
  return fallback;
}

const PROP_WORDS: Array<{ prop: string; words: string[] }> = [
  { prop: 'sword', words: ['sword', 'blade', 'weapon'] },
  { prop: 'shield', words: ['shield', 'armour', 'armor'] },
  { prop: 'spear', words: ['spear', 'lance', 'pike'] },
  { prop: 'banner', words: ['banner', 'flag', 'standard', 'sigil'] },
  { prop: 'chest', words: ['chest', 'treasure', 'gold', 'trunk', 'relic'] },
  { prop: 'barrel', words: ['barrel', 'wine', 'ale', 'water'] },
  { prop: 'crate', words: ['crate', 'box', 'supplies', 'cargo'] },
  { prop: 'hay', words: ['hay', 'straw', 'harvest', 'grain'] },
  { prop: 'lantern', words: ['lantern', 'lamp', 'torch', 'light'] },
  { prop: 'anvil', words: ['anvil', 'hammer'] },
  { prop: 'forge', words: ['forge', 'fire', 'flame', 'ember'] },
  { prop: 'table', words: ['table', 'map', 'plans', 'meal'] },
  { prop: 'well', words: ['well', 'water'] },
  { prop: 'column', words: ['column', 'pillar', 'marble'] },
  { prop: 'fire', words: ['hearth', 'campfire', 'bonfire'] },
  { prop: 'gull', words: ['gull', 'bird', 'seagull'] },
];

const SET_PROP_BANK: Record<string, string[]> = {
  castle: ['banner', 'sword', 'shield', 'chest', 'barrel', 'crate'],
  'castle-wall': ['banner', 'spear', 'shield', 'table', 'barrel'],
  village: ['hay', 'barrel', 'crate', 'well', 'table'],
  market: ['crate', 'barrel', 'hay', 'table', 'lantern'],
  harbor: ['crate', 'barrel', 'lantern', 'table', 'gull'],
  battlefield: ['spear', 'shield', 'sword', 'banner', 'crate'],
  'throne-hall': ['banner', 'chest', 'table', 'column', 'lantern'],
  workshop: ['anvil', 'forge', 'table', 'crate', 'lantern'],
  forest: ['lantern', 'chest', 'crate'],
  bridge: ['lantern', 'crate', 'spear'],
  house: ['table', 'fire', 'lantern', 'chest'],
  temple: ['chest', 'column', 'lantern', 'banner'],
  room: ['desk', 'clipboard', 'lamp'],
  street: ['streetlight', 'bin'],
  store: ['register', 'ticket', 'shelf'],
  elevator: ['elevator-panel', 'floor-indicator'],
  lab: ['gauge', 'workbench', 'monitor'],
  kitchen: ['counter', 'cup'],
  train: ['bench', 'wheel'],
  desert: ['rock', 'rail-segment'],
  stage: ['spotlight', 'mic'],
  space: ['console', 'helmet'],
};

function propsForLine(env: EnvironmentId, line: string, seed: number): string[] {
  const t = line.toLowerCase();
  const found = PROP_WORDS.filter((p) => p.words.some((w) => new RegExp(`\\b${w}s?\\b`, 'i').test(t))).map((p) => p.prop);
  const bank = SET_PROP_BANK[env] ?? [];
  const usable = found.filter((p) => bank.includes(p) || ['banner', 'chest', 'table', 'lantern', 'crate', 'barrel'].includes(p));
  if (usable.length) return usable.slice(0, 2);
  if (bank.length === 0) return [];
  return [bank[seed % bank.length]];
}

/* ------------------------------------------------------------------ */
/* Staging                                                             */
/* ------------------------------------------------------------------ */

interface StageSpec {
  id: string;
  env: EnvironmentId;
  tod: TimeOfDay;
  variation: number;
  lighting: LightingCue;
  camera: CameraCue;
  actors: ActorPlacement[];
  actions: Shot['actions'];
  expressions: Shot['expressions'];
  props: Shot['props'];
  objective: string;
  sfx: Shot['sfx'];
  transitionIn: Shot['transitionIn'];
  wordStart: number;
  wordEnd: number;
}

const clampMove = (m: CameraMove): CameraMove => m;

function lightingFor(tod: TimeOfDay, mood: LightingCue['mood'], variant: number): LightingCue {
  return {
    mood,
    keyIntensity: (tod === 'night' ? 1.15 : tod === 'dusk' ? 1.35 : 1.25) + (variant % 3) * 0.08,
    ambientIntensity: tod === 'night' ? 0.5 : 0.62,
    rimIntensity: tod === 'night' ? 1.1 : 0.8,
  };
}

function todFor(conceptTone: string, fraction: number, line: string): TimeOfDay {
  const t = line.toLowerCase();
  if (/\bnight|midnight|dark|moon|stars\b/.test(t)) return 'night';
  if (/\bdusk|sunset|evening|twilight\b/.test(t)) return 'dusk';
  if (/\bdawn|morning|sunrise|noon|day\b/.test(t)) return 'day';
  if (conceptTone === 'tense' || conceptTone === 'wonder') return fraction < 0.35 ? 'dusk' : 'night';
  if (conceptTone === 'warm') return fraction < 0.6 ? 'day' : 'dusk';
  return fraction < 0.5 ? 'day' : fraction < 0.8 ? 'dusk' : 'night';
}

function expressionFor(line: string, tone: string, variant: number): ExpressionId {
  const t = line.toLowerCase();
  if (/\bafraid|fear|terror|panic|scream|alarm\b/.test(t)) return 'scared';
  if (/\banger|angry|furious|rage|hate\b/.test(t)) return 'angry';
  if (/\bsad|grief|loss|alone|died|death\b/.test(t)) return 'sad';
  if (/\bwonder|marvel|beautiful|vast|strange|miracle\b/.test(t)) return 'surprised';
  if (/\bdetermined|resolve|ready|steady|brave|stand\b/.test(t)) return 'determined';
  if (/\blaugh|joy|happy|smile|victory|home\b/.test(t)) return 'happy';
  if (/\bconfus|unsure|puzzle|why|mystery\b/.test(t)) return 'confused';
  if (tone === 'tense') return 'determined';
  if (tone === 'wonder') return 'surprised';
  if (tone === 'warm') return variant % 3 === 0 ? 'happy' : 'neutral';
  return 'neutral';
}

function wordChunks(words: string[], count: number): Array<[number, number]> {
  const n = words.length;
  const k = Math.max(1, Math.min(count, n));
  const cuts: number[] = [0];
  for (let i = 1; i < k; i++) {
    // keep one word per chunk: boundaries must be strictly increasing
    const min = cuts[cuts.length - 1] + 1;
    const max = n - (k - i);
    let at = Math.min(max, Math.max(min, Math.round((i * n) / k)));
    // prefer to cut after a clause-ending word so shots land on sentences
    for (let d = 1; d <= 2 && at + d <= max; d++) {
      if (/[,.!?;:]$/.test(words[at + d - 1])) { at += d; break; }
    }
    cuts.push(at);
  }
  cuts.push(n);
  return cuts.slice(1).map((end, i) => [cuts[i], end] as [number, number]);
}

/** Build one shot's staging. Camera/type are decided by the caller. */
function stageShot(args: {
  id: string;
  env: EnvironmentId;
  tod: TimeOfDay;
  variation: number;
  line: string;
  lineIndex: number;
  tone: string;
  cast: CharacterSpec[];
  size: ShotSize;
  angle: ShotAngle;
  move: CameraMove;
  subject: string;
  partner?: string;
  action: ActionId;
  secondaryAction?: ActionId;
  expression: ExpressionId;
  props: string[];
  objective: string;
  wordStart: number;
  wordEnd: number;
  seed: number;
  transitionIn: Shot['transitionIn'];
  focusX?: number;
  focusZ?: number;
}): Shot {
  const lead = args.cast.find((c) => c.role === 'protagonist') ?? args.cast[0];
  const ally = args.cast.find((c) => c.id !== lead.id);
  const mentionsOther = /\b(they|them|their|two|crowd|people|soldiers|guards|men|women|crew|everyone|village|army|folk)\b/i.test(args.line);
  // a second actor only enters shots wide enough to hold them (or when the
  // shot is explicitly built around them); otherwise the camera crops a face
  const hasAlly = !!ally && (args.partner === ally.id || args.subject === ally.id || ((args.size === 'wide' || args.size === 'full') && mentionsOther));
  const rng = (n: number) => ((Math.sin((args.seed + n) * 127.1) * 43758.5453) % 1 + 1) % 1;
  const wide = args.size === 'wide';
  const baseZ = wide ? 0.6 : args.subject === 'set' ? 0.2 : 0.3;
  const leadX = wide ? 0.25 : -0.65 + rng(1) * 0.5;
  const leadZ = baseZ + rng(2) * 0.4;
  const actors: ActorPlacement[] = [
    {
      characterId: lead.id,
      x: Number(leadX.toFixed(2)),
      z: Number(leadZ.toFixed(2)),
      facing: wide ? (rng(3) > 0.5 ? 2.4 : 0.6) : 0.1,
      scale: 1,
      focus: true,
    },
  ];
  if (hasAlly && ally) {
    const tight = args.size === 'medium' || args.size === 'closeup' || args.size === 'extreme-closeup';
    actors.push({
      characterId: ally.id,
      x: Number((leadX + (tight ? 0.38 : 0.95)).toFixed(2)),
      z: Number((leadZ - (tight ? 0.6 : 0.15)).toFixed(2)),
      facing: -0.4,
      scale: 1,
      focus: false,
    });
  }

  const walk = args.action === 'walk' || args.action === 'run' || args.action === 'row';
  const travel = walk ? (args.action === 'run' ? 1.5 : 0.8) : 0;
  const actions: Shot['actions'] = [
    {
      characterId: lead.id,
      action: args.action,
      start: 0.08,
      duration: 6,
      loop: walk || args.action === 'build' || args.action === 'fight' || args.action === 'row',
      ...(walk
        ? { toX: Number((leadX + (rng(4) > 0.5 ? travel : -travel)).toFixed(2)), toZ: Number((leadZ + (rng(5) - 0.5) * 0.6).toFixed(2)) }
        : {}),
    },
  ];
  const expressions: Shot['expressions'] = [
    { characterId: lead.id, expression: args.expression, start: 0.08, duration: 6 },
  ];
  if (hasAlly && ally) {
    const allyAction = args.secondaryAction ?? (args.action === 'fight' ? 'fight' : args.action === 'walk' ? 'walk' : 'point');
    actions.push({
      characterId: ally.id,
      action: allyAction,
      start: 0.15,
      duration: 5.5,
      loop: true,
      ...(allyAction === 'walk' || allyAction === 'run'
        ? { toX: Number((leadX + 2.1).toFixed(2)), toZ: Number((leadZ + 0.4).toFixed(2)) }
        : {}),
    });
    expressions.push({ characterId: ally.id, expression: args.expression === 'happy' ? 'happy' : 'determined', start: 0.15, duration: 5.5 });
  }

  // Keep props out of the actor's camera-facing cone. A catapult or a crate
  // placed at the actor's elbow will fill a close-up; large props sit further
  // to the side and behind, small ones stay within a medium shot.
  const LARGE_PROPS = new Set(['catapult', 'banner', 'well', 'column', 'forge', 'ship', 'cart']);
  const propKinds = args.props.slice(0, 3);
  const props = propKinds.map((kind, i) => {
    const side = i % 2 ? -1 : 1;
    const large = LARGE_PROPS.has(kind);
    return {
      id: `${args.id}-${kind}-${i}`,
      kind,
      x: Number((leadX + side * (large ? 1.75 : 0.95) + i * 0.18).toFixed(2)),
      y: 0,
      z: Number((leadZ - (large ? 1.15 : 0.55) - i * 0.22).toFixed(2)),
      rotation: side > 0 ? -0.2 : 0.2,
      scale: 1,
    };
  });

  const camera: CameraCue = {
    move: clampMove(args.move),
    shot: args.size,
    angle: args.angle,
    azimuth: Number((args.subject === 'set' ? rng(6) * 46 - 23 : rng(6) * 70 - 30).toFixed(1)),
    subject: args.subject,
    partner: args.partner,
    focusX: args.focusX ?? 0,
    focusY: args.angle === 'overhead' || args.angle === 'aerial' ? 0.5 : 1.2,
    focusZ: args.focusZ ?? 0,
  };

  const mood: LightingCue['mood'] =
    args.tone === 'tense' ? 'dramatic' : args.tone === 'warm' ? (args.tod === 'dusk' ? 'sunset' : 'warm') : args.tod === 'night' ? 'moonlit' : args.tod === 'dusk' ? 'sunset' : 'neutral';

  const sfxPool: SfxId[] = ['whoosh', 'rumble', 'crowd', 'thud', 'door', 'click', 'engine', 'alarm'];
  const sfx: Shot['sfx'] = [{ sound: args.action === 'fight' ? 'hit' : args.action === 'run' ? 'whoosh' : sfxPool[args.seed % sfxPool.length], at: 0.2, gain: 0.3 }];

  return {
    id: args.id,
    wordStart: args.wordStart,
    wordEnd: args.wordEnd,
    environment: args.env,
    timeOfDay: args.tod,
    variation: args.variation,
    lighting: lightingFor(args.tod, mood, args.variation),
    camera,
    actors,
    actions,
    expressions,
    props,
    objective: args.objective,
    sfx,
    transitionIn: args.transitionIn,
  };
}

/* ------------------------------------------------------------------ */
/* Deterministic plan                                                  */
/* ------------------------------------------------------------------ */

export interface DirectionResult {
  shots: Shot[];
  /** shots grouped by narration line index */
  byLine: Shot[][];
  environments: EnvironmentId[];
}

/** What the AI director decides for one beat; the engine builds the coverage. */
export interface LineOverride {
  environment?: EnvironmentId;
  action?: ActionId;
  prop?: string;
  subject?: string;
  objective?: string;
}

const PROP_SYNONYMS: Record<string, string> = {
  torch: 'torch', 'wall torch': 'torch', flame: 'fire', fire: 'fire', campfire: 'fire',
  'small stone': 'stone', stone: 'stone', boulder: 'stone', rock: 'stone',
  catapult: 'catapult', siege: 'catapult', 'siege engine': 'catapult',
  map: 'map', plans: 'map', parchment: 'map', scroll: 'scroll', letter: 'scroll',
  crown: 'crown', key: 'key', keys: 'key', rope: 'rope', coin: 'chest', gold: 'chest',
  treasure: 'chest', trunk: 'chest', shield: 'shield', sword: 'sword', spear: 'spear',
  flag: 'banner', standard: 'banner', sigil: 'banner', lantern: 'lantern', lamp: 'lantern',
};

const KNOWN_PROPS = new Set([
  ...Object.values(SET_PROP_BANK).flat(),
  'sword', 'shield', 'spear', 'banner', 'chest', 'barrel', 'crate', 'hay', 'lantern', 'anvil', 'forge',
  'table', 'well', 'column', 'fire', 'gull', 'torch', 'catapult', 'stone', 'map', 'crown', 'scroll', 'key', 'rope',
  'desk', 'clipboard', 'lamp', 'streetlight', 'bin', 'register', 'ticket', 'shelf', 'elevator-panel',
  'floor-indicator', 'gauge', 'workbench', 'monitor', 'counter', 'cup', 'bench', 'wheel', 'rock', 'rail-segment',
  'spotlight', 'mic', 'console', 'helmet',
]);

/** Map a model's prop wording onto a prop the renderer can actually build. */
export function normalizeProp(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (PROP_SYNONYMS[key]) return PROP_SYNONYMS[key];
  if (KNOWN_PROPS.has(key)) return key;
  const word = key.split(/\s+/).reverse().find((w) => PROP_SYNONYMS[w] || KNOWN_PROPS.has(w));
  return word ? (PROP_SYNONYMS[word] ?? word) : 'crate';
}

export function directProduction(
  concept: Concept,
  idea: string,
  lines: Array<{ text: string }>,
  cast: CharacterSpec[],
  seed = 1,
  overrides?: Array<LineOverride | null>,
): DirectionResult {
  const world = inferWorld(`${idea} ${concept.logline} ${lines.map((l) => l.text).join(' ')}`);
  const palette = WORLD_SETS[world];
  const used = new Set<string>();
  const envs: EnvironmentId[] = [];
  const shots: Shot[] = [];
  const byLine: Shot[][] = [];
  const subjectWords = new Set(idea.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
  const lead = cast.find((c) => c.role === 'protagonist') ?? cast[0];
  const ally = cast.find((c) => c.id !== lead.id);

  lines.forEach((line, li) => {
    const text = line.text;
    const words = text.trim().split(/\s+/).filter(Boolean);
    const fraction = lines.length <= 1 ? 0 : li / (lines.length - 1);
    const ov = overrides?.[li] ?? null;
    const explicit = ov?.environment ?? environmentInText(text);
    // keep the line's location most of the time, but travel through the world
    let primary: EnvironmentId = explicit ?? palette[(li + Math.floor(seed / 7)) % palette.length];
    if (!explicit) {
      // avoid two beats in a row in exactly the same set unless the line says so
      const prev = shots.length ? shots[shots.length - 1].environment : null;
      if (primary === prev) primary = palette[(li + 1) % palette.length];
    }
    const alt = palette.find((e) => e !== primary) ?? primary;
    const tod = todFor(concept.tone, fraction, text);
    // characters never speak and never just stand: a talking beat becomes a
    // gesture, an idle beat becomes something the audience can see happen
    const planned = ov?.action ?? actionForLine(text, li === 0 ? 'inspect' : 'idle');
    const action = planned === 'talk' ? 'point' : planned === 'idle' ? 'inspect' : planned;
    const expr = expressionFor(text, concept.tone, li);
    const props = ov?.prop ? [normalizeProp(ov.prop)] : propsForLine(primary, text, seed + li);
    const altProps = propsForLine(alt, text, seed + li + 3);
    void altProps;
    const count = words.length >= 10 ? 4 : 3;
    const chunks = wordChunks(words, count);
    // environments for this line: establish the primary, cut away once
    const shotEnvs: EnvironmentId[] = [primary, primary, primary, alt];
    const lineShots: Shot[] = [];
    byLine.push(lineShots);
    void subjectWords;

    const types: Array<{ size: ShotSize; angle: ShotAngle; move: CameraMove; kind: 'establish' | 'action' | 'insert' | 'cutaway' }> = [
      { size: 'wide', angle: li % 3 === 1 ? 'aerial' : li % 2 === 0 ? 'high' : 'eye', move: li % 3 === 0 ? 'pull-out' : 'tracking', kind: 'establish' },
      { size: action === 'sit' || action === 'kneel' || action === 'drive' || action === 'row' ? 'medium' : 'full', angle: action === 'fight' ? 'low' : 'eye', move: li % 2 === 0 ? 'push-in' : 'orbit', kind: 'action' },
      { size: 'closeup', angle: 'eye', move: 'push-in', kind: 'insert' },
      { size: 'wide', angle: li % 4 === 0 ? 'aerial' : 'high', move: 'aerial-drift', kind: 'cutaway' },
    ];

    chunks.forEach(([ws, we], si) => {
      const type = types[Math.min(si, types.length - 1)];
      const env = shotEnvs[Math.min(si, shotEnvs.length - 1)];
      let size = type.size;
      let angle = type.angle;
      let move = type.move;
      let subject: string = lead.id;
      let objective = '';
      let shotAction = action;
      const shotExpr = expr;

      if (ov?.subject === 'ally' && ally) subject = ally.id;

      if (type.kind === 'establish') {
        subject = 'set';
        size = 'wide';
        shotAction = /\b(walk|march|advance|cross|approach|ride|run|charge)\b/i.test(text)
          ? (/run|charge/i.test(text) ? 'run' : 'walk')
          : action;
        objective = `Establish ${env.replace(/-/g, ' ')}; show where this beat happens`;
      } else if (type.kind === 'action') {
        objective = `Stage the action: ${shotAction} while the narration describes it`;
      } else if (type.kind === 'insert') {
        // a tight reaction / hand-on-prop shot, never a floating object: the
        // actor stays in frame and the angle changes every time
        subject = lead.id;
        const mood = li % 5;
        const interact = props.length
          ? ['grab', 'hold', 'inspect', 'point', 'build', 'throw'].includes(shotAction) ? shotAction : 'point'
          : 'inspect';
        if (mood === 0) {
          size = 'full'; angle = 'low'; shotAction = 'walk'; objective = 'Follow the lead moving through the set (world-space walk, side view)';
        } else if (mood === 1) {
          size = 'closeup'; angle = 'high'; shotAction = interact; objective = `Close reaction with the ${props[0]?.replace(/-/g, ' ') ?? 'moment'}`;
        } else if (mood === 2) {
          size = 'medium'; angle = 'eye'; shotAction = interact; objective = `Hands-on beat: ${interact} while the narrator names it`;
        } else if (mood === 3) {
          size = 'full'; angle = 'high'; shotAction = props.length ? 'carry' : 'walk'; objective = 'Overhead-of-action: the lead works at floor level';
        } else {
          size = 'medium'; angle = 'low'; shotAction = interact; objective = 'Low-angle reaction, the set rising behind the lead';
        }
      } else {
        subject = lead.id;
        shotAction = /\b(run|flee|charge|ride)\b/i.test(text) ? 'run' : 'walk';
        objective = `Cut away to ${env.replace(/-/g, ' ')} to give the beat scale and air`;
      }
      if (ov?.objective) objective = `${objective}. ${ov.objective}`;
      if (subject === ally?.id) {
        // keep the ally action on the ally
        shotAction = action;
      }

      // guilt-free variety: no two shots may share the same composition key
      let key = `${env}|${size}|${angle}|${move}|${subject}`;
      let tries = 0;
      const altMoves: CameraMove[] = ['orbit', 'crane-up', 'pan-left', 'crane-down', 'whip-pan', 'dolly-through', 'push-in', 'tracking'];
      const altAngles: ShotAngle[] = ['high', 'low', 'eye', 'overhead'];
      while (used.has(key) && tries < 8) {
        move = altMoves[(tries + li + si) % altMoves.length];
        angle = altAngles[(tries + si) % altAngles.length];
        key = `${env}|${size}|${angle}|${move}|${subject}`;
        tries++;
      }
      used.add(key);

      const id = `sh-${li + 1}-${si + 1}`;
      const shot = stageShot({
        id,
        env,
        tod,
        variation: (seed + li * 3 + si) % 5,
        line: text,
        lineIndex: li,
        tone: concept.tone,
        cast,
        size,
        angle,
        move,
        subject,
        action: shotAction,
        secondaryAction: type.kind === 'action' && /\b(two|both|together|soldiers|guards|army|crew)\b/i.test(text) ? shotAction : undefined,
        expression: shotExpr,
        partner: type.kind === 'action' && li % 2 === 1 && /\b(two|both|together|with|beside|guards|soldiers)\b/i.test(text)
          ? cast.find((c) => c.id !== lead.id)?.id
          : undefined,
        props: type.kind === 'insert' ? props.slice(0, 1) : type.kind === 'establish' ? props.slice(0, 1) : si === 0 ? [] : props,
        objective,
        wordStart: ws,
        wordEnd: we,
        seed: seed + li * 17 + si * 5,
        transitionIn: si === 0 ? (li === 0 ? 'cut' : tod !== 'day' ? 'dissolve' : 'cut') : 'cut',
      });
      shots.push(shot);
      lineShots.push(shot);
      if (!envs.includes(env)) envs.push(env);
    });
  });

  return { shots, byLine, environments: envs };
}

/* ------------------------------------------------------------------ */
/* AI direction: beats in, coverage out                                */
/* ------------------------------------------------------------------ */

/** One directorial decision per narration line. */
export interface AiBeat {
  line: number;
  environment?: string;
  action?: string;
  subject?: string; // lead | ally | set
  prop?: string;
  objective?: string;
}

export interface AiDirection {
  result: DirectionResult | null;
  issues: string[];
}

export const AI_ENVS = new Set<EnvironmentId>([
  ...WORLD_SETS.medieval, ...WORLD_SETS.sea, ...WORLD_SETS.forest, ...WORLD_SETS.frontier,
  ...WORLD_SETS.industrial, ...WORLD_SETS.space, ...WORLD_SETS.modern, 'desert', 'space', 'stage', 'train',
]);

const ACTION_IDS = new Set<string>([
  'idle', 'talk', 'point', 'wave', 'shrug', 'walk', 'run', 'reach', 'hold', 'inspect', 'celebrate', 'panic',
  'sit', 'kneel', 'fall', 'lift', 'press', 'type', 'fight', 'carry', 'grab', 'build', 'drive', 'throw', 'climb', 'row',
]);

/**
 * The model chooses the place, action and object for every beat; the engine
 * turns each beat into 3-4 shots with real camera grammar. This keeps the AI
 * as director while guaranteeing the production standard a small local model
 * could not reliably describe shot by shot.
 *
 * A plan that would put the whole story in one place, or stage every beat as
 * idle, is rejected instead of silently shipped.
 */
export function directWithBeats(
  concept: Concept,
  idea: string,
  lines: Array<{ text: string }>,
  cast: CharacterSpec[],
  beats: unknown,
  seed = 1,
): AiDirection {
  const issues: string[] = [];
  if (!Array.isArray(beats)) return { result: null, issues: ['model returned no beat list'] };
  const byLine = new Map<number, AiBeat>();
  for (const raw of beats) {
    if (!raw || typeof raw !== 'object') continue;
    const b = raw as AiBeat;
    const li = Number(b.line);
    if (!Number.isInteger(li) || li < 0 || li >= lines.length) continue;
    byLine.set(li, b);
  }
  if (byLine.size < lines.length) {
    return { result: null, issues: [`model directed ${byLine.size}/${lines.length} narration lines`] };
  }

  const seen = new Set<EnvironmentId>();
  let physical = 0;
  const overrides: LineOverride[] = lines.map((_, li) => {
    const b = byLine.get(li)!;
    const env = typeof b.environment === 'string' && AI_ENVS.has(b.environment as EnvironmentId)
      ? (b.environment as EnvironmentId)
      : undefined;
    if (env) seen.add(env);
    const action = typeof b.action === 'string' && ACTION_IDS.has(b.action) ? (b.action as ActionId) : undefined;
    if (action && action !== 'idle' && action !== 'talk') physical++;
    return {
      environment: env,
      action,
      subject: b.subject === 'ally' ? 'ally' : b.subject === 'set' ? 'set' : 'lead',
      prop: typeof b.prop === 'string' && !/^\s*(none|nothing|-)?\s*$/i.test(b.prop) ? normalizeProp(b.prop) : undefined,
      objective: typeof b.objective === 'string' ? b.objective.slice(0, 160) : undefined,
    };
  });
  if (seen.size < 3) issues.push(`model used only ${seen.size} distinct set(s); the world needs at least 3`);
  if (physical < Math.ceil(lines.length * 0.5)) {
    issues.push(`model staged physical action on ${physical}/${lines.length} lines; characters must perform the narration`);
  }
  if (issues.length) return { result: null, issues };
  return { result: directProduction(concept, idea, lines, cast, seed, overrides), issues };
}

/** Attach a plan to the storyboard scenes (one narration line per scene). */
export function attachShots(board: Storyboard): DirectionResult {
  const byLine = board.scenes.map((scene) => scene.shots);
  const shots = byLine.flat();
  return { shots, byLine, environments: [...new Set(shots.map((s) => s.environment))] };
}

export function sceneCoverageIssues(scene: Scene): string[] {
  const words = scene.narration.text.trim().split(/\s+/).filter(Boolean).length;
  const covered = new Array<number>(words).fill(0);
  for (const shot of scene.shots) for (let w = shot.wordStart; w < Math.min(shot.wordEnd, words); w++) covered[w]++;
  return covered.some((n) => n === 0) ? [`scene ${scene.id} has narration words no shot covers`] : [];
}

export { wordChunks };
