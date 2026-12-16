// The music, as data. Both the browser scheduler (audio.js) and the render tool read this.
// D major, four chords that loop: D, Bm, G, A. One harp plays the chords as broken eighth notes.
//   title: 84 BPM, room to breathe (rests), harp and bass only
//   run:   104 BPM, a steady harp pulse; the frame drum, then the shaker, then a high harp line
//          come in as the run goes on (p = how far through the run, 0..1)

export const SONGS = {
  title: {
    bpm: 84,
    harp: [
      [62, 69, 74, 78, null, 76, 74, null],
      [59, 66, 69, 74, null, 73, 69, null],
      [55, 62, 66, 71, null, 69, 66, null],
      [57, 64, 69, 74, null, 71, 69, null],
    ],
    bass: [50, 47, 43, 45],
  },
  run: {
    bpm: 104,
    harp: [
      [62, 69, 74, 69, 78, 69, 76, 69],
      [59, 66, 74, 66, 76, 66, 73, 66],
      [55, 62, 71, 62, 74, 62, 69, 62],
      [57, 64, 73, 64, 76, 64, 74, 64],
    ],
    bass: [50, 47, 43, 45],
    top: [90, 88, 86, 88],
  },
};

export const sixteenth = name => 60 / SONGS[name].bpm / 4;

// what plays on 16th step k of a song. r() is a random source for the small human touches.
// returns [{ inst: 'harp62' | 'bass50' | 'drum' | 'slap' | 'shaker', vel, off }]
export function stepEvents(name, k, p = 0, r = Math.random) {
  const s = SONGS[name], out = [];
  const bar = Math.floor(k / 16) % 4, i = k % 16;
  const add = (inst, vel, spread) => out.push({ inst, vel: vel * (1 + (r() - 0.5) * 0.16), off: (r() - 0.5) * spread });
  if (i % 2 === 0) {
    const m = s.harp[bar][i / 2];
    if (m != null) add('harp' + m, i === 0 ? 1 : i % 4 === 0 ? 0.78 : 0.6, 0.012);
  }
  const root = s.bass[bar];
  if (name === 'title') {
    if (i === 0) add('bass' + root, 0.9, 0.006);
    if (bar === 3 && i === 12) add('bass' + (root + 7), 0.6, 0.006);
    return out;
  }
  if (i === 0 || i === 6) add('bass' + root, i === 0 ? 0.95 : 0.7, 0.006);
  if (i === 10 && p >= 0.5) add('bass' + (root + 7), 0.6, 0.006);
  if (i === 0 || i === 8 || (i === 14 && p >= 0.6)) add('drum', i === 0 ? 1 : 0.75, 0.004);
  if ((i === 4 || i === 12) && p >= 0.15) add('slap', 0.8, 0.004);
  if (p >= 0.4) add('shaker', i % 4 === 2 ? 0.8 : i % 2 === 0 ? 0.55 : 0.4, 0.004);
  if (i === 0 && p >= 0.7) add('harp' + s.top[bar], 0.55, 0.01);
  return out;
}

// every instrument key the songs can ask for, so they can all be made ahead of time
export function instrumentsUsed() {
  const keys = new Set(['drum', 'slap', 'shaker']);
  for (const s of Object.values(SONGS)) {
    for (const bar of s.harp) for (const m of bar) if (m != null) keys.add('harp' + m);
    for (const m of s.bass) { keys.add('bass' + m); keys.add('bass' + (m + 7)); }
    for (const m of s.top || []) keys.add('harp' + m);
  }
  return [...keys];
}
