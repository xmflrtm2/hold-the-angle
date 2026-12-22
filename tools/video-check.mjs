// Checks a finished MP4 the way a viewer gets it: decodes it in a headless Edge (no ffmpeg on this PC),
// saves frames at the given seconds and prints the sound track's level second by second.
//   node tools/video-check.mjs <url of the mp4> <outDir> [seconds,...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, Tab } from './cdp.mjs';

const [url, out = 'build/video/check', times = '1,5,12,20,30,40,50,60,70,80,90,99'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { base, close } = await launch();
try {
  const tab = await Tab.open(base, new URL('/index.html', url).href);
  const info = await tab.eval(`(async () => {
    const buf = await (await fetch(${JSON.stringify(url)})).arrayBuffer();
    const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(new Blob([buf], { type: 'video/mp4' }));
    await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error('video error ' + (v.error && v.error.code))); });
    window.__v = v;
    const ac = new OfflineAudioContext(2, 44100, 44100);
    const a = await ac.decodeAudioData(buf.slice(0));
    const L = a.getChannelData(0), R = a.numberOfChannels > 1 ? a.getChannelData(1) : L, sr = a.sampleRate, secs = [];
    let peak = 0;
    for (let s = 0; s * sr < L.length; s++) {
      let e = 0, n = 0;
      for (let i = s * sr; i < Math.min(L.length, (s + 1) * sr); i++) { e += L[i] * L[i] + R[i] * R[i]; n += 2; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
      secs.push(+(10 * Math.log10(e / n + 1e-12)).toFixed(1));
    }
    const env = [], hop = Math.round(sr / 100);
    for (let i = 0; i + hop <= L.length; i += hop) { let e = 0; for (let k = i; k < i + hop; k++) e += L[k] * L[k] + R[k] * R[k]; env.push(+Math.sqrt(e / hop / 2).toFixed(5)); }
    return { w: v.videoWidth, h: v.videoHeight, dur: v.duration, audioDur: a.duration, channels: a.numberOfChannels, sr, peak: +peak.toFixed(3), secs, env };
  })()`);
  console.log(JSON.stringify({ ...info, secs: undefined, env: undefined }));
  writeFileSync(join(out, 'envelope.json'), JSON.stringify(info.env)); // sound level every 10 ms, to line up with the mix
  console.log('sound dBFS by second:', info.secs.join(' '));
  for (const t of times.split(',').map(Number)) {
    const b64 = await tab.eval(`(async () => {
      const v = __v; v.currentTime = ${t};
      await new Promise(r => v.onseeked = r);
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0);
      return c.toDataURL('image/jpeg', 0.9).slice(23);
    })()`);
    writeFileSync(join(out, `t${String(t).padStart(5, '0')}.jpg`), Buffer.from(b64, 'base64'));
  }
  console.log('frames saved to', out, tab.errors.length ? tab.errors : '');
} finally {
  await close();
}
