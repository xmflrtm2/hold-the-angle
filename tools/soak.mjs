// Booth soak: whole runs back to back by bots in a headless Edge or Chrome, through the game's real update and
// render code, with the real local leaderboard and #1 ghost. Checks that nothing breaks or grows over a long day.
//
//   node tools/soak.mjs [runs per bot = 50]     (needs the booth server: npm run serve)
//
// Options: --url http://localhost:8147/
// The page's own soak hook (__hta.soak) plays a run as fast as it can; this script calls it in slices of 10 runs,
// then reports errors, scores, the average cost of a frame, the heap after a garbage collection, and the saved
// data size. Frame pacing is not measured here (a tight loop stalls the canvas queue); drive.mjs measures it.
import { launch, Tab, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args.splice(i, 2)[1] : def; };
const URL0 = opt('url', 'http://localhost:8147/');
const N = Math.max(1, +(args[0] || 50));
const BOTS = ['good', 'casual', 'trigger', 'spam4'];   // see POLICIES in src/core.js

const heap = async tab => {
  await tab.send('HeapProfiler.collectGarbage');
  return tab.eval('+(performance.memory.usedJSHeapSize / 1048576).toFixed(1)');
};

const { base, close } = await launch();
try {
  const tab = await Tab.open(base, URL0);
  for (let i = 0; i < 100 && !(await tab.eval('!!window.__hta')); i++) await sleep(100);
  await tab.eval(`(() => { localStorage.clear(); __hta.store.reload(); __hta.advance(0.1); })()`);
  const heap0 = await heap(tab);
  const t0 = Date.now();
  const rows = [];
  for (const bot of BOTS) {
    const row = { bot, runs: 0, min: Infinity, max: 0, avg: 0, msPerFrame: 0 };
    let sum = 0, frameMs = 0;
    for (let done = 0; done < N; done += 10) {
      const n = Math.min(10, N - done);
      const r = await tab.eval(`__hta.soak(${n}, '${bot}', 'all')`);
      if (r.error) throw new Error(`${bot}: ${JSON.stringify(r)}`);
      row.runs += n;
      for (const s of r.scores) { sum += s; row.min = Math.min(row.min, s); row.max = Math.max(row.max, s); }
      frameMs += r.msPerFrame * n;
    }
    row.avg = Math.round(sum / row.runs);
    row.msPerFrame = +(frameMs / row.runs).toFixed(3);
    row.heapMB = await heap(tab);
    rows.push(row);
    console.log(`${bot}: ${row.runs} runs, score ${row.min}-${row.max} (avg ${row.avg}), ${row.msPerFrame} ms/frame, heap ${row.heapMB} MB`);
  }
  const day = await tab.eval(`(() => { const d = __hta.store.getDay(); return { plays: d.plays, saved: d.runs.length, best: d.runs[0] && d.runs[0].score, ghost: !!d.ghost }; })()`);
  const report = {
    runs: rows.reduce((s, r) => s + r.runs, 0),
    minutes: +((Date.now() - t0) / 60000).toFixed(1),
    state: await tab.eval('__hta.state'),
    heapMB: { start: heap0, end: await heap(tab) },
    savedKB: await tab.eval('+(JSON.stringify(localStorage).length / 1024).toFixed(1)'),
    day,
    errors: tab.errors,
    bots: rows,
  };
  console.log(JSON.stringify(report, null, 2));
  if (report.errors.length || report.state !== 'title') process.exitCode = 1;
} finally {
  await close();
}
