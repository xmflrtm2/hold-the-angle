Task for Junie: tests for the new sound bank

Context: Hold the Angle has no sound files. Every sound is built from code:
- src/sound/dsp.js: sample-level building blocks (filters, modal synthesis, plucked strings, reverb, finish).
- src/sound/bank.js: every game sound (SFX), the ambience (AMB, the wind loop), the music instruments, the mix levels (MIX).
- src/sound/music.js: the two songs as data, stepEvents() and instrumentsUsed().
These three files are plain JavaScript and run in Node with no browser. src/audio.js is the browser part; do not test it.

Write one new file, tests/sound.test.mjs, using only node:test and node:assert (no packages). npm test already runs everything in tests/.

Check these things:
1. Same input, same sound: renderSfx(name, i) returns exactly the same samples when called twice, for every SFX name and every variant i below SFX[name].n.
2. Every sound is valid audio: for every SFX and AMB variant, every key from instrumentsUsed() (variant 0, and every variant for drum, slap and shaker from DRUMS), and both wind channels from renderWindChannel(0) and renderWindChannel(1): length above zero, every sample a finite number, peak at most 1.0.
3. No clicks at the ends: for the SFX, AMB and instrument sounds, the first and the last sample are close to zero (absolute value at most 1 percent of that sound's peak).
4. Variants really differ: for every SFX with n above 1, variant 0 and variant 1 are not identical.
5. The wind loops cleanly: both channels are exactly WIND_LOOP seconds long at SR samples per second, and the jump from the last sample back to the first is at most 3 times the average sample-to-sample jump of that channel.
6. The music only asks for instruments that exist: for both songs in SONGS, over 4 bars (64 sixteenth steps) at progress 0 and at progress 1, every event inst is in instrumentsUsed(), every off is within 0.02 seconds, every vel is between 0 and 1.2. The run song at progress 1 has drum, slap and shaker events somewhere in those 4 bars; at progress 0 it has no shaker events.
7. The mix table is sane: every SFX entry has gain above 0, send between 0 and 1, pitch between 0 and 0.1.

Rules:
- Do not change any file in src/. If a sound fails a check, keep the test, and list the failing sound and the numbers in your final answer instead of loosening the check.
- Keep the test file readable: short helper functions, one test per numbered check, plain test names.
- The whole file should run in a few seconds. Run npm test at the end and report the result.
