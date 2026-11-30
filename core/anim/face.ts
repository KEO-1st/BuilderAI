import type { ExpressionId } from '../schema';
import { clamp, lerp, smoothstep } from './math';

/**
 * Facial rig drawn to a canvas and mapped onto the curved front of the head.
 *
 * Reference characters carry most of their acting in the face: oversized
 * sclera with a heavy outline, thick brows, and wide mouths that show teeth.
 * This rig exposes independent eyelid, brow, pupil and mouth controls so the
 * face can act continuously rather than snapping between eight icons.
 */

export interface FaceParams {
  eyeOpen: number; // 0 shut .. 1 open .. 1.55 shocked
  squint: number; // 0 .. 1 lowers the upper lid (suspicion, anger)
  browRaise: number; // -0.4 .. 0.9
  browAngle: number; // -0.9 inner-up (sad) .. 0.9 inner-down (angry)
  browAngleR?: number; // optional asymmetry (confused)
  mouthCurve: number; // -1 frown .. 1 smile
  mouthOpen: number; // 0 .. 1
  mouthWidth: number; // 0.75 .. 1.3
  teeth: number; // 0 .. 1 how much teeth show
  pupilX: number; // -1 .. 1
  pupilY: number; // -0.6 .. 0.6
  blush: number; // 0 .. 1
  sweat?: number; // 0 .. 1 nervous sweat drop
  wink?: number; // 0 .. 1 closes one eye (reaction)
}

export const NEUTRAL_FACE: FaceParams = {
  eyeOpen: 1,
  squint: 0.08,
  browRaise: 0,
  browAngle: 0,
  mouthCurve: 0.18,
  mouthOpen: 0.02,
  mouthWidth: 1,
  teeth: 0,
  pupilX: 0,
  pupilY: 0,
  blush: 0,
  sweat: 0,
  wink: 0,
};

const EXPRESSIONS: Record<ExpressionId, Partial<FaceParams>> = {
  neutral: {},
  happy: {
    eyeOpen: 0.92,
    squint: 0.42,
    browRaise: 0.22,
    browAngle: -0.2,
    mouthCurve: 1,
    mouthOpen: 0.22,
    mouthWidth: 1.12,
    teeth: 0.85,
    blush: 0.4,
  },
  sad: {
    eyeOpen: 0.84,
    squint: 0.2,
    browRaise: -0.05,
    browAngle: -0.85,
    mouthCurve: -0.8,
    mouthOpen: 0.06,
    mouthWidth: 0.9,
    blush: 0.12,
  },
  angry: {
    eyeOpen: 0.78,
    squint: 0.62,
    browRaise: -0.3,
    browAngle: 0.95,
    mouthCurve: -0.55,
    mouthOpen: 0.18,
    mouthWidth: 1.15,
    teeth: 0.6,
  },
  surprised: {
    eyeOpen: 1.5,
    squint: 0,
    browRaise: 0.85,
    browAngle: -0.1,
    mouthCurve: 0,
    mouthOpen: 0.62,
    mouthWidth: 0.82,
    teeth: 0.15,
  },
  scared: {
    eyeOpen: 1.4,
    squint: 0,
    browRaise: 0.6,
    browAngle: -0.55,
    mouthCurve: -0.35,
    mouthOpen: 0.4,
    mouthWidth: 0.86,
    teeth: 0.35,
    sweat: 0.7,
  },
  confused: {
    eyeOpen: 1.02,
    squint: 0.18,
    browRaise: 0.18,
    browAngle: 0.05,
    browAngleR: 0.8,
    mouthCurve: -0.25,
    mouthOpen: 0.05,
    mouthWidth: 0.9,
    pupilX: 0.4,
  },
  determined: {
    eyeOpen: 0.9,
    squint: 0.45,
    browRaise: -0.12,
    browAngle: 0.55,
    mouthCurve: -0.1,
    mouthOpen: 0.08,
    mouthWidth: 1.05,
    teeth: 0.2,
  },
};

export function expressionTarget(id: ExpressionId): FaceParams {
  return { ...NEUTRAL_FACE, ...EXPRESSIONS[id] };
}

const num = (a: number | undefined, b: number | undefined, t: number) => lerp(a ?? 0, b ?? 0, t);

export function blendFace(a: FaceParams, b: FaceParams, w: number): FaceParams {
  const t = smoothstep(w);
  return {
    eyeOpen: lerp(a.eyeOpen, b.eyeOpen, t),
    squint: lerp(a.squint, b.squint, t),
    browRaise: lerp(a.browRaise, b.browRaise, t),
    browAngle: lerp(a.browAngle, b.browAngle, t),
    browAngleR: num(a.browAngleR, b.browAngleR, t),
    mouthCurve: lerp(a.mouthCurve, b.mouthCurve, t),
    mouthOpen: lerp(a.mouthOpen, b.mouthOpen, t),
    mouthWidth: lerp(a.mouthWidth, b.mouthWidth, t),
    teeth: lerp(a.teeth, b.teeth, t),
    pupilX: lerp(a.pupilX, b.pupilX, t),
    pupilY: lerp(a.pupilY, b.pupilY, t),
    blush: lerp(a.blush, b.blush, t),
    sweat: lerp(a.sweat ?? 0, b.sweat ?? 0, t),
    wink: lerp(a.wink ?? 0, b.wink ?? 0, t),
  };
}

export interface FaceStyle {
  ink: string;
  skin: string;
  skinShadow: string;
  moustache: boolean;
  beard: boolean;
  eyeStyle: 'dot' | 'round' | 'oval';
  glasses?: boolean;
  freckles?: boolean;
  earrings?: boolean;
}

const S = 1024;

export class FaceTexture {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private readonly size = S;

  constructor(private style: FaceStyle) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = S;
    this.canvas.height = S;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable for face texture');
    this.ctx = ctx;
    this.draw(NEUTRAL_FACE, 0, 0, 0, 0);
  }

  draw(p: FaceParams, blink: number, talk: number, gazeX: number, gazeY: number) {
    const c = this.ctx;
    const ink = this.style.ink;
    c.clearRect(0, 0, S, S);

    // Eyes sit high and wide: the reference faces are mostly eyes.
    const eyeY = S * 0.375;
    const eyeDX = S * 0.2;
    const eyeW = S * 0.185;
    const eyeH = S * 0.138;

    for (const side of [-1, 1] as const) {
      const cx = S / 2 + side * eyeDX;
      const winkClose = side === 1 ? clamp(p.wink ?? 0, 0, 1) : 0;
      const lid = clamp((p.eyeOpen - p.squint * 0.45) * (1 - blink * 0.98) * (1 - winkClose * 0.95), 0, 1.5);
      const w = eyeW * (p.eyeOpen > 1.2 ? 1.12 : 1);
      const h = eyeH * (0.35 + lid * 0.85);
      this.drawEye(cx, eyeY, w, h, lid, ink, gazeX, gazeY, this.style.eyeStyle);
    }

    // Brows: thick strokes, asymmetric when confused.
    for (const side of [-1, 1] as const) {
      const cx = S / 2 + side * eyeDX;
      const asym = side === 1 ? (p.browAngleR ?? p.browAngle) : p.browAngle;
      const by = eyeY - eyeH * 2.15 - p.browRaise * S * 0.05;
      c.save();
      c.translate(cx, by);
      c.rotate(asym * 0.55 * side);
      c.fillStyle = ink;
      c.beginPath();
      const bw = eyeW * 1.02;
      const bh = S * 0.022;
      // slight arch
      c.moveTo(-bw, bh * 0.3);
      c.quadraticCurveTo(0, -bh * 1.5, bw, bh * 0.3);
      c.quadraticCurveTo(0, -bh * 0.1, -bw, bh * 0.3);
      c.fill();
      c.restore();
    }

    // Nose
    c.strokeStyle = 'rgba(96,58,42,0.5)';
    c.lineWidth = S * 0.012;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(S / 2 + S * 0.01, eyeY + S * 0.115);
    c.quadraticCurveTo(S / 2 + S * 0.034, eyeY + S * 0.155, S / 2 + S * 0.002, eyeY + S * 0.163);
    c.stroke();

    // Cheeks
    if (p.blush > 0.02) {
      c.globalAlpha = clamp(p.blush, 0, 1) * 0.32;
      c.fillStyle = '#d96a6a';
      for (const side of [-1, 1] as const) {
        c.beginPath();
        c.ellipse(S / 2 + side * S * 0.29, eyeY + S * 0.12, S * 0.062, S * 0.03, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    }
    if (this.style.freckles) {
      c.fillStyle = 'rgba(120,72,50,0.45)';
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI;
        const x = S / 2 + Math.cos(a) * S * 0.3;
        const y = eyeY + S * 0.1 + Math.sin(a) * S * 0.045;
        c.beginPath();
        c.arc(x, y, S * 0.006, 0, Math.PI * 2);
        c.fill();
      }
    }

    this.drawMouth(p, talk, ink);

    if (this.style.moustache) {
      c.fillStyle = ink;
      c.beginPath();
      c.ellipse(S / 2, S * 0.605, S * 0.105, S * 0.03, 0, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.ellipse(S / 2 - S * 0.09, S * 0.595, S * 0.035, S * 0.02, -0.4, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.ellipse(S / 2 + S * 0.09, S * 0.595, S * 0.035, S * 0.02, 0.4, 0, Math.PI * 2);
      c.fill();
    }
    if (this.style.beard) {
      c.fillStyle = ink;
      c.globalAlpha = 0.9;
      c.beginPath();
      c.ellipse(S / 2, S * 0.74, S * 0.19, S * 0.11, 0, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
    }
    if (this.style.glasses) {
      c.strokeStyle = ink;
      c.lineWidth = S * 0.014;
      for (const side of [-1, 1] as const) {
        c.beginPath();
        c.roundRect(S / 2 + side * eyeDX - eyeW * 1.22, eyeY - eyeH * 1.32, eyeW * 2.44, eyeH * 2.65, S * 0.03);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(S / 2 - eyeW * 0.5, eyeY - eyeH * 0.1);
      c.lineTo(S / 2 + eyeW * 0.5, eyeY - eyeH * 0.1);
      c.stroke();
    }
    if (p.sweat && p.sweat > 0.05) {
      c.fillStyle = 'rgba(160,205,225,0.9)';
      c.strokeStyle = 'rgba(40,50,60,0.6)';
      c.lineWidth = S * 0.006;
      const sx = S / 2 + S * 0.3;
      const sy = eyeY - S * 0.02;
      c.beginPath();
      c.moveTo(sx, sy - S * 0.045);
      c.quadraticCurveTo(sx + S * 0.03, sy + S * 0.01, sx, sy + S * 0.03);
      c.quadraticCurveTo(sx - S * 0.03, sy + S * 0.01, sx, sy - S * 0.045);
      c.globalAlpha = clamp(p.sweat, 0, 1);
      c.fill();
      c.stroke();
      c.globalAlpha = 1;
    }
  }

  private drawEye(
    cx: number,
    cy: number,
    w: number,
    h: number,
    lid: number,
    ink: string,
    gazeX: number,
    gazeY: number,
    style: FaceStyle['eyeStyle'],
  ) {
    const c = this.ctx;
    c.save();
    c.translate(cx, cy);
    if (lid <= 0.06) {
      // closed eye: a soft curve
      c.strokeStyle = ink;
      c.lineWidth = S * 0.014;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-w, 0);
      c.quadraticCurveTo(0, h * 0.9, w, 0);
      c.stroke();
      c.restore();
      return;
    }
    if (style === 'dot') {
      c.fillStyle = ink;
      c.beginPath();
      c.ellipse(0, 0, w * 0.62, Math.max(2, h * 0.8), 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.beginPath();
      c.arc(-w * 0.16, -h * 0.22, Math.max(1.4, w * 0.1), 0, Math.PI * 2);
      c.fill();
      c.restore();
      return;
    }

    // sclera with heavy ink outline
    c.fillStyle = '#fffdf6';
    c.strokeStyle = ink;
    c.lineWidth = S * 0.016;
    c.beginPath();
    c.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // iris + pupil, clipped to the sclera
    c.save();
    c.beginPath();
    c.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
    c.clip();
    const px = clamp(gazeX, -1, 1) * w * 0.34;
    const py = clamp(gazeY, -1, 1) * h * 0.26;
    c.fillStyle = '#3b2a22';
    c.beginPath();
    c.arc(px, py, Math.min(w, h) * 0.52, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0d0b0a';
    c.beginPath();
    c.arc(px, py, Math.min(w, h) * 0.26, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.beginPath();
    c.arc(px - w * 0.16, py - h * 0.2, Math.min(w, h) * 0.13, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // upper and lower lids cut into the sclera shape
    const openRatio = clamp(h / (S * 0.098), 0, 1.5);
    if (openRatio < 0.92) {
      const lidY = -h + (1 - openRatio) * h * 0.9;
      c.fillStyle = this.style.skin;
      c.beginPath();
      c.ellipse(0, -h * 1.25, w * 1.12, h * 1.3, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = ink;
      c.lineWidth = S * 0.014;
      c.beginPath();
      c.moveTo(-w * 0.98, lidY);
      c.quadraticCurveTo(0, lidY + h * 0.22, w * 0.98, lidY);
      c.stroke();
    }
    if (openRatio > 1.15) {
      // wide eyes show a sliver of lower lid shadow
      c.strokeStyle = 'rgba(0,0,0,0.25)';
      c.lineWidth = S * 0.008;
      c.beginPath();
      c.ellipse(0, h * 0.1, w * 0.9, h * 0.85, 0, 0.15 * Math.PI, 0.85 * Math.PI);
      c.stroke();
    }
    c.restore();
  }

  private drawMouth(p: FaceParams, talk: number, ink: string) {
    const c = this.ctx;
    const mouthY = S * 0.625;
    const w = S * 0.155 * p.mouthWidth;
    const open = clamp(Math.max(p.mouthOpen, talk), 0, 1);
    const curve = p.mouthCurve;

    c.save();
    c.translate(S / 2, mouthY);
    c.lineJoin = 'round';

    if (open < 0.1) {
      // closed mouth: a strong curved line, thicker than a wire
      c.strokeStyle = ink;
      c.lineWidth = S * 0.02;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-w, -curve * S * 0.008);
      c.quadraticCurveTo(0, curve * S * 0.052, w, -curve * S * 0.008);
      c.stroke();
      if (curve > 0.55) {
        c.strokeStyle = 'rgba(0,0,0,0.25)';
        c.lineWidth = S * 0.008;
        c.beginPath();
        c.moveTo(-w * 0.7, curve * S * 0.03);
        c.quadraticCurveTo(0, curve * S * 0.04, w * 0.7, curve * S * 0.03);
        c.stroke();
      }
    } else {
      const h = S * (0.028 + open * 0.085);
      c.fillStyle = '#2a1113';
      c.strokeStyle = ink;
      c.lineWidth = S * 0.014;
      c.beginPath();
      c.moveTo(-w, -h * 0.15);
      c.quadraticCurveTo(0, h * 1.25, w, -h * 0.15);
      c.quadraticCurveTo(0, -h * (0.55 - curve * 0.35), -w, -h * 0.15);
      c.closePath();
      c.fill();
      c.stroke();
      // teeth
      if (p.teeth > 0.05) {
        c.save();
        c.beginPath();
        c.moveTo(-w, -h * 0.15);
        c.quadraticCurveTo(0, h * 1.25, w, -h * 0.15);
        c.quadraticCurveTo(0, -h * (0.55 - curve * 0.35), -w, -h * 0.15);
        c.clip();
        c.fillStyle = '#fffdf4';
        c.fillRect(-w, -h * 0.5, w * 2, h * 0.55 * clamp(p.teeth + 0.3, 0, 1));
        c.restore();
      }
      // tongue
      if (open > 0.3) {
        c.fillStyle = '#a5484a';
        c.beginPath();
        c.ellipse(0, h * 0.55, w * 0.55, h * 0.32, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }
}
