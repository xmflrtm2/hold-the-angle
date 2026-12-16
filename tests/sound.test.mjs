// Tests for the sound bank in src/sound/ (dsp.js, bank.js, music.js). Run with `npm test` (node --test tests/).
// Every sound is rendered from code, so these checks render them in Node and look at the samples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SR, rng } from '../src/sound/dsp.js';
import { SFX, AMB, DRUMS, WIND_LOOP, renderSfx, renderAmb, renderInstr, renderWindChannel } from '../src/sound/bank.js';
import { SONGS, stepEvents, instrumentsUsed } from '../src/sound/music.js';

// ---------- helpers ----------

const range = n => Array.from({ length: n }, (_, i) => i);

// render each sound once and reuse it across the checks, so the file stays fast
const cache = new Map();
const once = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
const sfx = (name, i) => once(`sfx:${name}:${i}`, () => renderSfx(name, i));
const amb = (name, i) => once(`amb:${name}:${i}`, () => renderAmb(name, i));
const instr = (key, i) => once(`instr:${key}:${i}`, () => renderInstr(key, i));
const wind = ch => once(`wind:${ch}`, () => renderWindChannel(ch));

// every SFX, AMB and instrument sound as { label, samples }
function allSounds() {
  const list = [];
  for (const [name, def] of Object.entries(SFX)) for (const i of range(def.n)) list.push({ label: `sfx ${name} #${i}`, samples: sfx(name, i) });
  for (const [name, def] of Object.entries(AMB)) for (const i of range(def.n)) list.push({ label: `amb ${name} #${i}`, samples: amb(name, i) });
  for (const key of instrumentsUsed()) {
    const n = DRUMS[key] ? DRUMS[key].n : 1;
    for (const i of range(n)) list.push({ label: `instr ${key} #${i}`, samples: instr(key, i) });
  }
  return list;
}

function peak(x) {
  let pk = 0;
  for (const v of x) pk = Math.max(pk, Math.abs(v));
  return pk;
}

function firstNonFinite(x) {
  for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i])) return i;
  return -1;
}

function sameSamples(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function averageJump(x) {
  let sum = 0;
  for (let i = 1; i < x.length; i++) sum += Math.abs(x[i] - x[i - 1]);
  return sum / (x.length - 1);
}

// all events of a song over 4 bars (64 sixteenth steps) at progress p, with a seeded random source
function eventsOver4Bars(song, p) {
  const r = rng(1234);
  return range(64).flatMap(k => stepEvents(song, k, p, r));
}

// each check collects every problem it finds, so one run lists all failing sounds at once
function assertNoProblems(problems) {
  assert.ok(problems.length === 0, `${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
}

// ---------- checks ----------

test('1. the same input gives the same sound', () => {
  const problems = [];
  for (const [name, def] of Object.entries(SFX)) {
    for (const i of range(def.n)) {
      if (!sameSamples(sfx(name, i), renderSfx(name, i))) problems.push(`sfx ${name} #${i} differs between two renders`);
    }
  }
  assertNoProblems(problems);
});

test('2. every sound is valid audio', () => {
  const sounds = [...allSounds(), { label: 'wind channel 0', samples: wind(0) }, { label: 'wind channel 1', samples: wind(1) }];
  const problems = [];
  for (const { label, samples } of sounds) {
    if (samples.length === 0) { problems.push(`${label} is empty`); continue; }
    const bad = firstNonFinite(samples);
    if (bad !== -1) problems.push(`${label}: sample ${bad} is ${samples[bad]}`);
    const pk = peak(samples);
    if (!(pk <= 1.0)) problems.push(`${label}: peak ${pk} is above 1.0`);
  }
  assertNoProblems(problems);
});

test('3. no clicks at the start or the end', () => {
  const problems = [];
  for (const { label, samples } of allSounds()) {
    const limit = 0.01 * peak(samples);
    const first = Math.abs(samples[0]), last = Math.abs(samples[samples.length - 1]);
    if (!(first <= limit)) problems.push(`${label}: first sample ${first} is above ${limit} (1% of peak)`);
    if (!(last <= limit)) problems.push(`${label}: last sample ${last} is above ${limit} (1% of peak)`);
  }
  assertNoProblems(problems);
});

test('4. variants really differ', () => {
  const problems = [];
  for (const [name, def] of Object.entries(SFX)) {
    if (def.n <= 1) continue;
    if (sameSamples(sfx(name, 0), sfx(name, 1))) problems.push(`sfx ${name}: variants 0 and 1 are identical`);
  }
  assertNoProblems(problems);
});

test('5. the wind loops cleanly', () => {
  const problems = [];
  for (const ch of [0, 1]) {
    const x = wind(ch);
    if (x.length !== WIND_LOOP * SR) problems.push(`wind channel ${ch}: length ${x.length}, expected ${WIND_LOOP * SR}`);
    const seam = Math.abs(x[0] - x[x.length - 1]);
    const avg = averageJump(x);
    if (!(seam <= 3 * avg)) problems.push(`wind channel ${ch}: seam jump ${seam} is above 3 x average jump ${avg}`);
  }
  assertNoProblems(problems);
});

test('6. the music only asks for instruments that exist', () => {
  const known = new Set(instrumentsUsed());
  const problems = [];
  for (const song of Object.keys(SONGS)) {
    for (const p of [0, 1]) {
      for (const ev of eventsOver4Bars(song, p)) {
        const where = `${song} at progress ${p}, ${ev.inst}`;
        if (!known.has(ev.inst)) problems.push(`${where}: unknown instrument`);
        if (!(Math.abs(ev.off) <= 0.02)) problems.push(`${where}: off ${ev.off} is beyond 0.02 s`);
        if (!(ev.vel >= 0 && ev.vel <= 1.2)) problems.push(`${where}: vel ${ev.vel} is outside 0..1.2`);
      }
    }
  }
  const late = new Set(eventsOver4Bars('run', 1).map(ev => ev.inst));
  for (const inst of ['drum', 'slap', 'shaker']) if (!late.has(inst)) problems.push(`run at progress 1 has no ${inst}`);
  const early = eventsOver4Bars('run', 0).filter(ev => ev.inst === 'shaker');
  if (early.length > 0) problems.push(`run at progress 0 has ${early.length} shaker events`);
  assertNoProblems(problems);
});

test('7. the mix table is sane', () => {
  const problems = [];
  for (const [name, def] of Object.entries(SFX)) {
    if (!(def.gain > 0)) problems.push(`sfx ${name}: gain ${def.gain} is not above 0`);
    if (!(def.send >= 0 && def.send <= 1)) problems.push(`sfx ${name}: send ${def.send} is outside 0..1`);
    if (!(def.pitch >= 0 && def.pitch <= 0.1)) problems.push(`sfx ${name}: pitch ${def.pitch} is outside 0..0.1`);
  }
  assertNoProblems(problems);
});
