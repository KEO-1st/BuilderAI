# TESTING

## Render QA (automatic)

`core/qa/review.ts` inspects sampled frames, the audio stream and the storyboard:
duration, black frames, exposure, audio level/clipping, frozen frames, hard cuts,
narration text and per-line narration audio, staged characters, caption timing,
shot count and coverage, **environment variety** (≥3 sets), **camera variety**,
repeated compositions, **physical action**, **voiceover-only narration**,
**world-space walking**, **visuals match narration**, and shot/word coverage.
Failing checks trigger a limited retry; warnings are reported, not hidden.
`core/qa/vision.ts` adds a two-frame vision review when a vision model is set.

## Commands

```bash
npm run typecheck                              # full TypeScript check
npm test                                       # unit tests
node scripts/render-cli.mjs "idea" --out media/check          # full pipeline, 1080x1920
node scripts/render-cli.mjs "idea" --width 540 --height 960 --out media/fast
node scripts/render-cli.mjs "idea" --stills 1,4,8 --out media/stills
node scripts/render-cli.mjs "idea" --provider piper --rate 1.12 --out media/check
node scripts/benchmark.mjs --width 720 --height 1280     # 3-scene benchmark
node scripts/render-cli.mjs "idea" --stills 1.5,7,16    # inspect framing without a full render
npx electron . --smoke                         # launches the real desktop window and saves a UI capture
```

## Unit tests (`tests/run.ts`, 16 tests)

- Five distinct, deterministic concepts per idea; eight beats each.
- Same idea produces the same concept set; different ideas produce different scripts.
- Idea normalization (whitespace, leading article, length cap).
- Generated storyboard passes zod + semantic validation.
- Validation rejects unknown character references and duplicate scene ids.
- Every scene has characters, actions, expressions and a camera move (no static staging).
- Planned runtime sits inside the Shorts window.
- Every action pose moves the rig; walk has asymmetric legs; run leans more than walk.
- Caption word cues tile the cue span without gaps or overlaps.
- WAV write/read round-trip; RMS envelope reflects audible speech.

## Integration checks actually run

| Date | Check | Result |
|------|-------|--------|
| session 1 | `npm run typecheck` | pass (0 errors) |
| session 1 | `npm test` | 12/12 pass |
| session 1 | 540x960 full render, 50.8 s | pass, 12/12 automatic QA checks, 7.6 MB MP4 |
| session 1 | 1080x1920 full render | see PROJECT_STATE for the recorded result |
| session 1 | `npx electron . --smoke` | pass — real Electron window captured |

## Known gaps

- No automated UI-flow test (clicking through the app) yet; the UI is verified by
  launching the app and capturing the window, and the pipeline behind it is
  verified headlessly.
- QA inspects sampled frames and audio streams; it does not semantically
  understand the video.
- No test yet exercises the optional local-LLM path (no local model installed on
  this PC).

## Session 3 verification

| Check | Command | Result |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | clean |
| Unit tests | `npm test` | 15/15 |
| AI plumbing | `tools/tryai.ts` against local Ollama | `script source: ai qwen2.5:7b` |
| Vision QA | `tools/tryvision.ts` with `BUILDERAI_VISION_MODEL=qwen2.5vl:7b` | `pass`, 27 s |
| Full AI render | `render-cli --ai` (720x1280) | 31.3 s MP4, 15/16 QA |
| Packaged app | `release/win-unpacked/BuilderAI.exe --smoke` | `SMOKE_OK` |
| Installer | `npx electron-builder --win` | `release/BuilderAI-Setup-0.1.0.exe` (127 MB) |

Not verified: installed-from-installer launch (only the unpacked build was run),
AI quality with a hosted model, and a UI click-through beyond the smoke capture.

## Session 4 verification (shot-directed production)

| Check | Command | Result |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | clean |
| Unit tests | `npm test` | 16/16 |
| AI director | `tools/trystory.ts "a king defends his fortress..."` | AI script + 24 shots / 6 sets, no issues |
| Full AI render (8 lines) | `render-cli --ai --provider piper` (720x1280) | 38.0 s, 32 shots, 5 sets, 23/24 QA, vision pass |
| Full AI render (9 lines, latest build) | same command | 28.89 s, 27 shots, 5 sets, 22/24 QA, vision warning |

Latest render facts: 867 frames, 27 distinct camera setups, 27/27 shots with a
physical action, 9/9 narration lines with audio, 5 sets (throne-hall,
castle-wall, market, workshop, harbor). QA `ok = true`; warnings are the literal
word-overlap check on three abstract lines and a vision-model set mismatch on one
sampled frame. Contact sheets and MP4s are under `media/final4/` and
`media/final5/` (gitignored).

Visual fixes verified by inspection across these runs: actors stand on the
rampart/quay/bridge floor instead of being buried; market stalls no longer hide
the cast; over-the-shoulder heads are no longer cropped; a raycast guard picks an
unobstructed azimuth when a banner/wall/prop crosses the lens.
