// Sound building blocks: plain JavaScript that writes samples into Float32Arrays.
// No WebAudio here, so the same code renders in the browser (into AudioBuffers) and in Node
// (tools/render-sounds.mjs writes WAV files to check levels and spectra).

export const SR = 44100;

export const secs = s => Math.max(1, Math.ceil(s * SR));
export const zeros = s => new Float32Array(secs(s));

// seeded random numbers, so every load makes exactly the same sounds
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function white(n, r) {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
  return x;
}

// RBJ biquad. f may be a number or a function of time in seconds (updated every 16 samples).
export function biquad(x, type, f, q = 0.707, gainDb = 0) {
  const y = new Float32Array(x.length);
  const fAt = typeof f === 'function' ? f : () => f;
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const set = fr => {
    const w = 2 * Math.PI * Math.min(Math.max(fr, 20), SR * 0.45) / SR;
    const cs = Math.cos(w), al = Math.sin(w) / (2 * q);
    let n0, n1, n2, d0, d1, d2;
    if (type === 'lowpass') { n0 = (1 - cs) / 2; n1 = 1 - cs; n2 = n0; d0 = 1 + al; d1 = -2 * cs; d2 = 1 - al; }
    else if (type === 'highpass') { n0 = (1 + cs) / 2; n1 = -(1 + cs); n2 = n0; d0 = 1 + al; d1 = -2 * cs; d2 = 1 - al; }
    else if (type === 'bandpass') { n0 = al; n1 = 0; n2 = -al; d0 = 1 + al; d1 = -2 * cs; d2 = 1 - al; }
    else { // peaking
      const A = Math.pow(10, gainDb / 40);
      n0 = 1 + al * A; n1 = -2 * cs; n2 = 1 - al * A; d0 = 1 + al / A; d1 = -2 * cs; d2 = 1 - al / A;
    }
    b0 = n0 / d0; b1 = n1 / d0; b2 = n2 / d0; a1 = d1 / d0; a2 = d2 / d0;
  };
  for (let i = 0; i < x.length; i++) {
    if ((i & 15) === 0) set(fAt(i / SR));
    const v = x[i];
    const o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = o;
    y[i] = o;
  }
  return y;
}

export const lp = (x, f, q) => biquad(x, 'lowpass', f, q);
export const hp = (x, f, q) => biquad(x, 'highpass', f, q);
export const bp = (x, f, q) => biquad(x, 'bandpass', f, q);
export const peak = (x, f, q, db) => biquad(x, 'peaking', f, q, db);

// multiply in place by an envelope: env(t) -> gain
export function shape(x, env) {
  for (let i = 0; i < x.length; i++) x[i] *= env(i / SR);
  return x;
}

// attack then exponential decay (tau seconds); a simple, natural hit envelope
export const hit = (attack, tau) => t => (t < attack ? t / attack : Math.exp(-(t - attack) / tau));

// sine with a frequency curve f(t); returns a new array
export function sine(dur, f, phase = 0) {
  const n = secs(dur), y = new Float32Array(n);
  const fAt = typeof f === 'function' ? f : () => f;
  let ph = phase;
  for (let i = 0; i < n; i++) {
    y[i] = Math.sin(ph);
    ph += 2 * Math.PI * fAt(i / SR) / SR;
  }
  return y;
}

// modal synthesis: a struck object is a sum of decaying partials
// modes: [{ f, a, t60, beat }]  beat = Hz between two slightly detuned copies (bells shimmer)
export function modal(dur, modes, r) {
  const n = secs(dur), y = new Float32Array(n);
  for (const m of modes) {
    if (m.f >= SR * 0.45) continue;
    const k = Math.log(1000) / m.t60;
    const copies = m.beat ? [m.f - m.beat / 2, m.f + m.beat / 2] : [m.f];
    for (const f of copies) {
      const w = 2 * Math.PI * f / SR, ph = r() * Math.PI * 2, a = m.a / copies.length;
      // phasor recurrence instead of Math.sin per sample
      let c = Math.cos(ph), s = Math.sin(ph);
      const cw = Math.cos(w), sw = Math.sin(w);
      const dk = Math.exp(-k / SR);
      let g = a;
      const end = Math.min(n, secs(m.t60 * 1.2));
      for (let i = 0; i < end; i++) {
        y[i] += s * g;
        const c2 = c * cw - s * sw; s = s * cw + c * sw; c = c2;
        g *= dk;
      }
    }
  }
  // 1.5 ms attack so the start never clicks
  const att = secs(0.0015);
  for (let i = 0; i < att && i < n; i++) y[i] *= i / att;
  return y;
}

// Karplus-Strong plucked string with a soft excitation and a pick-position comb
export function pluck(f, dur, { t60 = 1.6, bright = 0.5, pick = 0.18, r }) {
  const n = secs(dur), y = new Float32Array(n);
  const L = SR / f - 0.5; // the two-point average adds half a sample
  const g = Math.pow(0.001, 1 / (f * t60));
  const P = Math.max(2, Math.round(SR / f));
  let exc = white(P, r);
  exc = lp(exc, 400 + bright * 7000, 0.7);
  const pd = Math.max(1, Math.round(pick * P));
  const e2 = new Float32Array(P);
  for (let i = 0; i < P; i++) e2[i] = exc[i] - (i >= pd ? exc[i - pd] : 0);
  const at = d => { const i0 = Math.floor(d), fr = d - i0; return y[i0] * (1 - fr) + (i0 + 1 < n ? y[i0 + 1] : 0) * fr; };
  for (let i = 0; i < n; i++) {
    let v = i < P ? e2[i] * 0.6 : 0;
    const d = i - L;
    if (d >= 1) v += g * 0.5 * (at(d) + at(d - 1));
    y[i] = v;
  }
  return y;
}

// sparse random impulses: grit, gravel, debris
export function crackle(dur, rate, r, decay = 0.0015) {
  const n = secs(dur), y = new Float32Array(n);
  const k = Math.exp(-1 / (decay * SR));
  let g = 0, s = 0;
  for (let i = 0; i < n; i++) {
    if (r() < rate / SR) { g = 0.4 + r() * 0.6; s = r() < 0.5 ? -1 : 1; }
    y[i] = s * g * (r() * 2 - 1);
    g *= k;
  }
  return y;
}

// Freeverb (Schroeder/Moorer): 8 combs + 4 allpasses per side, mono in, stereo out
const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const APS = [556, 441, 341, 225];
export function reverb(x, { room = 0.75, damp = 0.35, wet = 0.25, dry = 1, tail = 1.2, spread = 23, pre = 0.012 } = {}) {
  const n = x.length + secs(tail), preN = secs(pre);
  const out = [new Float32Array(n), new Float32Array(n)];
  const fb = room * 0.28 + 0.7;
  for (let ch = 0; ch < 2; ch++) {
    const combs = COMBS.map(l => ({ b: new Float32Array(l + ch * spread), i: 0, st: 0 }));
    const aps = APS.map(l => ({ b: new Float32Array(l + ch * spread), i: 0 }));
    const o = out[ch];
    for (let i = 0; i < n; i++) {
      const j = i - preN;
      const inp = (j >= 0 && j < x.length ? x[j] : 0) * 0.015;
      let acc = 0;
      for (const c of combs) {
        const v = c.b[c.i];
        c.st = v * (1 - damp) + c.st * damp;
        c.b[c.i] = inp + c.st * fb;
        if (++c.i >= c.b.length) c.i = 0;
        acc += v;
      }
      for (const a of aps) {
        const v = a.b[a.i];
        a.b[a.i] = acc + v * 0.5;
        if (++a.i >= a.b.length) a.i = 0;
        acc = v - acc;
      }
      o[i] = acc * wet * 3 + (i < x.length ? x[i] * dry : 0);
    }
  }
  return out;
}

// mono -> stereo with equal-power pan (-1 left .. 1 right)
export function panTo(x, pan = 0) {
  const a = (pan + 1) * Math.PI / 4;
  const L = new Float32Array(x.length), R = new Float32Array(x.length);
  const gl = Math.cos(a), gr = Math.sin(a);
  for (let i = 0; i < x.length; i++) { L[i] = x[i] * gl; R[i] = x[i] * gr; }
  return [L, R];
}

// add src into dst (mono or stereo), starting at a time offset, with gain
export function mixInto(dst, src, at = 0, gain = 1) {
  const o = secs(at) - 1;
  const d = Array.isArray(dst) ? dst : [dst], s = Array.isArray(src) ? src : [src];
  for (let ch = 0; ch < d.length; ch++) {
    const from = s[Math.min(ch, s.length - 1)], to = d[ch];
    const n = Math.min(from.length, to.length - o);
    for (let i = 0; i < n; i++) to[i + o] += from[i] * gain;
  }
  return dst;
}

// scale so the loudest sample sits at `target`, fade the last ms, trim trailing silence
export function finish(st, target = 0.9) {
  const chs = Array.isArray(st) ? st : [st];
  let pk = 0, last = 0;
  for (const c of chs) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > pk) pk = v; }
  const k = pk > 0 ? target / pk : 1;
  const floor = target * 0.0005; // about -66 dB below the peak
  for (const c of chs) for (let i = 0; i < c.length; i++) { c[i] *= k; if (Math.abs(c[i]) > floor) last = Math.max(last, i); }
  const end = Math.min(chs[0].length, last + secs(0.02));
  const fade = secs(0.015), fadeIn = secs(0.0005);
  const out = chs.map(c => c.slice(0, end));
  for (const c of out) for (let i = 0; i < fade && i < c.length; i++) c[c.length - 1 - i] *= i / fade;
  for (const c of out) for (let i = 0; i < fadeIn && i < c.length; i++) c[i] *= i / fadeIn;
  return out.length === 1 ? [out[0], out[0].slice()] : out;
}

// loudness numbers used by the render tool and the tests
export function stats(st) {
  const [L, R] = st;
  let pk = 0, sum = 0, cross = 0, prev = 0;
  for (let i = 0; i < L.length; i++) {
    const m = (L[i] + R[i]) / 2;
    pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
    sum += m * m;
    if ((m >= 0) !== (prev >= 0)) cross++;
    prev = m;
  }
  const rms = Math.sqrt(sum / L.length);
  return {
    dur: L.length / SR,
    peakDb: 20 * Math.log10(pk || 1e-9),
    rmsDb: 20 * Math.log10(rms || 1e-9),
    zcr: cross / (L.length / SR) / 2, // rough brightness: zero crossings per second / 2
    startAbs: Math.max(Math.abs(L[0]), Math.abs(R[0])),
    endAbs: Math.max(Math.abs(L[L.length - 1]), Math.abs(R[R.length - 1])),
  };
}
