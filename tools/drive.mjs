// Drives the game in a headless Edge or Chrome over the DevTools protocol, with no packages.
// The browser gets real mouse and key events at real speed, so this checks what step mode cannot:
// frame pacing at 60 fps, sound while playing, and the page under odd input.
//
//   node tools/drive.mjs play [runs]     real-time runs by a human-like player, then a report
//   node tools/drive.mjs weird           spam clicks, resizes, a hidden tab, idle timeouts, the second screen
//   node tools/drive.mjs touch [outDir]  a phone held sideways, played with one finger: aim, lift to fire, tag
//   node tools/drive.mjs touch-edges     a finger resting since the countdown, a second finger, a cancelled touch
//   node tools/drive.mjs shots [outDir]  clean 1920x1080 screenshots in step mode (README, Devpost)
//
// Options: --url http://localhost:8147/  --film <dir> (play: save the real-speed frames of events 3 to 5)
// Needs the booth server running: npm run serve
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, Tab, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const URL0 = opt('url', 'http://localhost:8147/');
const FILM = opt('film', null);
const [MODE = 'play', ARG] = args;



// ---------- in-page meters ----------
// frame gaps from requestAnimationFrame, the sound output level, and the heap
const PROBE = `(() => {
  if (window.__drv) return;
  const D = window.__drv = { gaps: [], rms: [], peak: -120 };
  let last = performance.now();
  D.long = [];
  const f = t => { const g = t - last; D.gaps.push(g); if (g > 20 && __hta.run) D.long.push([+g.toFixed(1), +__hta.run.gt.toFixed(2), __hta.state]); last = t; requestAnimationFrame(f); };
  requestAnimationFrame(f);
  setInterval(() => { const o = __hta.audio.out; if (o) { D.rms.push(o.rms); D.peak = Math.max(D.peak, o.peak); } }, 250);
  import(new URL('src/core.js', document.baseURI).href).then(m => { D.core = m; });
})()`;

async function takeMeters(tab) {
  return tab.eval(`(() => {
    const D = __drv, g = D.gaps.slice(1).sort((a, b) => a - b), q = p => g.length ? +g[Math.min(g.length - 1, Math.floor(p * g.length))].toFixed(1) : null;
    const on = D.rms.filter(v => v > -100);
    const avg = on.length ? +(10 * Math.log10(on.reduce((s, v) => s + 10 ** (v / 10), 0) / on.length)).toFixed(1) : null;
    const out = { frames: g.length, median: q(0.5), p99: q(0.99), worst: g.length ? +g[g.length - 1].toFixed(1) : null,
      over20: g.filter(v => v > 20).length, over34: g.filter(v => v > 34).length,
      soundAvg: avg, soundPeak: D.peak, silentReads: D.rms.length - on.length,
      heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1e6).toFixed(1) : null, long: D.long.slice(0, 12) };
    D.gaps = []; D.rms = []; D.peak = -120; D.long = [];
    return out;
  })()`);
}

const state = tab => tab.eval('__hta.state');
async function waitState(tab, want, ms = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const s = await state(tab); if (want.includes(s)) return s; await sleep(30); }
  throw new Error(`waited ${ms} ms for ${want}, still ${await state(tab)}`);
}

// ---------- a human-like player ----------
// Reads only what a player can see (which corner pinged, what is visible right now) and answers with
// real mouse events after a human reaction time. Pre-aims most corners, falls for some decoys.
function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const SEE = `(() => {
  const r = __hta.run, C = __drv.core;
  if (!r || !C || __hta.state !== 'play') return { state: __hta.state };
  const t = r.gt, ev = r.core.currentEvent(t);
  const head = ev ? C.headAtEdge(C.CORNERS[ev.corner]) : null;
  return { state: 'play', t, ev: ev ? ev.i : -1, head, lock: r.core.lockUntil,
    out: r.core.thieves.filter(th => th.state === 'out').map(th => ({ id: th.id, ...C.headNow(th, t) })),
    decoys: r.core.decoys.filter(d => !d.used && C.decoyX(d, t) !== null && t >= d.at + 0.05).map(d => ({ at: d.at, x: C.decoyX(d, t), y: d.c.ground + C.POSE.stand.headY })),
    score: r.core.score, hearts: r.core.hearts };
})()`;

async function playOne(tab, { seed = 1, rt = 0.27, baitP = 0.25, preP = 0.85, film = null } = {}) {
  const r = rng(seed), aim = { x: 240, y: 150 }, plan = {}, log = [];
  let ev = -2, path = null, filming = false, frames = 0;
  const moveTo = (to, ms) => { path = { from: { ...aim }, to, t0: Date.now(), ms }; };
  if (film) {
    mkdirSync(film, { recursive: true });
    tab.on('Page.screencastFrame', p => {
      tab.send('Page.screencastFrameAck', { sessionId: p.sessionId });
      if (filming) writeFileSync(join(film, `f${String(frames++).padStart(4, '0')}-${Math.round(p.metadata.timestamp * 1000)}.jpg`), Buffer.from(p.data, 'base64'));
    });
  }
  for (;;) {
    const s = await tab.eval(SEE);
    if (s.state !== 'play') { if (['end', 'results', 'title'].includes(s.state)) break; await sleep(10); continue; }
    const now = Date.now();
    if (film && !filming && s.ev >= 2 && s.ev <= 4) { filming = true; await tab.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 960, maxHeight: 540, everyNthFrame: 1 }); }
    if (film && filming && s.ev >= 5) { filming = false; await tab.send('Page.stopScreencast'); }
    if (s.ev !== ev) {
      ev = s.ev;
      if (s.head && r() < preP) moveTo({ x: s.head.x + gauss(r) * 1.2, y: s.head.y + gauss(r) * 1.2 }, 220 + r() * 200);
    }
    for (const th of s.out) if (!plan['t' + th.id]) {
      const dist = Math.hypot(th.x - aim.x, th.y - aim.y);
      plan['t' + th.id] = { at: now + 1000 * Math.max(0.15, rt + gauss(r) * 0.05 + dist / 900), id: th.id };
    }
    for (const d of s.decoys) if (!plan['d' + d.at]) {
      plan['d' + d.at] = r() < baitP ? { at: now + 1000 * Math.max(0.12, rt * 0.85 + gauss(r) * 0.04), decoy: d } : { done: true };
    }
    for (const k in plan) {
      const p = plan[k];
      if (p.done || now < p.at) continue;
      p.done = true;
      let target = null;
      if (p.decoy) target = { x: p.decoy.x, y: p.decoy.y };
      else { const th = s.out.find(o => o.id === p.id); if (th) target = { x: th.x + gauss(r) * 1.3, y: th.y + gauss(r) * 1.3 }; }
      if (!target) continue;
      path = null; aim.x = target.x; aim.y = target.y;
      await tab.click(aim.x, aim.y);
      log.push({ t: +s.t.toFixed(2), what: p.decoy ? 'decoy' : 'thief' });
    }
    if (path) {
      const k = Math.min(1, (now - path.t0) / path.ms), e = 1 - (1 - k) * (1 - k);
      aim.x = path.from.x + (path.to.x - path.from.x) * e; aim.y = path.from.y + (path.to.y - path.from.y) * e;
      await tab.move(aim.x, aim.y);
      if (k >= 1) path = null;
    }
    await sleep(8);
  }
  if (filming) await tab.send('Page.stopScreencast');
  const sum = await tab.eval('__hta.run ? __hta.run.core.summary() : null');
  return { sum, shots: log.length, frames };
}

async function enterTag(tab, tag) {
  for (let i = 0; i < 80; i++) { if (await tab.eval('!!(__hta.res && __hta.res.mode)')) break; await sleep(100); }
  const mode = await tab.eval('__hta.res && __hta.res.mode');
  if (mode !== 'name') return mode;
  for (const ch of tag) { await tab.key(ch); await sleep(120); }
  await tab.key('Enter');
  return 'saved ' + tag;
}

// ---------- modes ----------
async function modePlay(tab, runs = 2) {
  await tab.eval(PROBE);
  await sleep(300);
  await tab.click(240, 200); // the first click turns sound on and starts a run
  await waitState(tab, ['count']);
  await sleep(500); await takeMeters(tab);
  const report = [];
  for (let k = 0; k < runs; k++) {
    if (k > 0) { await tab.key(' '); await waitState(tab, ['count']); await sleep(300); await takeMeters(tab); }
    await waitState(tab, ['play'], 8000);
    const r = await playOne(tab, { seed: 11 + k * 7, film: k === 0 ? FILM : null });
    const play = await takeMeters(tab);
    await waitState(tab, ['results'], 15000);
    const tag = await enterTag(tab, ['KAN', 'HTA', 'C9X'][k % 3]);
    await sleep(2500);
    const results = await takeMeters(tab);
    await waitState(tab, ['title'], 40000);
    await sleep(4000);
    const title = await takeMeters(tab);
    report.push({ run: k + 1, result: r.sum, clicks: r.shots, tag, filmFrames: r.frames, play, results, title, mood: await tab.eval('__hta.audio.mood') });
  }
  return report;
}

async function modeWeird(tab, base) {
  const out = {};
  await tab.eval(PROBE);
  const note = (k, v) => { out[k] = v; console.log(k, JSON.stringify(v)); };

  // 1. a burst of 30 clicks on the title: exactly one run should start
  for (let i = 0; i < 30; i++) await tab.click(240, 200);
  await sleep(200);
  note('title burst', { state: await state(tab), runs: await tab.eval('__hta.run ? 1 : 0') });
  await waitState(tab, ['play']);

  // 2. mash the button for 2 s in play: many TOO EARLY, the pop-ups merge into one line
  const t0 = Date.now();
  while (Date.now() - t0 < 2000) { await tab.click(240, 150); await sleep(40); }
  note('play mash', await tab.eval('({ score: __hta.run.core.score, early: __hta.run.core.stats.early, pops: __hta.run.pops.length })'));

  // 3. resize mid-run: the canvas must refit, and a click must still land where it is aimed
  for (const [w, h] of [[1280, 720], [800, 600], [1366, 768], [600, 1000], [1920, 1080]]) {
    await tab.size(w, h); await sleep(250);
    await tab.move(93 + 4, 204 - 18);
    await sleep(60);
    note(`resize ${w}x${h}`, await tab.eval('({ css: [parseInt(document.querySelector("canvas").style.width), parseInt(document.querySelector("canvas").style.height)], mouse: [+__hta.mouse.x.toFixed(1), +__hta.mouse.y.toFixed(1)], turnHint: getComputedStyle(document.getElementById("turn")).display })'));
  }

  // 4. the page stalls for 5 s mid-run (as when the tab is hidden and comes back, or the PC hangs):
  // game time must not jump ahead and hurt the player, and the music must come back in step.
  // (Page.setWebLifecycleState 'frozen' would be closer, but headless Edge leaves the tab hidden after it.)
  const before = await tab.eval('({ gt: __hta.run.gt, hearts: __hta.run.core.hearts })');
  await tab.eval('(() => { const t = performance.now(); while (performance.now() - t < 5000) {} })()');
  const jump = await tab.eval('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r({ gt: __hta.run.gt, hearts: __hta.run.core.hearts }))))');
  await sleep(1500);
  const after = await tab.eval('({ gt: __hta.run ? __hta.run.gt : null, state: __hta.state, audio: __hta.audio.running, song: __hta.audio.song, rms: __hta.audio.out && __hta.audio.out.rms })');
  note('stalled 5 s', { gtBefore: +before.gt.toFixed(2), gtJustAfter: +jump.gt.toFixed(2), gt1500msLater: after.gt === null ? null : +after.gt.toFixed(2), hearts: [before.hearts, jump.hearts], state: after.state, audio: after.audio, song: after.song, rms: after.rms });

  // 5. stop touching anything: the run plays out, results wait, then the title and the #1 replay come back
  const idle0 = Date.now();
  await waitState(tab, ['results'], 90000);
  const tRes = Date.now();
  await waitState(tab, ['title'], 60000);
  note('idle to title', { runEndToResults: ((tRes - idle0) / 1000).toFixed(1) + ' s since idle', resultsToTitle: ((Date.now() - tRes) / 1000).toFixed(1) + ' s' });
  await sleep(1000);

  // 6. the second screen in another tab, mirroring a real-speed run
  const board = await Tab.open(base, URL0 + '?board');
  await board.eval(PROBE);
  await tab.key(' ');
  await waitState(tab, ['play']);
  await sleep(1000);
  await takeMeters(board);
  const r = await playOne(tab, { seed: 99, baitP: 0.5 });
  const bm = await takeMeters(board);
  await sleep(1500);
  note('board during a run', { game: r.sum && r.sum.score, boardSeen: await board.eval('__hta.board.live ? __hta.board.live.core.score : (__hta.board.phase)'), boardFrames: bm, boardSound: await board.eval('__hta.audio.built') });
  await board.ws.close();

  // 7. fastest way through: Space, then Enter on results as soon as it counts
  await waitState(tab, ['results'], 20000);
  for (let i = 0; i < 20; i++) { await tab.key('Enter'); await sleep(100); }
  note('enter mash on results', { state: await state(tab), mode: await tab.eval('__hta.res && __hta.res.mode') });

  out.errors = tab.errors.concat(board.errors);
  return out;
}

async function modeShots(tab, base, dir) {
  mkdirSync(dir, { recursive: true });
  const saved = [];
  const snap = async (t, name) => { const f = join(dir, name); await t.shot(f); saved.push(f); };
  await tab.eval(PROBE);
  // a day's board as a booth would have it after a while: bot runs at three skill levels,
  // the best one becomes today's #1 ghost
  await tab.eval("__hta.soak(1, 'pro'); __hta.soak(3, 'good'); __hta.soak(2, 'casual'); 0");
  await tab.eval(`(() => {
    const db = JSON.parse(localStorage.getItem('hta.v1')), tags = ['RIO', 'JUN', 'SKY', 'MAX', 'NIA', 'ACE'], map = {};
    for (const d of Object.values(db.days)) { d.runs.forEach((r, i) => { map[r.name] = tags[i % tags.length]; r.name = map[r.name]; }); if (d.ghost) d.ghost.name = map[d.ghost.name] || d.ghost.name; }
    (db.best || []).forEach(r => { r.name = map[r.name] || r.name; });
    localStorage.setItem('hta.v1', JSON.stringify(db));
  })()`);
  await tab.go(URL0);
  await tab.eval(PROBE);
  await sleep(400);
  // the title with today's board and the demo running
  await tab.eval('__hta.advance(7)');
  await snap(tab, 'title.png');

  // a run, frozen at chosen moments (step mode: time moves only when asked, the mouse is real)
  await tab.click(240, 200);
  await tab.eval('__hta.advance(0.05)');
  const C = await tab.eval('__drv.core.CORNERS');
  const list = await tab.eval('__hta.run.core.thieves.map(th => ({ id: th.id, ev: th.ev, type: __hta.run.course.events[th.ev].type, corner: __hta.run.course.events[th.ev].corner, visibleAt: th.visibleAt, pose: th.pose }))');
  // advance to a game time; false once the run is over
  const step = async (until, dt = 1 / 30) => {
    let r = await tab.eval('({ gt: __hta.run.gt, state: __hta.state })');
    while (r.state === 'play' || r.state === 'count') { if (r.state === 'play' && r.gt >= until) return true; r = await tab.eval(`__hta.advance(${dt})`); }
    return false;
  };
  const headOf = id => tab.eval(`(() => { const th = __hta.run.core.thieves[${id}]; return th.state === 'out' ? __drv.core.headNow(th, __hta.run.gt) : null; })()`);
  const aimAt = c => tab.move(c.edge + c.dir * 4, c.ground - 18);
  // pre-aim the corner, wait for the peek, shoot the head (again after a reload if needed)
  const take = async th => {
    if (!(await step(th.visibleAt - 0.6))) return false;
    await aimAt(C[th.corner]);
    if (!(await step(th.visibleAt + 0.22, 1 / 60))) return false;
    for (let k = 0; k < 10; k++) {
      const h = await headOf(th.id);
      if (!h) break;
      await tab.click(h.x, h.y);
      await tab.eval('__hta.advance(0.1)');
    }
    return true;
  };
  const hero = list.find(x => x.ev > 3 && x.type === 'wide') || list.find(x => x.ev > 3);
  const decoy = await tab.eval(`(() => { const r = __hta.run; const d = r.core.decoys.find(d => d.at > ${hero.visibleAt} + 0.5); return d ? { at: d.at, corner: r.course.events[d.ev].corner } : null; })()`);
  let decoyDone = !decoy;
  for (const th of list) {
    if (!decoyDone && decoy.at < th.visibleAt) {
      // a decoy, taken on purpose
      decoyDone = true;
      const dc = C[decoy.corner];
      if (await step(decoy.at - 0.5)) {
        await tab.move(dc.edge + dc.dir * 3, dc.ground - 18);
        await step(decoy.at + 0.12, 1 / 60);
        await tab.click(dc.edge + dc.dir * 3, dc.ground - 18);
        await tab.eval('__hta.advance(0.15)');
        await snap(tab, 'run-decoy-baited.png');
      }
    }
    if (th === hero) {
      // the hero shot: a wide peek, pre-aimed, thief fully out, crosshair on the head, the #1 ghost close by
      const hc = C[hero.corner];
      if (!(await step(hero.visibleAt - 0.6))) break;
      await aimAt(hc);
      await step(hero.visibleAt + 0.2, 1 / 60);
      let h = await headOf(hero.id);
      await tab.move(h.x, h.y);
      await tab.eval('__hta.advance(1/60)');
      await snap(tab, 'run-peek.png');
      h = await headOf(hero.id);
      await tab.click(h.x, h.y);
      await tab.eval('__hta.advance(0.1)');
      await snap(tab, 'run-headshot.png');
      continue;
    }
    if (!(await take(th))) break;
  }
  let s = await tab.eval('__hta.state');
  for (let i = 0; i < 400 && s !== 'results'; i++) s = (await tab.eval('__hta.advance(0.1)')).state;
  await tab.eval('__hta.advance(1.2)');
  await snap(tab, 'results.png');
  if (await tab.eval('__hta.res.mode === "name"')) {
    for (const k of 'KAN') await tab.key(k);
    await tab.eval('__hta.advance(0.3)');
    await snap(tab, 'results-tag.png');
    await tab.key('Enter');
    await tab.eval('__hta.advance(1.5)');
    await snap(tab, 'results-saved.png');
  }

  // the second screen, live: it mirrors a run played in the first tab
  await tab.eval('__hta.realtime()');
  await waitState(tab, ['title'], 30000);
  const board = await Tab.open(base, URL0 + '?board');
  await sleep(1500);
  await snap(board, 'board-idle.png');
  await tab.eval(PROBE);
  await tab.key(' ');
  await waitState(tab, ['play']);
  const r = playOne(tab, { seed: 5, baitP: 0 });
  for (let i = 0; i < 600; i++) { if (await tab.eval('(() => { const r = __hta.run; return r && r.core.thieves.some(t => t.state === "out" && t.ev >= 4); })()')) break; await sleep(20); }
  await sleep(120);
  await snap(board, 'board-live.png');
  await r;
  await sleep(2500);
  await snap(board, 'board-result.png');
  return saved;
}

// A phone player: rests a finger on the corner, waits, slides to the head, lifts to fire.
async function modeTouch(tab, outDir) {
  mkdirSync(outDir, { recursive: true });
  await tab.phone();
  await tab.go(URL0);
  await tab.eval(PROBE);
  const out = { box: await tab.eval('(() => { const b = document.querySelector("canvas").getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); })()') };
  out.turnHint = { sideways: await tab.eval('getComputedStyle(document.getElementById("turn")).display') };
  await tab.shot(join(outDir, 'touch-title.png'));
  await tab.tap(240, 200);
  await waitState(tab, ['count']);

  // the finger is already down on the first corner before the countdown ends, as a pre-aiming player would do
  await sleep(1500);
  await tab.touch('touchStart', 240, 150);
  let down = true, ev = -1, pos = { x: 240, y: 150 }, first = null;
  const seen = new Map(), score = [];
  await waitState(tab, ['play']);
  for (;;) {
    const s = await tab.eval(SEE);
    if (s.state !== 'play') break;
    const now = Date.now();
    if (s.ev !== ev && s.head) {
      ev = s.ev; pos = s.head;
      await tab.touch(down ? 'touchMove' : 'touchStart', pos.x, pos.y); down = true;
      if (ev === 3) await tab.shot(join(outDir, 'touch-preaim.png'));
    }
    for (const th of s.out) if (!seen.has(th.id)) seen.set(th.id, now + 280);
    const th = s.out.find(o => now >= seen.get(o.id) && seen.get(o.id) > 0);
    if (th) {
      seen.set(th.id, -1);
      if (!down) { await tab.touch('touchStart', th.x, th.y); down = true; }
      await tab.touch('touchMove', th.x, th.y);
      const shots0 = await tab.eval('__hta.run.rec.clicks.length');
      await tab.touch('touchEnd'); down = false;
      await sleep(30);
      const fired = await tab.eval('__hta.run ? __hta.run.rec.clicks.length : -1') > shots0;
      if (first === null) first = fired;
      score.push(fired ? 1 : 0);
    }
    await sleep(8);
  }
  if (down) await tab.touch('touchEnd');
  out.firstLiftFires = first;
  out.lifts = score.length; out.fired = score.reduce((a, b) => a + b, 0);
  out.sum = await tab.eval('__hta.run ? __hta.run.core.summary() : null');
  await waitState(tab, ['results']);
  await sleep(1200);
  await tab.shot(join(outDir, 'touch-results.png'));

  // the tag, with taps only: what a finger that lands a little off does to each arrow
  if (await tab.eval('__hta.res.mode') === 'name') {
    const L = () => tab.eval('__hta.res.letters.join()');
    const off = [[0, 0], [-6, -4], [6, 4], [0, -8]], hits = [];
    for (let i = 0; i < 3; i++) for (const [dx, dy] of off) {
      const a = await L();
      await tab.tap(300 + i * 30 + 11 + dx, 110 + dy);
      await sleep(60);
      hits.push(await L() !== a ? 1 : 0);
    }
    out.arrowTaps = hits.join('');
    // the other thumb rests on the screen while this one taps
    const rest = { ...(await tab.toPage(60, 240)), id: 1 }, arrow = { ...(await tab.toPage(311, 110)), id: 2 }, before = await L();
    await tab.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [rest] });
    await tab.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [rest, arrow] });
    await tab.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [arrow] });
    await tab.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(60);
    out.tapWhileOtherThumbRests = await L() !== before;
    await tab.shot(join(outDir, 'touch-tag.png'));
    await tab.tap(341, 166); await sleep(1300);
    out.saved = await tab.eval('({ mode: __hta.res.mode, name: __hta.res.row && __hta.res.row.name })');
    await tab.shot(join(outDir, 'touch-saved.png'));
    await tab.tap(240, 135); await sleep(300);
    out.afterTap = await state(tab);
  }
  await tab.phone(390, 844); await sleep(400);
  out.turnHint.upright = await tab.eval('getComputedStyle(document.getElementById("turn")).display');
  await tab.shot(join(outDir, 'touch-upright.png'));
  return out;
}

// The edges of touch play, one short start each: a finger resting since the countdown, a second finger, a cancelled touch.
async function modeTouchEdges(tab) {
  await tab.phone();
  const out = {};
  const begin = async () => { await tab.go(URL0); await tab.eval(PROBE); await tab.tap(240, 200); await waitState(tab, ['count']); };
  const firstHead = async () => { for (;;) { const s = await tab.eval(SEE); if (s.state !== 'play' && s.state !== 'count') return null; if (s.out && s.out.length) return s.out[0]; await sleep(8); } };
  const shots = () => tab.eval('__hta.run.rec.clicks.length');

  await begin();
  await tab.touch('touchStart', 240, 150);
  const landed = await state(tab);
  await waitState(tab, ['play']);
  let h = await firstHead();
  await tab.touch('touchMove', h.x, h.y); await tab.touch('touchEnd'); await sleep(60);
  out.restingSinceCountdown = { landedIn: landed, shots: await shots(), want: 1 };

  await begin(); await waitState(tab, ['play']);
  const p = async (x, y, id) => ({ ...(await tab.toPage(x, y)), id });
  const a = await p(200, 150, 1), b = await p(400, 60, 2);
  await tab.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
  await tab.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a, b] });
  const aimAfterSecond = await tab.eval('[Math.round(__hta.mouse.x), Math.round(__hta.mouse.y)].join()');
  await tab.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [b] }); await sleep(60); // touchEnd names the finger that lifts
  const afterSecond = await shots();
  await tab.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(60);
  out.secondFinger = { aimAfterSecond, wantAim: '200,150', shotsWhenItLifts: afterSecond, wantThen: 0, shotsAfterFirstLifts: await shots(), want: 1 };

  // two thumbs: the second lands while the first still aims, then the first fires and the second takes over
  const n0 = await shots();
  await tab.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
  await tab.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a, b] });
  await tab.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [a] }); await sleep(60);
  const n1 = await shots() - n0, aim = await tab.eval('[Math.round(__hta.mouse.x), Math.round(__hta.mouse.y)].join()');
  await tab.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(60);
  out.twoThumbs = { firstLift: n1, want: 1, aimMovesTo: aim, wantAim: '400,60', afterBoth: await shots() - n0, wantBoth: 2 };

  await begin(); await waitState(tab, ['play']);
  await tab.touch('touchStart', 240, 150); await tab.touch('touchCancel'); await sleep(60);
  const c0 = await shots();
  await tab.tap(240, 150); await sleep(60);
  out.cancelled = { shots: c0, want: 0, nextTap: await shots(), wantNext: 1 };
  return out;
}

// ---------- main ----------
const { base, close } = await launch();
try {
  const tab = await Tab.open(base, URL0);
  let out;
  if (MODE === 'play') out = await modePlay(tab, +(ARG || 2));
  else if (MODE === 'weird') out = await modeWeird(tab, base);
  else if (MODE === 'freeze') {
    await tab.eval(PROBE);
    await tab.click(240, 200); await waitState(tab, ['play']);
    const look = async () => tab.eval('new Promise(r => { const n0 = __drv.gaps.length, g0 = __hta.run.gt; let ticks = 0; const id = setInterval(() => ticks++, 50); setTimeout(() => { clearInterval(id); r({ raf: __drv.gaps.length - n0, ticks, gt: [+g0.toFixed(2), +__hta.run.gt.toFixed(2)], vis: document.visibilityState }); }, 1000); })');
    out = { before: await look() };
    await tab.send('Page.setWebLifecycleState', { state: 'frozen' }); await sleep(3000);
    await tab.send('Page.setWebLifecycleState', { state: 'active' }); await sleep(300);
    out.afterActive = await look();
    await tab.send('Page.bringToFront'); await sleep(300);
    out.afterFront = await look();
    await sleep(3000);
    out.later = await tab.eval('({ state: __hta.state, gt: +__hta.run.gt.toFixed(2), song: __hta.audio.song, rms: __hta.audio.out && __hta.audio.out.rms })');
    await tab.send('Page.reload'); await sleep(1500);
    out.afterReload = await tab.eval('({ state: __hta.state })');
  }
  else if (MODE === 'touch') out = await modeTouch(tab, ARG || 'build/touch');
  else if (MODE === 'touch-edges') out = await modeTouchEdges(tab);
  else if (MODE === 'shots') out = await modeShots(tab, base, ARG || 'build/shots');
  else throw new Error('mode is play, weird, touch, touch-edges or shots');
  console.log(JSON.stringify(out, null, 1));
  console.log('page errors:', tab.errors.length ? tab.errors : 'none');
} finally {
  await close();
}
