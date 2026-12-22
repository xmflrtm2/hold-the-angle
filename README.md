# Hold the Angle

Aim at the corner before the thief peeks, hold still, and click the moment they show. It tests real shooter habits: pre-aiming a corner, holding an angle, and not shooting at fake peeks.

Made for the "Sky's The Limit" hackathon (Cloud9 x JetBrains), Category 3: Event Mini Game.

| Pre-aimed: the thief peeks into your crosshair. The pink one is today's #1 | The second screen mirrors the live run for the queue |
|---|---|
| ![A thief peeks into a pre-aimed crosshair, with today's #1 ghost crosshair beside it](devlog/shots/33-run-peek-1080p.png) | ![The second screen: the live run, today's best and the rules](devlog/shots/38-board-live-1080p.png) |

| A headshot: points for the hit, the speed and the pre-aim | A new #1 for the day |
|---|---|
| ![A headshot pop-up: +233, HEAD 225 MS, PRE-AIM +50](devlog/shots/34-run-headshot-1080p.png) | ![Results: score, average reaction, today's best](devlog/shots/36-results-new-number1-1080p.png) |

## How to play

**Controls**
- Mouse: move the crosshair, left click to shoot.
- Touch screen: your finger aims, and lifting it fires. This keeps pre-aiming possible on a phone. Two thumbs work too: the second one takes over the aim once the first has fired.
- Space or Enter starts a run from the title screen.
- Tag entry: type letters or digits, or use the arrow keys, the mouse wheel or the on-screen arrows. Enter or OK saves.

**A run**
- A run is 15 events on a floating fortress with four peek corners. Before each event, an arrow points at the corner, and a footstep sound comes from that side.
- The first two events are warm-up peeks with an "AIM HERE" marker. The rest mix wide peeks, crouching thieves, two thieves in a row, and decoys (a hood on a stick pushed out at head height).
- Every course has 17 thieves and takes 52 to 63 seconds (measured over a year of daily courses).
- The run ends when the course is over or when you lose all 3 hearts.

**Scoring** (values from `RULES` in `src/core.js`)

| Event | Points |
|---|---|
| Head hit | +100 |
| Body hit | +40 |
| Reaction speed | up to +100: full at 150 ms or less, falling to 0 at 600 ms |
| Pre-aim bonus | +50 if your crosshair is within 9 px of the head spot when the thief first shows |
| Shooting a decoy | -60, and you cannot fire for 0.6 s |
| Missing while a thief is out | -10 |
| Shooting while nothing is out | -20 |

- Reaction time is measured from the moment the thief first shows. The score never goes below 0.
- A thief you do not hit in time shoots you and you lose a heart. You start with 3.
- The results screen shows score, average reaction, headshots, pre-aims, decoys shot and hits taken. If your score is in today's top 10, you enter a 3-letter tag.

**Today's course and today's #1 ghost**
- The course is generated from the local date, so everyone gets the same 15 peeks on the same day.
- Today's #1 run is saved with its cursor path. In the next runs it plays along as a pink dotted crosshair, and the top of the screen shows "VS #1 <TAG>" with your live lead or gap.

## Run it at a booth

You need Node.js and a browser. There are no packages to install.

1. Start the local server from the project folder:
   ```
   npm run serve
   ```
   It serves the folder on port 8147. To use another port, run `node tools/serve.mjs <port>` or set `PORT`.
2. On the player screen, open the game: `http://localhost:8147/`
3. On the second monitor, open the second screen in the same browser: `http://localhost:8147/?board`
4. Press F in each window to go fullscreen.

**What the second screen shows**
- While someone plays, the live game at 1:1. The game window sends its inputs, and the board replays them on its own copy of the same run.
- Between players, a replay of today's #1 run, then a card with the #1 tag and score. Before anyone has a score, it shows a bot demo.
- Next to the game, today's top 10 is always visible, along with plays today, the fastest player, and the all-time #1.
- Underneath, the rules in large text: "AIM AT THE CORNER > WAIT > CLICK WHEN THEY PEEK".

**No internet needed.** Scores and the ghost are kept in the browser's `localStorage` on the booth PC. The two windows talk over a `BroadcastChannel`, which is why they must be in the same browser. Art is drawn in code and every sound is built in code when the page loads, so there are no files to download.

**Reset for the next player**
- After a run, the results screen returns to the title on its own after 14 seconds, or 12 seconds after a tag is saved. This only happens once nobody has touched the input for 3 seconds. A click, Space or Enter also moves on ("CLICK FOR NEXT PLAYER").
- If a top-10 player walks away during tag entry, the tag is saved after 25 seconds without input.
- While no one is playing, the title screen shows a bot playing a demo, and today's #1 and plays today.

**Operator keys**

| Key | Window | Action |
|---|---|---|
| F | game and second screen | toggle fullscreen |
| M | game | sound on / off |
| Ctrl+Alt+R, twice within 2.5 s | game | clear today's leaderboard and #1 ghost (the second screen refreshes too) |

## Run it from WebStorm

The run configurations are in `.run/`, so they come with the repository:
- **Booth (server + game + second screen)**: starts the server and opens the game and the second screen.
- **Serve (booth server)**: runs `npm run serve`.
- **Game**: opens `http://localhost:8147/`.
- **Second screen**: opens `http://localhost:8147/?board`.
- **Tests**: runs `npm test`.
- **Balance sim**: runs `npm run sim`.

## Tests and balance

- `npm test`: runs `node --test` on `tests/`. It checks the course rules (same seed, same course; warm-up order; no type or corner twice in a row; no overlapping events) and basic balance between bot players.
- `npm run sim`: plays bots of different skill (pro, good, casual, a camper, a decoy-shooter, spam-clickers, an idle player) over 40 days' courses and prints average scores, reaction times and how often each bot loses all its hearts.
- `node tools/soak.mjs`: a booth soak. With the booth server running, bots play 200 whole runs back to back in a headless Edge or Chrome, through the game's real update and drawing code and the real local leaderboard, then it reports errors, scores, the heap and the saved data size.

## Sound

There are no sound files. Every sound is built from code when the page loads, from a few physical models: a plucked string, struck objects as sums of decaying partials (bells, wood, iron), and filtered noise (boots, cloth, wind). They all describe one place, a stone fort floating in the wind:

- Your crossbow: a string twang and a wooden stock, and an iron ratchet when you crank it back after shooting a decoy.
- Brass bells tuned to D major like the music: a hand bell for a head hit, the gate bell for GO, and the tower bells ring a peal for a new #1 of the day.
- The thieves: boots on paving stones, panned to their corner. The music ducks under them, so you can hear which side they come from.
- Wind over the walls, the fort's pennant, and chimes on the title screen.
- Music: a harp, a plucked bass, a frame drum and a shaker in D major. During a run, the drum, then the shaker, then a high harp line come in as the run goes on.

Each effect has up to four takes and plays with a small random change in pitch and level, so repeats never sound copied. To hear them all, open `http://localhost:8147/tools/sounds.html` while the booth server runs. `node tools/render-sounds.mjs` writes every sound to `build/sounds/` and prints its levels.

## Project layout

- `index.html`: the page, one canvas, and a "turn your phone sideways" hint.
- `src/main.js`: screens, input, effects, the booth loop and the second screen (`?board`).
- `src/core.js`: rules, the daily course generator, scoring, and the bots. It has no DOM code, so Node tests run the same code.
- `src/store.js`: the local leaderboard, today's #1 ghost, and the `BroadcastChannel` link to the second screen.
- `src/art.js`: all graphics, drawn in code on a 480x270 pixel screen.
- `src/audio.js`: plays the sounds, runs the music and the wind, and keeps one shared reverb.
- `src/sound/`: every sound, made from code: `dsp.js` (building blocks), `bank.js` (the sounds and the mix), `music.js` (the songs as data).
- `tools/serve.mjs`: a small static server for the booth PC.
- `tools/sim.mjs`: the balance simulation.
- `tools/soak.mjs`: the booth soak (200 bot runs back to back in a headless browser).
- `tools/drive.mjs`: drives the game in a headless Edge or Chrome with real mouse, key and touch events: real-speed runs, one-finger runs on a phone-sized screen, odd input, and the 1080p screenshots.
- `tools/sounds.html`: a sound board with every sound and the music for each screen.
- `tools/render-sounds.mjs`, `tools/spectrogram.py`: render the sounds to WAV, print their levels, draw spectrograms.
- `tests/core.test.mjs`: rule and balance tests.
- `tests/sound.test.mjs`: sound bank tests (written by Junie).
- `.run/`: shared IDE run configurations.
- `devlog/`: a work log, screenshots (`shots/`), and the task briefs and output for Junie (`junie/`).
- `AI_SHOWCASE.md`: a record of how the game was built with AI and JetBrains tools.

## How it was built

Made by one developer working with an AI coding agent (Claude Code), which wrote the code, playtested the game in a browser and ran the bot and soak tests. The project is opened and run from JetBrains WebStorm with the Air plugin. Junie CLI, run through Air CLI, took self-contained tasks such as writing the rule tests in `tests/core.test.mjs`. Details, dates and the review steps are in [`AI_SHOWCASE.md`](AI_SHOWCASE.md).

## License

[MIT](LICENSE). Everything in this repository is original work made for this project: the code, the pixel art (drawn by the code), every sound (synthesized by the code) and the game font. There are no third-party assets or runtime dependencies.
