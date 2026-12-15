Write `README.md` for this repository, in English.

Who reads it: hackathon judges (Cloud9 x JetBrains "Sky's The Limit", Category 3: Event Mini Game) and the person who sets the game up at an event booth. They should understand in one minute what the game is, how to run it at a booth, and how it was built.

Every fact must come from the code in this repository. Read `index.html`, `src/main.js`, `src/core.js`, `src/store.js`, `tools/serve.mjs`, `package.json`, `.run/` and `AI_SHOWCASE.md` first. Do not invent features, keys, URL options, numbers or requirements; if you are not sure something exists, leave it out. Do not change any other file.

Sections, in this order:
1. Title and a two-line pitch: what the player does and why it is a real shooter skill (pre-aiming a corner, holding, not falling for fake peeks).
2. One screenshot from `devlog/shots/` that shows a run in progress, and one that shows the second screen. Use files that exist; check the names.
3. How to play: the controls, the length of a run, how scoring works (head and body hits, reaction speed, pre-aim bonus, decoy penalty, hearts), and today's course and today's #1 ghost. Take the numbers from `RULES` in `src/core.js`.
4. Run it at a booth: start the local server, open the game window and the second-screen window (the `?board` URL), what the second screen shows, that it works without internet, how the game resets itself for the next player, and the operator keys (look in the keydown handler in `src/main.js`).
5. Run it from WebStorm: the shared run configurations in `.run/`.
6. Tests and balance: `npm test` and `npm run sim`, one line each on what they check.
7. Project layout: one line per file or folder that matters.
8. How it was built: two or three sentences that point to `AI_SHOWCASE.md` (an AI coding agent plus JetBrains WebStorm, Air and Junie).

Rules for the text: plain, short sentences; no marketing words; no emoji. Do not use Cloud9, Riot or game publisher logos or say the project is affiliated with them; the hackathon name may be mentioned once. Do not add a license section or a LICENSE file (that is decided later). Keep it under about 150 lines.

When you finish, list any statement you were unsure about.
