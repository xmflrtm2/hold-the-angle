# How Hold the Angle was built with AI and JetBrains tools

One developer made this booth game with two AI coding agents: **Claude Code**, which wrote most of the code and
playtested it, and **Junie**, run through **JetBrains Air**, which took self-contained tasks from written briefs.
The project is set up for **WebStorm** and was checked with **Rider**'s code inspections. This file is a dated
record: it only lists things that happened, with the numbers from the logs.

## At a glance
| What | Tool | Result |
|---|---|---|
| Rule tests for the game core | Junie via Air CLI | 9 tests; caught a planted balance bug (spam bot 3811 vs. casual 2579) |
| README first draft | Junie via Air CLI | 111 lines, every fact from the code; it listed 7 statements it was unsure of, all checked |
| Sound bank tests | Junie via Air CLI | 7 tests; caught all 3 planted sound bugs |
| Junie's cost for all three | JetBrains AI (hackathon AI Ultimate) | 1.64 AI credits |
| Code inspections | Rider (headless `inspect.bat`, project profile in `.idea/`) | 94 findings on the first pass, 11 after fixes |
| One-click booth | WebStorm / Rider run configurations in `.run/` | server, game, second screen, tests and balance sim |
| Game code, playtesting, sound, video | Claude Code | `npm test`: 16 pass, 0 fail |

Every brief and Junie's full output are in `devlog/junie/`. Every AI change was read, then tested by planting bugs in
a copy of the code to make sure the tests fail when they should.

## Tools
- **Claude Code** (agent): writes the game code, plays the game through a browser to test it, runs the bot and soak tests.
- **JetBrains Rider 2026.1**: project inspections (headless `inspect.bat` and in the IDE), run/debug configurations in `.run/`.
- **JetBrains WebStorm 2026.3.1** with the bundled **Air** plugin: the project is opened and run from here (licensed with the hackathon All Products Pack).
- **Junie CLI** (26.12.1), routed through **JetBrains Air CLI** (3.2.0) with the hackathon AI Ultimate licence: takes self-contained tasks
  written as small briefs in `devlog/junie/`; its full terminal output is kept next to each brief.

## Run it from WebStorm (or Rider)
Open the folder in WebStorm or Rider and pick a run configuration (they live in `.run/`, so they come with the repo):
- `Booth (server + game + second screen)` starts the local server and opens the game and the second-screen board.
- `Serve (booth server)`, `Game`, `Second screen`, `Tests`, `Balance sim` run the pieces one by one.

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


### 2026-12-16: all sound rebuilt in code, checked without ears
- Why: the developer heard the first sounds (square-wave beeps) as generic, "AI-sounding" effects and asked for sound
  that fits the game's place and mood.
- What the coding agent built: `src/sound/` makes every sound at load from a few physical models (plucked string,
  struck objects as sums of decaying partials, filtered noise), all describing one place: a stone fort in the wind.
  19 effects with 1 to 4 takes each, bells tuned to the music's key, a seamless 12 s wind loop, a pennant, chimes, and
  two songs (harp, plucked bass, frame drum, shaker) whose layers grow through a run. One shared reverb for everything,
  random pitch and level per play, and the music ducks under the thieves' footsteps because those are a gameplay cue.
- How it was checked, since the agent cannot listen: `tools/render-sounds.mjs` renders every sound to WAV and prints
  peak, short-term loudness, A-weighted (felt) loudness, loudness on a laptop-speaker curve, brightness and start/end
  values; `tools/spectrogram.py` draws spectrograms the agent then looked at. That found six real problems: a hissy
  "too early" sound (73% of its energy above 8 kHz), a "you got hit" sound that was almost all sub-bass (inaudible on
  laptop speakers), clicks from low thumps cut off before they had decayed (visible as vertical lines), a pennant that
  flapped like a motor, wind energy below 50 Hz, and jingles where the bass drowned the harp.
- In the browser: an output meter on the real audio graph (exposed as `__hta.audio`) measured what leaves the speakers;
  three runs played with real clicks and keys triggered all 19 effects at the right moments, plus the music changes
  for each screen and mute. It also found an old bug: the "3" of the countdown never made a sound.
- Left to a human: whether it all *sounds* right. `tools/sounds.html` plays every sound and each screen's music.

### 2026-12-16: Junie writes the sound tests
- Brief: `devlog/junie/task-03-sound-tests.md` (seven numbered checks; do not touch `src/`; if a sound fails, keep
  the check and report the numbers instead of loosening it). Output: `devlog/junie/task-03-output.txt`. Cost: 0.57 AI
  credits, the first run on the hackathon's AI Ultimate licence (35 credits a month).
- Junie wrote `tests/sound.test.mjs`: same seed gives the same samples, every sound is finite and within full scale,
  no clicks at the first or last sample, variants really differ, the wind loop's seam is no bigger than an ordinary
  step, the songs only ask for instruments that are built, and the mix table is in range. 16 of 16 tests pass in 1.6 s.
- Review by the other agent: read the file, then broke the code three ways in a copy. Removing the 0.5 ms fade-in
  failed check 3 (the harp notes start at 2 to 8% of their peak); removing the wind cross-fade failed check 5 (a seam
  20 to 50 times the normal step); playing the bass a fourth instead of a fifth failed check 6 (`bass55` was never
  built). One limit noted: check 3 only sees the two ends of each sound, not a cut inside it; the spectrograms cover that.

### 2026-12-16: real-speed tests without a visible browser
- The agent's browser pane was not on screen, so its page could only be stepped, never watched at speed. The agent
  wrote `tools/drive.mjs`: it starts the PC's own Edge without a window and sends real mouse and key events through
  the DevTools protocol, with no packages. A scripted player reacts only to what is visible, after a human reaction
  time, so the game runs at full speed while it plays.
- What it measured: three full runs with frame gaps (median 6.1 ms, none over 20 ms), the sound output level, the heap,
  and 963 filmed frames the agent looked through frame by frame; then odd input (click bursts, resizing mid-run, a 5 s
  stall, idling, the second screen in its own window, key mashing). It found a "turn your phone" hint showing in narrow
  desktop windows and a missing icon that logged an error on every load; both fixed.
- The same tool takes the 1920x1080 screenshots in the README, in step mode, so every shot is a real game frame.

### 2026-12-16: the demo video, made from the game itself
- No screen recorder and no ffmpeg on the PC. The agent wrote `tools/film.mjs`: it runs the real game in a windowless
  Edge, steps it 1/30 s at a time with real mouse and key input, saves every canvas frame, and records the game's own
  sound by swapping its AudioContext for an offline one on the same clock, so picture and sound cannot drift.
- Two scripted players: a "showcase" one (pre-aims every corner, takes one decoy on purpose) and a "rookie" one
  (clicks early, flicks late, gets taken down). The game also got a recording-only switch (`__hta.stem`) so effects
  and music are recorded apart, and the music runs on unbroken under the cuts.
- `tools/video.py` cuts the scenes, draws captions in the game's own 5x7 font and palette at the game's pixel size,
  mixes the sound (effects on the cuts, music under them, ducked a little under effects) and encodes with Windows'
  own media API (`tools/encode.ps1`). `tools/video-check.mjs` decodes the finished MP4 in Edge to check it the way a
  viewer gets it: frames at set times, and the sound's level every 10 ms lined up against the mix (offset 0 ms).
- What the checks changed: the pink ghost crosshair is only about 8 pixels once its name tag goes (and hides under
  a crosshair that aims at the same spot), so the ghost is shown in the rookie's run, where the tag sits alone at
  the corner; the decoy is too small and quick at full speed, so it is shown slowed, closer and held for a moment.
- No AI voice and no stock music: captions only, and every sound in the video is the game's.
- The JetBrains part of the video is three cards built only from numbers in the logs: the shared WebStorm run
  configs and Rider's 94 -> 11 inspection pass; Junie's three briefs through JetBrains Air (9 rule tests, the
  README, 7 sound tests, 1.64 AI credits in all); and the planted-bug checks (spam made free -> balance test failed
  at 3811 vs 2579; three sound bugs, all caught; 16 of 16 tests pass). Driving the WebStorm window for live footage
  did not work: its menus did not take the agent's clicks, so the agent stopped rather than hold the screen.
