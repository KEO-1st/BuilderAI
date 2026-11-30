import type { ExpressionId } from '../schema';
import { clamp, lerp, smoothstep } from './math';

/**
 * Facial rig. The face is a transparent canvas mapped onto a curved cap on the
 * front of the head, redrawn every frame: eyelids, pupils, brows and mouth are
 * independently animated, which is what makes the character act rather than
 * just move.
 */

export interface FaceParams {
  eyeOpen: number; // 0 closed .. 1 open .. 1.4 wide
  browRaise: number; // -0.4 .. 0.9
  browAngle: number; // -0.8 inner-up .. 0.9 inner-down (angry)
  mouthCurve: number; // -1 frown .. 1 smile
  mouthOpen: number; // 0 .. 1
  mouthWidth: number; // 0.8 .. 1.2
  pupilX: number; // -1 .. 1
  pupilY: number; // -0.6 .. 0.6
  blush: number; // 0 .. 1
}

export const NEUTRAL_FACE: FaceParams = {
  eyeOpen: 1,
  browRaise: 0,
  browAngle: 0,
  mouthCurve: 0.12,
  mouthOpen: 0,
  mouthWidth: 1,
  pupilX: 0,
  pupilY: 0,
  blush: 0,
};

const EXPRESSIONS: Record<ExpressionId, Partial<FaceParams>> = {
  neutral: {},
  happy: { eyeOpen: 0.72, browRaise: 0.18, browAngle: -0.15, mouthCurve: 0.95, mouthOpen: 0.12, blush: 0.35 },
  sad: { eyeOpen: 0.8, browRaise: -0.12, browAngle: -0.65, mouthCurve: -0.75, mouthWidth: 0.92 },
  angry: { eyeOpen: 0.68, browRaise: -0.3, browAngle: 0.8, mouthCurve: -0.5, mouthWidth: 1.12 },
  surprised: { eyeOpen: 1.42, browRaise: 0.75, mouthCurve: 0, mouthOpen: 0.55, mouthWidth: 0.8 },
  scared: { eyeOpen: 1.28, browRaise: 0.55, browAngle: -0.35, mouthCurve: -0.45, mouthOpen: 0.32, mouthWidth: 0.85 },
  confused: { eyeOpen: 0.95, browRaise: 0.12, browAngle: 0.1, mouthCurve: -0.2, mouthWidth: 0.88, pupilX: 0.35 },
  determined: { eyeOpen: 0.86, browRaise: -0.16, browAngle: 0.45, mouthCurve: -0.15, mouthWidth: 1.05 },
};

export function expressionTarget(id: ExpressionId): FaceParams {
  return { ...NEUTRAL_FACE, ...EXPRESSIONS[id] };
}

export function blendFace(a: FaceParams, b: FaceParams, w: number): FaceParams {
  const t = smoothstep(w);
  return {
    eyeOpen: lerp(a.eyeOpen, b.eyeOpen, t),
    browRaise: lerp(a.browRaise, b.browRaise, t),
    browAngle: lerp(a.browAngle, b.browAngle, t),
    mouthCurve: lerp(a.mouthCurve, b.mouthCurve, t),
    mouthOpen: lerp(a.mouthOpen, b.mouthOpen, t),
    mouthWidth: lerp(a.mouthWidth, b.mouthWidth, t),
    pupilX: lerp(a.pupilX, b.pupilX, t),
    pupilY: lerp(a.pupilY, b.pupilY, t),
    blush: lerp(a.blush, b.blush, t),
  };
}

export interface FaceStyle {
  ink: string;
  skin: string;
  moustache: boolean;
  beard: boolean;
  eyeStyle: 'dot' | 'round' | 'oval';
}

export class FaceTexture {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private readonly size = 512;

  constructor(private style: FaceStyle) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.size;
    this.canvas.height = this.size;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable for face texture');
    this.ctx = ctx;
    this.draw(NEUTRAL_FACE, 0, 0, 0, 0);
  }

  draw(p: FaceParams, blink: number, talk: number, gazeX: number, gazeY: number) {
    const c = this.ctx;
    const S = this.size;
    c.clearRect(0, 0, S, S);

    const ink = this.style.ink;
    const eyeY = S * 0.44;
    const eyeDX = S * 0.155;
    const eyeR = S * 0.062;
    const open = clamp(p.eyeOpen, 0, 1.5);
    const lid = clamp(open * (1 - blink * 0.97), 0, 1.45);

    // --- eyes -------------------------------------------------------------
    for (const side of [-1, 1] as const) {
      const cx = S / 2 + side * eyeDX;
      const rx = eyeR * (this.style.eyeStyle === 'oval' ? 0.92 : 1.02);
      const ry = eyeR * (this.style.eyeStyle === 'dot' ? 0.92 : 1.08) * lid;
      c.save();
      c.translate(cx, eyeY);
      if (this.style.eyeStyle === 'dot') {
        c.fillStyle = ink;
        c.beginPath();
        c.ellipse(0, 0, rx, Math.max(1, ry), 0, 0, Math.PI * 2);
        c.fill();
      } else {
        // sclera + pupil: reads clearly at thumbnail size and sells expressions
        c.fillStyle = '#fffaf2';
        c.beginPath();
        c.ellipse(0, 0, rx, Math.max(0.8, ry), 0, 0, Math.PI * 2);
        c.fill();
        const pupilR = this.style.eyeStyle === 'oval' ? 0.5 : 0.42;
        c.fillStyle = ink;
        c.beginPath();
        c.ellipse(
          clamp(gazeX, -1, 1) * rx * 0.42,
          clamp(gazeY, -1, 1) * ry * 0.35,
          rx * pupilR + rx * 0.08,
          Math.max(1, ry * (pupilR + 0.1)),
          0,
          0,
          Math.PI * 2,
        );
        c.fill();
        // catchlight
        c.fillStyle = 'rgba(255,255,255,0.85)';
        c.beginPath();
        c.arc(-rx * 0.18, -ry * 0.22, Math.max(0.8, rx * 0.13), 0, Math.PI * 2);
        c.fill();
      }
      // eyelid line when partially closed
      if (lid < 0.75 && lid > 0.08) {
        c.strokeStyle = ink;
        c.lineWidth = S * 0.012;
        c.beginPath();
        c.moveTo(-rx, -ry * 0.1);
        c.quadraticCurveTo(0, -ry * 1.9, rx, -ry * 0.1);
        c.stroke();
      }
      c.restore();
    }

    // --- brows ------------------------------------------------------------
    for (const side of [-1, 1] as const) {
      const cx = S / 2 + side * eyeDX;
      const by = eyeY - eyeR * 3.0 - p.browRaise * S * 0.055;
      const tilt = p.browAngle * side;
      c.save();
      c.translate(cx, by);
      c.rotate(tilt * 0.5);
      c.strokeStyle = ink;
      c.lineWidth = S * 0.021;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-eyeR * 0.95, 0);
      c.quadraticCurveTo(0, -S * 0.018, eyeR * 0.95, 0);
      c.stroke();
      c.restore();
    }

    // --- nose -------------------------------------------------------------
    c.strokeStyle = 'rgba(90,55,40,0.55)';
    c.lineWidth = S * 0.013;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(S / 2 + S * 0.012, S * 0.55);
    c.quadraticCurveTo(S / 2 + S * 0.03, S * 0.585, S / 2 + S * 0.006, S * 0.59);
    c.stroke();

    // --- blush ------------------------------------------------------------
    if (p.blush > 0.02) {
      c.globalAlpha = clamp(p.blush, 0, 1) * 0.35;
      c.fillStyle = '#d96a6a';
      for (const side of [-1, 1] as const) {
        c.beginPath();
        c.ellipse(S / 2 + side * S * 0.26, eyeY + S * 0.09, S * 0.055, S * 0.028, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    }

    // --- mouth ------------------------------------------------------------
    const mw = S * 0.075 * p.mouthWidth;
    const mouthY = S * 0.635;
    c.save();
    c.translate(S / 2, mouthY);
    c.strokeStyle = ink;
    c.fillStyle = ink;
    c.lineWidth = S * 0.016;
    c.lineCap = 'round';
    const mouthOpen = clamp(Math.max(p.mouthOpen, talk), 0, 1);
    if (mouthOpen > 0.12) {
      const h = S * (0.02 + mouthOpen * 0.075);
      c.beginPath();
      c.ellipse(0, 0, mw * (0.75 + mouthOpen * 0.35), h, 0, 0, Math.PI * 2);
      c.fill();
      // tongue/highlight for open mouths
      if (mouthOpen > 0.32) {
        c.fillStyle = '#7d3b3b';
        c.beginPath();
        c.ellipse(0, h * 0.35, mw * 0.55, h * 0.42, 0, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      const curve = p.mouthCurve * S * 0.035;
      c.beginPath();
      c.moveTo(-mw, 0);
      c.quadraticCurveTo(0, curve, mw, 0);
      c.stroke();
    }
    c.restore();

    // --- facial hair ------------------------------------------------------
    if (this.style.moustache) {
      c.fillStyle = ink;
      c.beginPath();
      c.ellipse(S / 2, S * 0.585, S * 0.085, S * 0.022, 0, 0, Math.PI * 2);
      c.fill();
    }
    if (this.style.beard) {
      c.fillStyle = ink;
      c.globalAlpha = 0.92;
      c.beginPath();
      c.ellipse(S / 2, S * 0.72, S * 0.15, S * 0.085, 0, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
    }
  }
}
