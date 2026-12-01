# CHANGELOG

## Session 3 — AI-first engine, real installer

- AI providers reworked into presets with reachability probing, JSON repair and
  explicit AI/fallback reporting (`core/story/llm.ts`).
- Script-first pipeline: `writeScript` → approval → `buildStoryboardFromScript`,
  wired through Electron IPC, preload, types and two new UI screens.
- New `core/story/writer.ts`; concepts and shot plans now come from the model,
  validated against the storyboard schema with a labelled fallback.
- Word-level narration alignment (`core/audio/align.ts`) feeding caption cues.
- Vision-model QA pass (`core/qa/vision.ts`, `core/video/ffmpeg.ts frameAt`).
- Packaged Windows app via electron-builder (`electron-builder.yml`,
  `build/icon.png`, `npm run dist`), tested from `release/win-unpacked`.
- 3 new tests (15 total).

## [0.2.0] — session 2 (creative foundation)

### Story
- Rewrote all five narrative angles so every beat stays on the user's subject
  (subject noun woven through the script) instead of drifting into generic
  "manual / maintenance crew" filler. Beats now take a key-object noun.
- Stories stay in one environment (the idea's topic decides the location) so a
  short no longer teleports between lab, street and bedroom.
- A second character only appears when the narration mentions another person.
- Topic detection now scores by word specificity, so "cashier" beats "shift".

### Character and face
- Rebuilt the rig: lathe torso, layered costume (shirt + open vest with lapels
  and buttons), hats, ears, fingers with grip, shoes, outline pass.
- New 1024px face texture: larger sclera and pupils, lids, brows, teeth, lip
  shapes, sweat, glasses, moustache.
- Brighter character palettes so cast reads against dark sets.

### Camera and environment
- Shot distances retuned (medium 4.3 m, wide 5.4 m, close-up 2.6 m); close-ups
  always centre the actor instead of cropping the head.
- Long scenes use a second angle of the same shot size (never a random re-crop).
- Elevator rebuilt with in-frame button panel (unlit texture), indicator, handrail.
- Store gained a register screen and shelf detail; procedural textures for wood,
  plaster, tile, fabric, signage, screens, posters.

### Narration and app
- Provider architecture: `piper` (offline neural, default), `sapi`, `manual`
  upload, `elevenlabs` (key required, licence caveat in UI).
- Settings: provider picker, voice picker, speech pace, ElevenLabs key/voice.
- New script-review screen: edit every narration line, preview it with the
  selected provider, or import one audio file per scene.
- `narration:providers`, `narration:preview`, `audio:pick` IPC handlers.

### QA
- New checks: "Visuals match narration" (each line must name its location or
  prop) and "Environment coherence" (≤3 distinct locations).

## [0.1.0] — session 1

### Foundation

- Created private GitHub repository `KEO-1st/BuilderAI` with recovery docs.
- Inspected the machine: Node 26.13, FFmpeg 9.0.2, Chrome 143, integrated AMD
  Radeon GPU (no NVIDIA tooling despite the brief), no Rust/MSVC, no `gh` CLI,
  git credential available for `KEO-1st`.
- Analyzed all five reference videos (frames, pacing, caption style, character
  construction) in `REFERENCE_ANALYSIS.md`.

### Story and data

- Storyboard IR (`core/schema.ts`): scenes, environments, characters,
  appearance continuity, actions, expressions, camera, lighting, narration,
  captions, SFX, transitions; zod validation plus semantic checks.
- Deterministic five-angle story engine with ten-beat scripts and staging rules
  (`core/story/engine.ts`).
- Optional local-LLM bridge with strict JSON prompts and validated fallback
  (`core/story/llm.ts`, `core/story/prompts.ts`).

### Animation engine

- Procedural toon-3D characters: oversized heads, coloured skin, hair variants,
  accessories, ears, outfit trim, black outline.
- 15-joint rig with 15 actions, pose blending and idle layers.
- Face rig redrawn per frame: sclera/pupil/catchlight, gaze tracking, eyelids,
  blinking, brow angle, eight expressions, speech-driven mouth.
- Eight environments with props, practical lights, shadows, fog.
- Cinematic camera rig with nine moves and permanent handheld drift.
- Word-by-word captions with outline and hard shadow; vignette and grain overlay.

### Pipeline

- Headless Chrome frame rendering driven by explicit timestamps; capture moved
  from CDP screenshots (~780 ms/frame) to in-page canvas compositing
  (~50 ms/frame).
- Offline Windows SAPI narration per scene, measured, with scenes re-timed to
  real audio and word-level caption cues.
- Procedural SFX (12) and music beds (5 moods) synthesised in Node; mixed with
  narration ducking, soft limiting and per-scene mouth envelopes.
- FFmpeg assembly to H.264/AAC 1080x1920 @ 30 fps with faststart.

### Review and publishing

- Automatic review: container/resolution/fps/duration, black frames, exposure,
  audio presence/clipping, frozen frames, scene changes, narration coverage,
  staging, caption bounds; contact sheet; one exposure-correction retry.
- Publishing pack: three titles, three frame thumbnails, SEO description, tags.

### Desktop app

- Electron shell with preload IPC, custom `bai://` media protocol, project store
  in app data, settings.
- Minimal monochrome React UI for the whole flow, plus recent projects and a
  quiet settings drawer.
- `--smoke` mode captures the real window for verification.

### Verified

- Typecheck clean, 12/12 unit tests.
- 540x960 and 1080x1920 end-to-end renders with narration; 12/12 QA checks.
- Runtime tuned to the 60–65 s Shorts target (61.4 s measured).
- Electron window captured successfully.
