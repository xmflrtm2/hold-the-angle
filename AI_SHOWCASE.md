# AI workflow notes (running record)

A dated record of how Hold the Angle is being built with an AI coding agent and JetBrains tools.
It is the raw material for the final AI showcase write-up, so it only lists things that happened.

## Tools
- **Claude Code** (agent): writes the game code, plays the game through a browser to test it, runs the bot and soak tests.
- **JetBrains Rider 2026.1**: project inspections (headless `inspect.bat` and in the IDE), run/debug configurations in `.run/`.
- Planned: **Junie** and **JetBrains Air** once the hackathon licences arrive.

## Run it from Rider
Open the folder in Rider and pick a run configuration (they live in `.run/`, so they come with the repo):
- `Booth (server + game + second screen)` starts the local server and opens the game and the second-screen board.
- `Serve (booth server)`, `Game`, `Second screen`, `Balance sim` run the pieces one by one.

## Log

### 2026-12-15: second-screen live mirror, first Rider inspection pass
- Built the booth's second screen: the game window broadcasts its inputs (cursor and clicks) on a
  `BroadcastChannel`, and the board window replays them on its own copy of the same deterministic run.
  Checked with 100 bot runs back to back: the mirrored score, hits and hearts matched every time.
- Ran Rider's inspections headlessly on the whole project:
  `inspect.bat <project> .idea/inspectionProfiles/Project_Default.xml <out> -format json`.
  - First pass: 94 findings. Fixed the real ones: duplicated effect-decay code (three copies → one
    `ageEffects()`), a comma-expression assignment, a pointless `* 1`, four argument-type mismatches
    (JSDoc and better defaults), CSS properties overwriting each other, an ignored promise, spelling.
  - Added a project inspection profile with a `Sprite data` scope, because `src/art.js` draws sprites
    from rows of letters that the spell checker reads as typos.
  - Last pass: 11 findings, all Node.js globals in the two tool scripts (needs Rider's Node.js coding
    assistance switched on, not a code problem).
- Playtesting by the agent found a design issue the bots did not flag: one day's course had three decoy
  peeks in a row. The course generator now reshuffles until no type repeats back to back
  (checked over 3,650 generated days).
