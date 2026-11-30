import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppInfo, Concept, PipelineEvent, ProjectRecord, Settings } from './types';

type Screen = 'home' | 'concepts' | 'producing' | 'review' | 'publish';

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
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const refreshProjects = useCallback(async () => {
    try {
      setProjects(await window.builderai.listProjects());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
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
    [concepts, feedback, idea, project, refreshProjects, selectedConcept],
  );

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
              <button className="btn primary" onClick={() => runRender('new')} disabled={!selectedConcept || busy}>
                Build this one
              </button>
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
                  <label>Narration voice</label>
                  <select
                    value={settings.voice ?? ''}
                    onChange={async (e) => setSettings(await window.builderai.saveSettings({ voice: e.target.value }))}
                  >
                    <option value="">Best available</option>
                    {(info?.voices ?? []).map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.name} ({v.culture})
                      </option>
                    ))}
                  </select>
                  <span className="hint">Offline Windows voices. No account, no API key.</span>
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
                      onChange={async (e) => setSettings(await window.builderai.saveSettings({ useLlm: e.target.checked }))}
                    />
                    Use a local language model when available
                  </label>
                  <span className="hint">Leave on to use Ollama / LM Studio if they are running. Off = built-in story engine.</span>
                </div>

                <div className="field">
                  <label>Local model endpoint</label>
                  <input
                    type="text"
                    value={settings.llmUrl}
                    onChange={(e) => setSettings({ ...settings, llmUrl: e.target.value })}
                    onBlur={() => window.builderai.saveSettings({ llmUrl: settings.llmUrl })}
                  />
                  <input
                    type="text"
                    value={settings.llmModel}
                    onChange={(e) => setSettings({ ...settings, llmModel: e.target.value })}
                    onBlur={() => window.builderai.saveSettings({ llmModel: settings.llmModel })}
                  />
                  <span className="hint">
                    {info?.llm.available ? `Connected: ${info.llm.model}` : 'Not running — the built-in engine is used instead.'}
                  </span>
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
