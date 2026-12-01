import fs from 'node:fs';
import path from 'node:path';
import type { Concept, Storyboard } from '../core/schema';
import type { PublishingAssets } from '../core/publish/assets';
import type { QaReport } from '../core/qa/review';

export interface ProjectRecord {
  id: string;
  idea: string;
  createdAt: string;
  updatedAt: string;
  status: 'draft' | 'rendering' | 'ready' | 'failed' | 'approved';
  provider?: string;
  concept?: Concept;
  storyboard?: Storyboard;
  videoPath?: string;
  audioPath?: string;
  report?: QaReport;
  publishing?: PublishingAssets;
  attempts?: number;
  warnings?: string[];
  feedback?: string;
  seed?: number;
  error?: string;
}

export interface Settings {
  voice?: string;
  narrationProvider: 'piper' | 'sapi' | 'manual' | 'elevenlabs';
  elevenLabsKey?: string;
  elevenLabsVoiceId?: string;
  /** preferred speech rate, 1 = normal */
  narrationRate?: number;
  resolution: '1080' | '720';
  useLlm: boolean;
  /** AI provider preset id (see core/story/llm.ts PRESETS) */
  aiPreset?: string;
  llmUrl: string;
  llmModel: string;
  llmKey?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  narrationProvider: 'piper',
  narrationRate: 1.1,
  resolution: '1080',
  useLlm: true,
  aiPreset: 'ollama',
  llmUrl: 'http://127.0.0.1:11434/v1',
  llmModel: 'qwen2.5:7b',
};

export class ProjectStore {
  constructor(private root: string) {
    fs.mkdirSync(this.projectsDir, { recursive: true });
  }

  get projectsDir() {
    return path.join(this.root, 'projects');
  }
  get rendersDir() {
    return path.join(this.root, 'projects');
  }
  get settingsPath() {
    return path.join(this.root, 'settings.json');
  }

  getSettings(): Settings {
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(this.settingsPath, 'utf8')) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  setSettings(patch: Partial<Settings>): Settings {
    const next = { ...this.getSettings(), ...patch };
    fs.mkdirSync(this.root, { recursive: true });
    fs.writeFileSync(this.settingsPath, JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  list(): ProjectRecord[] {
    if (!fs.existsSync(this.projectsDir)) return [];
    const out: ProjectRecord[] = [];
    for (const dir of fs.readdirSync(this.projectsDir)) {
      const file = path.join(this.projectsDir, dir, 'project.json');
      try {
        if (fs.existsSync(file)) out.push(JSON.parse(fs.readFileSync(file, 'utf8')));
      } catch {
        /* skip corrupt records */
      }
    }
    return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  get(id: string): ProjectRecord | null {
    const file = path.join(this.projectsDir, id, 'project.json');
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }

  save(record: ProjectRecord): ProjectRecord {
    record.updatedAt = new Date().toISOString();
    const dir = path.join(this.projectsDir, record.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(record, null, 2), 'utf8');
    return record;
  }

  remove(id: string) {
    const dir = path.join(this.projectsDir, id);
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  }

  projectDir(id: string) {
    return path.join(this.projectsDir, id);
  }
}
