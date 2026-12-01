import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron';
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
import { listProviders } from '../core/audio/providers';
import { aiConfig, PRESETS, probeAi, type ProviderPresetId } from '../core/story/llm';
import { writeScript, type ScriptDraft } from '../core/story/writer';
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
  process.env.BUILDERAI_AI_PRESET = s.aiPreset ?? 'ollama';
  if (s.llmKey) process.env.BUILDERAI_LLM_KEY = s.llmKey; else delete process.env.BUILDERAI_LLM_KEY;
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

function aiOverrides() {
  const s = store.getSettings();
  return { presetId: (s.aiPreset ?? 'ollama') as ProviderPresetId, baseUrl: s.llmUrl, model: s.llmModel, apiKey: s.llmKey };
}

ipcMain.handle('ai:presets', async () => ({ presets: PRESETS, config: aiConfig(aiOverrides()) }));

ipcMain.handle('ai:test', async (_e, payload?: { baseUrl?: string; model?: string; apiKey?: string; presetId?: string }) => {
  const cfg = aiConfig({ ...aiOverrides(), ...(payload ?? {}) } as Parameters<typeof aiConfig>[0]);
  return probeAi(cfg, 4000);
});

ipcMain.handle('script:write', async (_e, payload: { idea: string; concept: Concept }) => {
  bundleGlobals();
  const cfg = aiConfig(aiOverrides());
  const draft = await writeScript(payload.idea, payload.concept, { cfg, useAi: store.getSettings().useLlm });
  return draft;
});

ipcMain.handle('app:info', async () => {
  const s = store.getSettings();
  const [ffmpeg, voices, llm] = await Promise.all([
    ffmpegAvailable(),
    listVoices(),
    probeAi(undefined, 900),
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
    ai: aiOverrides(),
  };
  const { concepts, provider, detail } = await generateConceptsPipeline(idea.trim(), opts);
  return { concepts, provider, detail };
});

ipcMain.handle(
  'storyboard:build',
  async (_e, payload: { idea: string; conceptId: string; concepts: Concept[]; script?: ScriptDraft }) => {
    bundleGlobals();
    const concept = (payload.concepts || []).find((c) => c.id === payload.conceptId) ?? payload.concepts?.[0];
    if (!concept) throw new Error('Choose a concept first.');
    const opts = {
      dataDir: app.getPath('userData'),
      projectId: `draft-${Date.now().toString(36)}`,
      useLlm: store.getSettings().useLlm,
      ai: aiOverrides(),
      script: payload.script,
    };
    const { storyboard, provider, issues, script } = await buildStoryboard(payload.idea, concept, opts);
    return { storyboard, provider, issues, script };
  },
);

ipcMain.handle(
  'project:render',
  async (
    _e,
    payload: {
      idea: string;
      conceptId: string;
      concepts: Concept[];
      storyboard?: Storyboard;
      manualFiles?: Record<string, string>;
      feedback?: string;
      seedBump?: number;
    },
  ) => {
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
      voice: settings.voice || (settings.narrationProvider === 'elevenlabs' ? settings.elevenLabsVoiceId : undefined),
      narrationProvider: settings.narrationProvider,
      narrationRate: settings.narrationRate,
      apiKey: settings.elevenLabsKey || process.env.ELEVENLABS_API_KEY,
      manualFiles: payload.manualFiles,
      useLlm: settings.useLlm,
      onEvent: (event: PipelineEvent) => sendEvent({ ...event, projectId: id }),
    };

    try {
      // an approved, user-edited storyboard wins over regenerating from the concept
      const storyboard: Storyboard = payload.storyboard ?? conceptToStoryboard(concept, payload.idea, { seed });
      record.storyboard = storyboard;
      store.save(record);
      sendEvent({ projectId: id, stage: 'script', percent: 100, message: 'Script approved' });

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
ipcMain.handle('narration:providers', async () => {
  const s = store.getSettings();
  const providers = await listProviders(app.getPath('userData'));
  return {
    providers: providers.map((p) =>
      p.id === 'elevenlabs'
        ? { ...p, available: p.available && Boolean(s.elevenLabsKey || process.env.ELEVENLABS_API_KEY) }
        : p,
    ),
    selected: s.narrationProvider,
  };
});

ipcMain.handle('audio:pick', async (_e, sceneIds: string[]) => {
  const res = await dialog.showOpenDialog({
    title: 'Choose narration audio',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: ['wav', 'mp3', 'm4a', 'flac', 'ogg'] }],
  });
  if (res.canceled) return {};
  const files: Record<string, string> = {};
  res.filePaths.slice(0, sceneIds.length).forEach((file, i) => {
    files[sceneIds[i]] = file;
  });
  return files;
});

ipcMain.handle('narration:preview', async (_e, payload: { text: string; sceneId: string }) => {
  const s = store.getSettings();
  const { providerFor } = await import('../core/audio/providers');
  const dir = path.join(store.projectsDir, '_preview');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${payload.sceneId}-${Date.now().toString(36)}.wav`;
  const out = path.join(dir, name);
  const provider = providerFor(s.narrationProvider, app.getPath('userData'));
  const info = await provider.info();
  if (!info.available) throw new Error(`${info.label} unavailable: ${info.detail}`);
  try {
    await provider.speak({
      text: payload.text,
      outWav: out,
      voice: s.voice || info.voices[0]?.id,
      apiKey: s.elevenLabsKey || process.env.ELEVENLABS_API_KEY,
      rate: s.narrationRate,
    });
    return { path: out, url: `bai://media/_preview/${name}` };
  } catch (err) {
    throw new Error(`Narration preview failed: ${err instanceof Error ? err.message : String(err)}`);
  }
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
