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

## What was just implemented (session 1)

- Full product skeleton: storyboard IR, story engine, Three.js animation engine,
  headless frame renderer, offline TTS, procedural audio, ffmpeg assembly,
  automatic QA, publishing assets, Electron app and minimal UI.
- Verified: typecheck, 12 unit tests, real 540x960 and 1080x1920 renders,
  Electron window capture.

## Exact next action

1. Open the app with `npm start`, type an idea, follow the five-concept flow and
   watch a full render inside the app (this is the last unverified path; the
   pipeline itself is verified headlessly).
2. Then pick one of the polish items in `ROADMAP.md` → "Next up".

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
- **Narration**: Windows SAPI only. Voice can be changed in Settings. Robotic
  quality is a known limitation.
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
