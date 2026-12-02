import { z } from 'zod';

/**
 * BuilderAI storyboard intermediate representation (IR).
 *
 * Everything downstream (animation engine, audio, captions, QA) consumes this
 * validated structure. The AI layer never emits executable renderer code.
 */

export const ASPECT_SHORTS = 'shorts' as const;
export const ASPECT_LONG = 'long' as const;

export const EnvironmentId = z.enum([
  'room',
  'street',
  'space',
  'train',
  'stage',
  'lab',
  'desert',
  'kitchen',
  'elevator',
  'store',
  // cinematic set bank: the world of the story is built from these
  'castle',
  'castle-wall',
  'village',
  'market',
  'harbor',
  'battlefield',
  'throne-hall',
  'workshop',
  'forest',
  'bridge',
  'house',
  'temple',
]);
export type EnvironmentId = z.infer<typeof EnvironmentId>;

export const TimeOfDay = z.enum(['day', 'dusk', 'night']);
export type TimeOfDay = z.infer<typeof TimeOfDay>;

export const ExpressionId = z.enum([
  'neutral',
  'happy',
  'sad',
  'angry',
  'surprised',
  'scared',
  'confused',
  'determined',
]);
export type ExpressionId = z.infer<typeof ExpressionId>;

export const ActionId = z.enum([
  'idle',
  'talk',
  'point',
  'wave',
  'shrug',
  'walk',
  'run',
  'reach',
  'hold',
  'inspect',
  'celebrate',
  'panic',
  'sit',
  'kneel',
  'fall',
  'lift',
  'press',
  'type',
  'fight',
  'carry',
  'grab',
  'build',
  'drive',
  'throw',
  'climb',
  'row',
]);
export type ActionId = z.infer<typeof ActionId>;

export const CameraMove = z.enum([
  'static',
  'push-in',
  'pull-out',
  'pan-left',
  'pan-right',
  'tilt-up',
  'tilt-down',
  'orbit',
  'handheld',
  'crane-up',
  'crane-down',
  'tracking',
  'aerial-drift',
  'whip-pan',
  'dolly-through',
]);
export type CameraMove = z.infer<typeof CameraMove>;

export const ShotSize = z.enum(['wide', 'full', 'medium', 'closeup', 'extreme-closeup']);
export type ShotSize = z.infer<typeof ShotSize>;

/** Where the camera sits relative to the framed subject. */
export const ShotAngle = z.enum(['eye', 'low', 'high', 'overhead', 'aerial']);
export type ShotAngle = z.infer<typeof ShotAngle>;

export const SfxId = z.enum([
  'whoosh',
  'pop',
  'thud',
  'sparkle',
  'alarm',
  'door',
  'rumble',
  'click',
  'cash',
  'engine',
  'hit',
  'crowd',
]);
export type SfxId = z.infer<typeof SfxId>;

export const Palette = z.object({
  skin: z.string().describe('hex color'),
  outfit: z.string(),
  accent: z.string(),
  hair: z.string(),
});
export type Palette = z.infer<typeof Palette>;

export const CharacterSpec = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(['protagonist', 'ally', 'antagonist', 'extra']),
  appearance: z.object({
    headShape: z.enum(['round', 'oval', 'boxy', 'heart']).default('round'),
    bodyType: z.enum(['slim', 'sturdy', 'tall', 'small']).default('slim'),
    height: z.number().min(0.8).max(1.35).default(1),
    palette: Palette,
    hair: z.enum(['none', 'tuft', 'bun', 'crop', 'spiky', 'bob']).default('tuft'),
    accessory: z.enum(['none', 'glasses', 'hat', 'cap', 'headphones', 'badge']).default('none'),
    eyeStyle: z.enum(['dot', 'round', 'oval']).default('round'),
    hasMoustache: z.boolean().default(false),
    hasBeard: z.boolean().default(false),
    costume: z.enum(['casual', 'worker', 'conductor', 'scientist', 'cashier', 'astronaut', 'uniform']).default('casual'),
    hat: z.enum(['none', 'cap', 'conductor', 'hardhat', 'beanie']).default('none'),
  }),
});
export type CharacterSpec = z.infer<typeof CharacterSpec>;

export const ActorPlacement = z.object({
  characterId: z.string(),
  x: z.number().min(-6).max(6).default(0),
  z: z.number().min(-4).max(4).default(0),
  facing: z.number().default(0),
  scale: z.number().min(0.5).max(2).default(1),
  /** optional anchor role used by camera framing, e.g. subject */
  focus: z.boolean().default(false),
});
export type ActorPlacement = z.infer<typeof ActorPlacement>;

export const ActionCue = z.object({
  characterId: z.string(),
  action: ActionId,
  /** seconds relative to shot start */
  start: z.number().min(0),
  duration: z.number().min(0.2).max(20),
  /** loop walking/running cycles */
  loop: z.boolean().default(false),
  target: z.string().optional().describe('prop or character id the action aims at'),
  /** walk/run destination in set space (world-space travel, not walking in place) */
  toX: z.number().optional(),
  toZ: z.number().optional(),
});
export type ActionCue = z.infer<typeof ActionCue>;

export const ExpressionCue = z.object({
  characterId: z.string(),
  expression: ExpressionId,
  start: z.number().min(0),
  duration: z.number().min(0.2).max(20),
});
export type ExpressionCue = z.infer<typeof ExpressionCue>;

export const CameraCue = z.object({
  move: CameraMove.default('static'),
  shot: ShotSize.default('medium'),
  angle: ShotAngle.default('eye'),
  /** camera azimuth around the framed subject, degrees; 0 = in front of them */
  azimuth: z.number().default(0),
  /** character id to frame, or 'set' to frame the whole location */
  subject: z.string().default('set'),
  /** second character for an over-the-shoulder / two-shot composition */
  partner: z.string().optional(),
  /** optional explicit focus point in world space (used when subject is 'set') */
  focusX: z.number().default(0),
  focusY: z.number().default(1.1),
  focusZ: z.number().default(0),
  /** optional dolly point the camera moves toward over the scene */
  toX: z.number().optional(),
  toY: z.number().optional(),
  toZ: z.number().optional(),
  fov: z.number().min(18).max(80).optional(),
});
export type CameraCue = z.infer<typeof CameraCue>;

export const LightingCue = z.object({
  mood: z.enum(['warm', 'cool', 'dramatic', 'moonlit', 'neutral', 'sunset', 'clinical']).default('neutral'),
  keyIntensity: z.number().min(0).max(3).default(1.2),
  ambientIntensity: z.number().min(0).max(2).default(0.6),
  rimIntensity: z.number().min(0).max(3).default(0.8),
});
export type LightingCue = z.infer<typeof LightingCue>;

export const PropSpec = z.object({
  id: z.string(),
  kind: z.string(),
  x: z.number().default(0),
  y: z.number().default(0),
  z: z.number().default(0),
  rotation: z.number().default(0),
  scale: z.number().default(1),
});
export type PropSpec = z.infer<typeof PropSpec>;

export const SfxCue = z.object({
  sound: SfxId,
  characterId: z.string().optional(),
  at: z.number().min(0),
  gain: z.number().min(0).max(1).default(0.5),
});
export type SfxCue = z.infer<typeof SfxCue>;

/**
 * One camera setup: the production unit. A narration line is broken into
 * several shots, each with its own set, staging, camera and action. The words
 * it covers anchor it to the voiceover (wordStart is inclusive, wordEnd is the
 * first word NOT covered, so the shots of a scene tile its words exactly).
 */
export const Shot = z.object({
  id: z.string(),
  wordStart: z.number().int().min(0).default(0),
  wordEnd: z.number().int().min(1).default(1),
  environment: EnvironmentId,
  timeOfDay: TimeOfDay.default('day'),
  variation: z.number().int().default(0),
  lighting: LightingCue.prefault({}),
  camera: CameraCue.prefault({}),
  actors: z.array(ActorPlacement).min(0).max(6).default([]),
  actions: z.array(ActionCue).default([]),
  expressions: z.array(ExpressionCue).default([]),
  props: z.array(PropSpec).default([]),
  /** one sentence describing what this shot must communicate */
  objective: z.string().default(''),
  sfx: z.array(SfxCue).default([]),
  transitionIn: z.enum(['cut', 'fade', 'dip', 'dissolve', 'whip']).default('cut'),
});
export type Shot = z.infer<typeof Shot>;

export const Scene = z.object({
  id: z.string(),
  /** planned duration before narration fitting; the pipeline re-times scenes */
  duration: z.number().min(1).max(60).default(6),
  environment: EnvironmentId,
  timeOfDay: TimeOfDay.default('day'),
  /** environment variation seed for prop/decoration layout */
  variation: z.number().int().default(0),
  lighting: LightingCue.prefault({}),
  camera: CameraCue.prefault({}),
  actors: z.array(ActorPlacement).min(0).max(4).default([]),
  actions: z.array(ActionCue).default([]),
  expressions: z.array(ExpressionCue).default([]),
  props: z.array(PropSpec).default([]),
  /** one sentence describing what the shot must communicate */
  objective: z.string().default(''),
  /**
   * Narration is voiceover only. There is deliberately no speaker/lip-sync
   * field: characters are silent actors and the narrator is not in the scene.
   */
  narration: z.object({ text: z.string() }),
  sfx: z.array(SfxCue).default([]),
  transitionIn: z.enum(['cut', 'fade', 'dip']).default('cut'),
  /** the shot list; when empty the legacy scene staging is rendered as one shot */
  shots: z.array(Shot).default([]),
});
export type Scene = z.infer<typeof Scene>;

export const CaptionStyle = z.object({
  mode: z.enum(['word', 'line', 'none']).default('word'),
  y: z.number().min(0.2).max(0.95).default(0.78),
  fontSize: z.number().min(30).max(140).default(76),
  uppercase: z.boolean().default(true),
  strokeWidth: z.number().min(0).max(20).default(10),
});
export type CaptionStyle = z.infer<typeof CaptionStyle>;

export const Storyboard = z.object({
  version: z.literal(1),
  meta: z.object({
    title: z.string(),
    conceptId: z.string(),
    logline: z.string(),
    aspect: z.enum([ASPECT_SHORTS, ASPECT_LONG]),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    fps: z.number().int().positive(),
    style: z.object({
      palette: z.enum(['night-city', 'sunset-warm', 'clinical', 'storybook', 'neon-dusk']).default('night-city'),
      lineArt: z.boolean().default(true),
      grain: z.number().min(0).max(1).default(0.25),
      vignette: z.number().min(0).max(1).default(0.45),
    }),
    music: z.enum(['none', 'curious', 'driving', 'warm', 'tense']).default('curious'),
  }),
  characters: z.array(CharacterSpec).min(1),
  scenes: z.array(Scene).min(1),
  captions: CaptionStyle.prefault({}),
});
export type Storyboard = z.infer<typeof Storyboard>;

export interface Concept {
  id: string;
  title: string;
  logline: string;
  hook: string;
  twist: string;
  tone: 'deadpan' | 'wonder' | 'absurd' | 'warm' | 'tense';
  visualStyle: string;
  beats: string[];
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  path: string;
  message: string;
}

export const ConceptSchema = z.object({
  id: z.string(),
  title: z.string().min(3),
  logline: z.string().min(10),
  hook: z.string().min(5),
  twist: z.string().min(5),
  tone: z.enum(['deadpan', 'wonder', 'absurd', 'warm', 'tense']),
  visualStyle: z.string(),
  beats: z.array(z.string()).min(4),
});

/** Validate a raw storyboard object and add semantic checks. */
export function validateStoryboard(input: unknown): { ok: boolean; issues: ValidationIssue[]; data?: Storyboard } {
  const issues: ValidationIssue[] = [];
  const parsed = Storyboard.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({ level: 'error', path: issue.path.join('.'), message: issue.message });
    }
    return { ok: false, issues };
  }
  const sb = parsed.data;
  const ids = new Set(sb.characters.map((c) => c.id));
  if (ids.size !== sb.characters.length) {
    issues.push({ level: 'error', path: 'characters', message: 'Duplicate character ids' });
  }
  const seen = new Set<string>();
  const shotIds = new Set<string>();
  for (const scene of sb.scenes) {
    if (seen.has(scene.id)) {
      issues.push({ level: 'error', path: `scenes.${scene.id}`, message: 'Duplicate scene id' });
    }
    seen.add(scene.id);
    if (!scene.narration.text.trim()) {
      issues.push({ level: 'error', path: `scenes.${scene.id}.narration`, message: 'Empty narration line' });
    }
    const words = scene.narration.text.trim().split(/\s+/).filter(Boolean).length;
    const checkStaging = (where: string, actors: typeof scene.actors, actions: typeof scene.actions, expressions: typeof scene.expressions) => {
      for (const a of actors) {
        if (!ids.has(a.characterId)) {
          issues.push({ level: 'error', path: `${where}.actors`, message: `Unknown character "${a.characterId}"` });
        }
      }
      for (const cue of [...actions, ...expressions]) {
        if (!ids.has(cue.characterId)) {
          issues.push({ level: 'error', path: where, message: `Cue references unknown character "${cue.characterId}"` });
        }
      }
    };
    checkStaging(`scenes.${scene.id}`, scene.actors, scene.actions, scene.expressions);
    if (scene.actors.length === 0) {
      issues.push({
        level: 'warning',
        path: `scenes.${scene.id}.actors`,
        message: 'Scene has no characters; animation review will flag empty staging',
      });
    }
    for (const shot of scene.shots) {
      if (shotIds.has(shot.id)) {
        issues.push({ level: 'error', path: `shots.${shot.id}`, message: 'Duplicate shot id' });
      }
      shotIds.add(shot.id);
      if (shot.wordEnd <= shot.wordStart || shot.wordEnd > Math.max(1, words)) {
        issues.push({
          level: 'error',
          path: `scenes.${scene.id}.shots.${shot.id}`,
          message: `Word range ${shot.wordStart}-${shot.wordEnd} does not fit a ${words}-word line`,
        });
      }
      checkStaging(`scenes.${scene.id}.shots.${shot.id}`, shot.actors, shot.actions, shot.expressions);
    }
    if (scene.shots.length > 0) {
      const covered = new Array<number>(words).fill(0);
      for (const shot of scene.shots) {
        for (let w = shot.wordStart; w < Math.min(shot.wordEnd, words); w++) covered[w]++;
      }
      if (covered.some((n) => n === 0)) {
        issues.push({
          level: 'warning',
          path: `scenes.${scene.id}.shots`,
          message: 'Shot word ranges do not cover the whole narration line',
        });
      }
    }
  }
  const total = sb.scenes.reduce((acc, s) => acc + s.duration, 0);
  if (sb.meta.aspect === ASPECT_SHORTS && (total < 45 || total > 75)) {
    issues.push({
      level: 'warning',
      path: 'scenes',
      message: `Planned runtime ${total.toFixed(1)}s is outside the 45-75s Shorts window`,
    });
  }
  return { ok: !issues.some((i) => i.level === 'error'), issues, data: sb };
}

export function totalDuration(sb: Storyboard): number {
  return sb.scenes.reduce((acc, s) => acc + s.duration, 0);
}
