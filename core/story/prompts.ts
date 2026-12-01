import type { Concept, Storyboard } from '../schema';

/**
 * Prompts for an optional local OpenAI-compatible model. The engine validates
 * everything the model returns; a malformed answer falls back to the built-in
 * story engine rather than breaking the render.
 */

export const ConceptsPrompt = {
  system: `You are a short-form animated video writer. Reply with ONLY JSON.
Output an array of exactly 5 objects:
{"id": "kebab-case-id", "title": "max 60 chars", "logline": "one sentence",
 "hook": "max 12 words shown/voiced in the first 2 seconds", "twist": "one sentence",
 "tone": "deadpan|wonder|absurd|warm|tense", "visualStyle": "one sentence",
 "beats": ["8 narration lines, 8-18 words each, present tense, concrete nouns"]}
The five concepts must use genuinely different narrative angles (not rewordings).
No intros, no "welcome", the first line is the hook. Write for a deadpan narrator.`,
  user: (idea: string) => `Idea: ${idea}\nGive me five distinct story angles.`,
};

export const StoryboardPrompt = {
  system: `You are a storyboard director for a 60-second vertical animated short.
Reply with ONLY a JSON object matching this shape:
{"version":1,"meta":{"title":string,"conceptId":string,"logline":string,"aspect":"shorts",
"width":1080,"height":1920,"fps":30,"style":{"palette":"night-city|sunset-warm|clinical|storybook|neon-dusk","lineArt":true,"grain":0.22,"vignette":0.4},"music":"none|curious|driving|warm|tense"},
"characters":[{"id":"lead","name":string,"role":"protagonist","appearance":{"headShape":"round|oval|boxy|heart","bodyType":"slim|sturdy|tall|small","height":1.0,"palette":{"skin":hex,"outfit":hex,"accent":hex,"hair":hex},"hair":"none|tuft|bun|crop|spiky|bob","accessory":"none|glasses|hat|cap|headphones|badge","eyeStyle":"dot|round|oval","hasMoustache":false,"hasBeard":false}}],
"scenes":[{"id":"s1","duration":7,"environment":"room|street|space|train|stage|lab|desert|kitchen",
"timeOfDay":"day|dusk|night","variation":0,
"lighting":{"mood":"warm|cool|dramatic|moonlit|neutral|sunset|clinical","keyIntensity":1.2,"ambientIntensity":0.6,"rimIntensity":0.8},
"camera":{"move":"static|push-in|pull-out|pan-left|pan-right|tilt-up|tilt-down|orbit|handheld|crane-up","shot":"wide|medium|closeup|extreme-closeup","focusX":0,"focusY":1.1,"focusZ":0,"fov":36},
"actors":[{"characterId":"lead","x":0,"z":0,"facing":0,"scale":1,"focus":true}],
"actions":[{"characterId":"lead","action":"idle|talk|point|wave|shrug|walk|run|reach|hold|inspect|celebrate|panic|sit|fall|lift","start":0.2,"duration":4,"loop":false}],
"expressions":[{"characterId":"lead","expression":"neutral|happy|sad|angry|surprised|scared|confused|determined","start":0.2,"duration":4}],
"props":[],"narration":{"text":"the narration line"},
"sfx":[{"sound":"whoosh|pop|thud|sparkle|alarm|door|rumble|click|cash|engine|hit|crowd","at":0.3,"gain":0.35}],
"transitionIn":"cut|fade|dip"}],
"captions":{"mode":"word","y":0.8,"fontSize":78,"uppercase":true,"strokeWidth":11}}
Keep 6-8 scenes, 5-9 seconds each, 2 characters maximum, valid ids only.`,
  user: (idea: string, concept: Concept, template: Storyboard) =>
    `Idea: ${idea}\nChosen concept: ${JSON.stringify(concept)}\n` +
    `Use this validated storyboard as the structural template (keep ids, timings and staging consistent, rewrite the narration and staging so it serves the concept):\n` +
    `${JSON.stringify(template)}`,
};

/**
 * Script step: narration only. The user approves or edits this before any
 * storyboard is built, exactly as a real production does.
 */
export const ScriptPrompt = {
  system: `You write narration for a 45-60 second vertical animated short (about 150-190 words).
Reply with ONLY JSON: {"title": string, "lines": [string, ...]}
Rules:
- 9 to 11 lines, each 8-18 words, one spoken sentence per line.
- Line 1 is the hook: a surprising concrete fact with no setup. No "welcome", no "in this video".
- Then the setting in one line (who, where, when, one physical detail).
- Then escalation: 2-4 beats that get bigger, each with a concrete prop or place.
- Then the mechanism: "Because..." / "You see," explains why, with an everyday analogy.
- Last line is the ironic payoff and must land the twist.
- Plain spoken English, contractions, present tense, numbers as words.
- Never describe the animation or the camera. Only what a narrator says aloud.
- Every line must be about the user's subject; never drift to a generic "worker" or "crew".
- Characters: at most two people, named once, and the subject of the idea is the lead.`,
  user: (idea: string, concept: { title: string; logline: string; hook: string; twist: string; tone: string }) =>
    `Idea: ${idea}\nChosen angle: ${concept.title} — ${concept.logline}\nHook direction: ${concept.hook}\nTwist: ${concept.twist}\nTone: ${concept.tone}\nWrite the narration.`,
};

/** Storyboard step: the approved script lines become shots. */
export const StoryboardPrompt2 = {
  system: `You are a storyboard director. You are given approved narration lines and a cast.
Reply with ONLY JSON: {"scenes":[{"line":number,"environment":"room|street|space|train|stage|lab|desert|kitchen|store|elevator","timeOfDay":"day|dusk|night",
"shot":"wide|medium|closeup","move":"static|push-in|pull-out|pan-left|pan-right|orbit|handheld|crane-up",
"action":"idle|talk|point|wave|shrug|walk|run|reach|hold|inspect|celebrate|panic|lift",
"expression":"neutral|happy|sad|angry|surprised|scared|confused|determined",
"actor":"lead|ally","prop":"register|receipt|panel|chair|desk|cup|tool|none"}]}
Rules:
- One scene per line, in order. The line index is 0-based.
- Keep ONE environment for the whole video unless the script explicitly moves somewhere else.
- Show what the line says. If the line is about an object, stage that object (prop) and stay on it.
- Vary shots: never three identical shots in a row; wide only to show a place, medium for action, closeup for a reveal.
- The lead is on screen in every scene. Use "ally" only when the line mentions another person.
- Actions must fit the environment and the sentence.`,
  user: (lines: string[], cast: string, idea: string) =>
    `Idea: ${idea}\nCast: ${cast}\nApproved narration lines:\n${lines.map((l, i) => `${i}. ${l}`).join('\n')}`,
};
