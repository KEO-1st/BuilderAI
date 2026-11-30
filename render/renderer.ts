import { World } from '../core/anim/world';
import type { RenderPayload } from '../core/render/types';

declare global {
  interface Window {
    __BUILDERAI_PAYLOAD__?: RenderPayload;
    __renderFrame?: (t: number) => boolean;
    __captureFrame?: (quality?: number, format?: string) => string;
    __renderInfo?: () => { duration: number; webgl: string; frames: number };
    __renderError?: string;
  }
}

function boot() {
  const payload = window.__BUILDERAI_PAYLOAD__;
  const glCanvas = document.getElementById('gl') as HTMLCanvasElement | null;
  const overlay = document.getElementById('overlay') as HTMLCanvasElement | null;
  if (!payload) {
    window.__renderError = 'No render payload was injected';
    return;
  }
  if (!glCanvas || !overlay) {
    window.__renderError = 'Render canvases missing';
    return;
  }
  document.getElementById('stage')!.style.width = `${payload.width}px`;
  document.getElementById('stage')!.style.height = `${payload.height}px`;
  glCanvas.style.width = `${payload.width}px`;
  glCanvas.style.height = `${payload.height}px`;
  overlay.style.width = `${payload.width}px`;
  overlay.style.height = `${payload.height}px`;

  try {
    const world = new World(glCanvas, overlay, payload);

    // Composite both canvases in-page: screenshotting via CDP costs ~700ms per
    // frame on this machine, while canvas.toDataURL costs ~20-60ms.
    const composite = document.createElement('canvas');
    composite.width = payload.width;
    composite.height = payload.height;
    const cctx = composite.getContext('2d', { alpha: false });
    if (!cctx) throw new Error('Composite canvas unavailable');
    window.__captureFrame = (quality = 0.92, format = 'image/jpeg') => {
      cctx.fillStyle = '#000';
      cctx.fillRect(0, 0, payload.width, payload.height);
      cctx.drawImage(glCanvas, 0, 0, payload.width, payload.height);
      cctx.drawImage(overlay, 0, 0, payload.width, payload.height);
      return composite.toDataURL(format, quality);
    };

    window.__renderFrame = (t: number) => {
      try {
        world.renderAt(t);
        return true;
      } catch (err) {
        window.__renderError = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
        return false;
      }
    };
    window.__renderInfo = () => ({ duration: world.duration, webgl: world.webglInfo, frames: Math.round(world.duration * payload.fps) });
    (window as unknown as { __diagnostics: () => unknown }).__diagnostics = () => world.diagnostics();
    // draw the first frame so the canvas is never blank when capture starts
    world.renderAt(0);
  } catch (err) {
    window.__renderError = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
