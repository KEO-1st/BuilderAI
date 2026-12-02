import type { Storyboard } from '../schema';
import type { CaptionCue } from '../anim/captions';

export interface ShotTiming {
  shotId: string;
  /** seconds from the start of the narration scene */
  start: number;
  duration: number;
}

export interface SceneTiming {
  sceneId: string;
  start: number;
  duration: number;
  captions: CaptionCue[];
  /** shot boundaries, snapped to the measured narration words */
  shots?: ShotTiming[];
  /** true when this line has its own narration audio in the mix */
  narrated?: boolean;
  /** RMS speech envelope, one value per rendered frame, 0..1 */
  envelope: number[];
}

export interface RenderPayload {
  storyboard: Storyboard;
  timings: SceneTiming[];
  width: number;
  height: number;
  fps: number;
  seed: number;
  /** QA correction knobs (e.g. exposure lift after a dark render) */
  options?: { exposure?: number; transitions?: boolean; characterStyle?: 'card' | 'primitive' };
}

export interface RenderResult {
  frames: number;
  duration: number;
  fps: number;
  width: number;
  height: number;
  elapsedMs: number;
  provider: string;
  webgl: string;
}
