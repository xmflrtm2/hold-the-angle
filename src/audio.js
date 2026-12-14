// Hold the Angle: all sounds are made here with WebAudio, no sound files.
let ac = null, master = null, noiseBuf = null;
let muted = false;

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ac = new AC();
  master = ac.createGain();
  master.gain.value = 0.55;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.55; }
export function isMuted() { return muted; }

function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

function tone(type, f0, f1, dur, vol = 0.3, { at = 0, attack = 0.004, pan = 0 } = {}) {
  if (!ac || muted) return;
  const t = ac.currentTime + at;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, attack, vol, dur);
  let out = g;
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
  o.connect(g); out.connect(master);
  o.start(t); o.stop(t + attack + dur + 0.05);
}

function noise(dur, vol, { at = 0, type = 'bandpass', f = 1200, q = 1, f1 = null, pan = 0, attack = 0.002 } = {}) {
  if (!ac || muted) return;
  const t = ac.currentTime + at;
  const s = ac.createBufferSource(); s.buffer = noiseBuf;
  const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain(); env(g, t, attack, vol, dur);
  s.connect(fl); fl.connect(g);
  let out = g;
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
  out.connect(master);
  s.start(t, Math.random() * 0.5); s.stop(t + attack + dur + 0.05);
}

// x in game pixels (0..480) becomes left/right pan, so you can hear which side a step came from
const panOf = x => Math.max(-0.8, Math.min(0.8, (x / 480 - 0.5) * 1.8));

export const sfx = {
  step(x) { const pan = panOf(x); noise(0.05, 0.22, { f: 500, q: 2, pan }); noise(0.05, 0.18, { at: 0.13, f: 420, q: 2, pan }); },
  shot() { noise(0.09, 0.5, { type: 'lowpass', f: 3200, f1: 500 }); tone('square', 180, 60, 0.07, 0.18); },
  head() { tone('square', 1320, 1320, 0.05, 0.16); tone('sine', 1980, 1980, 0.16, 0.22, { at: 0.03 }); },
  body() { tone('triangle', 520, 300, 0.1, 0.3); },
  poof(x) { noise(0.22, 0.25, { f: 900, f1: 300, q: 0.8, pan: panOf(x) }); },
  baited() { tone('sawtooth', 220, 110, 0.28, 0.2); tone('sawtooth', 233, 116, 0.28, 0.14); },
  reload() { noise(0.04, 0.2, { f: 2500, q: 4, at: 0.2 }); noise(0.04, 0.2, { f: 1800, q: 4, at: 0.42 }); },
  dry() { noise(0.03, 0.18, { f: 3000, q: 5 }); },
  early() { tone('triangle', 330, 260, 0.08, 0.18); },
  miss() { noise(0.06, 0.15, { f: 4000, q: 3 }); },
  hurt(x) { noise(0.12, 0.45, { type: 'lowpass', f: 2000, f1: 300, pan: panOf(x) }); tone('square', 140, 70, 0.2, 0.22, { at: 0.02 }); },
  late() { tone('triangle', 300, 280, 0.06, 0.12); },
  beep(hi) { tone('square', hi ? 1046 : 523, hi ? 1046 : 523, hi ? 0.22 : 0.1, 0.16); },
  click() { tone('square', 880, 880, 0.03, 0.1); },
  tick() { tone('square', 1500, 1500, 0.015, 0.06); },
  fanfare(good) {
    const notes = good ? [523, 659, 784, 1046] : [392, 494, 587];
    notes.forEach((f, i) => tone('square', f, f, 0.14, 0.13, { at: i * 0.11 }));
    tone('triangle', notes[notes.length - 1] / 2, notes[notes.length - 1] / 2, 0.5, 0.2, { at: notes.length * 0.11 });
  },
  record() { [784, 988, 1175, 1568, 1175, 1568].forEach((f, i) => tone('square', f, f, 0.1, 0.12, { at: i * 0.08 })); },
};
