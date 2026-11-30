# ROADMAP

## Milestone 0 — Discovery and setup (done)

- Inspected PC: Node 26.13, npm 11.20, FFmpeg 9.0.2 (libx264, NVENC), Chrome
  143 installed, no Rust/MSVC toolchain, no `gh` CLI, git 2.53 with working
  GitHub credential for account `KEO-1st`.
- Created private repo `KEO-1st/BuilderAI` through the authenticated GitHub API.
- Inspected all 5 reference videos and recorded findings in
  `REFERENCE_ANALYSIS.md`.

## Milestone 1 — Desktop application (in progress)

- [x] Electron shell + preload IPC
- [x] Minimal black/white/grey UI shell
- [x] Idea input and five concept cards
- [ ] Local project storage + settings panel
- [ ] Full flow wiring to the pipeline

## Milestone 2 — Story engine (in progress)

- [x] Five distinct concepts per idea
- [x] Script beats with hook at 0:00
- [x] Structured, validated storyboard IR
- [x] Character and environment continuity
- [ ] LLM path exercised against a real local model (no model installed yet)

## Milestone 3 — Animation engine (in progress)

- [x] Procedural original characters (toon 3D, outline, no stickman)
- [x] Facial rig: eyes, brows, mouth, blink, gaze, 8 expressions
- [x] Body rig: arms, legs, joints, walk/run/idle/gesture poses
- [x] Eight reusable environments with props and lighting
- [x] Cinematic camera presets and motion
- [ ] Frame capture integration in the desktop pipeline

## Milestone 4 — Complete video pipeline

- [ ] Offline TTS narration (Windows SAPI) + fallback
- [ ] Word-level captions synced to narration timing
- [ ] Generated SFX bed + generated music bed
- [ ] Scene assembly and MP4 (1080x1920, 30fps, H.264/AAC)
- [ ] In-app video preview

## Milestone 5 — Quality review

- [ ] Frame sampling and contact sheet
- [ ] Black-frame / blank-frame detection
- [ ] Motion and expression presence checks
- [ ] Audio silence / clipping checks
- [ ] Duration and pacing checks
- [ ] Limited automatic correction passes
- [ ] Approve / regenerate with feedback

## Milestone 6 — Publishing assets

- [ ] Three titles, three thumbnails, SEO description, tags
- [ ] Local export of assets

## Milestone 7 — Verification

- [ ] Build, launch, render a complete test Short
- [ ] Verify audio/video, regeneration, handoff docs

## Later

- Long-form up to 10 minutes, batch queue, reusable content library, custom
  character library, voice selection, music library.
