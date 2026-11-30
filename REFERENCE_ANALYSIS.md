# REFERENCE_ANALYSIS

Findings from the five local videos in `Refs/` (not committed). Every video was
decoded with `ffprobe` and sampled with `ffmpeg` contact sheets (one frame every
6s) plus full-resolution crops before writing this document. Nothing below is
inferred about a video that could not be read.

## Inventory and technical data

| # | File | Duration | Resolution | FPS | Video / Audio |
|---|------|----------|------------|-----|----------------|
| 1 | An Unstoppable Spear vs an Unbreakable Shield.mp4 | 45.10 s | 720x1280 | 30 | H.264 / AAC |
| 2 | Why Astronauts Can't Flush in Space.mp4 | 61.38 s | 720x1280 | 30 | H.264 / AAC |
| 3 | Why Cashiers Keep Winning The Lottery.mp4 | 57.83 s | 720x1280 | 30 | H.264 / AAC |
| 4 | Why Perfect Railroads Don't Work.mp4 | 65.26 s | 720x1280 | 30 | H.264 / AAC |
| 5 | Why They Put Tires on a Train.mp4 | 72.99 s | 720x1280 | 30 | H.264 / AAC |

All are vertical 9:16, 30 fps, 45–73 s — i.e. Shorts-length explainers.

## Style: what the frames actually show

- **Rendered 3D, not 2D cutouts.** Characters and sets are 3D models with
  toon-ish shading, and camera moves reveal real parallax and depth of field.
  Sets read as miniature dioramas (train coaches with wooden interiors, a
  convenience-store aisle, a mission-control room, a desert canyon).
- **Character construction.** Disproportionately large rounded head (roughly
  1/4 to 1/3 of total body height), tiny torso, long thin black limbs, mitten
  hands, flat feet. Heads are near-white or pale spheres with a dark silhouette
  outline; faces carry only dot eyes, small brows and a small mouth.
- **Faces.** Eyes are two dark dots, sometimes enlarged into white ovals for
  shock. Brows are thin short strokes. Mouths are small curves, an "o" for
  surprise, or a grin. Expressions change per shot rather than continuously.
- **Body animation.** Characters stand, walk, point, hold objects, sleep, lean
  out of windows, and react with whole-body poses. Limbs move; poses are
  readable silhouettes, not static cutouts.
- **Camera.** Almost every shot has motion: slow push-ins, lateral tracking,
  tilts down to the floor, and quick insert close-ups of objects (rail gap,
  wheel, spray nozzle, register display). Eye-level framing at character
  height, shallow depth of field, 35–50mm feel.
- **Lighting.** Strong practical sources in frame (pendant lamps, red alarm
  boards, train lamps, glowing screens, sunset sky) with warm/cool contrast,
  soft shadows, and darker corners. Space scenes are deep blue with a bright
  Earth.
- **Composition.** Clean single-subject staging, subject off-centre, negative
  space reserved at the bottom for captions, frequent hard cuts between wide
  establishing shot and tight insert.
- **Captions.** Word-by-word (1–2 words visible at a time), bottom-centre, bold
  uppercase, white fill, thick black outline plus a hard black drop shadow.
  Words appear roughly in sync with narration.
- **Pacing.** Shot length mostly 2–4 s; 12–20 shots per Short. The hook is
  visible from frame one — no logo, no intro card, no slow establishing shot.

## Story and narration

- Structure: a surprising factual hook → a concrete demonstration → an absurd
  escalating consequence → a deadpan explanation → a dry closing button.
- Narration is a single deadpan documentary voice, roughly 150–180 words per
  minute, short clauses, frequent hard stops. It reads as a knowledgeable
  narrator explaining something absurd rather than a character talking.
- Sound: subtle whoosh on scene changes, mechanical/room tone under actions,
  low continuous music bed, no hard musical stings on every cut.

## What BuilderAI takes from this (and what it will not)

Takes: 3D toon characters with oversize heads and real limb animation; detailed
miniature sets; constant camera motion; insert close-ups; word-by-word
captions; hook-first structure; deadpan narration pacing.

Will not take: the reference creators' exact characters (the pale round-headed
figure on thin black limbs is a signature we deliberately avoid), their scripts,
their models, their music, or audio ripped from these files. BuilderAI
characters use distinct skin tones, hair, outfits, silhouettes and accessories,
and all assets are generated procedurally.
