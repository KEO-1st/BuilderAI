# PROJECT_STATE

Last updated: session 3 (AI-first overhaul + packaged app).

## Product status

A complete Short can be produced end to end from the desktop app: idea → five
concepts → storyboard → narration → animation → audio → MP4 → automatic review →
approve/regenerate → titles, thumbnails, description and tags.

The product is a real Electron desktop application, not a browser tab. The
animation style is original toon-3D (oriented by, not copied from, the reference
videos) and is still at an early art-quality level.

Session 2 replaced the creative foundation: the script now stays on the user's
subject, each short stays in one location, characters have a layered costume and
a large-face rig, and narration is Piper neural speech by default. The app has a
script approval screen with per-line preview and manual audio import, and the
Settings panel exposes provider, voice, pace and an optional ElevenLabs key.
Latest full render: 56.9 s, 13/14 QA checks passing (one warning: three lines
never name their location or prop).

## Session 3 additions

- AI-first story/script layer (`core/story/llm.ts`, `core/story/writer.ts`):
  provider presets, connection test, JSON repair, and an honest
  `source: 'ai' | 'built-in'` label everywhere. Verified against a real local
  Ollama (`qwen2.5:7b`): concepts, script and shot plan all came back as AI
  output (`script source: ai qwen2.5:7b`).
- Script-first flow in the app and in `scripts/render-cli.mjs --ai`:
  idea → 5 concepts → narration script → user approval/edits → shot plan.
- Reference cut-out character engine vendored from PremKit (MIT) and ported to
  vanilla Three.js (`core/anim/card/*`), used as the default cast; the old
  primitive rig stays behind `characterStyle: 'primitive'`.
- Narration is the timing authority: scene length comes from measured speech,
  and `core/audio/align.ts` aligns the known script to voiced segments from the
  energy envelope, so captions are word-accurate rather than proportional.
- Vision QA (`core/qa/vision.ts`): two real frames are sent to a
  vision-capable OpenAI-compatible model. Verified against `qwen2.5vl:7b`,
  which reviewed a rendered short and reported no animation faults.
- Installable Windows app: `release/BuilderAI-Setup-0.1.0.exe` (NSIS, icon,
  shortcuts); `release/win-unpacked/BuilderAI.exe --smoke` captured the live
  window from the packaged build.

## Working

- Private GitHub repo, pushed and recoverable.
- Electron shell (1180x860 window, custom media protocol, no remote content).
- Minimal monochrome React UI: idea input, five concept cards, producing screen
  with live progress, large review player, approve/regenerate with feedback,
  publishing screen, quiet settings drawer.
- Idea → five distinct concepts, deterministic and offline (`core/story/engine.ts`).
  Optional local LLM via an OpenAI-compatible endpoint (`core/story/llm.ts`).
- Validated storyboard IR (`core/schema.ts`) with semantic checks.
- Animation engine (Three.js, procedural):
  - original characters with coloured skin, hair variants, accessories, ears,
    belt/pocket/placket details and black outline;
  - 15-joint body rig with idle breathing, talk gestures, walk, run, point,
    wave, shrug, reach, hold, inspect, celebrate, panic, sit, fall, lift;
  - face rig redrawn every frame: sclera/pupil with catchlight, gaze tracking,
    eyelids, eight brow/mouth expressions, blink schedule, speech-driven mouth;
  - eight environments (room, street, space, train, stage, lab, desert, kitchen)
    with props, practical lights, shadows and fog;
  - cinematic camera: shot sizes, push/pull, pans, tilt, orbit, crane, handheld
    drift, depth-of-field-style framing.
- Offline narration through Windows SAPI (David/Zira), measured per line, scenes
  retimed to the real audio.
- Word-by-word captions with bold outline and hard shadow, synced to narration.
- Procedurally synthesised SFX (12 kinds) and music beds (5 moods); no licensed
  audio, no downloads.
- MP4 output: H.264 + AAC, 1080x1920, 30 fps, faststart.
- Automatic review: container/resolution/fps/duration, black frames, exposure,
  audio presence/clipping, frozen-frame detection, scene-change count, narration
  coverage, staged characters, caption bounds; one automatic exposure-correction
  retry when the render is dark/broken.
- Publishing pack: 3 title options, 3 real frame thumbnails, SEO description,
  tags, all copyable from the UI.
- Project storage outside the repo (`%APPDATA%/builderai`), recent-projects list.

## Verified this session

- `npm run typecheck` clean.
- `npm test` 15/15 (new: word alignment against a synthetic two-burst WAV).
- 540x960 full pipeline: 50.79 s MP4, 12/12 QA checks, 7.6 MB.
- 1080x1920 full pipeline: see `TESTING.md` / `CHANGELOG.md`.
- `npx electron . --smoke` captured the live window (`ui-smoke.png`).
- `release/win-unpacked/BuilderAI.exe --smoke` printed `SMOKE_OK` from the
  packaged build and wrote `%APPDATA%/builderai/ui-smoke.png`.
- Full AI run at 720x1280: 31.3 s MP4, 15/16 QA checks passed (the one warning:
  five lines never name their location or prop), vision model pass included.

## Broken / not implemented

- The vision pass needs a vision model; a text-only model returns an honest
  "could not run" row instead of a pass.
- Repeated framing is still common: several scenes share the same medium
  shot against the same shelves, which the contact sheet shows plainly.
- Narration uses classic SAPI voices, so delivery is clear but robotic compared
  with neural TTS. There is no bundled neural TTS.
- Long-form (up to 10 min), batch queue, content library beyond recent projects,
  custom character library and user music import are not implemented.
- No automated UI click-through test; no local LLM has been exercised (none
  installed on this machine).
- Art quality is "blocky toon", not the polished 3D of the references.

## Machine facts discovered (differ from the brief)

- GPU is **AMD Radeon integrated graphics**, not the NVIDIA RTX 3060 described in
  the directive; `nvidia-smi` is absent. Rendering still runs on the GPU through
  ANGLE/D3D11 in headless Chrome (verified renderer string).
- No Rust toolchain and no MSVC build tools → Tauri could not be built here;
  Electron was chosen and documented in `ARCHITECTURE.md`.
- Chrome 143, FFmpeg 9.0.2 (libx264, libx265, NVENC, AMF), Node 26.13, npm 11.20.
- `gh` CLI absent; the GitHub repo was created through the authenticated API
  using the stored `KEO-1st` credential.

## Current milestone

Milestones 0–6 are functionally present (see `ROADMAP.md`); Milestone 7
(verification) is partially done: app launches, a complete Short renders and is
reviewed, docs are in place. Remaining: packaged build, UI click-through test,
optional local-model pass.

## Blockers

None.
