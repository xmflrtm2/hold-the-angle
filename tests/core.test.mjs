// Tests for the game rules in src/core.js. Run with `npm test` (node --test tests/).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeCourse, simulate, POLICIES, RULES, todayKey } from '../src/core.js';

// 1,000 consecutive day keys, the same shape the game uses (YYYY-MM-DD).
const DAY_KEYS = Array.from({ length: 1000 }, (_, i) => todayKey(new Date(2026, 0, 1 + i)));

const simple = v => v === 'peek' || v === 'wide';

// Events 3..15 are drawn from this bag (see TYPE_BAG in src/core.js); events 1 and 2 are always 'peek'.
const BAG_MIX = { peek: 2, wide: 3, decoy: 4, crouch: 2, double: 2 };

const countTypes = types => types.reduce((m, v) => ((m[v] = (m[v] || 0) + 1), m), {});

describe('makeCourse', () => {
  test('day keys are distinct and well formed', () => {
    assert.equal(new Set(DAY_KEYS).size, DAY_KEYS.length);
    for (const k of DAY_KEYS) assert.match(k, /^\d{4}-\d{2}-\d{2}$/);
  });

  test('the same seed gives an identical course', () => {
    for (const seed of ['2026-12-15', 'test-day-0', 42, '']) {
      assert.deepEqual(makeCourse(seed), makeCourse(seed));
    }
  });

  test('different seeds give different courses', () => {
    const a = makeCourse('2026-12-15'), b = makeCourse('2026-12-16');
    assert.notDeepEqual(a.events, b.events);
    assert.notEqual(a.duration, b.duration);
    // and across many days, no two courses share the same layout
    const sigs = new Set(DAY_KEYS.map(k => {
      const c = makeCourse(k);
      return c.duration + '|' + c.events.map(e => e.corner + e.type).join(',');
    }));
    assert.equal(sigs.size, DAY_KEYS.length);
  });

  test('ordering rules hold for 1,000 day keys', () => {
    for (const key of DAY_KEYS) {
      const types = makeCourse(key).events.map(e => e.type);
      assert.equal(types.length, RULES.events, key);
      // events 1 and 2 are the fixed warm-up peeks
      assert.equal(types[0], 'peek', key);
      assert.equal(types[1], 'peek', key);
      const bag = types.slice(2);
      // events 3 and 4 are the two simple types (one peek, one wide)
      assert.ok(simple(bag[0]) && simple(bag[1]), `${key}: events 3/4 must be simple, got ${bag[0]}, ${bag[1]}`);
      assert.notEqual(bag[0], bag[1], `${key}: events 3/4 must differ`);
      // no type twice in a row inside the shuffled part
      for (let n = 1; n < bag.length; n++) {
        assert.notEqual(bag[n], bag[n - 1], `${key}: event ${n + 3} repeats ${bag[n]} (${types.join(',')})`);
      }
      // every course has the same mix
      assert.deepEqual(countTypes(bag), BAG_MIX, key);
    }
  });

  test('consecutive events never use the same corner', () => {
    for (const key of DAY_KEYS) {
      const ev = makeCourse(key).events;
      for (let i = 0; i < ev.length; i++) {
        assert.ok(Number.isInteger(ev[i].corner) && ev[i].corner >= 0 && ev[i].corner < 4, key);
        if (i > 0) assert.notEqual(ev[i].corner, ev[i - 1].corner, `${key}: event ${i + 1}`);
      }
    }
  });

  test('every course has a sane length and every event has a thief', () => {
    for (const key of DAY_KEYS) {
      const c = makeCourse(key);
      assert.ok(Number.isFinite(c.duration), key);
      assert.ok(c.duration > 20 && c.duration < 150, `${key}: duration ${c.duration}`);
      let prevEnd = 0;
      for (const ev of c.events) {
        assert.ok(ev.thieves.length >= 1, `${key}: event ${ev.i + 1} has no thief`);
        assert.equal(ev.thieves.length, ev.type === 'double' ? 2 : 1, `${key}: event ${ev.i + 1}`);
        assert.equal(ev.decoys.length > 0, ev.type === 'decoy', `${key}: event ${ev.i + 1} decoys`);
        // events are in order and do not overlap
        assert.ok(ev.pingAt >= prevEnd, `${key}: event ${ev.i + 1} starts before the previous one ended`);
        for (const th of ev.thieves) {
          assert.ok(th.appearAt > ev.pingAt, key);
          assert.ok(th.sd > 0 && th.react > 0, key);
          assert.ok(th.appearAt + th.sd + th.react < ev.endAt, key);
        }
        for (const d of ev.decoys) assert.ok(d.at > ev.pingAt && d.at + d.dur < ev.thieves[0].appearAt, key);
        prevEnd = ev.endAt;
      }
      assert.ok(c.duration > prevEnd, `${key}: course ends before the last event`);
    }
  });
});

describe('simulate', () => {
  test('is deterministic for the same course, policy and seed', () => {
    const course = makeCourse('2026-12-15');
    for (const name of ['good', 'casual', 'spam4']) {
      const a = simulate(course, POLICIES[name](), { seed: 7 });
      const b = simulate(course, POLICIES[name](), { seed: 7 });
      assert.deepEqual(a, b, name);
    }
  });

  test('does not mutate the course', () => {
    const course = makeCourse('2026-12-15');
    const copy = structuredClone(course);
    simulate(course, POLICIES.good(), { seed: 3 });
    assert.deepEqual(course, copy);
  });

  test('balance invariants over 20 courses', () => {
    const DAYS = 20;
    const total = { good: 0, casual: 0, spam4: 0 };
    for (let d = 0; d < DAYS; d++) {
      const course = makeCourse('test-day-' + d);
      const seed = 1000 + d;
      for (const name of Object.keys(total)) total[name] += simulate(course, POLICIES[name](), { seed }).score;
      const idle = simulate(course, POLICIES.idle(), { seed });
      assert.equal(idle.reason, 'down', `idle survived test-day-${d}`);
      assert.equal(idle.hurt, RULES.hearts);
      assert.equal(idle.score, 0);
    }
    const avg = Object.fromEntries(Object.entries(total).map(([k, v]) => [k, v / DAYS]));
    assert.ok(avg.good > avg.casual, `good ${avg.good} should beat casual ${avg.casual}`);
    assert.ok(avg.spam4 < avg.casual / 4, `spam4 ${avg.spam4} should be far below casual ${avg.casual}`);
  });
});
