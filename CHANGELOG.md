# CHANGELOG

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
