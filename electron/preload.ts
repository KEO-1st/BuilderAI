import { contextBridge, ipcRenderer } from 'electron';

const api = {
  getInfo: () => ipcRenderer.invoke('app:info'),
  generateConcepts: (idea: string) => ipcRenderer.invoke('concepts:generate', idea),
  buildStoryboard: (idea: string, conceptId: string, concepts: unknown[], script?: unknown) =>
    ipcRenderer.invoke('storyboard:build', { idea, conceptId, concepts, script }),
  writeScript: (idea: string, concept: unknown) => ipcRenderer.invoke('script:write', { idea, concept }),
  aiPresets: () => ipcRenderer.invoke('ai:presets'),
  testAi: (patch?: unknown) => ipcRenderer.invoke('ai:test', patch),
  render: (payload: {
    idea: string;
    conceptId: string;
    concepts: unknown[];
    storyboard?: unknown;
    manualFiles?: Record<string, string>;
    feedback?: string;
    seedBump?: number;
  }) => ipcRenderer.invoke('project:render', payload),
  listNarrationProviders: () => ipcRenderer.invoke('narration:providers'),
  previewNarration: (text: string, sceneId: string) => ipcRenderer.invoke('narration:preview', { text, sceneId }),
  pickAudio: (sceneIds: string[]) => ipcRenderer.invoke('audio:pick', sceneIds),
  approve: (projectId: string) => ipcRenderer.invoke('project:approve', projectId),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  getProject: (id: string) => ipcRenderer.invoke('project:get', id),
  deleteProject: (id: string) => ipcRenderer.invoke('project:delete', id),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch: unknown) => ipcRenderer.invoke('settings:set', patch),
  openPath: (target: string) => ipcRenderer.invoke('shell:open', target),
  showInFolder: (target: string) => ipcRenderer.invoke('shell:reveal', target),
  cancelRender: () => ipcRenderer.invoke('project:cancel'),
  onPipelineEvent: (cb: (event: unknown) => void) => {
    const listener = (_e: unknown, data: unknown) => cb(data);
    ipcRenderer.on('pipeline:event', listener);
    return () => ipcRenderer.removeListener('pipeline:event', listener);
  },
};

contextBridge.exposeInMainWorld('builderai', api);

export type BuilderApi = typeof api;
