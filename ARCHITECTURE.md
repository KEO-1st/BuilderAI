# ARCHITECTURE

## AI layer (session 4)

`core/story/llm.ts` resolves provider presets/env, probes the endpoint and calls
chat completions. `core/story/writer.ts` turns an idea + concept into a narration
script (9-11 lines, with one expansion call if a local model returns fewer) and
`core/story/director.ts` plans the production one narration line at a time: the
model chooses a set, action, subject, prop and objective per line, and the engine
expands each beat into 3-4 shots with real coverage grammar. A plan that stays in
fewer than three sets, or stages fewer than half the lines as physical actions,
is rejected and reported. `core/audio/align.ts` aligns the script to recorded
audio for caption timing. `core/qa/vision.ts` sends sampled frames to a vision
model and folds its findings into the QA report.

## Shot production model

A `Scene` is one approved voiceover line and owns the narration timing. Its
`shots: Shot[]` are the production units: each shot has its own environment,
time of day, staging, camera cue and word range. Narration remains the timing
authority; shot boundaries snap to the measured word timestamps, so no shot can
drift away from what the narrator is saying.

- `core/anim/sets.ts`: 22 sets (castle, castle wall, village, market, harbor,
  battlefield, throne hall, workshop, forest, bridge, temple, interiors and
  modern rooms), with the walkable stage height and clear stage mark of each. A
  raised set (rampart, quay, bridge deck) moves the cast up to its floor.
- `core/anim/camera.ts`: subject-solved camera. A shot names a subject and a
  size; the camera is solved from the subject's position and head height, so
  close-ups, OTS, low/high, overhead and aerial framings all keep the face in
  frame. Moves animate framing parameters, never raw coordinates.
- `core/anim/world.ts`: builds one stage per shot, places the cast on the set's
  floor, walks them in world space with foot planting, keeps every character
  silent (`talking = 0`), and draws captions from the measured word cues.
- `core/story/director.ts`: deterministic shot planner (default) plus the AI
  beat gate. Both produce the same `Shot` IR; `source` says which was used and
  every rejection reason is reported in `issues`.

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
  → story/engine.ts: Concept[5]  ──user picks one──►  writer.writeScript()
  → narration script (9-11 voiceover lines, no characters speaking)
  → director: AI beats (set/action/subject/prop/objective per line)
       or deterministic planner when no model is configured
  → Scene[] with 3-4 Shot[] each: every shot has its own set, staging and camera
  → Storyboard IR (zod validated, semantic checks)
  → narration: one WAV per line (Piper default, SAPI fallback), measured
  → retime: scene.duration = measured narration + breathing room
  → shots: boundaries snapped to measured narration words
  → captions: word cues distributed across measured speech
  → driver.ts: headless Chrome opens render/index.html with the storyboard
       world.ts builds a stage per shot, then for each frame i:
         window.renderFrame(i/30) → WebGL draw + caption overlay
         page.screenshot() → PNG
  → video/ffmpeg.ts: PNG sequence + mixed WAV → MP4
  → qa/review.ts: sample frames, shot/camera/set checks, contact sheet, audio
  → qa/vision.ts: two frames to a vision model when configured
  → pipeline corrections (max 2 passes)
  → UI preview → Approve / Regenerate
  → publish/assets.ts: 3 titles, 3 thumbnails, description, tags
```

## Repository layout

```
core/
  schema.ts            storyboard IR (Scene → Shot[]) + validation
  story/engine.ts      five concepts, deterministic staging, storyboard build
  story/director.ts    shot planner, AI beat gate, set/action/prop inference
  story/writer.ts      script → director → validated storyboard
  story/llm.ts         optional OpenAI-compatible local model bridge
  anim/sets.ts         22 cinematic sets, props, stage heights/marks
  anim/camera.ts       subject-solved cinematic camera
  anim/world.ts        per-shot stages, silent cast, world-space walking
  anim/card/           cut-out character rig and actions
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

- The deterministic planner is the default when no model answers. It is a real
  shot planner, but its taste is fixed; only the AI path reads the narration
  line by line.
- The AI director plans one beat per line and the engine expands it to 3-4
  shots. A 10-line short therefore has about 30 shots, not the 40-100 of a longer
  production; the engine supports more as the script grows.
- The cast is one cut-out face/body style. Characters can be staged, turned and
  posed independently, but they are not sculpted 3D actors.
- Narration is Piper (offline neural) by default, with Windows SAPI as a retry
  and a manual-recording import. No cloud voice is required.
- Automatic visual review is frame-based (contact sheet + pixel statistics),
  plus an optional vision model. It is not full video understanding.
- The vision pass needs a vision-capable model and enough context; a 7B model at
  4096 tokens reviews two frames only.
