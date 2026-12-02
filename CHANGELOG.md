# CHANGELOG

## Session 4 — shot-directed production

- Storyboard IR is now a production plan: each narration line owns 3-4 `Shot`s,
  each with its own environment, staging, camera, lighting and word range.
  Narration stays the timing authority; shot boundaries snap to measured words.
- Set bank grown from 8 rooms to 22 cinematic sets (castle, castle wall,
  village, market, harbor, battlefield, throne hall, workshop, forest, bridge,
  temple, house, street, store, lab, kitchen, elevator, train, desert, space,
  stage). Sets expose their walkable floor height and a clear stage mark, so the
  cast stands on the rampart/quay/bridge instead of buried to the chest, and
  market stalls no longer hide the actors.
- Subject-solved camera ported from PremKit's framing ideas: close-up, OTS,
  low/high, overhead, aerial, tracking, crane, orbit, whip-pan and dolly-through,
  with framing parameters (not raw coordinates) animated.
- Silent-actor rule: the narrator is never on screen, `talking` is forced to 0,
  and the AI is told no dialogue/lip-sync. Idle/talk beats are staged as
  physical actions.
- AI director: the model chooses one beat per line (set, action, subject, prop,
  objective); the engine expands it into coverage. Plans with fewer than three
  sets or fewer than half physical lines are rejected with reasons.
- Script expansion: if a local model returns 6-8 lines, one follow-up asks for
  the missing beats to reach the 9-11 line, 45-60 s target.
- Narration robustness: curly quotes/em dashes are normalised before Piper, and
  a failed line is retried with the Windows voice instead of leaving silence.
- QA: shot count/coverage, set variety, camera variety, repeated compositions,
  physical actions, voiceover-only narration, world-space walking, per-line
  narration audio. Vision review now sends two frames so a 4096-token model can
  answer.
- 16 unit tests (new: director plans multiple sets/shots).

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
