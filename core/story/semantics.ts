import type { ActionId, CameraMove, EnvironmentId, ExpressionId, ShotSize } from '../schema';

/**
 * Narration → visuals.
 *
 * The previous staging chose actions by story beat index, which is why an
 * elevator story could cut to unrelated exercise animations. Every line is now
 * scanned for concrete subjects and verbs, and the scene is built from what the
 * line actually talks about.
 */

export interface Topic {
  id: string;
  words: string[];
  environment: EnvironmentId;
  props: string[];
  actions: ActionId[];
  expressions: ExpressionId[];
  /** what the shot must communicate */
  objective: string;
  /** short noun used in objectives */
  noun: string;
}

const TOPICS: Topic[] = [
  {
    id: 'elevator',
    words: ['elevator', 'lift', 'shaft', 'button', 'floor', 'ding', 'cable', 'hoist', 'counterweight', 'cabin'],
    environment: 'elevator',
    props: ['elevator-panel', 'floor-indicator'],
    actions: ['press', 'inspect', 'reach', 'talk'],
    expressions: ['confused', 'determined', 'surprised'],
    objective: 'show the elevator car, its panel and the machinery behind the hum',
    noun: 'elevator panel',
  },
  {
    id: 'space',
    words: ['space', 'astronaut', 'orbit', 'station', 'gravity', 'earth', 'satellite', 'rocket', 'vacuum', 'nasa', 'cosmonaut'],
    environment: 'space',
    props: ['console', 'helmet', 'gauge'],
    actions: ['reach', 'hold', 'inspect', 'talk'],
    expressions: ['surprised', 'determined', 'confused'],
    objective: 'use the capsule interior and the void outside to sell the location',
    noun: 'airlock panel',
  },
  {
    id: 'train',
    words: ['train', 'rail', 'track', 'locomotive', 'carriage', 'conductor', 'wheel', 'sleeper', 'steam', 'coach', 'tunnel'],
    environment: 'train',
    props: ['wheel', 'bench', 'gauge'],
    actions: ['inspect', 'hold', 'walk', 'point'],
    expressions: ['confused', 'determined', 'happy'],
    objective: 'frame the train hardware and the carriage interior around the line',
    noun: 'rail wheel',
  },
  {
    id: 'money',
    words: ['lottery', 'ticket', 'cashier', 'money', 'million', 'prize', 'scratch', 'store', 'cash', 'jackpot', 'customer', 'register'],
    environment: 'store',
    props: ['register', 'ticket', 'shelf'],
    actions: ['press', 'hold', 'inspect', 'talk'],
    expressions: ['happy', 'surprised', 'confused'],
    objective: 'stage the counter, the register and the tickets the line mentions',
    noun: 'lottery ticket',
  },
  {
    id: 'science',
    words: ['manual', 'gauge', 'machine', 'experiment', 'measure', 'pressure', 'system', 'sensor', 'valve', 'rule', 'engineering', 'engineer'],
    environment: 'lab',
    props: ['gauge', 'workbench', 'monitor'],
    actions: ['inspect', 'type', 'press', 'hold'],
    expressions: ['confused', 'determined', 'surprised'],
    objective: 'make the machinery and its readings the subject of the shot',
    noun: 'control panel',
  },
  {
    id: 'office',
    words: ['office', 'desk', 'paperwork', 'manager', 'meeting', 'shift', 'building', 'report', 'form', 'waiting', 'line'],
    environment: 'room',
    props: ['desk', 'clipboard', 'lamp'],
    actions: ['type', 'hold', 'shrug', 'walk'],
    expressions: ['neutral', 'confused', 'sad'],
    objective: 'show the workplace and the object being discussed',
    noun: 'desk',
  },
  {
    id: 'kitchen',
    words: ['kitchen', 'fridge', 'cook', 'food', 'kettle', 'sink', 'dinner', 'coffee', 'cup'],
    environment: 'kitchen',
    props: ['counter', 'cup'],
    actions: ['hold', 'reach', 'inspect'],
    expressions: ['happy', 'confused', 'surprised'],
    objective: 'use the kitchen counter and small props as the focus',
    noun: 'counter',
  },
  {
    id: 'street',
    words: ['street', 'city', 'neighbour', 'neighbor', 'news', 'traffic', 'outside', 'road', 'crowd', 'police', 'building'],
    environment: 'street',
    props: ['streetlight', 'bin'],
    actions: ['walk', 'run', 'point', 'talk'],
    expressions: ['surprised', 'determined', 'happy'],
    objective: 'open the shot onto the street and the building facade',
    noun: 'street',
  },
  {
    id: 'desert',
    words: ['desert', 'canyon', 'sand', 'horizon', 'heat', 'dust', 'outback', 'mesa'],
    environment: 'desert',
    props: ['rock', 'rail-segment'],
    actions: ['walk', 'inspect', 'point'],
    expressions: ['determined', 'surprised', 'neutral'],
    objective: 'establish scale with the canyon and the hardware in the sand',
    noun: 'canyon rail line',
  },
  {
    id: 'stage',
    words: ['stage', 'audience', 'crowd', 'presentation', 'show', 'applause', 'speech', 'mic', 'spotlight'],
    environment: 'stage',
    props: ['spotlight', 'mic'],
    actions: ['wave', 'talk', 'point'],
    expressions: ['happy', 'surprised', 'determined'],
    objective: 'play the moment to the audience in the room',
    noun: 'stage',
  },
];

const VERBS: Array<{ words: string[]; action: ActionId; grip?: number }> = [
  { words: ['press', 'push', 'hit', 'poke', 'jab', 'tap', 'button'], action: 'press' },
  { words: ['read', 'check', 'read', 'study', 'inspect', 'look', 'examine', 'notice', 'find'], action: 'inspect' },
  { words: ['hold', 'carry', 'grab', 'take', 'lift', 'pick'], action: 'hold' },
  { words: ['walk', 'cross', 'leave', 'enter', 'head', 'step'], action: 'walk' },
  { words: ['run', 'sprint', 'hurry', 'chase', 'escape', 'rush'], action: 'run' },
  { words: ['point', 'show', 'explain'], action: 'point' },
  { words: ['wave', 'greet', 'hello'], action: 'wave' },
  { words: ['shrug', 'guess', 'maybe', 'nobody knows'], action: 'shrug' },
  { words: ['grab', 'reach', 'stretch', 'pull'], action: 'reach' },
  { words: ['build', 'fix', 'repair', 'assemble', 'work on'], action: 'lift' },
  { words: ['celebrate', 'win', 'cheer', 'works'], action: 'celebrate' },
  { words: ['panic', 'scream', 'worry', 'alarm', 'emergency'], action: 'panic' },
  { words: ['sit', 'wait', 'rest'], action: 'sit' },
  { words: ['fall', 'drop', 'collapse', 'trip'], action: 'fall' },
  { words: ['talk', 'say', 'tell', 'ask', 'call'], action: 'talk' },
  { words: ['look', 'watch', 'stare', 'see'], action: 'inspect' },
];

export interface VisualIntent {
  topic: Topic | null;
  environment?: EnvironmentId;
  props: string[];
  action: ActionId | null;
  expression: ExpressionId | null;
  objective: string;
  entities: string[];
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** Best topic for a narration line, with a light recency bias toward earlier words. */
export function analyzeLine(text: string): VisualIntent {
  const tokens = tokenize(text);
  const joined = ` ${tokens.join(' ')} `;
  let best: { topic: Topic; score: number; hits: string[] } | null = null;
  for (const topic of TOPICS) {
    const hits: string[] = [];
    let score = 0;
    for (const word of topic.words) {
      // plural/inflected forms must match: "elevators" -> elevator
      const re = new RegExp(`\\b${word}(s|es|ed|ing)?\\b`, 'i');
      const m = re.exec(tokens.join(' '));
      if (m) {
        hits.push(word);
        const idx = m.index;
        // longer words are more specific ("cashier" beats "shift"), and
        // earlier mentions matter slightly more
        score += 1 + Math.min(2, word.length * 0.18) + Math.max(0, 0.4 - idx / Math.max(1, joined.length)) * 0.5;
      }
    }
    if (score > 0 && (!best || score > best.score)) best = { topic, score, hits };
  }

  let action: ActionId | null = null;
  for (const verb of VERBS) {
    if (verb.words.some((w) => new RegExp(`\\b${w}(s|es|ed|ing)?\\b`, 'i').test(joined))) {
      action = verb.action;
      break;
    }
  }

  const exprs = best ? best.topic.expressions : [];
  return {
    topic: best?.topic ?? null,
    environment: best?.topic.environment,
    props: best?.topic.props.slice(0, 2) ?? [],
    action,
    expression: exprs.length ? exprs[Math.min(exprs.length - 1, 1)] : null,
    objective: best ? best.topic.objective : '',
    entities: best?.hits ?? [],
  };
}

/** Staging hints that make a line shoot like a shot list rather than a pose. */
export interface ShotHint {
  shot: ShotSize;
  move: CameraMove;
}

export function shotForIntent(intent: VisualIntent, role: string): ShotHint {
  const hasProp = intent.props.length > 0;
  switch (role) {
    case 'hook':
      return { shot: hasProp ? 'medium' : 'closeup', move: 'push-in' };
    case 'setup':
      return { shot: 'wide', move: 'pan-right' };
    case 'turn':
      return { shot: hasProp ? 'medium' : 'wide', move: 'orbit' };
    case 'complication':
      return { shot: 'medium', move: 'handheld' };
    case 'escalation':
      return { shot: 'wide', move: 'crane-up' };
    case 'escalation2':
      return { shot: 'medium', move: 'orbit' };
    case 'lowpoint':
      return { shot: 'medium', move: 'tilt-down' };
    case 'payoff':
      return { shot: 'medium', move: 'pull-out' };
    case 'payoff2':
      return { shot: 'closeup', move: 'push-in' };
    default:
      return { shot: 'medium', move: 'static' };
  }
}

export { TOPICS };
