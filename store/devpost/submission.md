# Devpost 제출 글: Hold the Angle

Cloud9 × JetBrains "Sky's The Limit" 해커톤, Category 3 (Event Mini Game). 마감 2027-01-13 04:00 (한국 시간).

## 준비된 것 (12/20 확인)
- itch.io 페이지 **공개**: https://xmflrtm2.itch.io/hold-the-angle (로그인 없이 열림)
- 시연 영상 **공개**: https://youtu.be/_cg53eYZu4U (1분 53초, 제목·설명은 `store/youtube.md`)
- 저장소 **공개 + MIT**: https://github.com/xmflrtm2/hold-the-angle

## 어디에 무엇을 넣나
| Devpost 칸 | 넣을 것 |
|---|---|
| Project name | 1번 |
| Elevator pitch | 2번 (200자 이내, 지금 184자) |
| Thumbnail | `build/devpost/thumbnail-1215x810.png` (3:2) |
| About the project | 3번 전체 (Markdown 그대로) |
| Built with | 4번 |
| Try it out links | 5번 |
| Image gallery | 7번 |
| Video demo link | 6번 |
| 대회 질문 칸 | 8번에서 맞는 걸 골라 넣기 |

---

## 1. Project name

```text
Hold the Angle
```

## 2. Elevator pitch

```text
A one-minute booth shooter that trains a real FPS habit: pre-aim the corner, hold still, click when they peek. Same course for everyone each day, and today's #1 plays along as a ghost.
```

## 3. About the project

```markdown
## Inspiration
At an esports booth, most of the time is spent waiting in line. I wanted a game that a fan can learn by watching the person in front of them, play in about a minute, and still want to beat after they walk away.

Most aim trainers test flicks. In tactical shooters, many fights are decided earlier: where your crosshair already is when the enemy peeks, and whether you can wait without swinging at a fake. That habit, holding an angle, became the game.

## What it does
- Thieves peek out from the four corners of a fortress in the sky. An arrow and a footstep from that side tell you which corner is next. Pre-aim it, keep still, and click when they show.
- Scoring rewards the habit: head +100, body +40, up to +100 for speed (full at 150 ms or faster) and +50 for a pre-aim. A decoy (a hood on a stick) costs 60 points and locks your gun for 0.6 s. A thief you leave standing shoots back; three hits and you are out.
- A run is 15 events and 17 thieves and takes 52 to 63 seconds.
- Everyone gets the same course on the same day, so scores are fair to compare. Today's #1 run plays along as a pink ghost crosshair, and the top bar shows your live lead or gap.
- The results screen shows score, average reaction time, headshots, pre-aims, decoys shot and hits taken. A top-10 score gets a 3-letter tag.
- **Second screen for the queue** (`?board`, on another monitor): the live run as it happens, today's top 10, plays today, the fastest player, the all-time #1, and the rules in large text. Between players it replays today's #1 run, so the line learns the game while it waits.
- **Booth-ready:** no internet needed, the leaderboard is stored on the booth PC, the results screen returns to the title by itself, a tag is saved if the player walks away, an attract-mode demo runs when nobody is playing, and there are operator keys for fullscreen, mute and a two-press leaderboard reset.
- Mouse only. On a touch screen your finger aims and lifting it fires, so pre-aiming still works.

## How I built it
Plain JavaScript on one 480x270 canvas, with no libraries and no asset files. The pixel art is drawn in code with one fixed palette, and every sound (a crossbow, bells tuned to the music, boots on stone, wind over the walls, a harp and frame-drum score) is synthesized in code when the page loads. The whole web build is a 45 KB zip.

- The rules, the daily course generator, scoring and the bots live in `src/core.js` with no browser code, so the Node tests run exactly the code the game runs.
- The second screen receives the player's inputs over a `BroadcastChannel` and replays them on its own copy of the same deterministic run. Over 100 bot runs back to back, the mirrored score, hits and hearts matched every time.
- I built it as one developer with AI coding agents. Claude Code wrote most of the code and playtested the game in a browser. Junie, through JetBrains Air, took self-contained tasks. Every AI change was reviewed and tested before it went in.

## JetBrains tools and what each did
- **WebStorm 2026.3 (with the Air plugin):** the project is set up for WebStorm. Six shared run configurations in `.run/` come with the repository and start the booth server, the game, the second screen, the tests and the balance simulation; "Booth" starts the server and both screens with one click.
- **Rider code inspections:** run headless on the whole project with a project inspection profile in `.idea/`. The first pass found 94 issues. Fixing them (duplicated effect code, four argument-type mismatches, CSS rules overwriting each other, an ignored promise and more) brought it down to 11, all of them Node.js globals in two tool scripts.
- **Junie through JetBrains Air CLI:** three written briefs, each kept in `devlog/junie/` next to Junie's full output:
  1. rule tests for the game core (9 tests),
  2. the first draft of the README, with every fact taken from the code (it listed 7 statements it was unsure of, and those were checked),
  3. tests for the sound bank (7 tests).
  All three used 1.64 AI credits together.
- **How Junie's work was checked:** after reading each change, bugs were planted in a copy of the code to make sure the new tests fail when they should. Making spam-clicking free failed the balance test (spam bot 3811 vs. casual bot 2579), and three planted sound bugs were all caught. `npm test`: 16 pass, 0 fail.

## How it solves the category's problem
- **A complete playable loop:** a title screen with an attract-mode demo, a one-minute run, a results screen with score, reaction time and today's rank, then back to the title by itself for the next player.
- **No tutorial:** the first two peeks say "AIM HERE", and the second screen teaches the queue with the live run and the rules.
- **Showcase a Useful Gamer Skill:** pre-aiming, holding an angle and not biting on fake peeks are exactly what the score rewards. Over 40 days of courses, a pro bot averages 3938, a casual bot 2431, a bot that shoots every decoy 3210, a 4-clicks-a-second spam bot 227, and an idle player 0.
- **Local Live Leaderboard:** today's top 10 on a separate monitor, updated live from the booth PC with no Wi-Fi. Everyone gets the same course each day, and today's #1 plays along as a ghost with a live lead or gap.
- **Resets cleanly and stays responsive:** in a soak test, bots played 200 whole runs back to back through the real game code and the real local leaderboard with no errors, and the saved data stayed at 29 KB (the leaderboard keeps 50 runs a day for 14 days). A separate memory check, taken after every 10 runs, stayed flat at about 20 MB. In three full runs at real speed with real mouse input in a headless browser, no frame took longer than 20 ms (median 6.1 ms).

## Challenges I ran into
- The coding agent cannot hear. Every sound was rendered to WAV and measured (loudness, a laptop-speaker curve, clicks at the edges) and drawn as spectrograms. That found a hissy sound, a hit sound that laptop speakers could not play, and clicks from cut-off thumps. I then listened to the final set and approved it.
- Proving "booth-ready" needs long sessions at real speed. A small headless-browser driver sends real mouse and key events, so full runs, odd input (click bursts, resizing mid-run, a stalled tab, walking away) and the 1080p screenshots all come from the real game.
- Playtesting found what the bots missed: one day's course had three decoys in a row. The course generator now never repeats a type back to back (checked over 3,650 generated days).

## Accomplishments that I'm proud of
- The whole game, art and sound included, is a 45 KB zip that runs offline.
- A live second screen with no server: the same inputs, replayed on the same deterministic run.
- Tests that are proven to fail when the game breaks.

## What I learned
- Short written briefs work well for an agent like Junie: a clear scope, "report bugs, do not fix them", and a list of what it is unsure of.
- Planting bugs is the quickest way to find out whether a test actually tests anything.

## What's next for Hold the Angle
- Run it at a real booth, then tune the difficulty curve and the ghost's visibility from what real players do.
- Operator options such as the event name, and exporting the day's leaderboard.
```

## 4. Built with

```text
javascript, html5, canvas, web-audio-api, node.js, broadcastchannel, localstorage, webstorm, rider, junie, jetbrains-air, claude-code
```

## 5. Try it out links

```text
https://xmflrtm2.itch.io/hold-the-angle
https://github.com/xmflrtm2/hold-the-angle
```

## 6. Video demo link

```text
https://youtu.be/_cg53eYZu4U
```

## 7. Images
- Thumbnail (3:2): `build/devpost/thumbnail-1215x810.png`
- Gallery (이 순서로): `devlog/shots/33-run-peek-1080p.png`, `34-run-headshot-1080p.png`, `35-run-decoy-1080p.png`, `36-results-new-number1-1080p.png`, `38-board-live-1080p.png`

## 8. 대회 질문 칸에 넣을 것 (칸 이름에 맞춰 골라 넣기)

**Category**
```text
Category 3: Event Mini Game
```

**Code repository**
```text
https://github.com/xmflrtm2/hold-the-angle
```

**Working project / judge-accessible build**
```text
https://xmflrtm2.itch.io/hold-the-angle
```

**Testing instructions**
```text
Play in the browser: open https://xmflrtm2.itch.io/hold-the-angle, click the game and play with a mouse. The fullscreen button is at the bottom right of the game.

Booth setup (one PC, no internet): clone the repository, run `npm run serve` (Node.js only, no packages), then open http://localhost:8147/ on the player screen and http://localhost:8147/?board on a second monitor, in the same browser. Press F in each window for fullscreen.

Checks: `npm test` (16 tests), `npm run sim` (bot balance over 40 days of courses), `node tools/soak.mjs` while the server runs (bots play 200 runs back to back in the PC's own Edge or Chrome, without a window).
```

**Which JetBrains tools did you use and what did each do** (짧은 칸일 때)
```text
WebStorm 2026.3 with the Air plugin: the project is set up for it; six shared run configurations in .run/ start the booth server, both screens, the tests and the balance sim. Rider code inspections on the whole project: 94 issues on the first pass, fixed down to 11. Junie through JetBrains Air CLI: three written briefs (9 rule tests, the README draft, 7 sound tests), each with its full log in devlog/junie/, every change checked by planting bugs.
```

**Methodology write-up** (짧은 칸일 때)
```text
Booths need a game you can learn by watching, finish in a minute, and want to replay. Hold the Angle is a complete loop: a title screen with an attract-mode demo, a one-minute run, a results screen with score, reaction time and today's rank, and back to the title by itself for the next player. It showcases one useful gamer skill, holding an angle: pre-aim the corner, wait, click when they peek, and don't bite on decoys. The score rewards exactly that (pre-aim and speed bonuses, a decoy penalty; spam-clicking scores almost nothing). Its local live leaderboard runs on a separate monitor with no Wi-Fi, showing the queue the live run and today's top 10. Everyone gets the same course each day and today's #1 plays along as a ghost, so the competition is fair and visible. In a soak test, bots played 200 runs back to back with no errors, and a separate memory check stayed flat.
```

**Bonus prize: Best AI-Powered Workflow Story (URL)**
```text
https://github.com/xmflrtm2/hold-the-angle/blob/main/AI_SHOWCASE.md
```
