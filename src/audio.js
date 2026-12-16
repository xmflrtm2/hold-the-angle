// Hold the Angle: sound playback. Every sound is built from code in sound/bank.js; there are no
// sound files. This file builds them at load, plays them with small random differences, runs the
// music (sound/music.js) and the wind, and keeps one shared reverb so everything sits in one place.
import { SFX, AMB, DRUMS, CHIMES, MIX, renderSfx, renderAmb, renderInstr, renderWindChannel, roomIR } from './sound/bank.js';
import { stepEvents, sixteenth, instrumentsUsed } from './sound/music.js';

let stem = ''; // '' = everything; the demo-video recorder sets 'fx' or 'music' to record them apart
let ac = null, master = null, sfxBus = null, musicLevel = null, musicFade = null, duck = null, ambBus = null, windGain = null, verb = null;
let windSrc = null, timer = 0, meter = null;
let muted = false, mood = 'title', progress = 0;
let song = null, songStep = 0, songNext = 0, nextFlap = 0, nextChime = 0;
const raw = new Map();   // 'shot#1' -> samples (Float32Array, or [L, R])
const bufs = new Map();  // 'shot#1' -> AudioBuffer
const lastPick = {};

const variants = name => (SFX[name] || AMB[name] || DRUMS[name] || { n: 1 }).n;

function build(key) {
  const [name, n] = key.split('#'), i = +n || 0;
  if (name === 'wind0') return renderWindChannel(0);
  if (name === 'wind1') return renderWindChannel(1);
  if (name === 'room') return roomIR();
  if (SFX[name]) return renderSfx(name, i);
  if (AMB[name]) return renderAmb(name, i);
  return renderInstr(name, i);
}
function rawOf(key) {
  if (!raw.has(key)) raw.set(key, build(key));
  return raw.get(key);
}
function bufferOf(key) {
  let b = bufs.get(key);
  if (b) return b;
  const x = rawOf(key), chans = Array.isArray(x) ? x : [x];
  b = ac.createBuffer(chans.length, chans[0].length, 44100);
  chans.forEach((c, i) => b.copyToChannel(c, i));
  bufs.set(key, b);
  return b;
}

// Build everything a little at a time between frames, so the title screen never stutters.
// A sound asked for before its turn is built on the spot (each takes a few milliseconds).
export function prepareSounds() {
  const keys = [];
  const add = name => { for (let i = 0; i < variants(name); i++) keys.push(name + '#' + i); };
  ['shot', 'step', 'head', 'body', 'poof', 'tok', 'go', 'click'].forEach(add);
  Object.keys(SFX).forEach(add);
  instrumentsUsed().forEach(add);
  Object.keys(AMB).forEach(add);
  keys.push('room#0');
  // the wind goes to a worker; if workers are not available it is built here like the rest
  const windHere = () => keys.push('wind0#0', 'wind1#0');
  try {
    const w = new Worker(new URL('./sound/worker.js', import.meta.url), { type: 'module' });
    let got = 0;
    w.onmessage = e => { raw.set('wind' + e.data.ch + '#0', e.data.x); if (++got === 2) w.terminate(); };
    w.onerror = () => { w.terminate(); if (!raw.has('wind0#0')) { windHere(); if (k >= keys.length - 2) work(); } };
    w.postMessage(0); w.postMessage(1);
  } catch { windHere(); }
  let k = 0;
  function work() {
    const end = performance.now() + 6;
    while (k < keys.length && performance.now() < end) rawOf(keys[k++]);
    if (k < keys.length) setTimeout(work, 0);
  }
  setTimeout(work, 50);
}

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
  if (!window.AudioContext) return;
  ac = new AudioContext({ sampleRate: 44100 });
  // glue, then a hard ceiling, so a pile of sounds at once never clips
  const glue = ac.createDynamicsCompressor();
  glue.threshold.value = -16; glue.ratio.value = 3; glue.knee.value = 6; glue.attack.value = 0.004; glue.release.value = 0.15;
  const limit = ac.createDynamicsCompressor();
  limit.threshold.value = -2; limit.ratio.value = 20; limit.knee.value = 0; limit.attack.value = 0.001; limit.release.value = 0.08;
  master = ac.createGain(); master.gain.value = muted ? 0 : MIX.master;
  master.connect(glue); glue.connect(limit); limit.connect(ac.destination);
  // what actually leaves the speakers, for the test hooks
  meter = ac.createAnalyser(); meter.fftSize = 2048; limit.connect(meter);
  sfxBus = ac.createGain(); sfxBus.gain.value = MIX.sfx; sfxBus.connect(master);
  ambBus = ac.createGain(); ambBus.gain.value = MIX.amb; ambBus.connect(master);
  duck = ac.createGain(); duck.connect(master);
  musicFade = ac.createGain(); musicFade.gain.value = 0; musicFade.connect(duck);
  musicLevel = ac.createGain(); musicLevel.connect(musicFade);
  windGain = ac.createGain(); windGain.gain.value = 0; windGain.connect(ambBus);
  verb = ac.createConvolver(); verb.normalize = false; verb.buffer = bufferOf('room#0'); verb.connect(master);
  timer = setInterval(tick, 25);
  applyMood(true);
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : MIX.master, ac.currentTime, 0.02);
}
export function isMuted() { return muted; }
// for tools/film.mjs: 'fx' = effects only, 'music' = music, wind and chimes only, '' = all
export function setStem(s) { stem = s; }

// one sound, now or at an AudioContext time
function voice(name, { when = 0, gain = 1, pan = 0, rate = 1, send = 0, bus = sfxBus, variant = null } = {}) {
  if (!ac || muted || ac.state !== 'running') return;
  if (stem && (stem === 'fx') !== (bus === sfxBus)) return;
  const n = variants(name);
  let i = variant ?? 0;
  if (variant == null && n > 1) {
    // a different take from last time
    const last = lastPick[name];
    i = last == null ? Math.floor(Math.random() * n) : Math.floor(Math.random() * (n - 1));
    if (last != null && i >= last) i++;
    lastPick[name] = i;
  }
  const src = ac.createBufferSource();
  src.buffer = bufferOf(name + '#' + i);
  src.playbackRate.value = rate;
  const g = ac.createGain(); g.gain.value = gain;
  src.connect(g);
  let out = g;
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
  out.connect(bus);
  if (send > 0) { const s = ac.createGain(); s.gain.value = send; out.connect(s); s.connect(verb); }
  src.start(Math.max(when, ac.currentTime));
}

const spread = amt => 1 + (Math.random() * 2 - 1) * amt;
const dbSpread = db => Math.pow(10, (Math.random() * 2 - 1) * db / 20);

function play(name, pan = 0) {
  const d = SFX[name];
  if (!d) return;
  voice(name, { gain: d.gain * (d.pitch ? dbSpread(1.5) : 1), pan, rate: d.pitch ? spread(d.pitch) : 1, send: d.send });
  if (d.duck && stem !== 'music') duckMusic();
}

// the thieves' footsteps are the cue that says which corner, so the music steps aside for them
function duckMusic() {
  if (!ac) return;
  const g = duck.gain, now = ac.currentTime;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(MIX.duck, now, 0.015);
  g.setTargetAtTime(1, now + 0.3, 0.12);
}

// ---------- music and the place ----------
function startSong(name) {
  const now = ac.currentTime;
  song = name; songStep = 0; songNext = now + 0.06;
  musicLevel.gain.value = MIX.music[name];
  musicFade.gain.cancelScheduledValues(now);
  musicFade.gain.setValueAtTime(musicFade.gain.value, now);
  musicFade.gain.linearRampToValueAtTime(1, now + 0.05);
}
function stopSong(fade) {
  song = null;
  const now = ac.currentTime;
  musicFade.gain.cancelScheduledValues(now);
  musicFade.gain.setTargetAtTime(0, now, fade / 3);
}

function applyMood(first = false) {
  const key = mood === 'play' ? 'run' : mood;
  windGain.gain.setTargetAtTime(MIX.wind[key] ?? 0.5, ac.currentTime, first ? 1.5 : 0.6);
  if (mood === 'title') { if (song !== 'title') startSong('title'); }
  else if (mood === 'play') startSong('run');
  else if (song) stopSong(mood === 'end' ? 1.2 : 0.4);
}

// called on every screen change: title, count, play, end, results
export function setMood(s) {
  if (s === mood) return;
  mood = s;
  if (s === 'play') progress = 0;
  if (ac) applyMood();
}
// how far through the run, 0..1: the drum, the shaker and a high harp line come in as it goes
export function setProgress(p) { progress = p; }

function startWind() {
  windSrc = ac.createBufferSource();
  const L = rawOf('wind0#0'), R = rawOf('wind1#0');
  const b = ac.createBuffer(2, L.length, 44100);
  b.copyToChannel(L, 0); b.copyToChannel(R, 1);
  windSrc.buffer = b; windSrc.loop = true;
  windSrc.connect(windGain);
  windSrc.start();
}

function tick() {
  if (!ac || ac.state !== 'running') return;
  const now = ac.currentTime;
  // the wind starts once it is built, never on the spot (it is the one slow sound to make)
  if (!windSrc && stem !== 'fx' && raw.has('wind0#0') && raw.has('wind1#0')) startWind();
  if (song) {
    const st = sixteenth(song);
    if (songNext < now - 0.1) songNext = now + 0.05; // after a stall (hidden tab) pick up, do not rush
    while (songNext < now + 0.12) {
      for (const e of stepEvents(song, songStep, progress)) {
        voice(e.inst, { when: songNext + Math.max(0, e.off), gain: e.vel * 0.5, bus: musicLevel, send: 0.25 });
      }
      songNext += st; songStep++;
    }
  }
  // the pennant now and then; quieter while you play
  if (now > nextFlap) {
    if (nextFlap) voice('flap', { gain: AMB.flap.gain * (mood === 'play' ? 0.5 : 1), pan: (Math.random() * 2 - 1) * 0.7, rate: spread(AMB.flap.pitch), send: AMB.flap.send, bus: ambBus });
    nextFlap = now + 7 + Math.random() * 9;
  }
  // chimes on the tower, only on the title screen
  if (mood === 'title' && now > nextChime) {
    if (nextChime) {
      const a = CHIMES[Math.floor(Math.random() * CHIMES.length)];
      voice('chime' + a, { gain: AMB['chime' + a].gain, pan: (Math.random() * 2 - 1) * 0.6, send: 0.45, bus: ambBus });
      if (Math.random() < 0.4) {
        const b = CHIMES[Math.floor(Math.random() * CHIMES.length)];
        voice('chime' + b, { when: now + 0.2 + Math.random() * 0.4, gain: AMB['chime' + b].gain * 0.7, pan: (Math.random() * 2 - 1) * 0.6, send: 0.45, bus: ambBus });
      }
    }
    nextChime = now + 3 + Math.random() * 5;
  }
}

// x in game pixels (0..480) becomes left/right, so you can hear which side a thief is coming from
const panOf = x => Math.max(-0.8, Math.min(0.8, (x / 480 - 0.5) * 1.8));

export const sfx = {
  step(x) { play('step', panOf(x)); },
  shot() { play('shot'); },
  head() { play('head'); },
  body() { play('body'); },
  poof(x) { play('poof', panOf(x)); },
  baited() { play('baited'); },
  reload() { play('reload'); },
  dry() { play('dry'); },
  early() { play('early'); },
  miss() { play('miss'); },
  hurt(x) { play('hurt', panOf(x)); },
  late() { play('late'); },
  beep(go) { play(go ? 'go' : 'tok'); },
  click() { play('click'); },
  tick() { play('tick'); },
  fanfare(good) { play(good ? 'fanfareGood' : 'fanfareOk'); },
  record() { play('peal'); },
};

// for tools/sounds.html: every sound by name
export const soundNames = () => [...Object.keys(SFX), ...Object.keys(AMB)];
export function playSound(name, pan = 0) {
  if (SFX[name]) play(name, pan);
  else if (AMB[name]) voice(name, { gain: AMB[name].gain, pan, send: AMB[name].send, bus: ambBus });
}
export const audioState = () => ({ running: ac ? ac.state : 'none', mood, song, progress, built: raw.size, wind: !!windSrc, muted });

// level of the last 46 ms of output, in dBFS (for the playtest tools)
export function audioMeter() {
  if (!meter) return null;
  const a = new Float32Array(meter.fftSize);
  meter.getFloatTimeDomainData(a);
  let pk = 0, e = 0;
  for (const v of a) { pk = Math.max(pk, Math.abs(v)); e += v * v; }
  const db = v => Math.round(20 * Math.log10(Math.max(v, 1e-6)) * 10) / 10;
  return { peak: db(pk), rms: db(Math.sqrt(e / a.length)) };
}
