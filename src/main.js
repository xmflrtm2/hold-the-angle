// Hold the Angle: screens, input, effects and the booth loop.
import { W, H, CORNERS, RULES, POSE, makeCourse, GameCore, thiefX, decoyX, todayKey, POLICIES, mulberry32, clamp } from './core.js';
import { P, initSprites, buildScene, SCENE, SPR, text, textWidth, panel, dither, crosshair, drawThief, drawDecoy, drawClouds } from './art.js';
import { initAudio, sfx, setMuted, isMuted, prepareSounds, setMood, setProgress, audioState, audioMeter, setStem } from './audio.js';
import * as store from './store.js';

const qs = new URLSearchParams(location.search);
const BOARD = qs.has('board');
let SLOW = Math.max(1, +qs.get('slow') || 1);
const DAY = qs.get('day');
const day = () => DAY || todayKey();

const TIMEOUT = { title: 0, results: 14, name: 25, done: 12 };
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const BLOCK = ['ASS', 'FUK', 'FUC', 'FCK', 'SEX', 'KKK', 'NIG', 'NGR', 'FAG', 'CUM', 'TIT', 'DIK', 'DIC', 'COK', 'GAY', 'JEW', 'WTF', 'STF', 'PUS', 'VAG', 'NAZ', 'SS1', 'HTL'];

const TIERS = [[3800, 'ANGLE MASTER'], [3400, 'STORM WARDEN'], [2900, 'SKY SENTINEL'], [2200, 'TOWER GUARD'], [1200, 'WALL WATCHER'], [0, 'CLOUD ROOKIE']];
const tierOf = s => TIERS.find(([min]) => s >= min)[1];

// The second screen is bigger: the live game at 1:1 plus today's board beside it (x3 on a 1080p TV).
const BW = 640, BH = 360;
const CW = BOARD ? BW : W, CH = BOARD ? BH : H;
const cv = document.getElementById('c');
cv.width = CW; cv.height = CH;
// drawing code uses `ctx`; the second screen points it at an offscreen canvas while it draws the live game
let ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;

function fit() {
  const s = Math.min(innerWidth / CW, innerHeight / CH);
  const si = Math.floor(s);
  const k = si >= 1 && si / s >= 0.8 ? si : s;
  cv.style.width = Math.round(CW * k) + 'px';
  cv.style.height = Math.round(CH * k) + 'px';
}
addEventListener('resize', fit);
fit();

initSprites();
buildScene();

// ---------- state ----------
let state = 'title', stateT = 0, realT = 0;
let run = null, res = null, demo = null;
// manual mode: time only moves when a test calls __hta.advance(), so the game can be played step by step
let manual = false, simNow = 0, soakN = 0;
const clock = () => manual ? simNow : performance.now();
let lastNow = performance.now(), lastInput = performance.now();
const mouse = { x: W / 2, y: H / 2 + 20, touch: false, down: false, id: -1 };
let toast = null;
// touch screens: say TAP instead of CLICK
const TAP_WORD = matchMedia('(pointer: coarse)').matches ? 'TAP' : 'CLICK';

function setState(s) {
  state = s; stateT = 0;
  store.send({ type: 'state', state: s });
  if (!BOARD) setMood(s);
}

// ---------- input ----------
function toGame(e) {
  const r = cv.getBoundingClientRect();
  return { x: clamp((e.clientX - r.left) / r.width * W, 0, W - 0.01), y: clamp((e.clientY - r.top) / r.height * H, 0, H - 0.01) };
}
// One finger aims at a time. A second one (the other thumb) waits, and takes over the aim once the first has fired.
const fingers = new Map(); // id -> where it is, in game pixels
const otherFinger = e => e.pointerType === 'touch' && mouse.down && e.pointerId !== mouse.id;
addEventListener('pointermove', e => {
  if (BOARD) return;
  const p = toGame(e);
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, p);
  if (otherFinger(e)) return;
  mouse.x = p.x; mouse.y = p.y;
  lastInput = clock();
});
addEventListener('pointerdown', e => {
  if (BOARD) return; // the second screen only watches
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  const p = toGame(e);
  if (e.pointerType === 'touch') {
    if (e.isPrimary) fingers.clear(); // the first finger down: nothing else can still be on the screen
    fingers.set(e.pointerId, p);
    if (state === 'play' && otherFinger(e) && !e.isPrimary) return; // on the other screens every finger can tap
  }
  mouse.x = p.x; mouse.y = p.y;
  mouse.touch = e.pointerType === 'touch';
  lastInput = clock();
  initAudio();
  // on touch the finger aims, lifting it fires; this keeps pre-aiming possible on a phone.
  // It is followed in every state, so a finger that rests on a corner since the countdown fires too.
  if (mouse.touch) { mouse.down = true; mouse.id = e.pointerId; if (state === 'play') return; }
  press(p.x, p.y);
});
addEventListener('pointerup', e => {
  fingers.delete(e.pointerId);
  if (!mouse.down || e.pointerId !== mouse.id) return;
  if (state === 'play') { const p = toGame(e); press(p.x, p.y); } // elsewhere the buttons answered when the finger landed
  nextFinger();
});
addEventListener('pointercancel', e => {
  fingers.delete(e.pointerId);
  if (mouse.down && e.pointerId === mouse.id) nextFinger();
});
function nextFinger() {
  const next = [...fingers].pop();
  mouse.down = !!next;
  if (next) { mouse.id = next[0]; mouse.x = next[1].x; mouse.y = next[1].y; }
}
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => {
  if (state === 'results' && res && res.mode === 'name') {
    const p = toGame(e);
    const slot = nameSlotAt(p.x, p.y);
    if (slot >= 0) { res.cursor = slot; spin(slot, e.deltaY > 0 ? 1 : -1); }
  }
}, { passive: true });
addEventListener('keydown', e => {
  lastInput = clock();
  if (!BOARD) initAudio();
  const k = e.key;
  if (k === 'f' || k === 'F') { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); return; }
  if (BOARD) return;
  if (k === 'm' || k === 'M') { setMuted(!isMuted()); showToast(isMuted() ? 'SOUND OFF' : 'SOUND ON'); return; }
  if (e.ctrlKey && e.altKey && (k === 'r' || k === 'R')) {
    if (toast && toast.text === 'PRESS AGAIN TO CLEAR TODAY' && clock() - toast.at < 2500) { store.resetToday(day()); showToast('TODAY CLEARED'); store.send({ type: 'refresh' }); }
    else showToast('PRESS AGAIN TO CLEAR TODAY');
    return;
  }
  if (state === 'results' && res && res.mode === 'name') {
    if (/^[a-z0-9]$/i.test(k)) { res.letters[res.cursor] = LETTERS.indexOf(k.toUpperCase()); res.cursor = Math.min(2, res.cursor + 1); sfx.tick(); }
    else if (k === 'Backspace') res.cursor = Math.max(0, res.cursor - 1);
    else if (k === 'ArrowUp') spin(res.cursor, -1);
    else if (k === 'ArrowDown') spin(res.cursor, 1);
    else if (k === 'ArrowLeft') res.cursor = Math.max(0, res.cursor - 1);
    else if (k === 'ArrowRight') res.cursor = Math.min(2, res.cursor + 1);
    else if (k === 'Enter') saveName();
    return;
  }
  if ((k === ' ' || k === 'Enter') && (state === 'title' || (state === 'results' && stateT > 1))) press(mouse.x, mouse.y);
});

function showToast(t) { toast = { text: t, at: clock() }; }

function press(x, y) {
  if (state === 'title') { sfx.click(); startRun(); return; }
  if (state === 'play') { shoot(x, y); return; }
  if (state === 'results') resultsClick(x, y);
}

// ---------- the run ----------
// one run on the day's course; the second screen builds the same object to mirror the game
function newRun(dayKey) {
  const course = makeCourse('day:' + dayKey);
  const g = store.getDay(dayKey).ghost;
  return {
    course, core: new GameCore(course), gt: 0, pinged: new Set(), fx: [], pops: [],
    shake: 0, hurt: 0, recoil: 0, lastMs: 0,
    // clicks keep their exact spot so a replay hits exactly what the player hit
    rec: { ts: [], xs: [], ys: [], clicks: [], cx: [], cy: [], log: [[0, 0]] },
    ghost: g && g.ts ? g : null, gi: 0, gl: 0, gc: 0, liveAt: 0,
  };
}

function startRun() {
  run = newRun(day());
  store.send({ type: 'start', day: day() });
  setState('count');
  sfx.beep(false); // "3"; "2" and "1" come from update()
}

function shoot(x, y) {
  const t = run.gt + (clock() - lastNow) / 1000 / SLOW;
  if (t >= run.core.lockUntil) { sfx.shot(); run.recoil = 0.07; }
  run.rec.clicks.push(Math.round(t * 1000));
  run.rec.cx.push(Math.round(x * 100) / 100); run.rec.cy.push(Math.round(y * 100) / 100);
  store.send({ type: 'shot', t, x, y });
  run.core.click(t, x, y);
  drainEvents(run);
}

function pop(r, x, y, txt, color, scale = 1, dur = 0.75) {
  x = clamp(x, textWidth(txt, scale) / 2 + 4, W - textWidth(txt, scale) / 2 - 4);
  // a new message pushes older ones nearby out of the way, so they never stack into a blur
  for (const p of r.pops) if (p.t0 < r.gt && Math.abs(p.x - x) < 40 && Math.abs(p.y - y) < 10) p.y -= 10;
  r.pops.push({ x, y, txt, color, scale, t0: r.gt, dur });
}

// spam clicks refresh one message with a count instead of piling up copies
function popRepeat(r, key, x, y, txt, color) {
  const old = r.pops.find(p => p.key === key && r.gt - p.t0 < p.dur);
  if (old) { old.n++; old.txt = txt + ' X' + old.n; old.t0 = r.gt; old.x = clamp(x, textWidth(old.txt) / 2 + 4, W - textWidth(old.txt) / 2 - 4); old.y = y; return; }
  pop(r, x, y, txt, color);
  const p = r.pops[r.pops.length - 1];
  p.key = key; p.n = 1;
}

function drainEvents(r, quiet = false) {
  const core = r.core;
  while (core.evRead < core.events.length) {
    const e = core.events[core.evRead++];
    if (!quiet) onEvent(r, e);
    if (r.rec) r.rec.log.push([Math.round(e.t * 1000), core.score]);
  }
}

function onEvent(r, e) {
  switch (e.kind) {
    case 'head':
    case 'body': {
      sfx[e.kind](); sfx.poof(e.tx);
      r.fx.push({ kind: 'hit', th: e.th, x: e.tx, t0: r.gt });
      r.fx.push({ kind: 'puff', x: e.tx, y: e.ty + 8, t0: r.gt + 0.05 });
      // text goes above the head, never over the crosshair or the next thief
      const top = e.ty - (e.pre ? 44 : 36);
      pop(r, e.tx, top, e.text, e.head ? P.gold : P.white, 2);
      pop(r, e.tx, top + 16, (e.head ? 'HEAD ' : 'BODY ') + e.rtMs + 'MS', P.white);
      if (e.pre) pop(r, e.tx, top + 25, 'PRE-AIM +' + RULES.preAim, P.green);
      r.lastMs = e.rtMs;
      break;
    }
    case 'baited':
      sfx.baited(); sfx.reload();
      pop(r, e.x, e.y - 42, 'DECOY!', P.red, 2);
      pop(r, e.x, e.y - 26, 'BAITED ' + RULES.baited, P.red);
      break;
    case 'reload': sfx.dry(); break; // the bar under the crosshair already says it
    case 'early': sfx.early(); popRepeat(r, 'early', e.x, e.y - 20, 'TOO EARLY ' + RULES.early, P.coral); break;
    case 'miss': sfx.miss(); popRepeat(r, 'miss', e.x, e.y - 20, 'MISS ' + RULES.miss, P.coral); break;
    case 'late': sfx.late(); pop(r, e.x, e.y - 20, 'TOO LATE', P.cloud2); break;
    case 'hurt':
      sfx.hurt(e.x);
      r.hurt = 0.3; r.shake = 0.25;
      pop(r, e.x, e.y - 24, 'TOO SLOW', P.red, 1, 1.1);
      break;
  }
}

function updateRun(r, dt, live) {
  r.gt += dt / SLOW;
  const core = r.core;
  core.update(r.gt, mouse.x, mouse.y);
  // the second screen replays the same inputs on its own copy of the run
  if (live) store.send({ type: 'tick', t: r.gt, x: mouse.x, y: mouse.y });
  drainEvents(r);
  for (const ev of r.course.events) {
    if (ev.pingAt <= r.gt && !r.pinged.has(ev.i)) {
      r.pinged.add(ev.i);
      if (r.gt - ev.pingAt < 0.3) sfx.step(CORNERS[ev.corner].edge);
    }
  }
  // ghost recording: about 30 samples a second is plenty for a smooth replay
  const ms = Math.round(r.gt * 1000);
  if (!r.rec.ts.length || ms - r.rec.ts[r.rec.ts.length - 1] >= 33) {
    r.rec.ts.push(ms); r.rec.xs.push(Math.round(mouse.x * 2) / 2); r.rec.ys.push(Math.round(mouse.y * 2) / 2);
  }
  ageEffects(r, dt);
  if (live && realT - r.liveAt > 0.2) {
    r.liveAt = realT;
    store.send({ type: 'live', score: core.score, ev: Math.min(core.evIndex + 1, r.course.events.length), n: r.course.events.length, hearts: core.hearts, ms: r.lastMs, ghost: r.ghost ? r.ghost.name : null, delta: r.ghost ? core.score - ghostScore(r) : null });
  }
}

// screen shake, hurt flash, recoil and hit effects fade the same way in the game, the mirror and the replay
function ageEffects(r, dt) {
  r.shake = Math.max(0, r.shake - dt);
  r.hurt = Math.max(0, r.hurt - dt);
  r.recoil = Math.max(0, r.recoil - dt);
  r.fx = r.fx.filter(f => r.gt - f.t0 < 0.6);
  r.pops = r.pops.filter(p => r.gt - p.t0 < p.dur);
}

function ghostPos(r) {
  const g = r.ghost, t = r.gt * 1000;
  while (r.gi + 1 < g.ts.length && g.ts[r.gi + 1] <= t) r.gi++;
  return { x: g.xs[r.gi], y: g.ys[r.gi] };
}
function ghostScore(r) {
  const g = r.ghost, t = r.gt * 1000;
  while (r.gl + 1 < g.log.length && g.log[r.gl + 1][0] <= t) r.gl++;
  return g.log[r.gl][1];
}

// ---------- results ----------
function endRun() {
  const sum = run.core.summary();
  const rank = store.rankFor(sum.score, day());
  res = {
    sum, rank, tier: tierOf(sum.score), letters: lastLetters(), cursor: 0, mode: 'results', savedRank: null,
    beatGhost: run.ghost ? sum.score > run.ghost.score : sum.score > 0,
    ghostName: run.ghost ? run.ghost.name : null,
  };
  if (rank <= 10 && sum.score > 0) res.mode = 'name';
  else store.countPlay(day());
  sfx.fanfare(rank <= 3 && sum.score > 0);
  if (rank === 1 && sum.score > 0) setTimeout(() => sfx.record(), 600);
  store.send({ type: 'final', score: sum.score, ms: sum.avgMs, reason: sum.reason, rank, tier: res.tier, entering: res.mode === 'name', ghostName: res.ghostName, beat: res.beatGhost });
  setState('results');
}

function lastLetters() {
  return [0, 0, 0];
}

function spin(i, d) {
  res.letters[i] = (res.letters[i] + d + LETTERS.length) % LETTERS.length;
  sfx.tick();
}

function nameTag() {
  const tag = res.letters.map(i => LETTERS[i]).join('');
  return BLOCK.includes(tag) ? '???' : tag;
}

function saveName() {
  if (res.mode !== 'name') return;
  const s = res.sum;
  const runRow = { name: nameTag(), score: s.score, avgMs: s.avgMs, heads: s.heads, hits: s.hits, targets: s.targets, at: Date.now() };
  const rec = run.rec;
  const ghost = { ts: rec.ts, xs: rec.xs, ys: rec.ys, clicks: rec.clicks, cx: rec.cx, cy: rec.cy, log: rec.log };
  const out = store.addRun(runRow, ghost, day());
  res.savedRank = out.rank; res.row = runRow;
  res.mode = 'done';
  stateT = 0;
  sfx.click();
  store.send({ type: 'saved', name: runRow.name, score: runRow.score, rank: out.rank, at: runRow.at });
}

// name entry layout (right column of the results panel)
const NAME = { x: 300, y: 104, slotW: 22, gap: 8 };
function nameSlotRects(i) {
  const x = NAME.x + i * (NAME.slotW + NAME.gap);
  return { up: { x, y: NAME.y, w: NAME.slotW, h: 12 }, mid: { x, y: NAME.y + 13, w: NAME.slotW, h: 22 }, down: { x, y: NAME.y + 36, w: NAME.slotW, h: 12 } };
}
const OK_BTN = { x: 300, y: 158, w: 82, h: 16 };
const inR = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
function nameSlotAt(x, y) {
  for (let i = 0; i < 3; i++) { const r = nameSlotRects(i); if (inR({ x: r.up.x, y: r.up.y, w: r.up.w, h: 48 }, x, y)) return i; }
  return -1;
}

// The arrows are about 30 x 17 points on a phone, too small for a finger, so touch gets wider zones:
// the upper half of a letter's column turns it up, the lower half turns it down.
function tagTap(x, y) {
  const mid = NAME.y + 24;
  for (let i = 0; i < 3; i++) {
    if (!inR({ x: nameSlotRects(i).mid.x - NAME.gap / 2, y: NAME.y - 14, w: NAME.slotW + NAME.gap, h: 65 }, x, y)) continue;
    res.cursor = i; spin(i, y < mid ? -1 : 1);
    return;
  }
  if (inR({ x: OK_BTN.x - 8, y: OK_BTN.y - 3, w: OK_BTN.w + 16, h: OK_BTN.h + 16 }, x, y)) saveName();
}

function resultsClick(x, y) {
  if (res.mode === 'name') {
    if (mouse.touch) { tagTap(x, y); return; }
    for (let i = 0; i < 3; i++) {
      const r = nameSlotRects(i);
      if (inR(r.up, x, y)) { res.cursor = i; spin(i, -1); return; }
      if (inR(r.down, x, y)) { res.cursor = i; spin(i, 1); return; }
      if (inR(r.mid, x, y)) { res.cursor = i; return; }
    }
    if (inR(OK_BTN, x, y)) saveName();
    return;
  }
  if (stateT < 0.9) return; // a fast shooter's last clicks should not skip the screen
  sfx.click();
  goTitle();
}

function goTitle() { run = null; res = null; demo = null; setState('title'); }

// ---------- title demo ----------
function makeDemo() {
  const seed = 'demo-' + Math.floor(Math.random() * 1e6);
  const course = makeCourse(seed);
  return { course, core: new GameCore(course), gt: 0, fx: [], pops: [], shake: 0, hurt: 0, recoil: 0, bot: POLICIES.good(), st: { x: 240, y: 150, rnd: mulberry32(7), mem: {} }, pinged: new Set() };
}
function updateDemo(dt) {
  if (!demo || demo.core.over || demo.gt > 22) demo = makeDemo();
  const d = demo;
  d.gt += dt;
  d.core.update(d.gt, d.st.x, d.st.y);
  const act = d.bot(d.core, d.gt, d.st);
  if (act.click) { d.core.click(d.gt, d.st.x, d.st.y); d.recoil = 0.07; }
  while (d.core.evRead < d.core.events.length) {
    const e = d.core.events[d.core.evRead++];
    if (e.kind === 'head' || e.kind === 'body') { d.fx.push({ kind: 'puff', x: e.tx, y: e.ty + 7, t0: d.gt }); pop(d, e.tx, e.ty - 16, e.rtMs + 'MS', P.white); }
    if (e.kind === 'baited') pop(d, e.x, e.y - 12, 'DECOY!', P.red);
  }
  d.recoil = Math.max(0, d.recoil - dt);
  d.fx = d.fx.filter(f => d.gt - f.t0 < 0.5);
  d.pops = d.pops.filter(p => d.gt - p.t0 < p.dur);
}

// ---------- update ----------
function update(dt) {
  realT += dt; stateT += dt;
  const idle = (clock() - lastInput) / 1000;
  if (state === 'title') updateDemo(dt);
  else if (state === 'count') {
    const before = Math.floor((stateT - dt) / 0.6), now = Math.floor(stateT / 0.6);
    if (now !== before && now >= 1 && now <= 2) sfx.beep(false);
    if (stateT >= 1.8) { sfx.beep(true); setState('play'); }
  } else if (state === 'play') {
    updateRun(run, dt, true);
    setProgress(Math.min(1, run.gt / run.course.duration));
    if (run.core.over) setState('end');
  } else if (state === 'end') {
    run.shake = Math.max(0, run.shake - dt);
    run.hurt = Math.max(0, run.hurt - dt);
    run.pops = run.pops.filter(p => run.gt + stateT - p.t0 < p.dur);
    if (stateT > 1.4) endRun();
  } else if (state === 'results') {
    const limit = res.mode === 'name' ? TIMEOUT.name : res.mode === 'done' ? TIMEOUT.done : TIMEOUT.results;
    if (res.mode === 'name' && idle > limit) saveName();
    else if (res.mode !== 'name' && stateT > limit && idle > 3) goTitle();
  }
}

// ---------- drawing ----------
function drawWorld(r, opts = {}) {
  const gt = r ? r.gt : 0;
  const sh = r && r.shake > 0 ? Math.round((Math.random() * 2 - 1) * 2) : 0;
  const sv = r && r.shake > 0 ? Math.round(Math.random() * 2 - 1) : 0;
  ctx.save();
  ctx.translate(sh, sv);
  ctx.drawImage(SCENE.sky, 0, 0);
  drawClouds(ctx, realT, 'far');
  ctx.drawImage(SCENE.mid, 0, 0);
  if (r) {
    const core = r.core;
    for (const d of core.decoys) { const x = decoyX(d, gt); if (x !== null) drawDecoy(ctx, d, x); }
    for (const th of core.thieves) {
      if (th.state === 'dead' || gt < th.appearAt || gt > th.goneAt) continue;
      drawThief(ctx, th, thiefX(th, gt), gt, { flash: gt >= th.shootAt && gt < th.shootAt + 0.09 });
    }
    if (opts.ping) drawPing(r);
    for (const f of r.fx) drawFx(f, gt);
  }
  drawClouds(ctx, realT, 'near');
  ctx.drawImage(SCENE.fg, 0, 0);
  if (r) for (const p of r.pops) {
    const k = (gt - p.t0) / p.dur;
    if (k > 0.75 && Math.floor(realT * 20) % 2) continue;
    text(ctx, p.txt, p.x, p.y - Math.round(Math.min(1, k * 2.5) * 8), { scale: p.scale, color: p.color, outline: P.ink, align: 'center' });
  }
  ctx.restore();
  if (r && r.hurt > 0) {
    const k = r.hurt / 0.3;
    dither(ctx, 0, 0, W, 10, P.red, 0.6 * k); dither(ctx, 0, H - 10, W, 10, P.red, 0.6 * k);
    dither(ctx, 0, 0, 12, H, P.red, 0.6 * k); dither(ctx, W - 12, 0, 12, H, P.red, 0.6 * k);
  }
}

function drawPing(r) {
  const gt = r.gt, core = r.core;
  const ev = core.currentEvent(gt);
  if (!ev || gt >= ev.endAt) return;
  const first = core.thieves.find(th => th.ev === ev.i);
  if (!first || gt >= first.visibleAt) return;
  // hide as soon as anything shows, so the arrow never tells a decoy from the real thief
  if (core.decoys.some(d => d.ev === ev.i && gt >= d.at + 0.03)) return;
  const c = CORNERS[ev.corner];
  const hx = c.edge + c.dir * 4, hy = c.ground + POSE.stand.headY;
  const bob = Math.floor(realT * 4) % 2;
  const age = gt - ev.pingAt;
  if (age < 0.2 && Math.floor(age * 20) % 2) return; // blink in
  const cw = SPR.chevron.width;
  ctx.drawImage(SPR.chevron, hx - (cw >> 1), c.ground - 44 - bob * 2);
  if (ev.i < 2) {
    // the first two peeks teach the idea: brackets where the head will show
    if (Math.floor(realT * 3) % 2 === 0) {
      ctx.fillStyle = P.gold;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const x = hx + sx * 9, y = hy + sy * 9;
        ctx.fillRect(sx < 0 ? x : x - 2, y, 3, 1);
        ctx.fillRect(x, sy < 0 ? y : y - 2, 1, 3);
      }
    }
    text(ctx, 'AIM HERE', hx, c.ground - 56 - bob * 2, { color: P.gold, outline: P.ink, align: 'center' });
  }
}

function drawFx(f, gt) {
  if (gt < f.t0) return;
  if (f.kind === 'hit') {
    // two frames of a white silhouette where the thief was hit
    if (gt - f.t0 < 0.07) drawThief(ctx, f.th, f.x, gt, { white: true });
    return;
  }
  const k = (gt - f.t0) / 0.42;
  if (k >= 1) return;
  if (f.kind === 'puff') {
    const s = SPR.puff[Math.min(3, Math.floor(k * 4))];
    ctx.drawImage(s, Math.round(f.x - s.width / 2), Math.round(f.y - s.height / 2 - k * 6));
  }
}

function drawHUD(r, opts = {}) {
  const core = r.core;
  text(ctx, 'SCORE', 8, 6, { color: P.sky4, outline: P.ink });
  text(ctx, opts.score ?? core.score, 8, 16, { scale: 2, color: P.white, outline: P.ink });
  // hearts
  for (let i = 0; i < RULES.hearts; i++) ctx.drawImage(i < core.hearts ? SPR.heart : SPR.heartEmpty, W - 10 - (RULES.hearts - i) * 9, 7);
  // progress pips
  const n = r.course.events.length, pw = 6, x0 = Math.round(W / 2 - (n * pw) / 2);
  const cur = core.currentEvent(r.gt);
  for (let i = 0; i < n; i++) {
    const x = x0 + i * pw;
    let c = P.navyL;
    if (i < core.evIndex) c = P.white;
    else if (cur && cur.i === i) c = P.gold;
    ctx.fillStyle = P.ink; ctx.fillRect(x - 1, 5, 6, 6);
    ctx.fillStyle = c; ctx.fillRect(x, 6, 4, 4);
  }
  // the day's #1, replayed on the same course
  if (opts.label) {
    text(ctx, opts.label, W / 2, 15, { color: P.pink, outline: P.ink, align: 'center' });
  } else if (r.ghost) {
    const d = core.score - ghostScore(r);
    const lbl = 'VS #1 ' + r.ghost.name + ' ';
    const val = (d >= 0 ? '+' : '') + d;
    const w = textWidth(lbl + val);
    const x = Math.round(W / 2 - w / 2);
    text(ctx, lbl, x, 15, { color: P.pink, outline: P.ink });
    text(ctx, val, x + textWidth(lbl), 15, { color: d >= 0 ? P.green : P.red, outline: P.ink });
  } else if (r.gt < 6) {
    text(ctx, 'NO #1 YET TODAY - SET THE BAR', W / 2, 15, { color: P.pink, outline: P.ink, align: 'center' });
  }
}

function drawGhost(r) {
  if (!r.ghost) return;
  const g = ghostPos(r);
  const ts = r.ghost.ts;
  if (r.gt * 1000 > ts[ts.length - 1] + 400) return; // the #1's run is over
  crosshair(ctx, g.x, g.y, P.pink, { outline: true, dotted: true });
  // name tag only while the run starts: later it would sit on the thief's body
  if (r.gt < 6) text(ctx, r.ghost.name, g.x, g.y + 9, { color: P.pink, outline: P.ink, align: 'center' });
  const t = r.gt * 1000;
  while (r.gc < r.ghost.clicks.length && r.ghost.clicks[r.gc] < t - 150) r.gc++;
  if (r.gc < r.ghost.clicks.length && r.ghost.clicks[r.gc] <= t) {
    ctx.fillStyle = P.pink;
    const x = Math.round(g.x), y = Math.round(g.y);
    for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) ctx.fillRect(x + dx, y + dy, 1, 1);
  }
}

function drawPlayerCross(r, mx = mouse.x, my = mouse.y, color = P.white) {
  const locked = r && r.core && r.gt < r.core.lockUntil;
  const kick = r && r.recoil > 0 ? 1 : 0;
  crosshair(ctx, mx, my - kick, locked ? P.cloud3 : color);
  if (locked) {
    const k = (r.core.lockUntil - r.gt) / RULES.reload;
    const x = Math.round(mx) - 8, y = Math.round(my) + 9;
    ctx.fillStyle = P.ink; ctx.fillRect(x - 1, y - 1, 18, 4);
    ctx.fillStyle = P.cloud3; ctx.fillRect(x, y, Math.round(16 * (1 - k)), 2);
    text(ctx, 'RELOAD', Math.round(mx), y + 5, { color: P.cloud2, outline: P.ink, align: 'center' });
  }
}

function drawTitle() {
  drawWorld(demo, {});
  if (demo) {
    crosshair(ctx, demo.st.x, demo.st.y - (demo.recoil > 0 ? 1 : 0), P.gold, { outline: true, dotted: true });
    text(ctx, 'DEMO', demo.st.x, demo.st.y + 9, { color: P.gold, outline: P.ink, align: 'center' });
  }
  dither(ctx, 0, 0, W, 62, P.navy, 0.5);
  text(ctx, 'HOLD THE ANGLE', W / 2, 10, { scale: 3, color: P.white, outline: P.ink, shadow: P.navy, align: 'center' });
  const steps = ['AIM AT THE CORNER', 'WAIT', TAP_WORD + ' WHEN THEY PEEK'];
  const sw = steps.reduce((a, s) => a + textWidth(s), 0) + 2 * 22;
  let x = Math.round(W / 2 - sw / 2);
  steps.forEach((s, i) => {
    text(ctx, s, x, 40, { color: i === 2 ? P.gold : P.sky4, outline: P.ink });
    x += textWidth(s);
    if (i < 2) { text(ctx, '>', x + 8, 40, { color: P.gold, outline: P.ink }); x += 22; }
  });
  text(ctx, 'DECOYS COST POINTS. 3 HITS AND YOU ARE OUT.', W / 2, 51, { color: P.cloud2, outline: P.ink, align: 'center' });
  // the day's best, so people in line know what to beat
  const today = store.getDay(day());
  const best = today.runs[0];
  if (best) {
    text(ctx, "TODAY'S #1", 8, 70, { color: P.pink, outline: P.ink });
    text(ctx, best.name + ' ' + best.score, 8, 80, { color: P.white, outline: P.ink });
    text(ctx, best.avgMs + 'MS AVG', 8, 90, { color: P.sky4, outline: P.ink });
  }
  if (today.plays) text(ctx, 'PLAYS TODAY ' + today.plays, W - 8, 70, { color: P.sky4, outline: P.ink, align: 'right' });
  if (Math.floor(realT * 2) % 2 === 0) text(ctx, TAP_WORD + ' TO START', W / 2, 250, { scale: 2, color: P.navy, outline: P.white, align: 'center' });
}

function drawCount() {
  drawWorld(run, {});
  const n = 3 - Math.floor(stateT / 0.6);
  if (n >= 1) text(ctx, n, W / 2, 96, { scale: 4, color: P.white, outline: P.ink, align: 'center' });
  text(ctx, 'AIM WHERE THE ARROW POINTS', W / 2, 136, { color: P.gold, outline: P.ink, align: 'center' });
  drawHUD(run);
  drawPlayerCross(run);
}

function drawResults() {
  drawWorld(run, {});
  dither(ctx, 0, 0, W, H, P.ink, 0.5);
  const s = res.sum;
  panel(ctx, 36, 18, 408, 228);
  text(ctx, s.reason === 'down' ? 'TAKEN DOWN' : 'TIME!', 52, 30, { scale: 2, color: s.reason === 'down' ? P.coral : P.gold, outline: P.ink });
  text(ctx, res.tier, 52, 50, { color: P.sky4 });
  text(ctx, 'SCORE', 52, 66, { color: P.sky3 });
  text(ctx, s.score, 52, 76, { scale: 4, color: P.white, outline: P.ink });
  text(ctx, 'AVG REACTION', 52, 112, { color: P.sky3 });
  text(ctx, s.hits ? s.avgMs + ' MS' : '-', 52, 122, { scale: 2, color: P.gold, outline: P.ink });
  const rows = [
    ['HEADSHOTS', s.heads + '/' + s.targets],
    ['PRE-AIMED', s.preAims + '/' + s.targets],
    ['DECOYS SHOT', String(s.baited)],
    ['HITS TAKEN', String(s.hurt)],
  ];
  rows.forEach(([a, b], i) => {
    text(ctx, a, 52, 146 + i * 11, { color: P.sky4 });
    text(ctx, b, 196, 146 + i * 11, { color: P.white, align: 'right' });
  });
  if (res.ghostName) text(ctx, res.beatGhost ? 'YOU BEAT ' + res.ghostName + '!' : 'BEHIND ' + res.ghostName + ' BY ' + (run.ghost.score - s.score), 52, 196, { color: res.beatGhost ? P.green : P.pink });
  // divider
  ctx.fillStyle = P.navyL; ctx.fillRect(214, 30, 1, 200);

  if (res.mode === 'name') {
    text(ctx, res.rank === 1 ? 'NEW #1 TODAY!' : 'TODAY #' + res.rank + '!', 300 + 41, 32, { scale: 2, color: res.rank === 1 ? P.gold : P.white, outline: P.ink, align: 'center' });
    text(ctx, 'ENTER YOUR TAG', 341, 62, { color: P.sky4, align: 'center' });
    text(ctx, TAP_WORD + ' THE ARROWS', 341, 74, { color: P.sky3, align: 'center' });
    for (let i = 0; i < 3; i++) {
      const r = nameSlotRects(i), on = i === res.cursor;
      arrowBtn(r.up, true, on); arrowBtn(r.down, false, on);
      ctx.fillStyle = on ? P.gold : P.sky4; ctx.fillRect(r.mid.x, r.mid.y, r.mid.w, r.mid.h);
      ctx.fillStyle = P.ink; ctx.fillRect(r.mid.x + 1, r.mid.y + 1, r.mid.w - 2, r.mid.h - 2);
      text(ctx, LETTERS[res.letters[i]], r.mid.x + r.mid.w / 2, r.mid.y + 4, { scale: 2, color: on ? P.gold : P.white, align: 'center' });
    }
    const hot = inR(OK_BTN, mouse.x, mouse.y);
    ctx.fillStyle = P.ink; ctx.fillRect(OK_BTN.x - 1, OK_BTN.y - 1, OK_BTN.w + 2, OK_BTN.h + 2);
    ctx.fillStyle = hot ? P.white : P.gold; ctx.fillRect(OK_BTN.x, OK_BTN.y, OK_BTN.w, OK_BTN.h);
    text(ctx, 'OK', OK_BTN.x + OK_BTN.w / 2, OK_BTN.y + 5, { color: P.ink, align: 'center' });
    const left = Math.max(0, Math.ceil(TIMEOUT.name - (clock() - lastInput) / 1000));
    if (left < 10) text(ctx, 'SAVING IN ' + left, 341, 182, { color: P.sky3, align: 'center' });
  } else {
    const list = store.getDay(day()).runs.slice(0, 10);
    text(ctx, "TODAY'S BEST", 330, 32, { scale: 2, color: P.white, outline: P.ink, align: 'center' });
    list.forEach((row, i) => {
      const me = res.row && row === undefined ? false : res.row && row.at === res.row.at && row.name === res.row.name;
      const y = 54 + i * 15;
      if (me) { ctx.fillStyle = P.navyL; ctx.fillRect(226, y - 3, 208, 13); }
      text(ctx, '#' + (i + 1), 232, y, { color: i === 0 ? P.gold : P.sky3 });
      text(ctx, row.name, 262, y, { color: me ? P.gold : P.white });
      text(ctx, row.score, 350, y, { color: P.white, align: 'right' });
      text(ctx, row.avgMs + 'MS', 428, y, { color: P.sky4, align: 'right' });
    });
    if (!list.length) text(ctx, 'NO SCORES YET', 330, 70, { color: P.sky3, align: 'center' });
    if (res.mode === 'results' && res.rank > 10) text(ctx, 'YOU: #' + res.rank + ' TODAY', 330, 210, { color: P.pink, align: 'center' });
    if (stateT > 0.9 && Math.floor(realT * 2) % 2 === 0) text(ctx, TAP_WORD + ' FOR NEXT PLAYER', 330, 226, { color: P.gold, align: 'center' });
  }
}

function arrowBtn(r, up, on) {
  const hot = inR(r, mouse.x, mouse.y);
  ctx.fillStyle = P.ink; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = hot ? P.white : on ? P.gold : P.navyL;
  const cx = r.x + Math.floor(r.w / 2), cy = r.y + Math.floor(r.h / 2);
  for (let i = 0; i < 4; i++) {
    const y = up ? cy - 2 + i : cy + 1 - i;
    ctx.fillRect(cx - i, y, i * 2 + 1, 1);
  }
}

function drawEnd() {
  drawWorld(run, {});
  drawHUD(run);
  const down = run.core.overReason === 'down';
  text(ctx, down ? 'TAKEN DOWN' : 'TIME!', W / 2, 100, { scale: 4, color: down ? P.coral : P.gold, outline: P.ink, align: 'center' });
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (state === 'title') { drawTitle(); drawPlayerCross(null); }
  else if (state === 'count') drawCount();
  else if (state === 'play') { drawWorld(run, { ping: true }); drawGhost(run); drawHUD(run); drawPlayerCross(run); }
  else if (state === 'end') drawEnd();
  else if (state === 'results') { drawResults(); drawPlayerCross(null); }
  if (toast && clock() - toast.at < 2500) {
    const w = textWidth(toast.text) + 12;
    panel(ctx, Math.round(W / 2 - w / 2), H - 30, w, 15);
    text(ctx, toast.text, W / 2, H - 26, { color: P.white, align: 'center' });
  }
  if (SLOW > 1) text(ctx, 'SLOW X' + SLOW, W - 4, H - 10, { color: P.red, outline: P.ink, align: 'right' });
}

// ---------- second screen (?board) ----------
// The booth's second monitor. While someone plays, it mirrors the game at 1:1: the game window sends
// its inputs (ticks and shots) and this window replays them on its own copy of the run, so people in
// line watch the angles, the decoys and the race against today's #1. Between players, it replays
// today's #1 run. Today's best stays on the right the whole time.
const mirror = BOARD ? document.createElement('canvas') : null;
const mirrorCtx = mirror ? mirror.getContext('2d') : null;
if (mirror) { mirror.width = W; mirror.height = H; mirrorCtx.imageSmoothingEnabled = false; }
function drawInto(c, fn) { const old = ctx; ctx = c; try { fn(); } finally { ctx = old; } }

const MIRROR = { x: 8, y: 36 }, SIDE = { x: 496, y: 36, w: 136, h: 270 };
const FAST_MIN = 2000;
const B = {
  live: null, phase: 'idle', lastMsg: -99, doneAt: 0, px: W / 2, py: H / 2 + 20,
  final: null, saved: null, liveMsg: null, liveMsgAt: -99, replay: null, card: 0,
};

function boardMsg(m) {
  if (m.type !== 'live') B.lastMsg = realT;
  const r = B.live;
  switch (m.type) {
    case 'start':
      store.reload();
      B.live = newRun(m.day); B.phase = 'count'; B.final = null; B.saved = null;
      B.px = W / 2; B.py = H / 2 + 20;
      break;
    case 'tick':
      if (!r) break;
      B.phase = 'play'; r.gt = m.t; B.px = m.x; B.py = m.y;
      r.core.update(m.t, m.x, m.y);
      drainEvents(r);
      break;
    case 'shot':
      if (!r) break;
      if (m.t >= r.core.lockUntil) r.recoil = 0.07;
      B.px = m.x; B.py = m.y;
      r.core.click(m.t, m.x, m.y);
      drainEvents(r);
      break;
    case 'state':
      if (!r) break;
      if (m.state === 'end') B.phase = 'end';
      else if (m.state === 'results') B.phase = 'results';
      else if (m.state === 'title') { B.phase = 'done'; B.doneAt = realT; }
      break;
    case 'final': B.final = m; break;
    case 'saved': B.saved = m; store.reload(); break;
    case 'refresh': store.reload(); B.replay = null; B.card = 0; break;
    case 'live': B.liveMsg = m; B.liveMsgAt = realT; break;
  }
}

function boardUpdate(dt) {
  realT += dt;
  const r = B.live;
  if (r) {
    ageEffects(r, dt);
    // back to the replay when the player has left, or when the game window went quiet mid-run
    const quiet = realT - B.lastMsg;
    const over = B.phase === 'done' ? realT - B.doneAt > 5 : B.phase === 'results' ? quiet > 60 : quiet > 6;
    if (over) { B.live = null; B.phase = 'idle'; B.replay = null; B.card = 0; }
  }
  if (!B.live) idleUpdate(dt);
}

// ---- idle: replay today's #1 (or the bot demo before anyone has played) ----
function makeReplay() {
  const g = store.getDay(day()).ghost;
  if (!g || !g.ts || g.ts.length < 2) return null;
  const r = newRun(day());
  r.ghost = null; r.src = g; r.si = 0; r.ci = 0; r.li = 0;
  return r;
}

function samplePos(r, ms) {
  const g = r.src;
  while (r.si + 1 < g.ts.length && g.ts[r.si + 1] <= ms) r.si++;
  let x = g.xs[r.si], y = g.ys[r.si];
  if (r.si + 1 < g.ts.length) {
    const k = clamp((ms - g.ts[r.si]) / (g.ts[r.si + 1] - g.ts[r.si]), 0, 1);
    x += (g.xs[r.si + 1] - x) * k; y += (g.ys[r.si + 1] - y) * k;
  }
  return { x, y };
}

function replayStep(r, dt) {
  r.gt += dt;
  const g = r.src, ms = r.gt * 1000;
  // clicks first, each at its own time and spot, so the replay hits what the #1 hit
  while (r.ci < g.clicks.length && g.clicks[r.ci] <= ms) {
    const cms = g.clicks[r.ci], p = samplePos(r, cms), t = cms / 1000;
    r.core.update(t, p.x, p.y);
    if (t >= r.core.lockUntil) r.recoil = 0.07;
    r.core.click(t, g.cx ? g.cx[r.ci] : p.x, g.cy ? g.cy[r.ci] : p.y);
    r.ci++;
  }
  const p = samplePos(r, ms);
  r.core.update(r.gt, p.x, p.y);
  drainEvents(r);
  B.px = p.x; B.py = p.y;
  ageEffects(r, dt);
}

// the score the #1 really had at this moment (the leaderboard number, even if a replayed bonus differs)
function replayScore(r) {
  const log = r.src.log, ms = r.gt * 1000;
  if (!log || !log.length) return r.core.score;
  while (r.li + 1 < log.length && log[r.li + 1][0] <= ms) r.li++;
  return log[r.li][1];
}

function idleUpdate(dt) {
  if (B.card > 0) {
    B.card -= dt;
    if (B.card <= 0) B.replay = null;
    return;
  }
  if (!B.replay) B.replay = makeReplay();
  const r = B.replay;
  if (!r) { updateDemo(dt); return; }
  replayStep(r, dt);
  const g = r.src;
  if (r.core.over || r.gt * 1000 > g.ts[g.ts.length - 1] + 1200) B.card = 4;
}

// ---- drawing ----
function renderBoard() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = P.navy; ctx.fillRect(0, 0, BW, BH);
  dither(ctx, 0, 0, BW, 32, P.ink, 0.4);
  text(ctx, 'HOLD THE ANGLE', 8, 7, { scale: 3, color: P.white, outline: P.ink, shadow: P.ink });
  const mode = B.live ? 'live' : B.replay ? 'replay' : 'demo';
  const blink = Math.floor(realT * 2) % 2 === 0;
  if (mode === 'live') {
    if (blink) { ctx.fillStyle = P.red; ctx.fillRect(MIRROR.x + W - 62, 13, 8, 8); }
    text(ctx, 'LIVE', MIRROR.x + W, 11, { scale: 2, color: P.white, outline: P.ink, align: 'right' });
  } else if (mode === 'replay') {
    text(ctx, "#1 REPLAY", MIRROR.x + W, 11, { scale: 2, color: P.pink, outline: P.ink, align: 'right' });
  } else {
    text(ctx, 'DEMO', MIRROR.x + W, 11, { scale: 2, color: P.gold, outline: P.ink, align: 'right' });
  }
  text(ctx, day(), SIDE.x + SIDE.w, 15, { color: P.sky4, align: 'right' });

  drawInto(mirrorCtx, () => drawMirror(mode));
  ctx.fillStyle = P.ink; ctx.fillRect(MIRROR.x - 2, MIRROR.y - 2, W + 4, H + 4);
  ctx.fillStyle = mode === 'live' ? P.white : P.sky4; ctx.fillRect(MIRROR.x - 1, MIRROR.y - 1, W + 2, H + 2);
  ctx.drawImage(mirror, MIRROR.x, MIRROR.y);
  drawSide();
  drawStrip(mode);
}

function drawMirror(mode) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (mode === 'live') {
    const r = B.live;
    drawWorld(r, { ping: B.phase === 'play' });
    if (B.phase === 'play' || B.phase === 'count') drawGhost(r);
    drawHUD(r);
    drawPlayerCross(r, B.px, B.py);
    if (B.phase === 'count') {
      text(ctx, 'GET READY', W / 2, 96, { scale: 4, color: P.white, outline: P.ink, align: 'center' });
      text(ctx, 'NEW PLAYER UP', W / 2, 136, { scale: 2, color: P.gold, outline: P.ink, align: 'center' });
    }
    if (B.phase === 'end' || B.phase === 'results' || B.phase === 'done') drawBoardResult();
  } else if (mode === 'replay') {
    const r = B.replay, g = r.src;
    drawWorld(r, {});
    drawHUD(r, { score: replayScore(r), label: "TODAY'S #1 " + g.name + ' - REPLAY' });
    drawPlayerCross(r, B.px, B.py, P.pink);
    if (B.card > 0) {
      dither(ctx, 0, 0, W, H, P.ink, 0.55);
      text(ctx, "TODAY'S #1", W / 2, 70, { scale: 2, color: P.pink, outline: P.ink, align: 'center' });
      text(ctx, g.name, W / 2, 92, { scale: 5, color: P.gold, outline: P.ink, shadow: P.ink, align: 'center' });
      text(ctx, g.score, W / 2, 136, { scale: 3, color: P.white, outline: P.ink, align: 'center' });
      if (blink()) text(ctx, 'CAN YOU BEAT IT?', W / 2, 176, { scale: 2, color: P.white, outline: P.ink, align: 'center' });
    }
  } else {
    drawWorld(demo, {});
    if (demo) crosshair(ctx, demo.st.x, demo.st.y - (demo.recoil > 0 ? 1 : 0), P.gold, { outline: true, dotted: true });
    dither(ctx, 0, 0, W, 40, P.navy, 0.5);
    text(ctx, 'NO #1 YET TODAY', W / 2, 8, { scale: 2, color: P.pink, outline: P.ink, align: 'center' });
    text(ctx, 'STEP UP AND SET THE BAR', W / 2, 26, { color: P.white, outline: P.ink, align: 'center' });
  }
}

const blink = () => Math.floor(realT * 2) % 2 === 0;

function drawBoardResult() {
  dither(ctx, 0, 0, W, H, P.ink, 0.5);
  const f = B.final;
  panel(ctx, 110, 50, 260, 170);
  if (!f) { text(ctx, 'GAME OVER', W / 2, 120, { scale: 3, color: P.white, outline: P.ink, align: 'center' }); return; }
  text(ctx, f.reason === 'down' ? 'TAKEN DOWN' : 'TIME!', W / 2, 62, { scale: 2, color: f.reason === 'down' ? P.coral : P.gold, outline: P.ink, align: 'center' });
  text(ctx, f.score, W / 2, 84, { scale: 5, color: P.white, outline: P.ink, align: 'center' });
  text(ctx, f.tier || '', W / 2, 126, { color: P.sky4, align: 'center' });
  if (f.ms) text(ctx, 'AVG REACTION ' + f.ms + 'MS', W / 2, 140, { color: P.white, align: 'center' });
  if (f.ghostName) text(ctx, f.beat ? 'BEAT #1 ' + f.ghostName + '!' : 'BEHIND #1 ' + f.ghostName, W / 2, 154, { color: f.beat ? P.green : P.pink, align: 'center' });
  let line = '', col = P.white;
  if (B.saved && B.saved.rank) { line = B.saved.name + ' IS #' + B.saved.rank + ' TODAY'; col = B.saved.rank === 1 ? P.gold : P.white; }
  else if (f.entering) line = 'TODAY #' + f.rank + ' - ENTERING TAG...';
  else if (f.score > 0) line = 'TODAY #' + f.rank;
  // long lines drop to the small font so they stay inside the panel
  if (line) text(ctx, line, W / 2, 176, { scale: textWidth(line, 2) > 250 ? 1 : 2, color: col, outline: P.ink, align: 'center' });
  if (B.saved && B.saved.rank === 1 && blink()) text(ctx, 'NEW #1!', W / 2, 198, { scale: 2, color: P.gold, outline: P.ink, align: 'center' });
}

function drawSide() {
  const { x, y, w, h } = SIDE, cx = x + w / 2;
  panel(ctx, x, y, w, h);
  text(ctx, "TODAY'S BEST", cx, y + 6, { color: P.gold, align: 'center' });
  const today = store.getDay(day());
  today.runs.slice(0, 10).forEach((row, i) => {
    const ry = y + 20 + i * 16;
    const me = B.saved && row.at === B.saved.at && row.name === B.saved.name;
    if (me) { ctx.fillStyle = P.navyL; ctx.fillRect(x + 2, ry - 2, w - 4, 15); }
    text(ctx, '#' + (i + 1), x + 6, ry + 4, { color: i === 0 ? P.gold : P.sky3 });
    text(ctx, row.name, x + 28, ry, { scale: 2, color: me ? P.gold : i === 0 ? P.gold : P.white });
    text(ctx, row.score, x + w - 6, ry + 4, { color: P.white, align: 'right' });
  });
  if (!today.runs.length) {
    text(ctx, 'BE THE', cx, y + 70, { scale: 2, color: P.white, align: 'center' });
    text(ctx, 'FIRST!', cx, y + 90, { scale: 2, color: P.gold, align: 'center' });
  }
  ctx.fillStyle = P.navyL; ctx.fillRect(x + 6, y + 184, w - 12, 1);
  text(ctx, 'PLAYS TODAY ' + (today.plays || 0), cx, y + 190, { color: P.white, align: 'center' });
  // spam clicking hits fast but scores almost nothing, so only real runs count as the fastest
  const fastest = today.runs.filter(r => r.avgMs > 0 && r.hits >= 8 && r.score >= FAST_MIN).sort((a, b) => a.avgMs - b.avgMs)[0];
  if (fastest) text(ctx, 'FASTEST ' + fastest.name + ' ' + fastest.avgMs + 'MS', cx, y + 204, { color: P.sky4, align: 'center' });
  const at = store.allTime()[0];
  if (at) text(ctx, 'ALL-TIME ' + at.name + ' ' + at.score, cx, y + 218, { color: P.sky4, align: 'center' });
  text(ctx, 'SAME 15 PEEKS', cx, y + 240, { color: P.sky3, align: 'center' });
  text(ctx, 'FOR EVERYONE TODAY', cx, y + 250, { color: P.sky3, align: 'center' });
}

function drawStrip(mode) {
  // the rules, big, so the line learns the game while it waits
  const steps = ['AIM AT THE CORNER', 'WAIT', 'CLICK WHEN THEY PEEK'];
  const sw = steps.reduce((a, s) => a + textWidth(s, 2), 0) + 2 * 34;
  let x = Math.round(BW / 2 - sw / 2);
  steps.forEach((s, i) => {
    text(ctx, s, x, 314, { scale: 2, color: i === 2 ? P.gold : P.white, outline: P.ink });
    x += textWidth(s, 2);
    if (i < 2) { text(ctx, '>', x + 11, 314, { scale: 2, color: P.gold, outline: P.ink }); x += 34; }
  });
  text(ctx, 'DECOYS COST POINTS. 3 HITS AND YOU ARE OUT.', MIRROR.x, 338, { color: P.cloud2 });
  let info;
  if (mode === 'live') info = B.live.lastMs ? 'LAST HIT ' + B.live.lastMs + 'MS' : 'NOW PLAYING';
  else if (mode === 'replay') info = 'WATCH HOW #1 HOLDS THE ANGLES';
  else info = 'YOUR TURN NEXT?';
  text(ctx, info, MIRROR.x + W, 338, { color: mode === 'live' ? P.gold : P.pink, align: 'right' });
  if (!B.live && B.liveMsg && realT - B.liveMsgAt < 2) {
    // this screen was opened mid-run: it cannot mirror it, but it can show the score
    text(ctx, 'LIVE NOW: ' + B.liveMsg.score, SIDE.x + SIDE.w / 2, 338, { color: P.white, align: 'center' });
  }
}

if (BOARD) store.listen(boardMsg);
else prepareSounds(); // the second screen stays silent

// ---------- loop ----------
function frame(now) {
  if (manual) { if (BOARD) renderBoard(); else render(); requestAnimationFrame(frame); return; }
  const dt = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;
  if (BOARD) { boardUpdate(dt); renderBoard(); }
  else { update(dt); render(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- test hooks ----------
// JS heap in MB where the browser reports it (Chrome only, non-standard), else null
function heapMB() {
  const used = performance['memory']?.['usedJSHeapSize'];
  return used ? +(used / 1e6).toFixed(1) : null;
}

// Hooks for the playtest and soak tools, called from the browser console, so the IDE sees no callers.
// noinspection JSUnusedGlobalSymbols
window.__hta = {
  get state() { return state; },
  get run() { return run; },
  get res() { return res; },
  get mouse() { return mouse; },
  get board() { return B; },
  get audio() { return { ...audioState(), out: audioMeter() }; },
  stem: setStem,
  paceResult: null,
  setSlow(n) { SLOW = Math.max(1, n); },
  // step mode for playing through screenshots: time moves only here, input still comes from real mouse events
  advance(sec = 0.1, fps = 60) {
    if (!manual) { manual = true; simNow = performance.now(); lastNow = simNow; lastInput = simNow; }
    const n = Math.max(1, Math.round(sec * fps));
    for (let i = 0; i < n; i++) { simNow += 1000 / fps; lastNow = simNow; if (BOARD) { boardUpdate(1 / fps); renderBoard(); } else { update(1 / fps); render(); } }
    return { state, gt: run ? +run.gt.toFixed(3) : null, score: run ? run.core.score : null };
  },
  // back to real time; the idle timer restarts here, because step mode kept it on the step clock
  realtime() { manual = false; lastNow = performance.now(); lastInput = lastNow; },
  store,
  day,
  // plays many whole runs through the real update/render code, as fast as possible
  // Booth soak: plays whole runs back to back with a bot (logic, saving, leaderboard, memory).
  // draw = 'none' | 'all'. Frame timing from a tight loop is not real (the canvas queue stalls
  // when nothing is shown), so use pace() for frame times.
  // Real-paced frames on a 16 ms timer (works in a hidden pane where rAF stops).
  // Start it, then read __hta.paceResult until done.
  pace(frames = 1800) {
    const R = this.paceResult = { frames: 0, over8: 0, over16: 0, worst: 0, gaps50: 0, done: false };
    this.advance(0.02);
    let last = performance.now();
    const id = setInterval(() => {
      const t0 = performance.now(), gap = t0 - last; last = t0;
      this.advance(1 / 60);
      const w = performance.now() - t0;
      R.frames++; R.worst = Math.max(R.worst, +w.toFixed(1));
      if (w > 8) R.over8++; if (w > 16) R.over16++; if (gap > 50) R.gaps50++;
      if (R.frames >= frames) { clearInterval(id); R.done = true; R.heapMB = heapMB(); }
    }, 16);
    return 'started';
  },
  soak(n = 5, policy = 'good', draw = 'none') {
    const t0 = performance.now(), heap0 = heapMB();
    const scores = []; let frames = 0, worst = 0, worstAt = null; const slow = [];
    for (let k = 0; k < n; k++) {
      goTitle(); update(0.016); render();
      startRun();
      const bot = POLICIES[policy](), st = { x: 240, y: 150, rnd: mulberry32(soakN * 977 + k + 1), mem: {} };
      let guard = 0;
      while (state !== 'results' && guard++ < 6000) {
        const f0 = performance.now(), st0 = state, gt0 = run.gt;
        if (state === 'play') {
          mouse.x = st.x; mouse.y = st.y;
          const act = bot(run.core, run.gt, st);
          if (act.click) shoot(st.x, st.y);
        }
        lastNow = clock();
        update(1 / 60);
        if (draw !== 'none') render();
        frames++;
        const fm = performance.now() - f0;
        if (fm > 16) slow.push([st0, +gt0.toFixed(2), +fm.toFixed(1)]);
        if (fm > worst) { worst = fm; worstAt = [st0, +gt0.toFixed(2)]; }
      }
      if (state !== 'results') return { error: 'run did not finish', k, state, gt: run && run.gt };
      scores.push(res.sum.score);
      if (res.mode === 'name') { res.letters = [soakN % 26, (soakN * 7) % 26, (soakN * 3) % 26]; saveName(); }
      update(0.016); render();
      soakN++;
    }
    goTitle();
    const ms = performance.now() - t0, heap1 = heapMB();
    return { runs: n, total: soakN, ms: Math.round(ms), msPerFrame: +(ms / frames).toFixed(3), worstFrameMs: +worst.toFixed(1),
      heapMB: [heap0, heap1], scores, worstAt, slow: slow.slice(0, 30) };
  },
};
