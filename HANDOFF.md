# HANDOFF

## Resume here

1. `cd` into the repository (default: `C:\Users\keoja\OneDrive\Desktop\BuilderAI`).
2. `git status` → `git fetch origin` → `git pull --ff-only origin main`.
3. Read `PROJECT_STATE.md`, `ROADMAP.md`, this file, then `git log --oneline -10`.
4. `npm install` (only if `node_modules` is missing).
5. Continue with **Current next action** below.

The reference videos are untracked on purpose. If `Refs/` is missing on another
PC, copy the five `.mp4` files back into `Refs/` manually.

## Current branch / state

- Branch: `main`
- Working directory: repository root
- Desktop shell: Electron (Tauri unavailable: no Rust/MSVC on this PC)

## Current next action

(updated each session — see below)

## Commands

```bash
npm install
npm run build      # UI + main + render bundle
npm start          # build then launch the desktop app
npm run typecheck
npm test
node scripts/render-cli.mjs "test idea" out.mp4   # headless pipeline check
```

## Known issues and decisions

- Tauri rejected (no Rust toolchain, no MSVC build tools, zero-budget). Electron
  is the documented alternative.
- No local LLM installed → creative layer uses the deterministic engine. Set
  `BUILDERAI_LLM_URL` / `BUILDERAI_LLM_MODEL` to use a local OpenAI-compatible
  server.
- narration: Windows SAPI only (offline, free). Quality is documentary-robotic,
  documented as a limitation.
- Never commit `Refs/`, media, or credentials. `.gitignore` covers them.
