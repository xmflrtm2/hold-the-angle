// Every sound in Hold the Angle, built from code (see dsp.js). No sample files, no presets.
// One place, one palette: a stone fort floating in the sky, in the wind.
//   your crossbow: string twang, wooden stock, iron ratchet when it reloads
//   brass bells tuned to D major like the music: a hand bell for a head hit, the gate bell for GO,
//   the tower bells ring a peal for a new #1
//   the thieves: boots on paving stones, padded cloaks, a cloud puff when they vanish
//   the decoy: a hollow stick that wobbles
//   wind over the walls, the fort's pennant, chimes hanging on a tower
//   music: a harp, a plucked bass, a frame drum and a shaker
import { SR, secs, zeros, rng, white, biquad, lp, hp, bp, shape, hit, sine, modal, pluck, crackle, mixInto, finish, reverb } from './dsp.js';

export const midi = n => 440 * Math.pow(2, (n - 69) / 12);
const jit = (r, amt) => 1 + (r() * 2 - 1) * amt;
const fall = (from, to, time) => t => to + (from - to) * Math.exp(-t / time);

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Every decaying piece runs until it is 60 dB down and then fades over 5 ms, so nothing is cut
// off mid-sound (a cut is a click, and clicks are what made the first spectrograms show lines).
const tail = (attack, tau) => attack + 6.9 * tau;
function endFade(x) {
  const n = Math.min(x.length, secs(0.005));
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
  return x;
}

// filtered noise with a hit envelope
function burst(r, dur, { type = 'bandpass', f = 1000, q = 1, attack = 0.001, tau = 0.03 } = {}) {
  return endFade(shape(biquad(white(secs(Math.max(dur, tail(attack, tau))), r), type, f, q), hit(attack, tau)));
}

// a sine with a hit envelope; f may be a curve. Thumps, drum bodies, the decoy's wobble.
function tone(f, attack, tau) {
  return endFade(shape(sine(tail(attack, tau), f), hit(attack, tau)));
}
const thump = (dur, from, to, time, attack, tau) => tone(fall(from, to, time), attack, tau);

// ---------- materials ----------

// a small brass hand bell, f = the note you hear
function handBell(f, r, len = 1.3) {
  return modal(len, [
    { f: f * 0.5, a: 0.1, t60: len * 1.1 },
    { f, a: 1, t60: len, beat: 1.1 },
    { f: f * 2.0, a: 0.3, t60: len * 0.55, beat: 1.7 },
    { f: f * 2.76, a: 0.38, t60: len * 0.4, beat: 2.3 },
    { f: f * 4.07, a: 0.2, t60: len * 0.22 },
    { f: f * 5.43, a: 0.11, t60: len * 0.14 },
  ], r);
}

// a big tower bell. Partials of a cast bell (hum, prime, tierce, quint, nominal...), with a major
// tierce so it sounds bright rather than mournful. f = the note you hear (the nominal).
function towerBell(f, r, len = 2.6) {
  const b = f / 2;
  return modal(len, [
    { f: b * 0.5, a: 0.3, t60: len },
    { f: b, a: 0.55, t60: len * 0.8, beat: 0.9 },
    { f: b * 1.26, a: 0.4, t60: len * 0.6, beat: 1.3 },
    { f: b * 1.51, a: 0.25, t60: len * 0.45 },
    { f: b * 2.0, a: 1.0, t60: len * 0.5, beat: 1.9 },
    { f: b * 2.66, a: 0.32, t60: len * 0.3 },
    { f: b * 3.01, a: 0.26, t60: len * 0.25 },
    { f: b * 4.16, a: 0.16, t60: len * 0.15 },
  ], r);
}

// a tuned wooden bar (like a marimba key): partials near 1 : 4 : 10
function woodNote(f, r, t60 = 0.15) {
  return modal(t60 * 1.6, [
    { f, a: 1, t60 },
    { f: f * 3.93, a: 0.22, t60: t60 * 0.35 },
    { f: f * 9.2, a: 0.07, t60: t60 * 0.15 },
  ], r);
}

// a hollow log drum: soft, low, wooden
function slitDrum(f, r) {
  return modal(0.6, [
    { f, a: 1, t60: 0.35 },
    { f: f * 2.02, a: 0.25, t60: 0.15 },
    { f: f * 3.1, a: 0.1, t60: 0.06 },
  ], r);
}

// one boot on a paving stone: heel thud, sole scuff, a little grit
function footfall(r, level = 1) {
  const out = zeros(0.22);
  mixInto(out, burst(r, 0.12, { f: 420 * jit(r, 0.15), q: 1.2, attack: 0.002, tau: 0.018 }), 0, 0.8);
  mixInto(out, burst(r, 0.12, { f: 1100 * jit(r, 0.15), q: 1.6, attack: 0.0015, tau: 0.012 }), 0, 0.7);
  mixInto(out, thump(0.1, 120, 80, 0.03, 0.002, 0.02), 0, 0.35);
  mixInto(out, burst(r, 0.12, { f: 2300 * jit(r, 0.2), q: 1.1, attack: 0.006, tau: 0.03 }), 0.012, 0.32);
  mixInto(out, shape(bp(crackle(0.09, 700, r), 3200, 0.9), hit(0.003, 0.03)), 0.004, 0.6);
  for (let i = 0; i < out.length; i++) out[i] *= level;
  return out;
}

// ---------- sound effects ----------

// a thief runs up to a corner: two quick steps
function step(r) {
  const out = zeros(0.4);
  mixInto(out, footfall(r, 1), 0, 1);
  mixInto(out, footfall(r, 0.8), 0.13 + (r() - 0.5) * 0.02, 1);
  return out;
}

// your crossbow fires
function shot(r) {
  const out = zeros(0.6);
  // the string snaps forward: a short low twang
  mixInto(out, shape(pluck(104 * jit(r, 0.04), 0.4, { t60: 0.22, bright: 0.95, pick: 0.07, r }), hit(0.001, 0.08)), 0, 0.9);
  // the wooden stock takes the knock
  mixInto(out, modal(0.2, [
    { f: 820 * jit(r, 0.05), a: 1, t60: 0.08 }, { f: 1730 * jit(r, 0.05), a: 0.55, t60: 0.05 },
    { f: 2950 * jit(r, 0.05), a: 0.3, t60: 0.03 }, { f: 430 * jit(r, 0.05), a: 0.45, t60: 0.1 },
  ], r), 0.004, 0.55);
  // the trigger
  mixInto(out, burst(r, 0.02, { type: 'highpass', f: 3500, q: 0.7, attack: 0.0005, tau: 0.003 }), 0, 0.6);
  // the bolt leaves
  mixInto(out, burst(r, 0.25, { f: t => 2600 - 1700 * Math.min(1, t / 0.15), q: 1.4, attack: 0.012, tau: 0.05 }), 0.01, 0.35);
  // felt more than heard
  mixInto(out, thump(0.15, 80, 48, 0.04, 0.001, 0.03), 0, 0.6);
  return out;
}

// head hit: the bolt rings a hand bell (D6), the brightest sound in the game
function head(r) {
  const out = zeros(1.4);
  mixInto(out, handBell(midi(86) * jit(r, 0.003), r), 0, 1);
  mixInto(out, woodNote(1400 * jit(r, 0.05), r, 0.04), 0, 0.35);
  mixInto(out, burst(r, 0.02, { type: 'highpass', f: 3000, attack: 0.0005, tau: 0.003 }), 0, 0.35);
  return out;
}

// body hit: a thump into a padded cloak, and a wooden note (A5) that says it counted
function body(r) {
  const out = zeros(0.5);
  mixInto(out, thump(0.2, 150, 88, 0.04, 0.001, 0.035), 0, 0.8);
  mixInto(out, burst(r, 0.15, { f: 700 * jit(r, 0.15), q: 0.9, attack: 0.001, tau: 0.028 }), 0, 0.7);
  mixInto(out, modal(0.15, [{ f: 1250 * jit(r, 0.05), a: 0.4, t60: 0.04 }, { f: 2600 * jit(r, 0.05), a: 0.2, t60: 0.03 }], r), 0, 0.5);
  mixInto(out, woodNote(midi(81), r, 0.16), 0.01, 0.5);
  return out;
}

// the thief turns back into cloud
function poof(r) {
  const out = zeros(0.9);
  mixInto(out, burst(r, 0.5, { type: 'lowpass', f: fall(2400, 350, 0.12), q: 0.9, attack: 0.014, tau: 0.11 }), 0, 0.9);
  mixInto(out, thump(0.3, 80, 52, 0.12, 0.006, 0.06), 0, 0.45);
  // the cloak flaps away
  const fl = burst(r, 0.3, { f: 1300 * jit(r, 0.15), q: 1.1, attack: 0.02, tau: 0.08 });
  const rate = 17 * jit(r, 0.15);
  shape(fl, t => 0.55 + 0.45 * Math.sin(2 * Math.PI * rate * t));
  mixInto(out, fl, 0.03, 0.35);
  return out;
}

// you shot the decoy: the bolt clonks into a hollow stick, the stick wobbles, two low notes fall
function baited(r) {
  const out = zeros(1.2);
  mixInto(out, modal(0.4, [
    { f: 420 * jit(r, 0.03), a: 1, t60: 0.2 }, { f: 960 * jit(r, 0.03), a: 0.6, t60: 0.13 },
    { f: 1780 * jit(r, 0.03), a: 0.35, t60: 0.07 }, { f: 2900, a: 0.2, t60: 0.04 },
  ], r), 0, 0.8);
  mixInto(out, burst(r, 0.03, { type: 'highpass', f: 2000, attack: 0.0005, tau: 0.004 }), 0, 0.4);
  mixInto(out, tone(t => 172 + 7 * Math.sin(2 * Math.PI * 8.5 * t), 0.004, 0.16), 0.005, 0.35);
  mixInto(out, slitDrum(midi(74), r), 0.13, 0.6);
  mixInto(out, slitDrum(midi(69), r), 0.27, 0.75);
  return out;
}

// one tooth of the crank
function ratchet(r, f) {
  const o = modal(0.06, [{ f, a: 1, t60: 0.02 }, { f: f * 1.62, a: 0.55, t60: 0.015 }, { f: f * 0.6, a: 0.4, t60: 0.03 }], r);
  mixInto(o, burst(r, 0.01, { type: 'highpass', f: 3000, attack: 0.0004, tau: 0.002 }), 0, 0.5);
  return o;
}

// after a decoy you crank the crossbow back: four clicks, then the latch says you can shoot (0.6 s)
function reload(r) {
  const out = zeros(0.75);
  [0.1, 0.22, 0.34, 0.46].forEach((t, i) => mixInto(out, ratchet(r, 2600 * (1 + i * 0.04) * jit(r, 0.02)), t + (r() - 0.5) * 0.01, 0.45));
  mixInto(out, modal(0.2, [{ f: 1380, a: 1, t60: 0.06 }, { f: 2620, a: 0.6, t60: 0.04 }, { f: 610, a: 0.6, t60: 0.09 }], r), 0.58, 1);
  mixInto(out, burst(r, 0.03, { f: 1800, q: 0.8, attack: 0.0005, tau: 0.006 }), 0.58, 0.6);
  return out;
}

// you pulled the trigger while cranking: nothing but the trigger
function dry(r) {
  return modal(0.06, [{ f: 2380 * jit(r, 0.03), a: 1, t60: 0.015 }, { f: 4100, a: 0.5, t60: 0.01 }, { f: 900, a: 0.3, t60: 0.03 }], r);
}

// too early: the bolt cracks into the stone corner, grit falls
function early(r) {
  const out = zeros(0.35);
  mixInto(out, burst(r, 0.05, { f: 2400 * jit(r, 0.1), q: 0.9, attack: 0.0005, tau: 0.008 }), 0, 0.9);
  mixInto(out, modal(0.15, [{ f: 1650 * jit(r, 0.05), a: 0.7, t60: 0.05 }, { f: 2900 * jit(r, 0.05), a: 0.6, t60: 0.035 }, { f: 4300 * jit(r, 0.05), a: 0.3, t60: 0.02 }], r), 0, 0.7);
  mixInto(out, shape(bp(crackle(0.3, 500, r), 3000, 0.8), hit(0.01, 0.07)), 0.02, 0.5);
  return out;
}

// a miss: the bolt flies on into the sky
function miss(r) {
  return burst(r, 0.4, { f: fall(2200, 500, 0.25), q: 2.2, attack: 0.03, tau: 0.09 });
}

// too late: the thief's cloak flutters away, two light steps
function late(r) {
  const out = zeros(1.0);
  const fl = burst(r, 0.45, { f: t => 1400 - 700 * Math.min(1, t / 0.35), q: 1.2, attack: 0.02, tau: 0.12 });
  shape(fl, t => 0.5 + 0.5 * Math.sin(2 * Math.PI * 21 * t));
  mixInto(out, fl, 0, 0.6);
  mixInto(out, footfall(r, 0.5), 0.05, 1);
  mixInto(out, footfall(r, 0.3), 0.18, 1);
  return out;
}

// the thief got you: a club on the helmet
function hurt(r) {
  const out = zeros(0.8);
  mixInto(out, thump(0.4, 115, 55, 0.05, 0.0015, 0.08), 0, 0.5);
  mixInto(out, burst(r, 0.3, { type: 'lowpass', f: fall(2600, 300, 0.05), q: 0.8, attack: 0.001, tau: 0.05 }), 0, 0.8);
  mixInto(out, modal(0.3, [{ f: 236 * jit(r, 0.05), a: 1, t60: 0.14 }, { f: 541 * jit(r, 0.05), a: 0.5, t60: 0.09 }, { f: 1180, a: 0.2, t60: 0.04 }], r), 0.002, 0.5);
  mixInto(out, modal(0.5, [
    { f: 640 * jit(r, 0.03), a: 0.8, t60: 0.3, beat: 3 }, { f: 1490 * jit(r, 0.03), a: 0.6, t60: 0.2, beat: 5 },
    { f: 2380 * jit(r, 0.03), a: 0.35, t60: 0.12 }, { f: 3650 * jit(r, 0.03), a: 0.15, t60: 0.06 },
  ], r), 0.003, 0.55);
  mixInto(out, shape(bp(crackle(0.2, 1300, r), 1800, 0.8), hit(0.002, 0.04)), 0, 0.6);
  return out;
}

// countdown: a temple block (C6)
function tok(r) {
  const f = 1046 * jit(r, 0.004);
  const o = modal(0.25, [{ f, a: 1, t60: 0.11 }, { f: f * 2.36, a: 0.3, t60: 0.05 }, { f: f * 3.7, a: 0.12, t60: 0.03 }], r);
  mixInto(o, burst(r, 0.01, { type: 'highpass', f: 2500, attack: 0.0004, tau: 0.002 }), 0, 0.3);
  return o;
}

// GO: the gate bell (D5) with a hand bell an octave up
function go(r) {
  const out = zeros(2.8);
  mixInto(out, towerBell(midi(74), r, 2.6), 0, 1);
  mixInto(out, handBell(midi(86), r, 1.2), 0.004, 0.25);
  mixInto(out, burst(r, 0.02, { f: 3000, attack: 0.0005, tau: 0.004 }), 0, 0.3);
  return out;
}

// menu buttons: a small wooden key (E6)
function click(r) {
  const o = woodNote(midi(88) * jit(r, 0.003), r, 0.06);
  mixInto(o, burst(r, 0.01, { type: 'highpass', f: 3000, attack: 0.0004, tau: 0.002 }), 0, 0.3);
  return o;
}

// name letters
function tick(r) {
  return modal(0.05, [{ f: 2350 * jit(r, 0.02), a: 1, t60: 0.02 }, { f: 5200, a: 0.3, t60: 0.01 }], r);
}

// harp string, used by the music and the result jingles
export function harpNote(m, r, vel = 1) {
  const len = Math.max(0.9, 2.6 - (m - 48) * 0.035);
  const x = pluck(midi(m), len, { t60: len * 0.9, bright: 0.35 + 0.3 * vel, pick: 0.13, r });
  // a little soundboard: warmth low, a touch of air on top
  return biquad(biquad(x, 'peaking', 230, 1, 2.5), 'peaking', 2400, 1.2, 1.5);
}

export function bassNote(m, r) {
  const x = pluck(midi(m), 1.3, { t60: 0.9, bright: 0.15, pick: 0.25, r });
  mixInto(x, tone(midi(m), 0.004, 0.25), 0, 0.25);
  return x;
}

// end of a run, top 3: the harp climbs a D major chord and a hand bell lands on top
function fanfareGood(r) {
  const out = zeros(2.6);
  [62, 66, 69, 74, 78, 81].forEach((m, i) => mixInto(out, harpNote(m, r, 0.8), i * 0.075, 0.55));
  mixInto(out, bassNote(50, r), 0.42, 0.35);
  mixInto(out, handBell(midi(86), r, 1.6), 0.45, 0.45);
  mixInto(out, harpNote(74, r, 0.6), 0.45, 0.3);
  return out;
}

// end of any other run: three falling harp notes that settle on D
function fanfareOk(r) {
  const out = zeros(2.4);
  [69, 66, 62].forEach((m, i) => mixInto(out, harpNote(m, r, 0.6), i * 0.15, 0.6));
  mixInto(out, bassNote(50, r), 0.3, 0.32);
  return out;
}

// a new #1 for the day: the tower bells ring two rounds down the scale, then the big bell
function peal(r) {
  const notes = [86, 85, 83, 81, 79, 78];
  const bells = notes.map(m => towerBell(midi(m), r, 1.5));
  const out = zeros(4.2);
  bells.forEach((b, i) => mixInto(out, b, i * 0.17, 0.6));
  bells.forEach((b, i) => mixInto(out, b, 1.1 + i * 0.15, 0.6));
  mixInto(out, towerBell(midi(74), r, 2.6), 2.05, 0.9);
  return out;
}

// ---------- the bank ----------
// n = variants (a random different one each time), send = how much goes to the shared reverb,
// pitch = random playback rate spread, gain = level in the mix.
export const SFX = {
  step:        { make: step,        n: 4, send: 0.16, pitch: 0.04,  gain: 1.25, duck: true },
  shot:        { make: shot,        n: 3, send: 0.18, pitch: 0.03,  gain: 1.1 },
  head:        { make: head,        n: 2, send: 0.32, pitch: 0.004, gain: 0.85 },
  body:        { make: body,        n: 3, send: 0.2,  pitch: 0.01,  gain: 1.0  },
  poof:        { make: poof,        n: 3, send: 0.25, pitch: 0.05,  gain: 0.6 },
  baited:      { make: baited,      n: 2, send: 0.25, pitch: 0.01,  gain: 0.85 },
  reload:      { make: reload,      n: 2, send: 0.12, pitch: 0.02,  gain: 0.7  },
  dry:         { make: dry,         n: 2, send: 0.1,  pitch: 0.04,  gain: 0.6 },
  early:       { make: early,       n: 3, send: 0.2,  pitch: 0.05,  gain: 0.85 },
  miss:        { make: miss,        n: 3, send: 0.2,  pitch: 0.06,  gain: 0.4  },
  late:        { make: late,        n: 2, send: 0.2,  pitch: 0.04,  gain: 0.75},
  hurt:        { make: hurt,        n: 2, send: 0.25, pitch: 0.03,  gain: 1.8 },
  tok:         { make: tok,         n: 2, send: 0.25, pitch: 0,     gain: 0.7 },
  go:          { make: go,          n: 1, send: 0.32, pitch: 0,     gain: 0.9 },
  click:       { make: click,       n: 2, send: 0.15, pitch: 0,     gain: 0.5 },
  tick:        { make: tick,        n: 3, send: 0.08, pitch: 0.03,  gain: 0.35 },
  fanfareGood: { make: fanfareGood, n: 1, send: 0.3,  pitch: 0,     gain: 0.62},
  fanfareOk:   { make: fanfareOk,   n: 1, send: 0.3,  pitch: 0,     gain: 0.85 },
  peal:        { make: peal,        n: 1, send: 0.35, pitch: 0,     gain: 0.8 },
};

export function renderSfx(name, i = 0) {
  const x = SFX[name].make(rng(hash(name) + i * 7919));
  return finish(x, 0.9)[0];
}

// ---------- the place ----------

// wind over the walls: a stereo loop with slow gusts and a faint whistle. The gusts repeat
// exactly every LOOP seconds and the noise is cross-faded at the seam, so the loop never clicks.
export const WIND_LOOP = 12;
export function renderWindChannel(ch, seed = 9) {
  const r = rng(seed + ch * 101), L = WIND_LOOP, X = 2, n = secs(L + X), N = secs(L), XF = secs(X);
  const k = 2 * Math.PI / L;
  {
    const ph = r() * 6.283, ph2 = r() * 6.283;
    const gust = t => 0.55 + 0.22 * Math.sin(k * t + ph) + 0.14 * Math.sin(2 * k * t + ph2) + 0.08 * Math.sin(5 * k * t + ph * 0.3);
    const w = white(n, r);
    let acc = 0;
    for (let i = 0; i < n; i++) { acc = acc * 0.996 + w[i] * 0.06; w[i] = acc; }
    const y = hp(lp(w, t => 300 + 900 * gust(t) * gust(t), 0.7), 50, 0.7);
    const whistle = shape(bp(white(n, r), t => 480 + 420 * gust(t), 10), t => Math.pow(gust(t), 3));
    mixInto(y, whistle, 0, 2.2);
    shape(y, gust);
    const o = new Float32Array(N);
    for (let i = 0; i < N; i++) o[i] = y[i];
    for (let i = 0; i < XF; i++) {
      const a = Math.sin(Math.PI / 2 * i / XF), b = Math.cos(Math.PI / 2 * i / XF);
      o[i] = y[i] * a + y[i + N] * b;
    }
    // a fixed scale, not peak-normalised, so both channels keep the same level
    for (let i = 0; i < N; i++) o[i] *= 0.9;
    return o;
  }
}
export const renderWind = () => [renderWindChannel(0), renderWindChannel(1)];

// the fort's pennant snapping in a gust
function flap(r) {
  const dur = 1.0 + r() * 0.5, n = secs(dur);
  const x = bp(white(n, r), 1400 * jit(r, 0.2), 0.8);
  const low = lp(white(n, r), 300, 0.7);
  let rate = 13 + r() * 5, ph = 0, size = 1, last = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if ((i & 63) === 0) rate = Math.min(20, Math.max(9, rate + (r() - 0.5) * 0.9));
    ph += 2 * Math.PI * rate / SR;
    const cyc = Math.floor(ph / (2 * Math.PI));
    if (cyc !== last) { last = cyc; size = 0.35 + r() * 0.65; }
    const snap = size * Math.pow(Math.max(0, Math.sin(ph)), 3);
    const swell = Math.pow(Math.sin(Math.PI * t / dur), 1.5);
    x[i] = (x[i] * (0.12 + snap) + low[i] * snap * 0.6) * swell;
  }
  return x;
}

// tubular chimes on the tower, D major pentatonic
export const CHIMES = [86, 88, 90, 93, 95, 98];
function chime(m, r) {
  const f = midi(m);
  return modal(3.2, [
    { f, a: 1, t60: 3, beat: 0.7 },
    { f: f * 2.76, a: 0.4, t60: 1.6, beat: 1.4 },
    { f: f * 5.4, a: 0.15, t60: 0.7 },
    { f: f * 8.93, a: 0.05, t60: 0.3 },
  ], r);
}

export const AMB = {
  flap: { make: flap, n: 3, send: 0.1, pitch: 0.08, gain: 0.35 },
  ...Object.fromEntries(CHIMES.map(m => ['chime' + m, { make: r => chime(m, r), n: 1, send: 0.45, pitch: 0, gain: 0.16 }])),
};

export function renderAmb(name, i = 0) {
  return finish(AMB[name].make(rng(hash(name) + i * 7919)), 0.9)[0];
}

// ---------- music instruments ----------

function frameDrum(r) {
  const out = zeros(1.2);
  const f0 = 92 * jit(r, 0.03);
  mixInto(out, tone(t => f0 * (1 + 0.25 * Math.exp(-t / 0.03)), 0.002, 0.16), 0, 1);
  mixInto(out, modal(0.4, [{ f: f0 * 1.59, a: 0.35, t60: 0.2 }, { f: f0 * 2.14, a: 0.25, t60: 0.15 }, { f: f0 * 2.65, a: 0.15, t60: 0.1 }], r), 0, 0.6);
  mixInto(out, burst(r, 0.05, { f: 900, q: 0.8, attack: 0.0008, tau: 0.01 }), 0, 0.35);
  return out;
}

function slap(r) {
  const out = zeros(0.25);
  mixInto(out, burst(r, 0.1, { f: 2100 * jit(r, 0.1), q: 0.9, attack: 0.0005, tau: 0.012 }), 0, 1);
  mixInto(out, modal(0.15, [{ f: 410 * jit(r, 0.04), a: 0.6, t60: 0.06 }, { f: 655, a: 0.3, t60: 0.04 }], r), 0, 0.5);
  return out;
}

function shaker(r) {
  const x = burst(r, 0.12, { f: 6500 * jit(r, 0.1), q: 0.7, attack: 0.006 + r() * 0.006, tau: 0.018 + r() * 0.01 });
  mixInto(x, shape(hp(crackle(0.08, 2500, r), 4500), hit(0.004, 0.02)), 0, 0.6);
  return x;
}

// key = 'harp62', 'bass50', 'drum', 'slap', 'shaker'; n = variants for the drums
export const DRUMS = { drum: { make: frameDrum, n: 3 }, slap: { make: slap, n: 3 }, shaker: { make: shaker, n: 4 } };

export function renderInstr(key, i = 0) {
  const r = rng(hash(key) + i * 7919);
  let x;
  if (key.startsWith('harp')) x = harpNote(+key.slice(4), r);
  else if (key.startsWith('bass')) x = bassNote(+key.slice(4), r);
  else x = DRUMS[key].make(r);
  return finish(x, 0.8)[0];
}

// ---------- the shared room ----------
// One reverb for everything: an open stone courtyard. The browser runs it as a ConvolverNode with
// this impulse response; the render tool runs the same Freeverb directly (it is linear, so it matches).
export const ROOM = { room: 0.6, damp: 0.45, wet: 0.5, tail: 1.6, pre: 0.015 };
export function roomIR() {
  const imp = new Float32Array(secs(0.01));
  imp[0] = 1;
  const [L, R] = reverb(imp, { ...ROOM, dry: 0 });
  const fade = secs(0.3);
  for (const c of [L, R]) for (let i = 0; i < fade; i++) c[c.length - 1 - i] *= i / fade;
  return [L, R];
}

// ---------- mix ----------
// bus levels used by the browser (audio.js) and the render tool, so the numbers they report agree
export const MIX = {
  master: 0.8,
  sfx: 1.0,
  amb: 0.55,
  music: { title: 0.9, run: 0.42 },
  wind: { title: 0.7, count: 0.55, run: 0.4, end: 0.5, results: 0.7 },
  duck: 0.45, // music level while a thief's footsteps play
};
