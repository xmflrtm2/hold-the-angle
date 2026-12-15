Add automated tests for the game rules in `src/core.js`.

Use only Node's built-in test runner (`node:test` and `node:assert/strict`); add no dependencies.
Put the tests in `tests/core.test.mjs` and add an npm script named `test` that runs `node --test tests/` to `package.json`.
Do not change any file under `src/`. If a test shows a real bug, leave the test failing and describe the bug in your final answer instead of fixing it.

Cover at least:
1. `makeCourse(seed)` is deterministic: the same seed gives an identical course; different seeds give different courses.
2. The ordering rules that `makeCourse` enforces (read the `good` check in its reshuffle loop) hold for many seeds, for example 1,000 day keys.
3. Every course has a sane total length (`duration`) and every event has at least one thief.
4. `simulate(course, policy, { seed })` is deterministic: same course, same bot policy and same seed give the same result.
5. Balance invariants over about 20 courses, using the bots in `POLICIES`: the `good` bot averages a higher score than `casual`, the `spam4` bot scores far below `casual`, and the `idle` bot is taken down (`reason === 'down'`) every time.

Keep the whole suite fast (well under 10 seconds). Run it with `npm test` before you finish and report the result.
