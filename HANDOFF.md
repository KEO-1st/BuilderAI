# HANDOFF

## Resume here

```bash
cd "C:\Users\keoja\OneDrive\Desktop\BuilderAI"     # or wherever it is cloned
git status
git fetch origin
git pull --ff-only origin main
git log --oneline -10
```

Then read `PROJECT_STATE.md`, this file, and `ROADMAP.md` before touching code.
`Refs/` is intentionally untracked: if it is missing on the other PC, copy the
five reference `.mp4` files into `Refs/` manually.

Run it:

```bash
npm install          # only if node_modules is missing
npm start            # builds UI + main + render bundle, then launches the app
```

## Current branch / commit

- Branch: `main`, tracking `origin/main`.
- Working directory: repository root.
- Desktop shell: Electron (Tauri unavailable: no Rust, no MSVC on this PC).

## What was just implemented (session 2)

- Story templates rewritten so every beat stays on the user's subject; one
  environment per short; extra characters only when the line mentions someone.
- Character rig: layered costume, hats, fingers, new large-feature face texture.
- Camera retuned (medium 4.3 m / wide 5.4 m / close-up 2.6 m); close-ups centre
  the actor; long scenes cut to a second angle of the same size.
- Narration providers: Piper (default, offline), SAPI, manual upload, optional
  ElevenLabs. Script screen with per-line editing/preview and audio import.
- QA: "Visuals match narration" and "Environment coherence" checks added.
- Verified: typecheck, 14 unit tests, Electron smoke, full 720x1280 render
  (56.9 s, 13/14 QA, 1 warning: 3 lines never name their location or prop).

## What was implemented (session 1)

- Full product skeleton: storyboard IR, story engine, Three.js animation engine,
  headless frame renderer, offline TTS, procedural audio, ffmpeg assembly,
  automatic QA, publishing assets, Electron app and minimal UI.
- Verified: typecheck, 12 unit tests, real 540x960 and 1080x1920 renders,
  Electron window capture.

## Exact next action

1. Run `npm start`, pick a concept, open the new **script screen**, edit a line,
   press "Hear this line", then "Render video". This proves the new IPC paths
   (`narration:preview`, `narration:providers`, `audio:pick`, edited storyboard
   render) inside the real desktop window — they are built and typechecked but
   not yet exercised through the UI.
2. Art pass on the store/diner set: the room is too wide, so medium shots leave
   large empty walls. Add foreground dressing (shelving ends, hanging signs) or
   reduce set width so every medium shot is filled.
3. Then forced alignment: use ElevenLabs `with-timestamps` when that provider is
   active, and evaluate WhisperX for Piper audio, so captions are word-accurate
   instead of proportional. Document the install cost before committing to it.

## Commands

```bash
npm run build         # UI + main + render bundle
npm start             # build + launch
npm run typecheck
npm test
node scripts/render-cli.mjs "why elevators hum at night" --out media/check
node scripts/render-cli.mjs "idea" --stills 1,4,8 --out media/stills
npx electron . --smoke        # writes ui-smoke.png into the app data folder
```

## Known issues / decisions

- **Tauri rejected**: no Rust toolchain, no MSVC build tools, zero budget.
  Electron reuses the Chromium we also use for frame rendering.
- **Renderer is headless Chrome + `puppeteer-core`**, using in-page
  `canvas.toDataURL` capture (~50 ms/frame) instead of CDP screenshots
  (~780 ms/frame). Do not switch back to `page.screenshot`.
- **Narration**: Piper (`python -m piper`, voice models in
  `%APPDATA%/builderai/voices`) is the default; SAPI is the fallback. Piper must
  write a WAV via `-f` — `--output-raw` deadlocks because its stdout is not read.
  ElevenLabs is opt-in with a key and is non-commercial on the free tier.
  Captions are proportional word timings, not forced alignment (known gap).
- **No cloud AI**: local deterministic story engine by default; a local
  OpenAI-compatible server can be configured in Settings (`BUILDERAI_LLM_URL`,
  `BUILDERAI_LLM_MODEL`). Fallback is automatic and validated.
- **GPU**: this machine has integrated AMD Radeon graphics (not the RTX 3060 in
  the brief). WebGL runs on it via ANGLE/D3D11; a full 1080x1920 render takes a
  few minutes.
- **Frames are JPEG** (quality 95) written under the app data folder, never into
  the repo.
- Generators live in `core/anim/*`; scene staging rules in `core/story/engine.ts`
  (`STAGE` table) — that is where to improve shot variety.
- Keep `Refs/`, `media/`, and credentials out of commits (`.gitignore` covers
  them; verify with `git status` before committing).

## If a session ends unexpectedly

Update `PROJECT_STATE.md` + this file, run `npm run typecheck && npm test`,
commit and push. Never force-push; always `git pull --ff-only` first.
