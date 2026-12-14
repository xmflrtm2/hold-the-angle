// Balance check: run every bot over many days' courses and print averages.
// node tools/sim.mjs [days]
import { makeCourse, simulate, POLICIES } from '../src/core.js';

const days = +(process.argv[2] || 30);
const names = Object.keys(POLICIES);
const rows = [];
for (const name of names) {
  const acc = { score: 0, hits: 0, heads: 0, avgMs: 0, preAims: 0, baited: 0, early: 0, hurt: 0, down: 0, endT: 0, min: 1e9, max: 0 };
  for (let d = 0; d < days; d++) {
    const course = makeCourse('test-day-' + d);
    const r = simulate(course, POLICIES[name](), { seed: 1000 + d });
    for (const k of ['score', 'hits', 'heads', 'avgMs', 'preAims', 'baited', 'early', 'hurt', 'endT']) acc[k] += r[k];
    if (r.reason === 'down') acc.down++;
    acc.min = Math.min(acc.min, r.score); acc.max = Math.max(acc.max, r.score);
  }
  const f = k => +(acc[k] / days).toFixed(1);
  rows.push({ bot: name, score: f('score'), min: acc.min, max: acc.max, hits: f('hits'), heads: f('heads'), ms: f('avgMs'), pre: f('preAims'), baited: f('baited'), early: f('early'), hurt: f('hurt'), downPct: Math.round(acc.down / days * 100), secs: f('endT') });
}
console.table(rows);
const c = makeCourse('test-day-0');
const types = {};
for (const e of c.events) types[e.type] = (types[e.type] || 0) + 1;
console.log('course length', c.duration.toFixed(1), 's, targets', c.events.reduce((n, e) => n + e.thieves.length, 0), 'types', types);
