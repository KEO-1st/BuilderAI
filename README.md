# BuilderAI

Local-first AI animated-video production, as a real Windows desktop application.

Type an idea → pick one of five story concepts → BuilderAI writes a voiceover
script and directs it as a shot list → animates and renders a vertical Short with
narration, captions and sound, reviews its own output → approve or regenerate →
get titles, thumbnails, SEO description and tags.

The narrator is never a character. The cast are silent visual actors performing
the voiceover across real sets (castle, rampart, market, harbor, battlefield,
workshop, forest, bridge, interiors). Each narration line is covered by several
shots with their own set, staging and camera, not one character talking in a
static room.

## Requirements (already present on the target PC)

- Windows 10/11
- Node.js 20+ (developed on Node 26)
- FFmpeg on `PATH` (used for audio/video assembly and QA sampling)
- Google Chrome or Microsoft Edge (used headlessly for frame rendering)

## Install (Windows)

`release/BuilderAI-Setup-0.1.0.exe` is a real NSIS installer: per-user install,
Start-menu and desktop shortcuts, app icon, no browser and no terminal needed.
Rebuild it with:

```bash
npm install
npm run dist       # build UI/main/render, then electron-builder --win
```

## Run from source

```bash
npm install
npm start          # builds UI + Electron main + render bundle, launches the app
```

`npm run dev` runs the Vite dev server plus Electron for UI iteration.

## AI provider

Settings → AI: Ollama, LM Studio, OpenAI, OpenRouter, Groq or any
OpenAI-compatible `/v1` endpoint, with a "Test connection" button. The script
and the director's per-line beats (set, action, subject, prop, objective) come
from that model; if it is unreachable or a plan is rejected, the app says so and
labels the built-in planner as `built-in engine`.
Vision QA uses a separate model when `BUILDERAI_VISION_MODEL` is set (e.g.
`qwen2.5vl:7b`); otherwise it is reported as skipped.

## Verify pipeline without the UI

```bash
npm run build:render
node scripts/render-cli.mjs "why elevators hum at night" --ai --stills 1,5,9
# full narrated render with the local director and vision review
BUILDERAI_VISION_MODEL=qwen2.5vl:7b node scripts/render-cli.mjs \
  "a king defends his fortress" --width 720 --height 1280 --provider piper --ai --out media/check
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
