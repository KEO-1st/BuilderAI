# BuilderAI

Local-first AI animated-video production, as a real Windows desktop application.

Type an idea → pick one of five story concepts → BuilderAI writes the script and
storyboard, animates and renders a vertical Short with narration, captions and
sound, reviews its own output → approve or regenerate → get titles, thumbnails,
SEO description and tags.

## Requirements (already present on the target PC)

- Windows 10/11
- Node.js 20+ (developed on Node 26)
- FFmpeg on `PATH` (used for audio/video assembly and QA sampling)
- Google Chrome or Microsoft Edge (used headlessly for frame rendering)

## Run

```bash
npm install
npm start          # builds UI + Electron main + render bundle, launches the app
```

`npm run dev` runs the Vite dev server plus Electron for UI iteration.

## Verify pipeline without the UI

```bash
npm run build:render
node scripts/render-cli.mjs "why elevators hum at night" out.mp4
```

## Documentation

- `PROJECT_STATE.md` — what works right now
- `ROADMAP.md` — milestones
- `HANDOFF.md` — how to resume on another PC
- `ARCHITECTURE.md` — pipeline and data flow
- `DESIGN_BIBLE.md` — UI and visual direction
- `REFERENCE_ANALYSIS.md` — findings from the local reference videos
- `TESTING.md` — commands and results
- `CHANGELOG.md` — change history

Reference videos live in `Refs/` and are intentionally never committed.
