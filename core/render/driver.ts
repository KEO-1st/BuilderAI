import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import type { RenderPayload, RenderResult } from './types';

const CHROME_CANDIDATES = [
  process.env.BUILDERAI_CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA || ''}/Google/Chrome/Application/chrome.exe`,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean) as string[];

export function findChrome(): string {
  for (const c of CHROME_CANDIDATES) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      /* ignore */
    }
  }
  throw new Error(
    'No Chrome/Edge binary found for frame rendering. Install Chrome or set BUILDERAI_CHROME to its executable path.',
  );
}

export function renderPageUrl(): string {
  const root = path.resolve(__dirname, '..');
  // __dirname is dist-electron when bundled; render/index.html lives at project root
  const candidates = [
    path.join(root, 'render', 'index.html'),
    path.join(root, '..', 'render', 'index.html'),
    path.join(process.cwd(), 'render', 'index.html'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      // packaged builds unpack render/ next to the asar so Chrome can read it
      const plain = c.replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`);
      return pathToFileURL(fs.existsSync(plain) ? plain : c).href;
    }
  }
  throw new Error(`render/index.html not found (looked in: ${candidates.join(', ')})`);
}

export interface RenderOptions {
  outDir: string;
  onProgress?: (done: number, total: number, etaSeconds: number) => void;
  onLog?: (line: string) => void;
  quality?: number;
  signal?: AbortSignal;
  chromePath?: string;
}

async function preparePage(browser: Browser, payload: RenderPayload, pageUrl: string): Promise<Page> {
  const page = await browser.newPage();
  await page.setViewport({ width: payload.width, height: payload.height, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument((p: string) => {
    (window as unknown as { __BUILDERAI_PAYLOAD__: unknown }).__BUILDERAI_PAYLOAD__ = JSON.parse(p);
  }, JSON.stringify(payload));
  await page.goto(pageUrl, { waitUntil: 'load', timeout: 30_000 });
  await page.waitForFunction(() => !!(window as unknown as { __renderFrame?: unknown }).__renderFrame, { timeout: 30_000 }).catch(async () => {
    const err = await page.evaluate(() => (window as unknown as { __renderError?: string }).__renderError);
    throw new Error(`Render page failed to initialise: ${err || 'unknown error'}`);
  });
  return page;
}

export async function launchBrowser(chromePath?: string): Promise<Browser> {
  return puppeteer.launch({
    executablePath: chromePath || findChrome(),
    headless: true,
    protocolTimeout: 180_000,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--allow-file-access-from-files',
      '--hide-scrollbars',
      '--mute-audio',
      '--force-device-scale-factor=1',
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ],
  });
}

export async function renderFrames(payload: RenderPayload, opts: RenderOptions): Promise<RenderResult> {
  const started = Date.now();
  fs.mkdirSync(opts.outDir, { recursive: true });
  const browser = await launchBrowser(opts.chromePath);
  try {
    const page = await preparePage(browser, payload, renderPageUrl());
    const info = await page.evaluate(() => (window as unknown as { __renderInfo: () => { duration: number; webgl: string; frames: number } }).__renderInfo());
    opts.onLog?.(`Renderer: ${info.webgl}`);

    const total = info.frames;
    const fps = payload.fps;
    const quality = opts.quality ?? 95;

    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new Error('Render cancelled');
      const t = i / fps;
      const ok = await page.evaluate((time: number) => (window as unknown as { __renderFrame: (t: number) => boolean }).__renderFrame(time), t);
      if (!ok) {
        const err = await page.evaluate(() => (window as unknown as { __renderError?: string }).__renderError);
        throw new Error(`Frame ${i} failed: ${err || 'unknown'}`);
      }
      const dataUrl = await page.evaluate(
        (q: number) => (window as unknown as { __captureFrame: (q: number) => string }).__captureFrame(q),
        quality / 100,
      );
      const comma = dataUrl.indexOf(',');
      if (comma < 0) throw new Error(`Frame ${i} capture returned no image data`);
      fs.writeFileSync(
        path.join(opts.outDir, `f${String(i).padStart(6, '0')}.jpg`),
        Buffer.from(dataUrl.slice(comma + 1), 'base64'),
      );
      if (i % 15 === 0 || i === total - 1) {
        const elapsed = (Date.now() - started) / 1000;
        const perFrame = elapsed / (i + 1);
        opts.onProgress?.(i + 1, total, Math.max(0, perFrame * (total - i - 1)));
      }
    }

    // verify the frames are not blank: cheap safety net before ffmpeg sees them
    const last = fs.statSync(path.join(opts.outDir, `f${String(total - 1).padStart(6, '0')}.jpg`));
    if (last.size < 4000) throw new Error('Rendered frame is suspiciously small; WebGL may have failed');

    return {
      frames: total,
      duration: info.duration,
      fps,
      width: payload.width,
      height: payload.height,
      elapsedMs: Date.now() - started,
      provider: 'chrome-headless',
      webgl: info.webgl,
    };
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/** Frame-level diagnostics (framing, prop visibility) at given timestamps. */
export async function inspectFrames(payload: RenderPayload, times: number[], chromePath?: string): Promise<unknown[]> {
  const browser = await launchBrowser(chromePath);
  try {
    const page = await preparePage(browser, payload, renderPageUrl());
    const out: unknown[] = [];
    for (const t of times) {
      await page.evaluate((time: number) => (window as unknown as { __renderFrame: (t: number) => boolean }).__renderFrame(time), t);
      out.push(
        await page.evaluate(
          (time: number) => {
            const w = window as unknown as { __diagnostics?: () => unknown };
            return { time, diagnostics: w.__diagnostics ? w.__diagnostics() : null };
          },
          t,
        ),
      );
    }
    return out;
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/** Render one still frame (used for thumbnails and debug inspection). */
export async function renderStill(payload: RenderPayload, atSeconds: number, outPath: string, chromePath?: string): Promise<void> {
  const started = Date.now();
  const browser = await launchBrowser(chromePath);
  try {
    const page = await preparePage(browser, payload, renderPageUrl());
    const ok = await page.evaluate((t: number) => (window as unknown as { __renderFrame: (t: number) => boolean }).__renderFrame(t), atSeconds);
    if (!ok) throw new Error('Still render failed');
    const dataUrl = await page.evaluate(() =>
      (window as unknown as { __captureFrame: (q: number, f: string) => string }).__captureFrame(1, 'image/png'),
    );
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
    void started;
  } finally {
    await browser.close().catch(() => undefined);
  }
}
