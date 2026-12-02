# PROJECT_STATE

Last updated: session 4 (shot-directed production).

## Product status

A complete Short is produced end to end from the desktop app: idea → five
concepts → voiceover script → AI direction → shot list → narration → animation →
audio → MP4 → automatic review → approve/regenerate → titles, thumbnails,
description and tags.

The product is a real Electron desktop application, not a browser tab. The
animation style is original toon-3D (oriented by, not copied from, the reference
videos). Art quality is still stylised and simple; the production grammar is now
shot-based and genuinely changes location, camera and staging.

## Session 4: the visual production correction

The previous version animated one character narrating in one room. That is gone.

- **Narration is independent voiceover.** The narrator is never a character on
  screen. No shot uses lip-sync or dialogue; `talking` is forced to 0, and the AI
  prompt states that the cast are silent actors. Captions carry the words.
- **`Scene` is one narration line; `Shot` is the production unit.** Each line is
  covered by 3-4 shots, and each shot has its own environment, time of day,
  staging, camera and word range. Shot boundaries are snapped to measured
  narration words, so timing still follows the voice.
- **22 cinematic sets** (`core/anim/sets.ts`): castle courtyard, castle wall,
  village, market, harbor, battlefield, throne hall, workshop, forest, bridge,
  temple, house and the older interior/modern rooms. The AI director picks the
  set line by line; establishing shots are set architecture, not a bookshelf room.
- **Raised sets have a real floor.** Rampart, harbor quay and bridge expose
  `stageY`; the cast, props and camera aim are placed on that floor, so actors no
  longer stand buried to the chest. Market and rampart stage marks put the cast in
  clear ground instead of behind stalls/merlons.
- **Subject-solved camera ported from PremKit's framing ideas** (not copied art):
  framing is solved from the subject's position and head height. Sizes wide/full/
  medium/close-up/ECU, angles eye/low/high/overhead/aerial, moves push/pull/orbit/
  tracking/crane/whip-pan/dolly-through, and over-the-shoulder coverage with a
  partner. A raycast guard tries alternate azimuths when a wall, banner or prop
  would sit between the lens and the actor.
- **Silent performances:** articulated card rig actions include walk, run, point,
  wave, reach, hold, inspect, sit, kneel, fall, lift, press, type, fight, carry,
  grab, build, drive, throw, climb, row. World-space walking moves the root with
  velocity and foot planting. AI `idle`/`talk` beats are turned into visible
  physical actions.
- **AI director:** for every approved line the model chooses a beat (environment,
  action, subject, prop, objective); the engine expands it into coverage. A plan
  is rejected with reasons if it uses fewer than three sets or fewer than half the
  lines as physical actions. When no model answers, a deterministic planner
  produces the same `Shot` IR and the UI labels it `built-in engine`.
- **Script target:** 9-11 lines, 150-190 words, 45-60 s. If a local model returns
  6-8 lines, one follow-up asks it to expand to the target before direction.
- **Honest provider state:** script source, director source, rejection reasons and
  narration errors are reported; a model failure falls back to the built-in
  planner and says so. A failed TTS line is retried with the Windows voice rather
  than leaving silence.

## Verified

Latest full AI render (9-line script, recorded after the final code change):

- 28.89 s MP4, 720x1280, 30 fps, H.264 + AAC (867 frames).
- 27 shots across 9 narration lines, 27 distinct camera setups.
- 5 distinct sets: throne-hall, castle-wall, market, workshop, harbor.
- 27/27 shots stage a physical action; 9/9 lines have narration audio.
- QA 22/24 passed (`ok = true`). Warnings: three abstract lines do not share a
  literal word with their set/prop names, and the two-frame vision review read
  one workshop frame as a mismatch for a line that names the grand hall.
- An earlier 8-line run produced 38.0 s, 32 shots, 5 sets and passed 23/24 with no
  vision faults. Both runs are recorded in `TESTING.md`; the second is the latest
  build and its vision warning is a real remaining limitation, not hidden.

Also verified this session:

- `npx tsc --noEmit` clean.
- `npm test` 16/16.
- AI script generation and AI beat direction against local Ollama
  (`qwen2.5:7b`); `tools/trystory.ts` prints 24 shots / 6 sets with no issues.
- Contact sheets inspected for several renders; this drove the stage-height,
  prop-placement, OTS and camera-occlusion fixes.

## Known limitations

- The cast is one cut-out face/body style. It can be turned, posed and staged,
  but it is not a sculpted 3D character; the same face reads in close-ups.
- The AI plans one beat per line; a 9-line short gives roughly 27 shots. The
  40-100 shot range needs a longer script, which the IR supports.
- Occasional weak compositions still survive (a wide cutaway with a small actor,
  a dark night shot, an AI-chosen set that contradicts a named room). The raycast
  guard removes blocked actor shots, not bad taste or a wrong directorial choice.
- Automatic visual QA is frame/statistics based plus two vision-model frames. It
  cannot watch the whole video.
- A 7B vision model at 4096 tokens reviews two frames; larger context is required
  for more.
- The packaged installer has not been rebuilt for this session; it still contains
  the previous milestone.
- Long-form (10 min), batch queue, character library and music import are not
  implemented.

## Machine facts

- Windows 10/11, Node 26, npm 11, FFmpeg 9 (libx264/AAC), Chrome 143.
- GPU: AMD Radeon integrated; headless Chrome renders through ANGLE/D3D11.
- Ollama at `127.0.0.1:11434` with `qwen2.5:7b` and `qwen2.5vl:7b`.
- `Refs/` holds reference material and stays gitignored.

## Current milestone

The visual production correction is implemented and verified with a real render.
Remaining work is art/direction polish and rebuilding the installer, not another
architecture rewrite.
