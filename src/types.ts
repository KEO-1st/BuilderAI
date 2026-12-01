import type { Concept, Storyboard } from '../core/schema';
import type { ProjectRecord, Settings } from '../electron/storage';
import type { QaReport } from '../core/qa/review';
import type { PublishingAssets } from '../core/publish/assets';

export type { Concept, Storyboard, ProjectRecord, Settings, QaReport, PublishingAssets };

export interface AiStatus {
  configured: boolean;
  reachable: boolean;
  presetId: string;
  label: string;
  baseUrl: string;
  model: string;
  detail: string;
  models?: string[];
}

export interface ScriptDraft {
  title: string;
  lines: string[];
  source: 'ai' | 'built-in';
  provider: string;
  detail: string;
  issues: string[];
}

export interface AppInfo {
  version: string;
  dataDir: string;
  projects: number;
  ffmpeg: { ok: boolean; version?: string; detail: string };
  voices: Array<{ name: string; culture: string }>;
  llm: AiStatus;
  chrome: string;
  chromeOk: boolean;
  settings: Settings;
}

export interface NarrationProviderInfo {
  id: 'piper' | 'sapi' | 'manual' | 'elevenlabs';
  label: string;
  available: boolean;
  detail: string;
  voices: Array<{ id: string; label: string; note?: string }>;
  requiresKey?: boolean;
}

export interface PipelineEvent {
  projectId: string;
  stage: string;
  percent: number;
  message: string;
}

declare global {
  interface Window {
    builderai: {
      getInfo(): Promise<AppInfo>;
      generateConcepts(idea: string): Promise<{ concepts: Concept[]; provider: string; detail: string }>;
      buildStoryboard(
        idea: string,
        conceptId: string,
        concepts: Concept[],
        script?: ScriptDraft,
      ): Promise<{ storyboard: Storyboard; provider: string; issues: string[]; script: ScriptDraft }>;
      writeScript(idea: string, concept: Concept): Promise<ScriptDraft>;
      aiPresets(): Promise<{ presets: Array<{ id: string; label: string; baseUrl: string; model: string; needsKey: boolean; note: string }>; config: { presetId: string; baseUrl: string; model: string } }>;
      testAi(patch?: { presetId?: string; baseUrl?: string; model?: string; apiKey?: string }): Promise<AiStatus>;
      render(payload: {
        idea: string;
        conceptId: string;
        concepts: Concept[];
        storyboard?: Storyboard;
        manualFiles?: Record<string, string>;
        feedback?: string;
        seedBump?: number;
      }): Promise<ProjectRecord>;
      listNarrationProviders(): Promise<{ providers: NarrationProviderInfo[]; selected: string }>;
      previewNarration(text: string, sceneId: string): Promise<{ path: string; url: string }>;
      pickAudio(sceneIds: string[]): Promise<Record<string, string>>;
      approve(projectId: string): Promise<ProjectRecord>;
      listProjects(): Promise<ProjectRecord[]>;
      getProject(id: string): Promise<ProjectRecord | null>;
      deleteProject(id: string): Promise<boolean>;
      getSettings(): Promise<Settings>;
      saveSettings(patch: Partial<Settings>): Promise<Settings>;
      openPath(target: string): Promise<boolean>;
      showInFolder(target: string): Promise<boolean>;
      cancelRender(): Promise<boolean>;
      onPipelineEvent(cb: (event: PipelineEvent) => void): () => void;
    };
  }
}
