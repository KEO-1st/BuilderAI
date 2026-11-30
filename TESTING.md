# TESTING

## Commands

```bash
npm run typecheck                  # full TypeScript check
npm test                           # unit tests (storyboard, story engine, QA math)
node scripts/render-cli.mjs "idea" out.mp4   # full headless render, writes report
```

## What is covered

- Storyboard validation accepts a generated board and rejects broken references.
- Concept generation returns five distinct concepts for any idea, each with a
  hook of at most a few words and 8 beats.
- Storyboard staging references only known characters; every scene has narration.
- Timeline retiming maths (narration duration fitting, caption word timing).
- QA threshold logic on synthetic signals (black frames, static motion, silence).

## Results

| Date | Check | Result |
|------|-------|--------|
| session 1 | `npm run typecheck` | pending first full pass |
| session 1 | `npm test` | pending first full pass |

## Known failures

None recorded yet.
