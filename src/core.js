// Hold the Angle: game rules, the day's course and scoring.
// No DOM here, so the same code runs in the browser and in the Node balance tests.

export const W = 480, H = 270;

// Peek corners on the enemy fortress.
// edge: first visible column (dir +1) or the cover's outline column (dir -1); ground: the row under the thief's feet.
export const CORNERS = [
  { id: 0, edge: 93, ground: 204, dir: 1 },
  { id: 1, edge: 246, ground: 168, dir: -1 },
  { id: 2, edge: 301, ground: 168, dir: 1 },
  { id: 3, edge: 392, ground: 204, dir: -1 },
];

export const RULES = {
  head: 100, body: 40,
  speedMax: 100, fastMs: 150, slowMs: 600,
  preAim: 50, preAimDist: 9,
  early: -20, miss: -10, baited: -60,
  reload: 0.6, // shooting a decoy wastes your shot: you cannot fire for this long
  hearts: 3, baitGrace: 0.08,
  events: 15,
};

// Types for events 3..15, shuffled per day so every course has the same mix.
const TYPE_BAG = ['peek', 'peek', 'wide', 'wide', 'wide', 'decoy', 'decoy', 'decoy', 'crouch', 'crouch', 'double', 'double', 'decoy'];

// Hit boxes relative to the thief's center x and ground y.
export const POSE = {
  stand: { head: { dx: -5, dy: -22, w: 10, h: 8 }, body: { dx: -5, dy: -14, w: 10, h: 14 }, headY: -18, top: -22 },
  crouch: { head: { dx: -5, dy: -16, w: 10, h: 8 }, body: { dx: -5, dy: -8, w: 10, h: 8 }, headY: -12, top: -16 },
};

const HIDE = 7; // a hidden thief stands this far behind the edge (center)

export const easeOut = p => 1 - (1 - p) * (1 - p);
export const easeIn = p => p * p;
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function todayKey(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Everyone gets the same course on the same day, so the day's #1 ghost lines up with your run.
export function makeCourse(seed) {
  const rnd = mulberry32(hashStr('hold-the-angle:' + seed));
  const R = (a, b) => a + (b - a) * rnd();
  const N = RULES.events, events = [];
  // Shuffle until the order reads well: events 3 and 4 are the two simple types (peek, wide) and
  // no type comes twice in a row (three decoys back to back felt like the same moment three times).
  const simple = v => v === 'peek' || v === 'wide';
  const good = b => simple(b[0]) && simple(b[1]) && b[0] !== b[1] && b.every((v, n) => n === 0 || v !== b[n - 1]);
  let bag = TYPE_BAG.slice();
  for (let tries = 0; tries < 2000; tries++) {
    bag = TYPE_BAG.slice();
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    if (good(bag)) break;
  }
  let t = 1.6, prev = -1;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1);
    let corner;
    do { corner = Math.floor(rnd() * 4); } while (corner === prev);
    prev = corner;
    const type = i < 2 ? 'peek' : bag[i - 2];
    const react = lerp(1.15, 0.6, k);
    const sd = lerp(0.12, 0.075, k);
    const ev = { i, corner, type, pingAt: t, thieves: [], decoys: [] };
    let a = t + 0.6 + (i < 3 ? R(0.7, 1.4) : R(0.5, 2.3));
    if (type === 'decoy') {
      const n = i >= 9 && rnd() < 0.45 ? 2 : 1;
      for (let d = 0; d < n; d++) { ev.decoys.push({ at: a, dur: R(0.18, 0.28) }); a += R(0.3, 0.7); }
    }
    ev.thieves.push({
      appearAt: a,
      sd: type === 'wide' ? sd * 0.9 : sd,
      off: type === 'wide' ? 27 : 9,
      pose: type === 'crouch' ? 'crouch' : 'stand',
      react,
    });
    if (type === 'double') {
      const first = ev.thieves[0];
      ev.thieves.push({ appearAt: a + first.sd + R(0.25, 0.45), sd, off: 24, pose: 'stand', react: react * 0.9 });
    }
    const last = ev.thieves[ev.thieves.length - 1];
    ev.endAt = last.appearAt + last.sd + last.react + 0.15;
    events.push(ev);
    t = ev.endAt + R(0.35, 0.6);
  }
  return { seed, events, duration: t + 0.3 };
}

function makeThief(ev, spec, id) {
  const c = CORNERS[ev.corner];
  const hx = c.edge - c.dir * HIDE, ox = c.edge + c.dir * spec.off;
  // the body's front edge crosses the cover edge after 2 px of travel
  const q = 2 / (spec.off + HIDE);
  const p = 1 - Math.sqrt(1 - q);
  const outAt = spec.appearAt + spec.sd;
  const shootAt = outAt + spec.react;
  return {
    id, ev: ev.i, c, pose: spec.pose, hx, ox, sd: spec.sd,
    appearAt: spec.appearAt, outAt, shootAt, goneAt: shootAt + spec.sd * 1.4,
    visibleAt: spec.appearAt + spec.sd * p,
    state: 'wait', deadAt: 0, preAim: null, rt: 0,
  };
}

export function thiefX(th, t) {
  if (t < th.appearAt) return th.hx;
  if (t < th.outAt) return th.hx + (th.ox - th.hx) * easeOut((t - th.appearAt) / th.sd);
  if (t < th.shootAt) return th.ox;
  const back = th.sd * 1.4;
  if (t < th.shootAt + back) return th.ox + (th.hx - th.ox) * easeIn((t - th.shootAt) / back);
  return th.hx;
}

export function headNow(th, t) {
  return { x: thiefX(th, t), y: th.c.ground + POSE[th.pose].headY };
}

// Visible parts only: whatever is behind the cover cannot be hit.
export function thiefBoxes(th, t) {
  const x = thiefX(th, t), P = POSE[th.pose], gy = th.c.ground, out = [];
  for (const part of ['head', 'body']) {
    const b = P[part];
    let x0 = x + b.dx, x1 = x0 + b.w;
    if (th.c.dir > 0) x0 = Math.max(x0, th.c.edge); else x1 = Math.min(x1, th.c.edge);
    if (x1 - x0 > 0) out.push({ part, x0, x1, y0: gy + b.dy, y1: gy + b.dy + b.h });
  }
  return out;
}

const inBox = (b, x, y) => x >= b.x0 - 0.5 && x < b.x1 + 0.5 && y >= b.y0 - 0.5 && y < b.y1 + 0.5;

function makeDecoy(ev, f) {
  return { ev: ev.i, c: CORNERS[ev.corner], at: f.at, dur: f.dur, slide: 0.09, used: false };
}

// The decoy is a hood on a stick, pushed out at head height.
export function decoyX(d, t) {
  const hx = d.c.edge - d.c.dir * 6, ox = d.c.edge + d.c.dir * 3;
  if (t < d.at || t > d.at + d.dur + d.slide) return null;
  if (t < d.at + d.slide) return hx + (ox - hx) * easeOut((t - d.at) / d.slide);
  if (t < d.at + d.dur) return ox;
  return ox + (hx - ox) * easeIn((t - d.at - d.dur) / d.slide);
}

export class GameCore {
  constructor(course) {
    this.course = course;
    this.t = 0; this.score = 0; this.hearts = RULES.hearts;
    this.over = false; this.overReason = '';
    this.thieves = []; this.decoys = [];
    for (const ev of course.events) {
      for (const s of ev.thieves) this.thieves.push(makeThief(ev, s, this.thieves.length));
      for (const d of ev.decoys) this.decoys.push(makeDecoy(ev, d));
    }
    this.stats = { hits: 0, heads: 0, rtSum: 0, preAims: 0, baited: 0, early: 0, miss: 0, late: 0, hurt: 0, shots: 0, targets: this.thieves.length };
    this.events = []; this.evRead = 0; // feedback for the renderer and sound
    this.scoreAtEvent = []; this.evIndex = 0;
    this.lockUntil = 0;
  }

  currentEvent(t = this.t) {
    let cur = null;
    for (const e of this.course.events) { if (e.pingAt <= t) cur = e; else break; }
    return cur;
  }

  update(t, cx, cy) {
    if (this.over) return;
    if (t < this.t) t = this.t;
    this.t = t;
    for (const th of this.thieves) {
      if (th.state === 'wait' && t >= th.visibleAt) th.state = 'out';
      if (th.state === 'out' && th.preAim === null) {
        const hx = th.c.edge + th.c.dir * 4, hy = th.c.ground + POSE[th.pose].headY;
        th.preAim = Math.hypot(cx - hx, cy - hy) <= RULES.preAimDist;
      }
      if (th.state === 'out' && t >= th.shootAt) {
        th.state = 'escaped';
        this.hearts--; this.stats.hurt++;
        this.events.push({ t, kind: 'hurt', x: thiefX(th, t) + th.c.dir * 7, y: th.c.ground - 11, th });
        if (this.hearts <= 0) { this.over = true; this.overReason = 'down'; }
      }
    }
    const evs = this.course.events;
    while (this.evIndex < evs.length && t >= evs[this.evIndex].endAt) {
      this.scoreAtEvent[this.evIndex] = this.score;
      this.evIndex++;
    }
    if (!this.over && t >= this.course.duration) { this.over = true; this.overReason = 'time'; }
  }

  award(t, x, y, pts, kind, text, extra = {}) {
    this.score = Math.max(0, this.score + pts);
    const e = { t, kind, x, y, pts, text, ...extra };
    this.events.push(e);
    return e;
  }

  click(t, x, y) {
    if (this.over) return null;
    this.update(t, x, y);
    if (this.over) return null;
    this.stats.shots++;
    if (t < this.lockUntil) return this.award(t, x, y, 0, 'reload', 'RELOADING');
    let best = null;
    for (const th of this.thieves) {
      if (th.state !== 'out') continue;
      for (const b of thiefBoxes(th, t)) {
        if (inBox(b, x, y) && (!best || (b.part === 'head' && best.part !== 'head'))) best = { th, part: b.part };
      }
    }
    if (best) {
      const th = best.th;
      th.state = 'dead'; th.deadAt = t;
      const rtMs = Math.max(0, t - th.visibleAt) * 1000;
      th.rt = rtMs;
      const speed = Math.round(RULES.speedMax * clamp(1 - (rtMs - RULES.fastMs) / (RULES.slowMs - RULES.fastMs), 0, 1));
      const head = best.part === 'head';
      const pre = th.preAim === true;
      const pts = (head ? RULES.head : RULES.body) + speed + (pre ? RULES.preAim : 0);
      const s = this.stats;
      s.hits++; s.rtSum += rtMs; if (head) s.heads++; if (pre) s.preAims++;
      const hp = headNow(th, t);
      return this.award(t, x, y, pts, head ? 'head' : 'body', '+' + pts, { rtMs: Math.round(rtMs), pre, head, th, tx: hp.x, ty: hp.y });
    }
    for (const d of this.decoys) {
      if (!d.used && t >= d.at + d.slide * 0.4 && t <= d.at + d.dur + d.slide + RULES.baitGrace) {
        d.used = true; this.stats.baited++;
        this.lockUntil = t + RULES.reload;
        return this.award(t, x, y, RULES.baited, 'baited', 'BAITED ' + RULES.baited, { d });
      }
    }
    for (const th of this.thieves) {
      if (th.state === 'escaped' && t < th.goneAt && thiefBoxes(th, t).some(b => inBox(b, x, y))) {
        this.stats.late++;
        return this.award(t, x, y, 0, 'late', 'TOO LATE');
      }
    }
    if (this.thieves.some(th => th.state === 'out')) {
      this.stats.miss++;
      return this.award(t, x, y, RULES.miss, 'miss', 'MISS ' + RULES.miss);
    }
    this.stats.early++;
    return this.award(t, x, y, RULES.early, 'early', 'TOO EARLY ' + RULES.early);
  }

  summary() {
    const s = this.stats;
    return {
      score: this.score, hits: s.hits, targets: s.targets, heads: s.heads,
      avgMs: s.hits ? Math.round(s.rtSum / s.hits) : 0,
      preAims: s.preAims, baited: s.baited, early: s.early, miss: s.miss, late: s.late, hurt: s.hurt,
      shots: s.shots, reason: this.overReason, endT: +this.t.toFixed(2),
    };
  }
}

// ---------- bots (balance tests and the title-screen demo) ----------

function gauss(rnd) {
  let u = 0, v = 0;
  while (!u) u = rnd();
  while (!v) v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function headAtEdge(c, pose = 'stand') {
  return { x: c.edge + c.dir * 4, y: c.ground + POSE[pose].headY };
}

// A simple human model: moves to the pinged corner (or not), reacts after a reaction time,
// pays extra time for long flicks, sometimes falls for decoys, and may spam-click.
/**
 * @param {{rt?: number, rtSd?: number, err?: number, baitP?: number, preP?: number,
 *          home?: {x: number, y: number} | null, spam?: number}} [opts]
 */
function makeHuman({ rt = 0.27, rtSd = 0.05, err = 1.2, baitP = 0.2, preP = 0.85, home = null, spam = 0 } = {}) {
  return (core, t, st) => {
    const m = st.mem;
    const ev = core.currentEvent(t);
    let click = false;
    if (ev && m.ev !== ev.i) {
      m.ev = ev.i;
      m.pre = !home && st.rnd() < preP;
      m.from = { x: st.x, y: st.y };
      m.mv = t + 0.18;
      const p = headAtEdge(CORNERS[ev.corner]);
      m.to = { x: p.x + gauss(st.rnd) * err, y: p.y + gauss(st.rnd) * err };
    }
    if (home) { st.x = home.x; st.y = home.y; }
    if (ev && m.pre) {
      const k = clamp((t - m.mv) / 0.3, 0, 1);
      st.x = lerp(m.from.x, m.to.x, easeOut(k));
      st.y = lerp(m.from.y, m.to.y, easeOut(k));
    }
    for (const d of core.decoys) {
      const key = 'd' + d.at;
      if (!m[key] && ev && d.ev === ev.i && t >= d.at + 0.03) {
        m[key] = 1;
        if (st.rnd() < baitP) m.baitAt = t + Math.max(0.12, rt * 0.85 + gauss(st.rnd) * rtSd);
      }
    }
    if (m.baitAt && t >= m.baitAt) { m.baitAt = 0; click = true; }
    for (const th of core.thieves) {
      const key = 't' + th.id;
      if (th.state === 'out' && !m[key]) {
        const hp = headNow(th, t);
        const dist = Math.hypot(hp.x - st.x, hp.y - st.y);
        m[key] = { at: t + Math.max(0.12, rt + gauss(st.rnd) * rtSd) + dist / 900, th };
      }
    }
    for (const k in m) {
      const r = m[k];
      if (r && r.th && !r.done && t >= r.at) {
        if (t < core.lockUntil) { r.at = core.lockUntil + 0.03; continue; }
        r.done = true;
        if (r.th.state === 'out') {
          const hp = headNow(r.th, t);
          st.x = hp.x + gauss(st.rnd) * err; st.y = hp.y + gauss(st.rnd) * err;
          click = true;
          if (m.pre) { m.from = { x: st.x, y: st.y }; m.mv = -1e9; m.to = { x: st.x, y: st.y }; }
        }
      }
    }
    if (spam && (!m.lastSpam || t - m.lastSpam >= spam)) { m.lastSpam = t; click = true; }
    return { click };
  };
}

// looked up by name (tools/sim.mjs, __hta.soak), so the IDE cannot see the uses
// noinspection JSUnusedGlobalSymbols
export const POLICIES = {
  pro: () => makeHuman({ rt: 0.20, rtSd: 0.03, err: 0.8, baitP: 0.08, preP: 0.97 }),
  good: () => makeHuman({ rt: 0.26, rtSd: 0.05, err: 1.3, baitP: 0.25, preP: 0.85 }),
  casual: () => makeHuman({ rt: 0.34, rtSd: 0.08, err: 2.2, baitP: 0.45, preP: 0.45 }),
  camper: () => makeHuman({ rt: 0.26, rtSd: 0.05, err: 1.3, baitP: 0.25, preP: 0, home: { x: 240, y: 150 } }),
  trigger: () => makeHuman({ rt: 0.26, rtSd: 0.05, err: 1.3, baitP: 1, preP: 0.85 }),
  spam10: () => makeHuman({ rt: 0.26, rtSd: 0.05, err: 1.3, baitP: 0.25, preP: 0.95, spam: 0.1 }),
  spam4: () => makeHuman({ rt: 0.26, rtSd: 0.05, err: 1.3, baitP: 0.25, preP: 0.95, spam: 0.25 }),
  idle: () => () => ({ click: false }),
};

export function simulate(course, policy, { dt = 0.004, seed = 1 } = {}) {
  const core = new GameCore(course);
  const st = { x: W / 2, y: H / 2, rnd: mulberry32(seed), mem: {} };
  for (let t = 0; t <= course.duration + 0.5 && !core.over; t += dt) {
    core.update(t, st.x, st.y);
    const act = policy(core, t, st);
    if (act && act.click) core.click(t, st.x, st.y);
  }
  return core.summary();
}
