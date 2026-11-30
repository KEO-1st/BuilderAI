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
  'fall',
  'lift',
  'press',
  'type',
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
]);
export type CameraMove = z.infer<typeof CameraMove>;

export const ShotSize = z.enum(['wide', 'medium', 'closeup', 'extreme-closeup']);
export type ShotSize = z.infer<typeof ShotSize>;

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
  /** seconds relative to scene start */
  start: z.number().min(0),
  duration: z.number().min(0.2).max(20),
  /** loop walking/running cycles */
  loop: z.boolean().default(false),
  target: z.string().optional().describe('prop or character id the action aims at'),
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
  /** optional explicit focus point in world space */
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
  narration: z.object({
    text: z.string(),
    /** speaking character, or narrator when omitted */
    speaker: z.string().optional(),
  }),
  sfx: z.array(SfxCue).default([]),
  transitionIn: z.enum(['cut', 'fade', 'dip']).default('cut'),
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
  for (const scene of sb.scenes) {
    if (seen.has(scene.id)) {
      issues.push({ level: 'error', path: `scenes.${scene.id}`, message: 'Duplicate scene id' });
    }
    seen.add(scene.id);
    if (!scene.narration.text.trim()) {
      issues.push({ level: 'error', path: `scenes.${scene.id}.narration`, message: 'Empty narration line' });
    }
    for (const a of scene.actors) {
      if (!ids.has(a.characterId)) {
        issues.push({
          level: 'error',
          path: `scenes.${scene.id}.actors`,
          message: `Unknown character "${a.characterId}"`,
        });
      }
    }
    if (scene.narration.speaker && !ids.has(scene.narration.speaker)) {
      issues.push({
        level: 'error',
        path: `scenes.${scene.id}.narration.speaker`,
        message: `Unknown speaker "${scene.narration.speaker}"`,
      });
    }
    for (const cue of [...scene.actions, ...scene.expressions]) {
      if (!ids.has(cue.characterId)) {
        issues.push({
          level: 'error',
          path: `scenes.${scene.id}`,
          message: `Cue references unknown character "${cue.characterId}"`,
        });
      }
      if (cue.start + cue.duration > scene.duration + 0.01) {
        issues.push({
          level: 'warning',
          path: `scenes.${scene.id}`,
          message: `Cue overruns scene by ${(cue.start + cue.duration - scene.duration).toFixed(2)}s`,
        });
      }
    }
    if (scene.actors.length === 0) {
      issues.push({
        level: 'warning',
        path: `scenes.${scene.id}.actors`,
        message: 'Scene has no characters; animation review will flag empty staging',
      });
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
