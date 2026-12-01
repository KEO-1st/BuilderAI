# ARCHITECTURE

## AI layer (session 3)

`core/story/llm.ts` resolves provider presets/env, probes the endpoint and calls
chat completions. `core/story/writer.ts` turns an idea + concept into a narration
script and then a validated shot plan; `core/audio/align.ts` aligns that script to
the recorded audio for caption timing. `core/qa/vision.ts` sends sampled frames
to a vision model and folds its findings into the QA report.

## Stack decision

| Need | Choice | Why |
|------|--------|-----|
| Desktop shell | **Electron** | Tauri was the preferred option but this PC has no Rust toolchain and no MSVC build tools; adding both only to compile the shell is a large, fragile step for a zero-budget product. Electron ships a Chromium runtime we also reuse for offline frame rendering. Documented trade-off: larger installer (~150 MB). |
| UI | React + TypeScript + Vite | Minimal UI, fast iteration. |
| 3D / animation | Three.js (WebGL2) | Procedural characters, real joints, real facial rig, real lighting, offline, free. |
| Frame capture | puppeteer-core + installed Chrome headless | Deterministic: the page renders frame `t = i/30` on demand, then composites the WebGL canvas + caption overlay into a 2D canvas and returns `toDataURL`. ~50 ms/frame; CDP screenshots cost ~780 ms/frame and were rejected. No real-time recording, no dropped frames. |
| Audio | Provider abstraction in `core/audio/providers.ts`: **Piper** (offline neural, default), Windows SAPI (fallback), user-uploaded WAV/MP3 (`manual`), optional ElevenLabs | Free and offline by default; cloud voice is opt-in and never required. ElevenLabs free tier is non-commercial with attribution — stated in the UI. |
| SFX / music | Synthesised procedurally with ffmpeg filters | Free, licence-clean, deterministic. |
| Assembly | FFmpeg | MP4 H.264 + AAC, 1080x1920, 30 fps. |
| Validation | zod | Storyboard IR is validated before rendering; errors are actionable. |

Renderer resolution is configurable (default 1080x1920). The actual machine has
integrated **AMD Radeon** graphics (not the RTX 3060 in the brief); headless
Chrome uses it through ANGLE/D3D11 and the renderer string is recorded in the
render log. Measured: ~50 ms per 1080x1920 frame end to end (draw + JPEG encode +
disk write), i.e. roughly 80 s for a 50 s Short, plus ~10 s encode and review.
Settings offers 720x1280 for slower machines; the pipeline still outputs whatever
resolution is configured (no silent upscale).

## Data flow

```
User idea
  → story/engine.ts  (or optional local LLM via story/llm.ts)
  → Concept[5]  ──user picks one──►  conceptToStoryboard()
  → Storyboard IR (zod validated, semantic checks)
  → audio/tts.ts: one WAV per scene line, measured durations
  → retime: scene.duration = measured narration + breathing room
  → captions: word cues distributed across measured speech
  → driver.ts: headless Chrome opens render/index.html with the storyboard
       renderer.ts builds the world, then for each frame i:
         window.renderFrame(i/30) → WebGL draw + caption overlay
         page.screenshot() → PNG
  → video/ffmpeg.ts: PNG sequence + mixed WAV → MP4
  → qa/review.ts: sample frames, contact sheet, black-frame/motion/audio checks
  → pipeline corrections (max 2 passes)
  → UI preview → Approve / Regenerate
  → publish/assets.ts: 3 titles, 3 thumbnails, description, tags
```

## Repository layout

```
core/
  schema.ts            storyboard IR + validation
  story/engine.ts      five concepts, staging, storyboard build
  story/llm.ts         optional OpenAI-compatible local model bridge
  anim/                character rig, face rig, poses, world, camera
  render/              headless-Chrome frame driver
  audio/               TTS, SFX/music synthesis, mix
  video/               ffmpeg assembly
  qa/                  automated review
  pipeline.ts          orchestration + progress events
electron/              main process, preload, IPC, project storage
render/                browser entry point for the animation engine
src/                   React UI
scripts/               build + CLI helpers
tests/                 node:assert tests compiled by esbuild
```

## Storage

- App data: `%APPDATA%/BuilderAI/` — `settings.json`, `projects/<id>/`,
  `renders/<id>/frames`, `renders/<id>/*.mp4`.
- Nothing generated is written inside the repository; all of it is gitignored.
- The repository holds only source, docs, tests and configuration.

## Electron process boundaries

- **Main** (`electron/main.ts`): window, IPC handlers, project store, media
  protocol (`bai://media/<project>/<file>`), pipeline orchestration, progress
  events over `pipeline:event`.
- **Preload** (`electron/preload.ts`): narrow, typed `contextBridge` API. No Node
  access in the renderer.
- **Renderer** (React): UI only; never touches the filesystem or child processes.
- **Headless Chrome** (separate process, launched by the pipeline): runs only the
  bundled animation engine from `dist-render/renderer.js` and never loads remote
  content.

## Deliberate limits (honest)

- Narration uses installed Windows SAPI voices (David/Zira). Natural-sounding
  neural TTS is a future option; a hook exists for any OpenAI-compatible local
  TTS endpoint, but none is bundled.
- The "AI" creative layer is a deterministic local story engine unless the user
  runs a local LLM. No paid cloud model is required or assumed.
- Automatic visual review is frame-based (contact sheet + pixel statistics),
  not full video understanding. It is described as such in the UI.
