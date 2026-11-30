import { app, BrowserWindow, ipcMain, net, protocol, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import crypto from 'node:crypto';
import type { Concept, Storyboard } from '../core/schema';
import { generateConcepts, conceptToStoryboard } from '../core/story/engine';
import { generateConceptsPipeline, buildStoryboard, renderStoryboard, generatePublishing, type PipelineEvent } from '../core/pipeline';
import { ffmpegAvailable } from '../core/video/ffmpeg';
import { findChrome } from '../core/render/driver';
import { listVoices } from '../core/audio/tts';
import { probeLlm } from '../core/story/llm';
import { ProjectStore, type ProjectRecord } from './storage';

protocol.registerSchemesAsPrivileged([
  { scheme: 'bai', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } },
]);

let win: BrowserWindow | null = null;
const store: ProjectStore = new ProjectStore(app.getPath('userData'));
let cancelRequested = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 860,
    minWidth: 900,
    minHeight: 680,
    backgroundColor: '#0a0a0a',
    show: false,
    autoHideMenuBar: true,
    title: 'BuilderAI',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.once('ready-to-show', () => {
    win?.show();
    // Headless smoke capture used by verification scripts: proves the real
    // Electron window renders the UI (not just that the bundle built).
    if (process.argv.includes('--smoke')) {
      setTimeout(async () => {
        try {
          const image = await win!.webContents.capturePage();
          const out = path.join(app.getPath('userData'), 'ui-smoke.png');
          fs.writeFileSync(out, image.toPNG());
          console.log(`SMOKE_OK ${out}`);
        } catch (err) {
          console.error('SMOKE_FAIL', err);
        } finally {
          app.quit();
        }
      }, 1800);
    }
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', 'dist-ui', 'index.html'));
  win.on('closed', () => {
    win = null;
  });
}

function registerMediaProtocol() {
  protocol.handle('bai', async (request) => {
    const url = new URL(request.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
    const full = path.join(store.projectsDir, safe);
    if (!full.startsWith(store.projectsDir) || !fs.existsSync(full)) {
      return new Response('Not found', { status: 404 });
    }
    return net.fetch(pathToFileURL(full).href);
  });
}

function sendEvent(event: PipelineEvent & { projectId: string }) {
  if (win && !win.isDestroyed()) win.webContents.send('pipeline:event', event);
}

function bundleGlobals() {
  // pipeline modules read LLM config from env; settings can override at runtime
  const s = store.getSettings();
  process.env.BUILDERAI_LLM_URL = s.llmUrl;
  process.env.BUILDERAI_LLM_MODEL = s.llmModel;
}

app.whenReady().then(async () => {
  registerMediaProtocol();
  bundleGlobals();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ------------------------------ IPC ------------------------------ */

ipcMain.handle('app:info', async () => {
  const s = store.getSettings();
  const [ffmpeg, voices, llm] = await Promise.all([
    ffmpegAvailable(),
    listVoices(),
    probeLlm(900),
  ]);
  let chrome = '';
  let chromeOk = false;
  try {
    chrome = findChrome();
    chromeOk = true;
  } catch {
    chrome = 'not found';
  }
  return {
    version: app.getVersion(),
    dataDir: app.getPath('userData'),
    projects: store.list().length,
    ffmpeg,
    voices,
    llm,
    chrome,
    chromeOk,
    settings: s,
  };
});

ipcMain.handle('concepts:generate', async (_e, idea: unknown) => {
  if (typeof idea !== 'string' || idea.trim().length < 3) throw new Error('Please describe your idea first.');
  bundleGlobals();
  const opts = {
    dataDir: app.getPath('userData'),
    projectId: `draft-${Date.now().toString(36)}`,
    useLlm: store.getSettings().useLlm,
  };
  const { concepts, provider, detail } = await generateConceptsPipeline(idea.trim(), opts);
  return { concepts, provider, detail };
});

ipcMain.handle('storyboard:build', async (_e, payload: { idea: string; conceptId: string; concepts: Concept[] }) => {
  bundleGlobals();
  const concept = (payload.concepts || []).find((c) => c.id === payload.conceptId) ?? payload.concepts?.[0];
  if (!concept) throw new Error('Choose a concept first.');
  const opts = {
    dataDir: app.getPath('userData'),
    projectId: `draft-${Date.now().toString(36)}`,
    useLlm: store.getSettings().useLlm,
  };
  const { storyboard, provider, issues } = await buildStoryboard(payload.idea, concept, opts);
  return { storyboard, provider, issues };
});

ipcMain.handle(
  'project:render',
  async (_e, payload: { idea: string; conceptId: string; concepts: Concept[]; feedback?: string; seedBump?: number }) => {
    const settings = store.getSettings();
    const concept = (payload.concepts || []).find((c) => c.id === payload.conceptId);
    if (!concept) throw new Error('Choose a concept first.');

    const id = `p${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
    const seed = (Date.now() % 100000) + (payload.seedBump ?? 0) * 131;
    const record: ProjectRecord = {
      id,
      idea: payload.idea,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'rendering',
      concept,
      feedback: payload.feedback,
      seed,
    };
    store.save(record);
    cancelRequested = false;

    const opts = {
      dataDir: app.getPath('userData'),
      projectId: id,
      seed,
      width: settings.resolution === '720' ? 720 : 1080,
      height: settings.resolution === '720' ? 1280 : 1920,
      voice: settings.voice,
      useLlm: settings.useLlm,
      onEvent: (event: PipelineEvent) => sendEvent({ ...event, projectId: id }),
    };

    try {
      const storyboard: Storyboard = conceptToStoryboard(concept, payload.idea, { seed });
      record.storyboard = storyboard;
      store.save(record);
      sendEvent({ projectId: id, stage: 'script', percent: 100, message: 'Storyboard ready' });

      const output = await renderStoryboard(payload.idea, storyboard, opts);
      const publishing = await generatePublishing(payload.idea, concept, output, opts);

      record.status = 'ready';
      record.storyboard = output.payload.storyboard;
      record.videoPath = output.videoPath;
      record.audioPath = output.audioPath;
      record.report = output.qa;
      record.publishing = publishing;
      record.attempts = output.attempts;
      record.warnings = output.warnings;
      store.save(record);
      sendEvent({ projectId: id, stage: 'done', percent: 100, message: 'Ready to review' });
      return record;
    } catch (err) {
      record.status = 'failed';
      record.error = err instanceof Error ? err.message : String(err);
      store.save(record);
      sendEvent({ projectId: id, stage: 'error', percent: 0, message: record.error });
      throw err;
    }
  },
);

ipcMain.handle('project:approve', async (_e, projectId: string) => {
  const record = store.get(projectId);
  if (!record) throw new Error('Project not found');
  record.status = 'approved';
  return store.save(record);
});

ipcMain.handle('projects:list', () => store.list());
ipcMain.handle('project:get', (_e, id: string) => store.get(id));
ipcMain.handle('project:delete', (_e, id: string) => {
  store.remove(id);
  return true;
});
ipcMain.handle('project:cancel', () => {
  cancelRequested = true;
  return true;
});
ipcMain.handle('settings:get', () => store.getSettings());
ipcMain.handle('settings:set', (_e, patch: Record<string, unknown>) => {
  const next = store.setSettings(patch);
  bundleGlobals();
  return next;
});
ipcMain.handle('shell:open', async (_e, target: string) => {
  if (!target) return false;
  await shell.openPath(target);
  return true;
});
ipcMain.handle('shell:reveal', (_e, target: string) => {
  if (target) shell.showItemInFolder(target);
  return true;
});

export { cancelRequested, generateConcepts };
