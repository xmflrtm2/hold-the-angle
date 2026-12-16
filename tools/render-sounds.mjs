// Renders every sound and two short mix scenes to WAV files, and prints level and spectrum numbers.
// Nobody on the team can listen from inside the tools, so this is how the sounds get checked:
// peaks, loudness spread, start/end clicks, brightness, the wind loop's seam, and how loud the
// music and wind sit under the effects.
//   node tools/render-sounds.mjs [outDir]     (default build/sounds)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SR, secs, zeros, rng, reverb, panTo, mixInto } from '../src/sound/dsp.js';
import { SFX, AMB, CHIMES, MIX, ROOM, renderSfx, renderAmb, renderInstr, renderWind, WIND_LOOP } from '../src/sound/bank.js';
import { stepEvents, sixteenth, instrumentsUsed } from '../src/sound/music.js';

const out = process.argv[2] || 'build/sounds';
mkdirSync(out, { recursive: true });
const dB = v => 20 * Math.log10(Math.max(v, 1e-9));
const f1 = v => v.toFixed(1);

function writeWav(path, chans) {
  const ch = chans.length, n = chans[0].length;
  const buf = Buffer.alloc(44 + n * ch * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * ch * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(ch, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * ch * 2, 28); buf.writeUInt16LE(ch * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * ch * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, chans[c][i]));
    buf.writeInt16LE(Math.round(v * 32767), o); o += 2;
  }
  writeFileSync(path, buf);
}

// radix-2 FFT magnitude of one window
function spectrum(x, start, N = 4096) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (x[start + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < N; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  const mag = new Float64Array(N / 2);
  for (let i = 0; i < N / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}

// A-weighting (how loud it feels) and a laptop-speaker curve (nothing much under 250 Hz)
const aW = f => { const f2 = f * f; const ra = 12194 ** 2 * f2 * f2 / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)); return (ra * 1.2589) ** 2; };
const smallW = f => f ** 4 / (f ** 4 + 250 ** 4) * (1 / (1 + (f / 12000) ** 4));
function weights(mag) {
  let all = 0, a = 0, sm = 0;
  mag.forEach((m, i) => { const f = Math.max(1, i * SR / 4096), p = m * m; all += p; a += p * aW(f); sm += p * smallW(f); });
  return { a: 10 * Math.log10(a / all), small: 10 * Math.log10(sm / all) };
}

// level numbers for one mono signal
function measure(x) {
  let pk = 0;
  for (const v of x) pk = Math.max(pk, Math.abs(v));
  const W = secs(0.1);
  let best = 0, bestAt = 0;
  for (let s = 0; s + W <= Math.max(x.length, W); s += W / 4) {
    let e = 0;
    for (let i = s; i < s + W; i++) e += (x[i] || 0) ** 2;
    if (e > best) { best = e; bestAt = s; }
  }
  const st = Math.sqrt(best / W);
  const mag = spectrum(x, Math.max(0, bestAt - 1024));
  let num = 0, den = 0, hi = 0, all = 0;
  mag.forEach((m, i) => { const f = i * SR / 4096, p = m * m; num += f * p; den += p; all += p; if (f > 8000) hi += p; });
  const w = weights(mag);
  return {
    dur: x.length / SR, peak: dB(pk), st: dB(st), stA: dB(st) + w.a, stSmall: dB(st) + w.small, centroid: num / den, hiShare: hi / all,
    start: Math.abs(x[0]) / pk, end: Math.abs(x[x.length - 1]) / pk,
  };
}

const withRoom = (x, send) => reverb(x, { ...ROOM, dry: 1, wet: ROOM.wet * send });

const rows = [];
const t0 = performance.now();
for (const [name, d] of Object.entries(SFX)) {
  const vs = [];
  for (let i = 0; i < d.n; i++) {
    const x = renderSfx(name, i);
    vs.push(measure(x));
    if (i === 0) writeWav(join(out, 'sfx-' + name + '.wav'), withRoom(x, d.send));
  }
  rows.push({ name, d, vs });
}
for (const [name, d] of Object.entries(AMB)) {
  const x = renderAmb(name, 0);
  rows.push({ name, d, vs: [measure(x)] });
  writeWav(join(out, 'amb-' + name + '.wav'), withRoom(x, d.send));
}
const tSfx = performance.now() - t0;

console.log('name          var  dur   peak   loud  in mix  felt(A)  laptop  centroid  >8k   start  end');
for (const { name, d, vs } of rows) {
  const v = vs[0], mixDb = v.st + dB(d.gain * MIX.sfx * MIX.master);
  const spread = vs.length > 1 ? Math.max(...vs.map(q => q.st)) - Math.min(...vs.map(q => q.st)) : 0;
  console.log(
    name.padEnd(13), String(vs.length).padStart(3), f1(v.dur).padStart(5), f1(v.peak).padStart(6),
    f1(v.st).padStart(6), f1(mixDb).padStart(7), f1(v.stA - v.st + mixDb).padStart(8), f1(v.stSmall - v.st + mixDb).padStart(7), String(Math.round(v.centroid)).padStart(8) + 'Hz',
    (v.hiShare * 100).toFixed(0).padStart(4) + '%', v.start.toFixed(3).padStart(6), v.end.toFixed(3).padStart(6),
    spread > 1.5 ? ' variants differ ' + f1(spread) + ' dB' : '');
}

// instruments
const t1 = performance.now();
const inst = {};
for (const key of instrumentsUsed()) {
  const n = key.startsWith('harp') || key.startsWith('bass') ? 1 : 4;
  inst[key] = Array.from({ length: n }, (_, i) => renderInstr(key, i));
}
const tInst = performance.now() - t1;

// wind loop seam: the jump across the loop point compared with ordinary sample-to-sample jumps
const t2 = performance.now();
const wind = renderWind();
const tWind = performance.now() - t2;
for (const [c, ch] of wind.entries()) {
  let avg = 0;
  for (let i = 1; i < ch.length; i++) avg += Math.abs(ch[i] - ch[i - 1]);
  avg /= ch.length - 1;
  const seam = Math.abs(ch[0] - ch[ch.length - 1]);
  console.log(`wind ch${c}: seam jump ${seam.toFixed(4)}, typical jump ${avg.toFixed(4)} (${(seam / avg).toFixed(1)}x)`);
}
writeWav(join(out, 'amb-wind-loop-x2.wav'), wind.map(c => { const o = new Float32Array(c.length * 2); o.set(c); o.set(c, c.length); return o; }));

// ---------- scenes ----------
function scene(dur) {
  return { dry: [zeros(dur), zeros(dur)], send: zeros(dur), parts: {} };
}
function put(sc, part, x, at, gain, pan = 0, send = 0) {
  const st = panTo(x, pan);
  mixInto(sc.dry, st, at, gain);
  if (send) mixInto(sc.send, x, at, gain * send);
  if (!sc.parts[part]) sc.parts[part] = [zeros(sc.send.length / SR), zeros(sc.send.length / SR)];
  mixInto(sc.parts[part], st, at, gain);
}
function playSong(sc, name, bars, p, at = 0) {
  const r = rng(5), step = sixteenth(name);
  const g = MIX.music[name] * MIX.master;
  for (let k = 0; k < bars * 16; k++) for (const e of stepEvents(name, k, p, r)) {
    const list = inst[e.inst];
    put(sc, 'music', list[Math.floor(r() * list.length)], at + k * step + Math.max(0, e.off), e.vel * 0.5 * g, 0, 0.25);
  }
}
function putWind(sc, level) {
  const g = level * MIX.amb * MIX.master;
  for (let at = 0; at < sc.send.length / SR; at += WIND_LOOP) {
    mixInto(sc.dry, wind, at, g);
    if (!sc.parts.wind) sc.parts.wind = [zeros(sc.send.length / SR), zeros(sc.send.length / SR)];
    mixInto(sc.parts.wind, wind, at, g);
  }
}
function fx(sc, name, at, pan = 0, v = 0) {
  const d = SFX[name] || AMB[name];
  put(sc, name.startsWith('chime') || name === 'flap' ? 'amb' : 'sfx', SFX[name] ? renderSfx(name, v) : renderAmb(name, v), at, d.gain * (SFX[name] ? MIX.sfx : MIX.amb) * MIX.master, pan, d.send);
}
function finishScene(sc, file) {
  const wet = reverb(sc.send, { ...ROOM, dry: 0, tail: 0.01 });
  for (let c = 0; c < 2; c++) for (let i = 0; i < sc.dry[c].length; i++) sc.dry[c][i] += wet[c][i];
  let pk = 0;
  for (const c of sc.dry) for (const v of c) pk = Math.max(pk, Math.abs(v));
  writeWav(join(out, file), sc.dry);
  const lv = {};
  for (const [k, [L, R]] of Object.entries(sc.parts)) {
    const m = new Float32Array(L.length);
    let e = 0;
    for (let i = 0; i < L.length; i++) { m[i] = (L[i] + R[i]) / 2; e += m[i] * m[i]; }
    let all = 0, a = 0;
    for (let s0 = 0; s0 + 4096 <= m.length; s0 += 4096) {
      spectrum(m, s0).forEach((v, i) => { const f = Math.max(1, i * SR / 4096), p = v * v; all += p; a += p * aW(f); });
    }
    lv[k] = f1(dB(Math.sqrt(e / L.length))) + ' / A ' + f1(dB(Math.sqrt(e / L.length)) + 10 * Math.log10(a / all));
  }
  console.log(file.padEnd(22), 'peak', f1(dB(pk)), 'dBFS  average by part (plain / A-weighted dB):', JSON.stringify(lv));
}

// the attract screen: title music, wind, chimes, the pennant
const title = scene(24);
playSong(title, 'title', 8, 0);
putWind(title, MIX.wind.title);
[[2.1, 'chime90', 0.5], [2.5, 'chime95', 0.4], [7.4, 'chime86', -0.3], [12.2, 'chime93', 0.2], [12.5, 'chime98', 0.3], [18.3, 'chime88', -0.5]].forEach(([t, n, p]) => fx(title, n, t, p));
fx(title, 'flap', 9.0, -0.6);
fx(title, 'flap', 19.5, 0.5, 1);
finishScene(title, 'scene-title.wav');

// late in a run: full music, and a burst of play on top
const run = scene(12);
playSong(run, 'run', 5, 0.9);
putWind(run, MIX.wind.run);
const pan = x => Math.max(-0.8, Math.min(0.8, (x / 480 - 0.5) * 1.8));
let t = 0.6;
for (const [corner, hitKind] of [[93, 'head'], [392, 'body'], [246, 'decoy'], [301, 'head'], [93, 'early'], [392, 'hurt'], [246, 'body']]) {
  fx(run, 'step', t, pan(corner));
  if (hitKind === 'hurt') { fx(run, 'hurt', t + 0.9, pan(corner)); t += 1.6; continue; }
  if (hitKind === 'early') { fx(run, 'shot', t - 0.3); fx(run, 'early', t - 0.3); t += 1.2; continue; }
  fx(run, 'shot', t + 0.45);
  if (hitKind === 'decoy') { fx(run, 'baited', t + 0.45); fx(run, 'reload', t + 0.45); t += 1.5; continue; }
  fx(run, hitKind, t + 0.45); fx(run, 'poof', t + 0.45, pan(corner));
  t += 1.4;
}
finishScene(run, 'scene-run-late.wav');

const tAll = performance.now() - t0;
console.log(`render times: effects ${tSfx.toFixed(0)} ms, instruments ${tInst.toFixed(0)} ms, wind ${tWind.toFixed(0)} ms, all with scenes ${tAll.toFixed(0)} ms`);
console.log('wrote', out);
