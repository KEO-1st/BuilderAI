# ROADMAP

## Milestone 0 — Discovery and setup (done)

- Inspected PC: Node 26.13, npm 11.20, FFmpeg 9.0.2, Chrome 143, AMD Radeon
  integrated GPU (no NVIDIA tooling present), no Rust/MSVC, no `gh` CLI, git
  2.53 with a working GitHub credential for `KEO-1st`.
- Created private repo `KEO-1st/BuilderAI` via the authenticated GitHub API.
- Analyzed all five reference videos; findings in `REFERENCE_ANALYSIS.md`.

## Milestone 1 — Desktop application (done)

- [x] Electron shell + preload IPC + custom media protocol
- [x] Minimal black/white/grey UI (idea → concepts → producing → review → publish)
- [x] Idea input, five concept cards, selection flow
- [x] Quiet settings panel (voice, resolution, local-model endpoint, diagnostics)
- [x] Local project storage outside the repo, recent-projects list
- [ ] Installable `.exe` (electron-builder) — deferred

## Milestone 2b — Creative quality overhaul (session 2, done)

- [x] Reference-driven visual spec (thick-outline toon characters, detailed sets)
- [x] Script rewritten to stay on the subject; one location per short
- [x] Layered costume, hats, hands, large-feature face texture
- [x] Camera distances retuned; close-ups centre the actor
- [x] Narration providers (Piper default) + script approval screen + manual audio
- [x] QA: visuals-match-narration and environment-coherence checks
- [ ] Forced alignment for word-accurate captions
- [ ] Store/diner set dressing so medium shots are not half-empty wall
- [ ] Character art pass (hair shapes, jaw, hands) to close the gap to Refs

## Milestone 2 — Story engine (done)

- [x] Five distinct concepts per idea
- [x] Script beats with the hook at 0:00
- [x] Structured, validated storyboard IR with semantic checks
- [x] Character and environment continuity
- [x] Optional local-LLM path with automatic fallback
- [ ] Exercise the LLM path against a real local model

## Milestone 3 — Animation engine (done)

- [x] Procedural original toon-3D characters (no stickman, no white blank head)
- [x] Face rig: eyes, pupils, brows, mouth, blink, gaze, 8 expressions
- [x] Body rig: 15 joints, idle/talk/walk/run/point/wave/shrug/reach/hold/
      inspect/celebrate/panic/sit/fall/lift
- [x] Eight reusable environments with props, practical lights, fog, shadows
- [x] Cinematic camera presets and constant motion
- [x] Headless frame capture integrated in the app pipeline

## Milestone 4 — Complete video pipeline (done)

- [x] Offline TTS narration (Windows SAPI) + retiming to measured audio
- [x] Word-level captions synced to narration
- [x] Procedural SFX and music beds (licence-clean)
- [x] Scene assembly; MP4 1080x1920 @ 30 fps H.264/AAC
- [x] In-app video preview

## Milestone 5 — Quality review (done)

- [x] Frame sampling and contact sheet
- [x] Black-frame / exposure detection
- [x] Frozen-frame (static animation) detection
- [x] Scene-change and duration checks
- [x] Audio silence / clipping checks
- [x] Caption-timing and staging checks
- [x] One automatic exposure-correction retry, then report
- [x] Approve / regenerate with optional feedback (stored with the project)

## Milestone 6 — Publishing assets (done)

- [x] Three title options
- [x] Three thumbnails taken from the approved video
- [x] SEO description and tags
- [x] Copy-to-clipboard and open-output-folder in the app

## Milestone 7 — Verification (in progress)

- [x] Build and launch the desktop app (`npm start`, `--smoke` capture)
- [x] Render a complete Short headlessly at 1080x1920 with narration and review
- [x] Verify output container, duration, audio and QA result
- [ ] Click through the full flow inside the running app
- [ ] Package the app for a clean install

## Next up (priority order)

1. Click-through verification in the app; fix any IPC/UX gaps found.
2. Art pass on characters and sets (better silhouettes, more set dressing).
3. Neural local TTS option (Piper or Windows OneCore neural voices).
4. Package with electron-builder; add an app icon.
5. Long-form mode (up to 10 minutes) with chapter pacing.
6. Content library UI (browse, re-open, re-render, delete).
7. Optional vision-model critique of the sampled contact sheet.

## Later

Batch production queue, custom character library, music/voice import, caption
style presets, multi-language narration, YouTube upload.
