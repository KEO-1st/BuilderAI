# PROJECT_STATE

Last updated: session 1 (initial foundation).

## Product status

Foundation being built. Desktop shell, story engine, storyboard IR and the
animation renderer are in place; the full render pipeline is being wired.

## Working

- Private GitHub repository with recovery documents.
- Electron desktop shell (real desktop window, not a browser tab).
- Minimal monochrome React UI.
- Storyboard IR with zod validation and semantic checks (`core/schema.ts`).
- Deterministic five-concept story engine + script/storyboard staging
  (`core/story/engine.ts`).
- Optional local-LLM bridge (`core/story/llm.ts`), no cloud key required.
- ffmpeg detected on the machine (9.0.2), Chrome detected, Node 26, SAPI voices
  David/Zira available for offline narration.

## Broken / not yet implemented

- Frame renderer wiring, TTS, audio mix, MP4 assembly, QA, publishing assets.
- Packaging into an installer (.exe) — app currently launches via `npm start`.

## Current milestone

Milestone 0 (discovery/setup) complete; Milestone 1 (desktop app) and
Milestone 3 (animation engine) in progress.

## Last successful tests

- Typecheck / render tests: recorded in `TESTING.md`.

## Blockers

None. Tauri was rejected: Rust toolchain and MSVC build tools are not installed
on this PC and installing them is a heavy, failure-prone step for a zero-budget
local-first project; Electron is used instead and documented in
`ARCHITECTURE.md`.
