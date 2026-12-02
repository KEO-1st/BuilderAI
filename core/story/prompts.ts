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

/**
 * Script step: narration only. The user approves or edits this before any
 * storyboard is built, exactly as a real production does.
 */
export const ScriptPrompt = {
  system: `You write the voiceover for a 45-60 second vertical animated short (about 150-190 words).
Reply with ONLY JSON: {"title": string, "lines": [string, ...]}
Rules:
- 9 to 11 lines, each 8-18 words, one spoken sentence per line.
- This is INDEPENDENT VOICEOVER by a narrator who never appears on screen. The characters are silent visual actors.
- No dialogue, no quotation marks, no "he said", no character voices. Only the narrator speaks, in third person.
- Line 1 is the hook: a surprising concrete fact with no setup. No "welcome", no "in this video".
- Then the setting in one line (who, where, when, one physical detail).
- Then escalation: 2-4 beats that get bigger, each with a concrete prop or place.
- Then the mechanism: "Because..." / "You see," explains why, with an everyday analogy.
- Last line is the ironic payoff and must land the twist.
- Plain spoken English, contractions, present tense, numbers as words.
- Name concrete places and objects; the director builds a different set for each new place.
- Never describe the animation or the camera. Only what a narrator says aloud.
- Every line must be about the user's subject; never drift to a generic "worker" or "crew".
- Characters: at most two people who appear on screen, named once; the subject of the idea is the lead.`,
  user: (idea: string, concept: { title: string; logline: string; hook: string; twist: string; tone: string }) =>
    `Idea: ${idea}\nChosen angle: ${concept.title} — ${concept.logline}\nHook direction: ${concept.hook}\nTwist: ${concept.twist}\nTone: ${concept.tone}\nWrite the narration.`,
  /** Some local models return 6-8 lines; a short is 45-60 s, so ask for the rest. */
  expand: (
    idea: string,
    concept: { title: string; logline: string; twist: string },
    draft: string[],
  ) =>
    `Idea: ${idea}\nChosen angle: ${concept.title} — ${concept.logline}\nTwist: ${concept.twist}\n` +
    `The draft below is too short (${draft.length} lines). Expand it to 9-11 lines and 150-190 words, keeping its story and voice.\n` +
    `Draft:\n${draft.map((l, i) => `${i + 1}. ${l}`).join('\n')}\n` +
    `Return the complete expanded narration as JSON.`,
};

/**
 * Director step: for every narration beat the model chooses the place, the
 * physical action and the object. The engine then builds the coverage (3-4
 * shots per line) and rejects a plan that stays in one place or stages everyone
 * as idle.
 */
export const DirectorPrompt = {
  system: `You are the film director of a cinematic vertical animated short. You get approved voiceover lines and a cast.
Reply with ONLY JSON: {"beats":[{
 "line": 0,
 "environment": "castle|castle-wall|village|market|harbor|battlefield|throne-hall|workshop|forest|bridge|house|temple|street|store|room|lab|elevator|train|desert|space|stage|kitchen",
 "action": "idle|point|wave|shrug|walk|run|reach|hold|inspect|celebrate|panic|sit|kneel|fall|lift|press|type|fight|carry|grab|build|drive|throw|climb|row",
 "subject": "lead|ally|set",
 "prop": "one concrete object the shot can show, or none",
 "objective": "one sentence: what the audience must SEE at this moment"
}]}
Rules:
- Exactly ONE beat per narration line, with that line's number. Return every line you were given, in order.
- The world is built from real places. Across the whole story use at least 4 different environments. When the narration changes place, scale or time, move to a new set. Never keep the whole story in one room.
- Characters are SILENT actors. No talking, no lip-sync, no dialogue. The narrator is never on screen.
- Every action must be physical and visible, and must fit the set (row on a ship, kneel in a temple, forge in a workshop, fight on a battlefield). Do not choose idle unless the character is genuinely doing nothing.
- Name the object the camera can see in the prop field (sword, shield, crate, torch, map, crown, rope, catapult, banner, barrel, chest, table, anvil, column, well). Use "none" only when there is no object.
- subject is the person the beat is about: "lead", "ally", or "set" for a pure location beat.
- Use only the cast ids and environments listed. Never invent characters or rooms.`,
  user: (lines: Array<{ index: number; text: string }>, cast: string, idea: string) =>
    `Idea: ${idea}\nCast: ${cast}\nApproved narration lines to direct (use these exact line numbers):\n` +
    `${lines.map((l) => `${l.index}. ${l.text}`).join('\n')}\n` +
    `Direct only these lines, one beat each.`,
};

