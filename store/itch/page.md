# itch.io page: Hold the Angle

Everything typed into the itch.io "Edit game" form, kept here so the page can be rebuilt.

## Settings

| Field | Value |
|---|---|
| Title | Hold the Angle |
| Project URL | xmflrtm2.itch.io/hold-the-angle |
| Short description | Pre-aim the corner. Hold. Click when they peek. A one-minute booth shooter. |
| Classification | Games |
| Kind of project | HTML |
| Release status | Prototype |
| Pricing | No payments |
| Upload | `build/itch/hold-the-angle-web.zip` (from `py -I tools/build_itch.py`), "This file will be played in the browser" |
| Embed | 960 x 540, Mobile friendly (landscape), Fullscreen button on, Automatically start on page load on |
| Genre | Shooter |
| Tags | aim-trainer, esports, reaction, pixel-art, mouse-only, arcade, short, high-score, singleplayer, fps |
| AI disclosure | Yes, with Graphics, Sounds, Text & Dialog and Code ticked, plus the statement below |
| Cover | `build/itch/cover-630x500.png` (from `py -I tools/itch_cover.py`) |
| Screenshots | `devlog/shots/33`, `34`, `35`, `36`, `38` (1920x1080 PNG), in that order |
| Upload | butler: `butler push build/itch/hold-the-angle-web.zip xmflrtm2/hold-the-angle:html5 --userversion <date>-<n>` |
| Visibility | **Public** since 2026-12-20 ~04:20 KST (developer: "itch 페이지 Public으로 바꿔 줘") |

## Description

**Pre-aim the corner. Hold. Click the moment they peek.**

Hold the Angle is a one-minute shooter made for a gaming-event booth: the Cloud9 x JetBrains "Sky's The Limit" hackathon, Category 3 (Event Mini Game).

Thieves peek out from the corners of a fortress in the sky. An arrow and a footstep tell you which corner is next. Put your crosshair there before they show, keep still, and click when they peek. It trains the same habits a shooter player uses every round: pre-aiming a corner, holding an angle, and not taking the bait.

### How to play
- **Mouse:** move to aim, left click to shoot. **Touch:** your finger aims, lifting it fires (turn your phone sideways).
- **Head +100, body +40**, up to **+100 for speed** (full at 150 ms or faster) and **+50 for a pre-aim**.
- **Decoys:** a hood on a stick with no face and no scarf. Shooting one costs 60 points and locks your gun for 0.6 s.
- A thief you leave standing shoots back. **Three hits and you are out.**
- 15 events and 17 thieves; a run takes about a minute.

### Today's course, today's #1
- Everyone gets the same course on the same day, so scores are fair to compare.
- Today's #1 run plays along as a pink ghost crosshair, and the top bar shows your live lead or gap.
- A top-10 score gets a 3-letter tag.

### At a booth
Run it on one PC with no internet: the game on the player screen, and a second-screen view on another monitor showing the live run, today's top 10 and the rules for the queue. It resets itself for the next player and replays today's #1 run when nobody is playing.

### How it was made
Made by one developer with AI coding agents: Claude Code, and Junie through JetBrains Air, with WebStorm and Rider. The pixel art is drawn in code with one fixed palette, and every sound (crossbow, bells, wind, harp and drums) is synthesized in code when the page loads. No samples, no image or audio generators.

Scores stay in your own browser (localStorage). Nothing is sent anywhere.

## AI usage statement (shown on the page)

Made by one developer with AI coding agents (Claude Code, and Junie through JetBrains Air). The agents wrote the code, including the code that draws the pixel art and synthesizes every sound, and the in-game text. No image, audio or voice generators were used, and there are no samples or stock assets. Every AI change was reviewed and tested before it went in.
