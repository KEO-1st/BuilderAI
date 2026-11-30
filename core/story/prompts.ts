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
