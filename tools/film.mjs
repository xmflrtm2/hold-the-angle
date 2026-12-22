// Films the game for the demo video, in a headless Edge or Chrome with real mouse and key events.
// Step mode at 30 frames a second: each frame is the canvas itself (480x270, scaled up later without blur), and
// the game's own sound is drawn on the same clock (AudioContext swapped for an OfflineAudioContext whose time is
// the game's time), so picture and sound cannot drift apart however slow the capture is.
//
//   node tools/film.mjs <outDir> [scene ...]     scenes: run runmusic fail title idle bed (default: all)
//   The game scenes record effects only; runmusic (the same run) and bed (the title screen) record the music,
//   wind and chimes alone, so the music can run on unbroken under the cuts.
//
// Writes <outDir>/<scene>/g00000.png (game), b00000.png (second screen), <scene>.wav and <scene>.json (marks).
// Needs the booth server: npm run serve. Options: --url http://localhost:8147/
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { launch, Tab, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const URL0 = opt('url', 'http://localhost:8147/');
const [OUT = 'build/film', ...want] = args;
const SCENES = want.length ? want : ['run', 'fail', 'title', 'idle', 'runmusic', 'bed'];
const FPS = 30, SR = 44100;

// ---------- in the page ----------
const preload = seconds => `(() => {
  window.__simT = 0;
  const len = Math.ceil(${SR} * ${seconds});
  class FilmAC extends OfflineAudioContext {
    constructor() {
      super(2, len, ${SR}); window.__fac = this;
      Object.defineProperty(this, 'currentTime', { get: () => window.__simT });
      Object.defineProperty(this, 'state', { get: () => 'running' });
    }
    resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } close() { return Promise.resolve(); }
  }
  window.AudioContext = FilmAC; window.webkitAudioContext = FilmAC;
  // draw the whole scene's sound once, as 16-bit stereo WAV, handed out in base64 pieces
  window.__wav = async t1 => {
    const c = window.__fac; if (!c) return 0;
    const b = await OfflineAudioContext.prototype.startRendering.call(c);
    const n = Math.min(b.length, Math.ceil(t1 * ${SR})), L = b.getChannelData(0), R = b.getChannelData(1);
    const dv = new DataView(new ArrayBuffer(44 + n * 4)), str = (p, s) => { for (let k = 0; k < s.length; k++) dv.setUint8(p + k, s.charCodeAt(k)); };
    str(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
    dv.setUint32(24, ${SR}, true); dv.setUint32(28, ${SR} * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n * 4, true);
    for (let k = 0; k < n; k++) { dv.setInt16(44 + k * 4, Math.max(-1, Math.min(1, L[k])) * 32767, true); dv.setInt16(46 + k * 4, Math.max(-1, Math.min(1, R[k])) * 32767, true); }
    const u8 = new Uint8Array(dv.buffer); let bin = '';
    for (let k = 0; k < u8.length; k += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(k, k + 0x8000));
    window.__wavB64 = btoa(bin);
    return window.__wavB64.length;
  };
})()`;

// what a player can see this frame, plus the game's feedback events since the last frame
const SEE = `(async () => {
  const C = window.__core || (window.__core = await import('/src/core.js'));
  const r = __hta.run, out = { state: __hta.state, res: __hta.res ? { mode: __hta.res.mode } : null };
  if (!r) return out;
  const t = r.gt, ev = r.core.currentEvent(t);
  out.t = t; out.ev = ev ? ev.i : -1;
  out.head = ev ? C.headAtEdge(C.CORNERS[ev.corner]) : null;
  out.lock = r.core.lockUntil;
  out.out = r.core.thieves.filter(th => th.state === 'out').map(th => ({ id: th.id, ev: th.ev, ...C.headNow(th, t) }));
  out.decoys = r.core.decoys.filter(d => C.decoyX(d, t) !== null).map(d => ({ at: d.at, ev: d.ev, x: C.decoyX(d, t), y: d.c.ground + C.POSE.stand.headY }));
  window.__evRead = window.__evRead || 0;
  out.events = r.core.events.slice(window.__evRead).map(e => ({ kind: e.kind, t: +e.t.toFixed(3), text: e.text || '' }));
  window.__evRead = r.core.events.length;
  out.score = r.core.score; out.hearts = r.core.hearts;
  return out;
})()`;

// ---------- small helpers ----------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ease = k => 1 - (1 - k) * (1 - k);

async function grab(tab, file) {
  const b64 = await tab.eval('document.querySelector("canvas").toDataURL("image/png").slice(22)');
  writeFileSync(file, Buffer.from(b64, 'base64'));
}

async function saveWav(tab, seconds, file) {
  const n = await tab.eval(`__wav(${seconds})`);
  if (!n) return false;
  const parts = [];
  for (let i = 0; i < n; i += 4e6) parts.push(await tab.eval(`__wavB64.slice(${i}, ${i + 4e6})`));
  writeFileSync(file, Buffer.from(parts.join(''), 'base64'));
  return true;
}

// a moving aim point in game time: glides to a target with an ease-out, like a wrist flick
function makeAim(x, y) {
  const a = { x, y, path: null };
  a.to = (tx, ty, t0, dur) => { a.path = { fx: a.x, fy: a.y, tx, ty, t0, dur }; };
  a.at = t => {
    const p = a.path; if (!p) return;
    const k = Math.max(0, Math.min(1, (t - p.t0) / p.dur));
    a.x = p.fx + (p.tx - p.fx) * ease(k); a.y = p.fy + (p.ty - p.fy) * ease(k);
    if (k >= 1) a.path = null;
  };
  return a;
}

// ---------- directors: decide this frame's input from what is on screen ----------
// The showcase run: pre-aims every corner, reacts fast, takes one decoy on purpose, then enters a tag.
function showcase(seed = 3) {
  const r = rng(seed), aim = makeAim(240, 200), plan = {}, m = { ev: -2, bait: null, typed: 0 };
  let started = false, resAt = null;
  return (s, f) => {
    const act = [];
    const ft = f / FPS;
    if (s.state === 'title') {
      if (f === 2) act.push({ key: 'Shift' }); // any key turns the sound on
      if (!started && ft > 2.2) { started = true; act.push({ click: [240, 200] }); }
      return act;
    }
    if (s.state === 'play') {
      const t = s.t;
      if (s.ev !== m.ev) {
        m.ev = s.ev;
        if (s.head) aim.to(s.head.x + (r() - 0.5) * 1.2, s.head.y + (r() - 0.5) * 1.2, t + 0.12, 0.3);
      }
      aim.at(t);
      for (const th of s.out) if (!plan['t' + th.id]) plan['t' + th.id] = { at: t + 0.19 + r() * 0.05, id: th.id };
      for (const d of s.decoys) {
        if (m.bait === null && d.ev >= 5) m.bait = d.at;
        if (d.at === m.bait && !plan['d' + d.at] && t >= d.at + 0.14) plan['d' + d.at] = { at: t + 0.02, decoy: d };
      }
      for (const k in plan) {
        const p = plan[k];
        if (p.done || t < p.at) continue;
        if (p.decoy) { p.done = true; aim.path = null; aim.x = p.decoy.x; aim.y = p.decoy.y; act.push({ click: [aim.x, aim.y] }); continue; }
        if (t < s.lock) { p.at = s.lock + 0.03 + r() * 0.03; continue; }
        const th = s.out.find(o => o.id === p.id);
        p.done = true;
        if (!th) continue;
        aim.path = null; aim.x = th.x + (r() - 0.5) * 0.8; aim.y = th.y + (r() - 0.5) * 0.8;
        act.push({ click: [aim.x, aim.y] });
      }
      act.push({ move: [aim.x, aim.y] });
      return act;
    }
    if (s.state === 'results' && s.res) {
      if (resAt === null) resAt = ft;
      const since = ft - resAt;
      if (s.res.mode === 'name' && since > 2.2 + m.typed * 0.45 && m.typed < 3) act.push({ key: 'KAN'[m.typed++] });
      else if (s.res.mode === 'name' && m.typed === 3 && since > 2.2 + 3 * 0.45 + 0.6) act.push({ key: 'Enter' });
      if (s.res.mode !== 'name' && since > 2.2 + 3 * 0.45 + 0.6 + 4.0) act.push({ stop: true });
      if (since > 30) act.push({ stop: true });
    }
    return act;
  };
}

// A first-timer: shoots too early, does not pre-aim, misses, gets hit three times.
function rookie() {
  const aim = makeAim(240, 160), m = {};
  let started = false, downAt = null;
  return (s, f) => {
    const act = [];
    const ft = f / FPS;
    if (s.state === 'title') {
      if (f === 2) act.push({ key: 'Shift' });
      if (!started && ft > 0.8) { started = true; act.push({ click: [240, 200] }); }
      return act;
    }
    if (s.state === 'play') {
      const t = s.t;
      aim.at(t);
      // event 0: two early clicks while waiting, then a slow flick to the head
      if (s.ev === 0) {
        if (!m.e1 && t > 1.9) { m.e1 = 1; act.push({ click: [aim.x, aim.y] }); }
        if (!m.e2 && t > 2.35) { m.e2 = 1; act.push({ click: [aim.x + 30, aim.y - 10] }); }
        const th = s.out[0];
        if (th && !m.seen) { m.seen = t; aim.to(th.x, th.y, t + 0.28, 0.32); }
        if (th && m.seen && !m.shot && t > m.seen + 0.62) { m.shot = 1; act.push({ click: [th.x, th.y] }); }
      }
      // event 2: a late flick that lands next to the head: a miss
      if (s.ev === 2) {
        const th = s.out[0];
        if (th && !m.seen2) { m.seen2 = t; aim.to(th.x + 12, th.y - 6, t + 0.3, 0.3); }
        if (th && m.seen2 && !m.miss && t > m.seen2 + 0.65) { m.miss = 1; act.push({ click: [th.x + 9, th.y - 6] }); }
      }
      act.push({ move: [aim.x, aim.y] });
      return act;
    }
    if (s.state === 'results' || s.state === 'end') {
      if (downAt === null) downAt = ft;
      if (ft - downAt > 4.5) act.push({ stop: true });
    }
    return act;
  };
}

// ---------- recording one scene ----------
async function scene(base, name, { maxSec, director, board = false, boardOnly = false, game = true, frames = true, stem = '' }) {
  const dir = join(OUT, name);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const marks = { fps: FPS, events: [], states: [] };
  let tab = null, bt = null;
  if (game) {
    tab = await Tab.open(base);
    await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: preload(maxSec + 5) });
    await tab.go(URL0);
    await tab.eval(`__hta.stem(${JSON.stringify(stem)})`);
    for (let i = 0; i < 200 && (await tab.eval('__hta.audio.built')) < 86; i++) await sleep(50);
  }
  if (board || boardOnly) { bt = await Tab.open(base); await bt.go(URL0 + '?board'); await sleep(300); }
  const dirFn = director ? director() : () => [];
  let last = null, f = 0, stop = false;
  const t0 = Date.now();
  for (; f < maxSec * FPS && !stop; f++) {
    if (tab) {
      const s = await tab.eval(SEE);
      if (s.state !== last) { marks.states.push({ f, state: s.state }); last = s.state; }
      for (const e of s.events || []) marks.events.push({ f, ...e });
      for (const a of dirFn(s, f)) {
        if (a.key) await tab.key(a.key);
        if (a.click) await tab.click(a.click[0], a.click[1]);
        if (a.move) await tab.move(a.move[0], a.move[1]);
        if (a.stop) stop = true;
      }
      await tab.eval(`(() => { window.__simT += ${1 / FPS}; return __hta.advance(${1 / FPS}); })()`);
      await sleep(1); // lets the sound scheduler's timer run between frames
      if (!boardOnly && frames) await grab(tab, join(dir, `g${String(f).padStart(5, '0')}.png`));
    }
    if (bt) {
      await bt.eval(`__hta.advance(${1 / FPS})`);
      await grab(bt, join(dir, `b${String(f).padStart(5, '0')}.png`));
    }
    if (f % 300 === 0) console.log(name, 'frame', f, 'state', last, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  marks.frames = f;
  if (tab && !boardOnly) {
    const ok = await saveWav(tab, f / FPS, join(OUT, name + '.wav'));
    marks.sound = ok;
  }
  if (tab) marks.summary = await tab.eval('__hta.run ? __hta.run.core.summary() : null');
  writeFileSync(join(OUT, name + '.json'), JSON.stringify(marks, null, 1));
  if (tab) await tab.ws.close();
  if (bt) await bt.ws.close();
  console.log(name, 'done:', f, 'frames', marks.summary ? JSON.stringify(marks.summary) : '');
}

// a day's board as a booth would have it after a while; tags renamed so they do not read like defaults
async function seedBoard(base) {
  const tab = await Tab.open(base, URL0);
  await tab.eval("__hta.soak(4, 'good'); __hta.soak(2, 'casual'); 0");
  await tab.eval(`(() => {
    const db = JSON.parse(localStorage.getItem('hta.v1')), tags = ['RIO', 'JUN', 'SKY', 'MAX', 'NIA', 'ACE'], map = {};
    for (const d of Object.values(db.days)) { d.runs.forEach((r, i) => { map[r.name] = tags[i % tags.length]; r.name = map[r.name]; }); if (d.ghost) d.ghost.name = map[d.ghost.name] || d.ghost.name; }
    (db.best || []).forEach(r => { r.name = map[r.name] || r.name; });
    localStorage.setItem('hta.v1', JSON.stringify(db));
  })()`);
  const top = await tab.eval('JSON.stringify(JSON.parse(localStorage.getItem("hta.v1")).days[Object.keys(JSON.parse(localStorage.getItem("hta.v1")).days)[0]].runs.map(r => r.name + " " + r.score))');
  console.log('board:', top);
  await tab.ws.close();
}

const { base, close } = await launch();
try {
  mkdirSync(OUT, { recursive: true });
  await seedBoard(base);
  for (const name of SCENES) {
    const titleOnly = () => (s, f) => (f === 2 ? [{ key: 'Shift' }] : []);
    if (name === 'run') await scene(base, 'run', { maxSec: 95, director: showcase, board: true, stem: 'fx' });
    else if (name === 'runmusic') await scene(base, 'runmusic', { maxSec: 95, director: showcase, frames: false, stem: 'music' });
    else if (name === 'fail') await scene(base, 'fail', { maxSec: 45, director: rookie, stem: 'fx' });
    else if (name === 'title') await scene(base, 'title', { maxSec: 16, director: titleOnly });
    else if (name === 'bed') await scene(base, 'bed', { maxSec: 75, frames: false, director: titleOnly, stem: 'music' });
    else if (name === 'idle') await scene(base, 'idle', { maxSec: 24, boardOnly: true, game: false });
    else throw new Error('unknown scene ' + name);
  }
} finally {
  await close();
}
