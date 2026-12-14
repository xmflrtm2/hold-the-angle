// Hold the Angle: local leaderboard and the day's #1 ghost.
// Everything stays on this machine (localStorage), so the booth needs no Wi-Fi.
// The second screen (?board) listens on a BroadcastChannel in the same browser.
import { todayKey } from './core.js';

const KEY = 'hta.v1';
const MAX_DAY = 50;

// The title screen and the second screen read the board every frame, so parsing is cached.
// Another window (the second screen) learns about a save through the 'storage' event.
let cache = null;
function load() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { cache = {}; }
  return cache;
}
function save(db) {
  cache = db;
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('save failed', e); }
}
if (typeof addEventListener === 'function') {
  addEventListener('storage', e => { if (e.key === KEY || e.key === null) cache = null; });
}
export function reload() { cache = null; }

export function getDay(day = todayKey()) {
  const db = load();
  return (db.days && db.days[day]) || { runs: [], ghost: null, plays: 0 };
}

export function allTime() {
  const db = load();
  return db.best || [];
}

// rank (1-based) this score would get today, before it is saved
export function rankFor(score, day = todayKey()) {
  const runs = getDay(day).runs;
  return runs.filter(r => r.score > score).length + 1;
}

export function addRun(run, ghost, day = todayKey()) {
  const db = load();
  db.days = db.days || {};
  const d = db.days[day] || { runs: [], ghost: null, plays: 0 };
  d.plays = (d.plays || 0) + 1;
  d.runs.push(run);
  d.runs.sort((a, b) => b.score - a.score || a.avgMs - b.avgMs);
  if (d.runs.length > MAX_DAY) d.runs.length = MAX_DAY;
  const rank = d.runs.indexOf(run) + 1;
  if (rank === 1 && ghost) d.ghost = { name: run.name, score: run.score, ...ghost };
  db.days[day] = d;
  // keep only the last 14 days
  const keys = Object.keys(db.days).sort();
  while (keys.length > 14) delete db.days[keys.shift()];
  db.best = (db.best || []).concat([{ ...run, day }]).sort((a, b) => b.score - a.score).slice(0, 10);
  save(db);
  return { rank: rank || null, plays: d.plays };
}

export function countPlay(day = todayKey()) {
  // a run that ended without a name still counts as a play
  const db = load();
  db.days = db.days || {};
  const d = db.days[day] || { runs: [], ghost: null, plays: 0 };
  d.plays = (d.plays || 0) + 1;
  db.days[day] = d;
  save(db);
}

export function resetToday(day = todayKey()) {
  const db = load();
  if (db.days) delete db.days[day];
  save(db);
}

// ---------- live link to the second screen ----------
let bc = null;
try { bc = new BroadcastChannel('hold-the-angle'); } catch { bc = null; }

export function send(msg) { if (bc) bc.postMessage(msg); }
export function listen(fn) { if (bc) bc.onmessage = e => fn(e.data); }
