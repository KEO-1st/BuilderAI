import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AiStatus, AppInfo, Concept, NarrationProviderInfo, PipelineEvent, ProjectRecord, ScriptDraft, Settings, Storyboard } from './types';

type Screen = 'home' | 'concepts' | 'script' | 'storyboard' | 'producing' | 'review' | 'publish';

const STAGE_LABELS: Record<string, string> = {
  concepts: 'Ideas',
  script: 'Story',
  narration: 'Narration',
  audio: 'Sound',
  render: 'Animation',
  encode: 'Encoding',
  review: 'Review',
  publish: 'Publishing',
  done: 'Done',
  error: 'Error',
};

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [screen, setScreen] = useState<Screen>('home');
  const [idea, setIdea] = useState('');
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [conceptId, setConceptId] = useState<string | null>(null);
  const [provider, setProvider] = useState('');
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [event, setEvent] = useState<PipelineEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [showFeedback, setShowFeedback] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [qaOpen, setQaOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const [script, setScript] = useState<Storyboard | null>(null);
  const [draft, setDraft] = useState<ScriptDraft | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [aiPresets, setAiPresets] = useState<Array<{ id: string; label: string; baseUrl: string; model: string; needsKey: boolean; note: string }>>([]);
  const [providers, setProviders] = useState<NarrationProviderInfo[]>([]);
  const [manualFiles, setManualFiles] = useState<Record<string, string>>({});
  const [previewing, setPreviewing] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const refreshProjects = useCallback(async () => {
    try {
      setProjects(await window.builderai.listProjects());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    window.builderai.listNarrationProviders().then((r) => setProviders(r.providers)).catch(() => undefined);
    window.builderai.getInfo().then((i) => {
      setInfo(i);
      setSettings(i.settings);
    });
    refreshProjects();
    const off = window.builderai.onPipelineEvent((e) => {
      const ev = e as PipelineEvent;
      setEvent(ev);
    });
    return off;
  }, [refreshProjects]);

  useEffect(() => {
    if (screen === 'home') textareaRef.current?.focus();
  }, [screen]);

  const selectedConcept = useMemo(() => concepts.find((c) => c.id === conceptId) ?? null, [concepts, conceptId]);

  async function findConcepts() {
    const text = idea.trim();
    if (text.length < 3) {
      setError('Describe the video you want to make.');
      return;
    }
    setError('');
    setBusy(true);
    setScreen('concepts');
    setConcepts([]);
    setConceptId(null);
    try {
      const res = await window.builderai.generateConcepts(text);
      setConcepts(res.concepts);
      setProvider(res.provider);
      setConceptId(res.concepts[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setScreen('home');
    } finally {
      setBusy(false);
    }
  }

  async function writeScript() {
    if (!selectedConcept) return;
    setBusy(true);
    setError('');
    setScript(null);
    try {
      const res = await window.builderai.writeScript(idea.trim(), selectedConcept);
      setDraft(res);
      setScreen('script');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function approveScript() {
    if (!selectedConcept || !draft) return;
    setBusy(true);
    setError('');
    try {
      const res = await window.builderai.buildStoryboard(idea.trim(), selectedConcept.id, concepts, draft);
      setScript(res.storyboard);
      if (res.script) setDraft(res.script);
      setScreen('storyboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function updateDraftLine(i: number, text: string) {
    setDraft((d) => (d ? { ...d, lines: d.lines.map((l, ix) => (ix === i ? text : l)) } : d));
  }

  const runRender = useCallback(
    async (mode: 'new' | 'regenerate') => {
      if (!selectedConcept) return;
      setError('');
      setScreen('producing');
      setProject(null);
      setEvent(null);
      setBusy(true);
      try {
        const record = await window.builderai.render({
          idea: idea.trim(),
          conceptId: selectedConcept.id,
          concepts,
          storyboard: script ?? undefined,
          manualFiles: Object.keys(manualFiles).length ? manualFiles : undefined,
          feedback: mode === 'regenerate' ? feedback.trim() || undefined : undefined,
          seedBump: mode === 'regenerate' ? (project ? 3 : 1) : 0,
        });
        setProject(record);
        setScreen('review');
        refreshProjects();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setScreen('review');
      } finally {
        setBusy(false);
      }
    },
    [concepts, feedback, idea, manualFiles, project, refreshProjects, script, selectedConcept],
  );

  useEffect(() => {
    if (screen !== 'script') return;
    window.builderai.listNarrationProviders().then((r) => setProviders(r.providers)).catch(() => undefined);
  }, [screen]);

  useEffect(() => {
    if (!settingsOpen) return;
    window.builderai.aiPresets().then((r) => setAiPresets(r.presets)).catch(() => undefined);
    window.builderai.testAi().then(setAiStatus).catch(() => undefined);
  }, [settingsOpen]);

  const activeProvider = providers.find((p) => p.id === settings?.narrationProvider);

  async function preview(sceneId: string, text: string) {
    if (!text.trim()) return;
    setPreviewing(sceneId);
    try {
      const { url } = await window.builderai.previewNarration(text, sceneId);
      await new Audio(url).play();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreviewing('');
    }
  }

  async function importAudio() {
    if (!script) return;
    try {
      const files = await window.builderai.pickAudio(script.scenes.map((s) => s.id));
      setManualFiles((prev) => ({ ...prev, ...files }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function updateLine(sceneId: string, text: string) {
    setScript((s) =>
      s ? { ...s, scenes: s.scenes.map((sc) => (sc.id === sceneId ? { ...sc, narration: { ...sc.narration, text } } : sc)) } : s,
    );
  }

  async function approve() {
    if (!project) return;
    const updated = await window.builderai.approve(project.id);
    setProject(updated);
    setScreen('publish');
    refreshProjects();
  }

  async function openProject(id: string) {
    const record = await window.builderai.getProject(id);
    if (!record) return;
    setProject(record);
    setIdea(record.idea);
    setScreen(record.status === 'approved' ? 'publish' : 'review');
  }

  async function copy(text: string, marker: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(marker);
      setTimeout(() => setCopied(''), 1600);
    } catch {
      /* clipboard denied */
    }
  }

  function startOver() {
    setScreen('home');
    setIdea('');
    setConcepts([]);
    setConceptId(null);
    setProject(null);
    setFeedback('');
    setShowFeedback(false);
    setEvent(null);
    setError('');
    refreshProjects();
  }

  const media = (id: string, rel: string) => `bai://media/${id}/${rel}`;
  const progress = event?.percent ?? 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <strong>Builder</strong>AI
        </div>
        <div className="topbar-actions">
          {screen !== 'home' && (
            <button className="btn ghost" onClick={startOver}>
              New video
            </button>
          )}
          <button className="icon-btn" aria-label="Settings" onClick={() => setSettingsOpen(true)}>
            ⚙
          </button>
        </div>
      </header>

      <main className="stage">
        {error && (
          <div className="banner">
            <span>{error}</span>
            <button onClick={() => setError('')}>Dismiss</button>
          </div>
        )}

        {screen === 'home' && (
          <section className="home">
            <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h1 className="display">What should we make?</h1>
              <p className="muted" style={{ margin: 0 }}>
                One idea. Five angles. A finished vertical short.
              </p>
            </div>
            <div className="composer">
              <textarea
                ref={textareaRef}
                className="idea"
                placeholder="Why elevators hum at night"
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) findConcepts();
                }}
              />
              <div className="composer-row">
                <span className="faint">{idea.trim().length > 0 ? 'Ctrl + Enter to continue' : 'Any topic works.'}</span>
                <button className="btn primary" onClick={findConcepts} disabled={busy || idea.trim().length < 3}>
                  {busy ? 'Thinking…' : 'Find five angles'}
                </button>
              </div>
            </div>
            {projects.length > 0 && (
              <div className="recent">
                <span className="faint" style={{ padding: '0 10px 4px' }}>
                  Recent
                </span>
                {projects.slice(0, 4).map((p) => (
                  <button key={p.id} className="recent-row" onClick={() => openProject(p.id)}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.idea}</span>
                    <span className="faint">{p.status}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {screen === 'concepts' && (
          <>
            <div className="page-head">
              <div>
                <h2>Five angles</h2>
                <p>{provider === 'local-llm' ? 'Written with your local model.' : 'Written by the built-in story engine.'}</p>
              </div>
              {busy && <span className="spinner" />}
            </div>
            <div className="concepts">
              {concepts.map((c) => (
                <button
                  key={c.id}
                  className={`card ${c.id === conceptId ? 'selected' : ''}`}
                  onClick={() => setConceptId(c.id)}
                >
                  <span className="tag">{c.tone}</span>
                  <h3>{c.title}</h3>
                  <p>{c.logline}</p>
                </button>
              ))}
              {concepts.length === 0 && !busy && <p className="muted">No concepts returned. Go back and try a different idea.</p>}
            </div>
            <div className="footer-actions">
              <button className="btn ghost" onClick={() => setScreen('home')}>
                Back
              </button>
              <button className="btn primary" onClick={writeScript} disabled={!selectedConcept || busy}>
                {busy ? 'Writing…' : 'Write the script'}
              </button>
            </div>
          </>
        )}

        {screen === 'script' && draft && (
          <>
            <div className="page-head">
              <div>
                <h2>{draft.title}</h2>
                <p>
                  {draft.lines.length} lines ·{' '}
                  {draft.source === 'ai' ? `written by ${draft.provider}` : 'built-in engine (no AI answered)'} · edit
                  anything before approving
                </p>
              </div>
              <div className="actions-row">
                <button className="btn ghost" onClick={() => setScreen('concepts')}>
                  Back
                </button>
                <button className="btn primary" onClick={approveScript} disabled={busy}>
                  {busy ? 'Storyboarding…' : 'Approve script'}
                </button>
              </div>
            </div>
            {draft.source !== 'ai' && (
              <p className="hint ai-warning">
                {draft.detail} Add an AI endpoint in Settings to have a model write the script and shot plan.
              </p>
            )}
            <div className="script-list">
              {draft.lines.map((line, i) => (
                <div className="script-scene" key={i}>
                  <div className="script-meta">
                    <span className="scene-num">{String(i + 1).padStart(2, '0')}</span>
                    <span className="faint">{line.split(/\s+/).length} words</span>
                  </div>
                  <textarea
                    className="script-line"
                    value={line}
                    rows={2}
                    onChange={(e) => updateDraftLine(i, e.target.value)}
                  />
                </div>
              ))}
            </div>
            <div className="footer-actions">
              <button className="btn ghost" onClick={writeScript} disabled={busy}>
                Rewrite script
              </button>
              <span className="faint">Narration is generated after the storyboard is approved.</span>
            </div>
          </>
        )}

        {screen === 'storyboard' && script && (
          <>
            <div className="page-head">
              <div>
                <h2>{script.meta.title}</h2>
                <p>
                  {script.scenes.reduce((n, s) => n + s.shots.length, 0)} shots ·{' '}
                  {new Set(script.scenes.flatMap((s) => s.shots.map((sh) => sh.environment))).size} sets ·{' '}
                  {script.scenes.length} voiceover lines · {activeProvider ? `${activeProvider.label}${activeProvider.available ? '' : ' (unavailable)'}` : 'Narration'}
                </p>
              </div>
              <div className="actions-row">
                <button className="btn ghost" onClick={() => setScreen('script')}>
                  Back to script
                </button>
                <button className="btn primary" onClick={() => runRender('new')} disabled={busy}>
                  Render video
                </button>
              </div>
            </div>
            <div className="script-list">
              {script.scenes.map((scene, i) => (
                <div className="script-scene" key={scene.id}>
                  <div className="script-meta">
                    <span className="scene-num">{String(i + 1).padStart(2, '0')}</span>
                    <span className="faint">
                      {scene.shots.length
                        ? scene.shots.map((sh) => `${sh.environment} ${sh.camera.shot}${sh.camera.angle === 'eye' ? '' : `/${sh.camera.angle}`}`).join(' · ')
                        : `${scene.environment} · ${scene.camera.shot} · ${scene.camera.move}`}{' '}
                      · {Math.round(scene.duration)}s
                    </span>
                    <span className="scene-purpose">{scene.objective}</span>
                  </div>
                  <textarea
                    className="script-line"
                    value={scene.narration.text}
                    onChange={(e) => updateLine(scene.id, e.target.value)}
                    rows={2}
                  />
                  <div className="script-tools">
                    <span className="faint">
                      {manualFiles[scene.id] ? manualFiles[scene.id].split(/[\/]/).pop() : 'App-generated voice'}
                    </span>
                    <button className="link-btn" onClick={() => preview(scene.id, scene.narration.text)} disabled={previewing === scene.id}>
                      {previewing === scene.id ? 'Generating…' : 'Hear this line'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="footer-actions">
              <button className="btn ghost" onClick={importAudio}>
                Use my own audio (one file per scene)
              </button>
              <span className="faint">{Object.keys(manualFiles).length} of {script.scenes.length} scenes have imported audio</span>
            </div>
          </>
        )}

        {screen === 'producing' && (
          <section className="producing">
            <div className="frame-box">
              <span className="placeholder">{project?.videoPath ? 'Rendered' : 'Building'}</span>
            </div>
            <div className="progress">
              <span style={{ width: `${Math.max(4, progress)}%` }} />
            </div>
            <div className="status-line">
              <span className="stage-name">{STAGE_LABELS[event?.stage ?? ''] ?? 'Preparing'}</span>
              <span className="message">{event?.message ?? 'Setting up the render'}</span>
            </div>
            <div className="actions-row">
              <button className="btn ghost" onClick={() => window.builderai.cancelRender()}>
                Cancel
              </button>
            </div>
          </section>
        )}

        {screen === 'review' && (
          <>
            {project?.videoPath ? (
              <div className="review">
                <div className="review-media">
                  <video src={media(project.id, 'video.mp4')} controls loop playsInline />
                </div>
                <div className="review-body">
                  <h2>{project.storyboard?.meta.title ?? project.concept?.title ?? 'Your video'}</h2>
                  <p className="review-meta">
                    {project.report ? `${project.report.metrics.duration.toFixed(1)}s · ${project.report.metrics.width}×${project.report.metrics.height} · 30 fps` : ''}
                    {project.report ? ` · ${project.report.passed}/${project.report.total} checks passed` : ''}
                  </p>

                  <div className="qa-summary">
                    <button className="qa-head" onClick={() => setQaOpen((v) => !v)}>
                      <span>Automatic review</span>
                      <span className="faint">{qaOpen ? 'Hide' : 'Details'}</span>
                    </button>
                    {qaOpen && project.report && (
                      <ul className="qa-list">
                        {project.report.checks.map((c) => (
                          <li key={c.name}>
                            <span className={`dot ${c.status}`} />
                            <span>
                              <strong style={{ color: 'var(--text)', fontWeight: 500 }}>{c.name}</strong> — {c.detail}
                            </span>
                          </li>
                        ))}
                        <li>
                          <span className="dot" />
                          <span className="faint">
                            Review inspects sampled frames and the audio stream. It cannot watch the whole video.
                          </span>
                        </li>
                      </ul>
                    )}
                    {project.report && project.report.issues.length > 0 && !qaOpen && (
                      <p className="faint" style={{ margin: '8px 0 0' }}>
                        {project.report.issues.length} item(s) worth checking. Open details.
                      </p>
                    )}
                  </div>

                  <div className="actions-row">
                    <button className="btn primary" onClick={approve}>
                      Approve
                    </button>
                    <button
                      className="btn"
                      onClick={() => {
                        setShowFeedback(true);
                        setFeedback('');
                      }}
                    >
                      Regenerate
                    </button>
                    <button className="btn ghost" onClick={() => project.videoPath && window.builderai.showInFolder(project.videoPath)}>
                      Show file
                    </button>
                  </div>

                  {showFeedback && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <textarea
                        className="feedback"
                        placeholder="What should be different? (optional)"
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                      />
                      <div className="actions-row">
                        <button className="btn primary" onClick={() => runRender('regenerate')} disabled={busy}>
                          Render another take
                        </button>
                        <button className="btn ghost" onClick={() => setShowFeedback(false)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {project.warnings && project.warnings.length > 0 && (
                    <p className="faint" style={{ margin: 0 }}>
                      {project.warnings[0]}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <section className="producing">
                <div className="status-line">
                  <span className="stage-name">Stopped</span>
                  <span className="message">{error || 'No render yet'}</span>
                </div>
                <div className="actions-row">
                  <button className="btn" onClick={() => runRender('new')} disabled={!selectedConcept || busy}>
                    Try again
                  </button>
                  <button className="btn ghost" onClick={startOver}>
                    Back
                  </button>
                </div>
              </section>
            )}
          </>
        )}

        {screen === 'publish' && project?.publishing && (
          <>
            <div className="page-head">
              <div>
                <h2>Ready to publish</h2>
                <p>Titles, thumbnails and description for this short.</p>
              </div>
              <div className="actions-row">
                <button className="btn ghost" onClick={() => project.videoPath && window.builderai.showInFolder(project.videoPath)}>
                  Show video
                </button>
                <button className="btn" onClick={startOver}>
                  Start another
                </button>
              </div>
            </div>
            <div className="publish">
              <div>
                <div className="section">
                  <span className="section-label">Titles</span>
                  {project.publishing.titles.map((t, i) => (
                    <div className="title-option" key={i}>
                      <span>{t}</span>
                      <button onClick={() => copy(t, `title-${i}`)}>{copied === `title-${i}` ? 'Copied' : 'Copy'}</button>
                    </div>
                  ))}
                </div>
                <div className="section">
                  <div className="row-between">
                    <span className="section-label">Description</span>
                    <button
                      className="btn ghost"
                      style={{ padding: '2px 8px', fontSize: 12 }}
                      onClick={() => copy(project.publishing!.description, 'description')}
                    >
                      {copied === 'description' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <textarea className="description" readOnly value={project.publishing.description} />
                </div>
                <div className="section">
                  <div className="row-between">
                    <span className="section-label">Tags</span>
                    <button
                      className="btn ghost"
                      style={{ padding: '2px 8px', fontSize: 12 }}
                      onClick={() => copy(project.publishing!.tags.join(', '), 'tags')}
                    >
                      {copied === 'tags' ? 'Copied' : 'Copy all'}
                    </button>
                  </div>
                  <div className="tags">
                    {project.publishing.tags.map((t) => (
                      <span className="tag-chip" key={t}>
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="section">
                <span className="section-label">Thumbnails</span>
                <div className="thumbs">
                  {project.publishing.thumbnails.map((t) => (
                    <div className="thumb" key={t.id}>
                      <img src={media(project.id, `publish/thumbnail-${t.id.split('-')[1]}.jpg`)} alt={t.caption} />
                      <div className="thumb-meta">{t.rationale}</div>
                    </div>
                  ))}
                </div>
                <p className="hint">Frames taken straight from the approved video at the hook, turn and payoff.</p>
                <button className="btn ghost" onClick={() => window.builderai.showInFolder(project.videoPath || '')}>
                  Open output folder
                </button>
              </div>
            </div>
          </>
        )}
      </main>

      {settingsOpen && (
        <div className="settings-sheet" onClick={() => setSettingsOpen(false)}>
          <aside className="settings-panel" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <h3>Settings</h3>
              <button className="icon-btn" onClick={() => setSettingsOpen(false)} aria-label="Close">
                ×
              </button>
            </div>

            {settings && (
              <>
                <div className="field">
                  <label>Narration provider</label>
                  <select
                    value={settings.narrationProvider}
                    onChange={async (e) => {
                      const next = await window.builderai.saveSettings({
                        narrationProvider: e.target.value as Settings['narrationProvider'],
                        voice: undefined,
                      });
                      setSettings(next);
                    }}
                  >
                    {(providers.length ? providers : [{ id: 'piper', label: 'Piper (offline neural)', available: true, detail: '', voices: [] } as NarrationProviderInfo]).map(
                      (p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                          {p.available ? '' : ' — unavailable'}
                        </option>
                      ),
                    )}
                  </select>
                  <select
                    value={settings.voice ?? ''}
                    onChange={async (e) => setSettings(await window.builderai.saveSettings({ voice: e.target.value }))}
                  >
                    <option value="">Default voice</option>
                    {(activeProvider?.voices ?? info?.voices.map((v) => ({ id: v.name, label: `${v.name} (${v.culture})` })) ?? []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  <span className="hint">
                    {activeProvider?.detail ?? 'Piper runs offline with neural voices — no account, no API key.'}
                  </span>
                </div>

                <div className="field">
                  <label>Speech pace: {settings.narrationRate?.toFixed(2) ?? '1.00'}×</label>
                  <input
                    type="range"
                    min={0.8}
                    max={1.4}
                    step={0.05}
                    value={settings.narrationRate ?? 1}
                    onChange={(e) => setSettings({ ...settings, narrationRate: Number(e.target.value) })}
                    onMouseUp={() => window.builderai.saveSettings({ narrationRate: settings.narrationRate })}
                  />
                  <span className="hint">Lower sounds calmer and slows delivery; higher is snappier.</span>
                </div>

                <div className="field">
                  <label>ElevenLabs (optional)</label>
                  <input
                    type="password"
                    placeholder="API key"
                    value={settings.elevenLabsKey ?? ''}
                    onChange={(e) => setSettings({ ...settings, elevenLabsKey: e.target.value })}
                    onBlur={() => window.builderai.saveSettings({ elevenLabsKey: settings.elevenLabsKey })}
                  />
                  <input
                    type="text"
                    placeholder="Voice ID (optional)"
                    value={settings.elevenLabsVoiceId ?? ''}
                    onChange={(e) => setSettings({ ...settings, elevenLabsVoiceId: e.target.value })}
                    onBlur={() => window.builderai.saveSettings({ elevenLabsVoiceId: settings.elevenLabsVoiceId })}
                  />
                  <span className="hint">
                    Stored only on this PC. Free tier is for non-commercial use with attribution; check ElevenLabs terms before publishing.
                  </span>
                </div>

                <div className="field">
                  <label>Render size</label>
                  <select
                    value={settings.resolution}
                    onChange={async (e) =>
                      setSettings(await window.builderai.saveSettings({ resolution: e.target.value as '720' | '1080' }))
                    }
                  >
                    <option value="1080">1080 × 1920</option>
                    <option value="720">720 × 1280 (faster)</option>
                  </select>
                </div>

                <div className="field">
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={settings.useLlm}
                      onChange={async (e) => {
                        setSettings(await window.builderai.saveSettings({ useLlm: e.target.checked }));
                        setAiStatus(null);
                      }}
                    />
                    Let AI write concepts, script and shots
                  </label>
                  <span className="hint">
                    Off = built-in story engine. When on, the script screen always says which model wrote the lines, or
                    that the built-in engine did.
                  </span>
                </div>

                <div className="field">
                  <label>AI provider</label>
                  <select
                    value={settings.aiPreset ?? 'ollama'}
                    onChange={async (e) => {
                      const preset = aiPresets.find((p) => p.id === e.target.value);
                      const next = await window.builderai.saveSettings({
                        aiPreset: e.target.value,
                        ...(preset ? { llmUrl: preset.baseUrl, llmModel: preset.model } : {}),
                      });
                      setSettings(next);
                      setAiStatus(null);
                    }}
                  >
                    {(aiPresets.length ? aiPresets : [{ id: 'ollama', label: 'Ollama (local)' }]).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={settings.llmUrl}
                    placeholder="https://api.example.com/v1"
                    onChange={(e) => setSettings({ ...settings, llmUrl: e.target.value })}
                    onBlur={() => window.builderai.saveSettings({ llmUrl: settings.llmUrl })}
                  />
                  <input
                    type="text"
                    value={settings.llmModel}
                    placeholder="model id"
                    onChange={(e) => setSettings({ ...settings, llmModel: e.target.value })}
                    onBlur={() => window.builderai.saveSettings({ llmModel: settings.llmModel })}
                  />
                  <input
                    type="password"
                    value={settings.llmKey ?? ''}
                    placeholder="API key (stored on this PC only)"
                    onChange={(e) => setSettings({ ...settings, llmKey: e.target.value })}
                    onBlur={() => window.builderai.saveSettings({ llmKey: settings.llmKey })}
                  />
                  <span className="hint">
                    {aiPresets.find((p) => p.id === (settings.aiPreset ?? 'ollama'))?.note}
                  </span>
                  <div className="actions-row">
                    <button
                      className="btn ghost"
                      onClick={async () => {
                        setAiStatus(null);
                        setAiStatus(await window.builderai.testAi());
                      }}
                    >
                      Test connection
                    </button>
                    <span className={`hint ${aiStatus?.reachable ? 'ok' : aiStatus ? 'bad' : ''}`}>
                      {aiStatus
                        ? aiStatus.reachable
                          ? `Connected · ${aiStatus.model}`
                          : aiStatus.detail
                        : 'Not tested'}
                    </span>
                  </div>
                </div>

                <div className="field">
                  <label>System check</label>
                  <span className="hint">
                    FFmpeg: {info?.ffmpeg.ok ? info.ffmpeg.version : 'missing'}
                    <br />
                    Renderer: {info?.chromeOk ? 'Chrome found' : 'Chrome not found'}
                    <br />
                    Voices: {info?.voices.length ?? 0}
                  </span>
                  <button className="btn ghost" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={() => info && window.builderai.openPath(info.dataDir)}>
                    Open project folder
                  </button>
                </div>

                <p className="hint">
                  BuilderAI {info?.version} · everything renders on this PC. Nothing is uploaded.
                </p>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
