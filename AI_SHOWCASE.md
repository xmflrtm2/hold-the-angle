# AI workflow notes (running record)

A dated record of how Hold the Angle is being built with an AI coding agent and JetBrains tools.
It is the raw material for the final AI showcase write-up, so it only lists things that happened.

## Tools
- **Claude Code** (agent): writes the game code, plays the game through a browser to test it, runs the bot and soak tests.
- **JetBrains Rider 2026.1**: project inspections (headless `inspect.bat` and in the IDE), run/debug configurations in `.run/`.
- **JetBrains WebStorm 2026.3.1** with the bundled **Air** plugin: the project is opened and run from here (licensed with the hackathon All Products Pack).
- **Junie CLI** (26.12.1), routed through **JetBrains Air CLI** (3.2.0) with the hackathon AI Ultimate licence: takes self-contained tasks
  written as small briefs in `devlog/junie/`; its full terminal output is kept next to each brief.

## Run it from WebStorm (or Rider)
Open the folder in WebStorm or Rider and pick a run configuration (they live in `.run/`, so they come with the repo):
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

### 2026-12-15: Junie writes the rule tests
- Brief: `devlog/junie/task-01-core-tests.md` (tests for `src/core.js` with only `node:test`, no source changes,
  report real bugs instead of fixing them). Output: `devlog/junie/task-01-output.txt`.
- Junie read the course generator and the bot simulator, measured the simulator's runtime and score spread before
  picking thresholds, then wrote `tests/core.test.mjs` (9 tests) and the `npm test` script. Cost: 0.37 AI credits.
- What it covers: same seed gives the same course; the ordering rules over 1,000 day keys (warm-up peeks, events 3-4
  are one peek and one wide, no type twice in a row, fixed type mix); no corner twice in a row; event timing never
  overlaps; the simulator is deterministic and does not mutate the course; balance (good beats casual, the
  4-clicks-a-second spam bot scores under a quarter of casual, an idle player always goes down).
- Review by the other agent: read every test, ran the suite (9/9 pass, 1.9 s), then checked that the tests can fail.
  In a throwaway copy of the code it removed the ordering rule (the ordering test failed) and made spamming free
  (the balance test failed with "spam4 3810.9 should be far below casual 2579.25"). The tests were merged as written.
- Setup lesson: on Windows PowerShell 5.1, a task passed as an argument broke on embedded double quotes, and a
  background run without a stdin pipe crashed in Junie's piped-input check. Piping the brief into `junie` on stdin
  fixed both.

### 2026-12-15: Junie drafts the README
- Brief: `devlog/junie/task-02-readme.md` (every fact must come from the code; no invented keys or numbers; list
  anything it was unsure of). Output: `devlog/junie/task-02-output.txt`. Cost: 0.70 AI credits.
- Junie read the game, server, store, run configurations and this file, ran `npm test` and `npm run sim`, opened the
  two screenshots it chose, and wrote a 111-line `README.md`. It listed seven statements it was unsure of.
- Review by the other agent: checked the scoring table against `RULES`, the keys and touch behaviour against the input
  handlers, the reset timers against `TIMEOUT`, and the tag rule (`rank <= 10 && score > 0`). All matched. Two edits:
  the run length, which Junie had taken from a single course, was measured over 365 daily courses (52 to 63 s, always
  17 thieves); and the credits line now says a developer made the game with the agent rather than the agent alone.

