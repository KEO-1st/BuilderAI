# DESIGN_BIBLE

## Product UI

The app should feel like a calm chat tool, not a game, sci-fi dashboard or video
editor.

- Palette: pure black `#0a0a0a`, near-black panels `#111`, greys `#1c1c1c`,
  `#2a2a2a`, text `#ededed`, secondary `#8a8a8a`. No colour except the video
  itself.
- Dark by default.
- One idea input in the centre of an otherwise empty screen.
- Five concept cards: title + one-sentence logline + small tone tag. Thin 1px
  borders, generous padding, no gradients.
- While producing: one large preview frame, one line of status, one thin
  progress bar.
- Review: large video, two buttons (Approve / Regenerate). Optional short
  feedback field revealed only when regenerating.
- Settings: a small icon, opens a compact panel (voice, resolution, output
  folder, local model endpoint). No parameter wall.
- Typography: system UI stack, 14–16px body, large light-weight display text for
  the primary prompt. Sentence case. Short explanations.
- Motion: 150–200ms opacity/translate transitions only. No bouncing.

## Video visual direction

- Vertical 9:16, 1080x1920, 30 fps.
- Original toon-3D characters: coloured skin tones, distinct hair and outfits,
  oversize rounded heads, thin limbs, mitten hands, black silhouette outline.
- Faces are a first-class system: eyes, pupils, brows, mouth, blush, blink,
  eight emotions, gaze that follows the action.
- Bodies must actually move: idle breathing, walk cycles, run, point, reach,
  hold, shrug, inspect, celebrate, panic, sit, fall.
- Environments are reusable but detailed: panelled walls, furniture, props,
  practical light sources, set dressing, layered depth.
- Cinematic framing: eye-level camera at character height, push-ins, pulls,
  pans, orbits, crane-ups, handheld drift, shallow depth of field, 30–45° FOV.
- Lighting: hemisphere fill plus a warm key and cool rim, contact shadows,
  vignette and light film grain, tone-mapped highlights.
- Captions: word-by-word, bold uppercase, white with black outline and hard
  shadow, bottom-centre at ~78% height.
- Pacing: 2–5 s per shot, hook visible at 0:00, no intro cards.

## Character design rules

- Head:body ratio roughly 1:3.
- Heads vary: round, oval, boxy, heart. Hair: tuft, bun, crop, spiky, bob.
- Eye styles: dot, round, oval. Optional glasses, cap, headphones, badge.
- Ears, a nose line, belt, buckle, chest pocket and placket are always present
  so a character never reads as a blank sphere on tubes.
- Skin tones, outfits and accents drawn from a curated original palette per
  character; never default to a blank white head.
- Silhouette must read at 200 px wide.

## Current art level (honest)

The engine is a procedural toon-3D system, not hand-modelled character art. It
reads as expressive, animated and deliberately stylised, but it is blockier and
less detailed than the reference videos. The direction is to keep improving the
same rig (better hands, shoulders, clothing shapes, more set dressing) rather
than replacing it with rigid cut-outs.

## Forbidden

- The white-headed stickman (reference signature): no pale featureless sphere
  heads on black stick limbs as the default style.
- Static character images with camera motion faking animation.
- Gradients, neon, glassmorphism, coloured dashboard panels in the UI.
- Logo intros, channel idents, "welcome" screens, slow establishing openings.
- Copying reference characters, scripts, music, models or thumbnails.
- Fake narration with no audio, or claiming a feature works without a test.
