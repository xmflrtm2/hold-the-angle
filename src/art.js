// Hold the Angle: everything you see is drawn here in code.
// One pixel size for the whole screen (480x270 shown at a whole-number scale), one fixed palette.
import { W, H, mulberry32 } from './core.js';

export const P = {
  ink: '#0f1e33', navy: '#1b3358', navyL: '#2c4c7c',
  sky0: '#3d8fe0', sky1: '#5aa5ea', sky2: '#7dbef2', sky3: '#a5d4f7', sky4: '#cbe8fb',
  far: '#8cc3ee', far2: '#9fcff2',
  white: '#ffffff', cloud1: '#e4f2fc', cloud2: '#c3e0f5', cloud3: '#9cc8ea',
  st0: '#f3ecdc', st1: '#ddd1b6', st2: '#bfb196', st3: '#9c8f76', stO: '#4a4438',
  rock1: '#a4977e', rock2: '#857a66', rock3: '#665d4e',
  roof0: '#5b8fc4', roof1: '#3a6a9e', roof2: '#244a73',
  win: '#2a2238',
  coral: '#ff6b4a', coralD: '#c94431', gold: '#ffd447', goldD: '#d9a520',
  cloak: '#3a2e5c', cloakL: '#5a4a8a', outline: '#1a1430', skin: '#f2c29b', lens: '#1f4f8a', boot: '#2a2238',
  red: '#ff4d5e', green: '#5be37d', pink: '#ff8fd0',
  fg0: '#efe0c2', fg1: '#d6c39c', fg2: '#b09a72',
};

const rgbCache = new Map();
function rgb(hex) {
  let v = rgbCache.get(hex);
  if (!v) { v = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; rgbCache.set(hex, v); }
  return v;
}

export function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

// Pixel buffer for building the static layers.
class Raster {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); }
  set(x, y, c) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4, v = rgb(c);
    this.d[i] = v[0]; this.d[i + 1] = v[1]; this.d[i + 2] = v[2]; this.d[i + 3] = 255;
  }
  has(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[(y * this.w + x) * 4 + 3] > 0; }
  rect(x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c); }
  canvas() { const c = mk(this.w, this.h); c.getContext('2d').putImageData(new ImageData(this.d, this.w, this.h), 0, 0); return c; }
}

// Scanline polygon fill without anti-aliasing. fn(x, y) returns a colour or null.
function fillPoly(R, pts, fn) {
  let y0 = Infinity, y1 = -Infinity;
  for (const [, y] of pts) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
    const sy = y + 0.5, xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs.push(ax + (sy - ay) / (by - ay) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k] - 0.5); x <= Math.floor(xs[k + 1] - 0.5); x++) { const c = fn(x, y); if (c) R.set(x, y, c); }
    }
  }
}

// ---------- 5x7 font ----------
const FONT = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00010 00100 01000 11111', 3: '11111 00010 00100 00010 00001 10001 01110',
  4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
  '.': '00000 00000 00000 00000 00000 01100 01100', ',': '00000 00000 00000 00000 01100 00100 01000',
  ':': '00000 01100 01100 00000 01100 01100 00000', '!': '00100 00100 00100 00100 00100 00000 00100',
  '?': '01110 10001 00001 00010 00100 00000 00100', '-': '00000 00000 00000 11111 00000 00000 00000',
  '+': '00000 00100 00100 11111 00100 00100 00000', '#': '01010 01010 11111 01010 11111 01010 01010',
  '/': '00001 00010 00010 00100 01000 01000 10000', '%': '11000 11001 00010 00100 01000 10011 00011',
  "'": '00100 00100 01000 00000 00000 00000 00000', '(': '00010 00100 01000 01000 01000 00100 00010',
  ')': '01000 00100 00010 00010 00010 00100 01000', '<': '00010 00100 01000 10000 01000 00100 00010',
  '>': '01000 00100 00010 00001 00010 00100 01000', '=': '00000 00000 11111 00000 11111 00000 00000',
  '^': '00000 00100 01110 11111 00000 00000 00000', '~': '00000 00000 11111 01110 00100 00000 00000',
  '_': '00000 00000 00000 00000 00000 00000 11111', '*': '00000 10101 01110 11111 01110 10101 00000',
};
const GLYPHS = {};
for (const [ch, s] of Object.entries(FONT)) GLYPHS[ch] = s.split(' ');
const glyphCache = new Map();
function glyph(ch, color) {
  const key = ch + color;
  let c = glyphCache.get(key);
  if (c) return c;
  const rows = GLYPHS[ch] || GLYPHS['?'];
  c = mk(5, 7);
  const g = c.getContext('2d');
  g.fillStyle = color;
  rows.forEach((r, y) => { for (let x = 0; x < 5; x++) if (r[x] === '1') g.fillRect(x, y, 1, 1); });
  glyphCache.set(key, c);
  return c;
}
export function textWidth(s, scale = 1) { s = String(s); return s.length ? (s.length * 6 - 1) * scale : 0; }

// Big text keeps the one-pixel outline, so the outline stays the same pixel size as the art.
export function text(ctx, s, x, y, o = {}) {
  s = String(s).toUpperCase();
  const sc = o.scale || 1, col = o.color || P.white;
  const w = textWidth(s, sc);
  if (o.align === 'center') x -= Math.floor(w / 2); else if (o.align === 'right') x -= w;
  x = Math.round(x); y = Math.round(y);
  const draw = (dx, dy, c) => {
    let cx = x + dx;
    for (const ch of s) { if (ch !== ' ') ctx.drawImage(glyph(ch, c), cx, y + dy, 5 * sc, 7 * sc); cx += 6 * sc; }
  };
  if (o.shadow) draw(0, o.outline ? 2 : 1, o.shadow);
  if (o.outline) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) draw(dx, dy, o.outline);
  draw(0, 0, col);
  return w;
}

// ---------- sprites ----------
function sprite(rows, map) {
  const h = rows.length, w = rows[0].length, c = mk(w, h), g = c.getContext('2d');
  rows.forEach((r, y) => {
    if (r.length !== w) console.warn('sprite row', y, 'is', r.length, 'wide, expected', w);
    for (let x = 0; x < w; x++) { const col = map[r[x]]; if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); } }
  });
  return c;
}
function flip(c) {
  const f = mk(c.width, c.height), g = f.getContext('2d');
  g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0);
  return f;
}

const TMAP = { o: P.outline, k: P.cloak, K: P.cloakL, g: P.gold, G: P.lens, w: P.white, s: P.skin, r: P.coral, R: P.coralD, b: P.boot };
const HEAD = [
  '...oooooo...',
  '..okkkkkkoo.',
  '.okKKkkkkkko',
  '.okKkkoooooo',
  '.okkkoGwgGwo',
  '.okkkoGGgGGo',
  '.okkkossssso',
  '..okkorrrrro',
];
const STAND = HEAD.concat([
  '..orrrRRrrro',
  '.okkkrRRrko.',
  'okKkkkrRkkko',
  'okKkkkkRkkoo',
  'okKkkkkkkbbb',
  'okkkkkkkobbo',
  '.oggggwggggo',
  '.okkkkkkkko.',
  '.okKkkkkkko.',
  '.okkko.okko.',
  '..okko.okko.',
  '..obbo.obbo.',
  '.obbbo.obbbo',
  '.ooooo.ooooo',
]);
const CROUCH = HEAD.concat([
  '..orrrRRrrro',
  'okkkkrRRkkko',
  'okKkkkkkkbbb',
  'okKkkkkkobbo',
  '.oggggwggggo',
  'okkkkkkkkkko',
  'obbbo..obbbo',
  'ooooo..ooooo',
]);
const DECOY = [
  '..oooooo..',
  '.okkkkkko.',
  'okKKkkkkko',
  'okKkkkkkko',
  'okkkwkwkko',
  'okkkkwkkko',
  'okkkwkwkko',
  '.okkkkkko.',
  '..oooooo..',
  '....ob....',
  '....ob....',
  '....ob....',
  '....ob....',
];
const CHEVRON = [
  'ooooooooooooo',
  'oGgggggggggGo',
  '.oGgggggggGo.',
  '..oGgggggGo..',
  '...oGgggGo...',
  '....oGggo....',
  '.....oGo.....',
  '......o......',
];
const HEART = ['.oo.oo.', 'orrorro', 'orrrrro', '.orrro.', '..oro..', '...o...'];
const HEART_EMPTY = ['.oo.oo.', 'ok.o.ko', 'o.....o', '.o...o.', '..o.o..', '...o...'];

export const SPR = {};
export function initSprites() {
  const right = { stand: sprite(STAND, TMAP), crouch: sprite(CROUCH, TMAP), decoy: sprite(DECOY, TMAP) };
  SPR.thief = { 1: right, [-1]: { stand: flip(right.stand), crouch: flip(right.crouch), decoy: flip(right.decoy) } };
  SPR.chevron = sprite(CHEVRON, { o: P.ink, g: P.gold, G: P.goldD });
  const W1 = {}; for (const k of Object.keys(TMAP)) W1[k] = P.white;
  const wr = { stand: sprite(STAND, W1), crouch: sprite(CROUCH, W1) };
  SPR.white = { 1: wr, [-1]: { stand: flip(wr.stand), crouch: flip(wr.crouch) } };
  SPR.heart = sprite(HEART, { o: P.ink, r: P.red });
  SPR.heartEmpty = sprite(HEART_EMPTY, { o: P.ink, k: P.navyL });
  SPR.puff = [8, 11, 14, 16].map((r, i) => puffSprite(r, i));
  SPR.clouds = [
    cloudSprite(70, 22, 3), cloudSprite(110, 28, 7), cloudSprite(54, 16, 11), cloudSprite(130, 30, 19),
    cloudSprite(84, 20, 23), cloudSprite(46, 14, 31),
  ];
  SPR.patterns = {};
}

function puffSprite(r, frame) {
  const s = r * 2 + 2, R = new Raster(s, s), c = s / 2;
  const rnd = mulberry32(99 + frame);
  const blobs = [];
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + rnd(); blobs.push([c + Math.cos(a) * r * 0.55, c + Math.sin(a) * r * 0.55, r * (0.42 + rnd() * 0.15)]); }
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    let inside = false, ring = false;
    for (const [bx, by, br] of blobs) {
      const d = Math.hypot(x + 0.5 - bx, y + 0.5 - by);
      if (d < br) inside = true;
      if (frame === 3 && d < br && d > br - 2) ring = true;
    }
    if (frame === 3 && inside && !ring) continue;
    if (inside) R.set(x, y, y > c + r * 0.25 ? P.cloud2 : P.white);
  }
  return R.canvas();
}

function cloudSprite(w, h, seed) {
  const rnd = mulberry32(seed), R = new Raster(w, h), blobs = [];
  const n = Math.max(3, Math.round(w / 16));
  for (let i = 0; i < n; i++) {
    const bx = (i + 0.5) / n * w, br = h * (0.45 + rnd() * 0.5) * (1 - Math.abs(i / (n - 1) - 0.5) * 0.7);
    blobs.push([bx, h - br * 0.55, br]);
  }
  const inside = (x, y) => y < h - 1 && blobs.some(([bx, by, br]) => Math.hypot(x + 0.5 - bx, y + 0.5 - by) < br);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    let c = P.white;
    if (y > h * 0.55) c = (y > h * 0.72 || bayer(x, y) < 0.5) ? P.cloud1 : P.white;
    if (!inside(x, y + 1)) c = P.cloud2;
    if (!inside(x, y - 1) && y < h * 0.5) c = P.white;
    R.set(x, y, c);
  }
  return R.canvas();
}

// ---------- static scene ----------
export const SCENE = {};

export function buildScene() {
  SCENE.sky = buildSky();
  SCENE.mid = buildFortress();
  SCENE.fg = buildForeground();
  return SCENE;
}

function buildSky() {
  const R = new Raster(W, H);
  const stops = [[0, P.sky0], [64, P.sky1], [120, P.sky2], [172, P.sky3], [222, P.sky4]];
  for (let y = 0; y < H; y++) {
    let i = 0;
    while (i + 1 < stops.length && y >= stops[i + 1][0] - 4) i++;
    for (let x = 0; x < W; x++) {
      let c = stops[i][1];
      if (i + 1 < stops.length) {
        const edge = stops[i + 1][0];
        if (y >= edge - 4) c = bayer(x, y) < (y - (edge - 4)) / 8 ? stops[i + 1][1] : stops[i][1];
      }
      if (i > 0) {
        const edge = stops[i][0];
        if (y < edge + 4) c = bayer(x, y) < (y - (edge - 4)) / 8 ? stops[i][1] : stops[i - 1][1];
      }
      R.set(x, y, c);
    }
  }
  // far islands, flat and pale so they sit behind everything
  const farIsle = (cx, top, w, col, seed) => {
    const rnd = mulberry32(seed), pts = [];
    pts.push([cx - w / 2, top + 4], [cx - w / 2 + 6, top], [cx + w / 2 - 6, top], [cx + w / 2, top + 4]);
    const n = 7;
    for (let i = n; i >= 0; i--) { const x = cx - w / 2 + i / n * w; pts.push([x, top + 8 + Math.sin(i / n * Math.PI) * w * 0.28 + rnd() * 4]); }
    fillPoly(R, pts, () => col);
  };
  farIsle(150, 150, 90, P.far2, 5);
  farIsle(372, 138, 70, P.far2, 8);
  farIsle(30, 160, 60, P.far, 13);
  farIsle(458, 166, 60, P.far, 17);
  return R.canvas();
}

function buildFortress() {
  const R = new Raster(W, H);
  const rnd = mulberry32(42);
  // floating island: paved top at y=204, rock below with a deep keel in the middle
  const pts = [[16, 206], [20, 204], [460, 204], [464, 206], [466, 212]];
  for (let x = 460; x >= 20; x -= 18) {
    const keel = 34 * Math.exp(-(((x - 240) / 120) ** 2));
    pts.push([x, 222 + keel + rnd() * 7]);
  }
  pts.push([14, 212]);
  fillPoly(R, pts, (x, y) => {
    if (y <= 205) return y === 204 ? P.st0 : P.st1;
    if (y === 206) return P.st2;
    const b = bayer(x, y);
    if (y < 214) return b < 0.5 ? P.rock1 : P.rock2;
    if (y < 228) return P.rock2;
    return b < 0.5 ? P.rock2 : P.rock3;
  });
  // cracks
  for (let i = 0; i < 26; i++) {
    let x = 30 + rnd() * 420, y = 210 + rnd() * 16;
    for (let k = 0; k < 6; k++) { if (R.has(x | 0, y | 0)) R.set(x, y, P.rock3); x += rnd() < 0.5 ? 1 : 0; y += 1; }
  }
  outline(R, P.stO, 14, 200, 454, 70);

  // raised platform in the middle (thieves at corners 1 and 2 stand on it)
  bricks(R, 196, 168, 148, 36, { light: 2, shade: 3 });
  for (let x = 196; x < 344; x++) { R.set(x, 168, P.st0); R.set(x, 169, P.st0); }
  rectOutline(R, 195, 167, 150, 37, P.stO, { bottom: false });

  tower(R, 44, 91, 204, 98, 66, { flag: true, banner: false, slits: [[60, 124], [76, 150]] });
  tower(R, 247, 299, 168, 96, 60, { flag: true, banner: true, slits: [[262, 110], [284, 110]] });
  tower(R, 393, 439, 204, 104, 78, { flag: false, banner: false, slits: [[408, 130], [424, 160]] });

  // small details on the ground so it does not look empty
  crate(R, 140, 196); crate(R, 150, 196); crate(R, 145, 188);
  barrel(R, 352, 194);
  lamp(R, 186, 204); lamp(R, 340, 168);
  return R.canvas();
}

function bricks(R, x0, y0, w, h, { light = 3, shade = 4 } = {}) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const row = Math.floor((y - y0) / 7), by = (y - y0) % 7;
    const bx = (x - x0 + (row % 2 ? 6 : 0)) % 12;
    let c = P.st1;
    if (by === 6 || bx === 0) c = P.st2;
    else if (x - x0 < light) c = P.st0;
    else if (x0 + w - x <= shade) c = P.st2;
    else if (by === 0) c = P.st0;
    R.set(x, y, c);
  }
}

function rectOutline(R, x, y, w, h, c, { bottom = true } = {}) {
  for (let i = x; i < x + w; i++) { R.set(i, y, c); if (bottom) R.set(i, y + h - 1, c); }
  for (let j = y; j < y + h; j++) { R.set(x, j, c); R.set(x + w - 1, j, c); }
}

// Dark outline on the outside edge of whatever is already drawn in this box.
function outline(R, c, x0, y0, w, h) {
  const marks = [];
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (R.has(x, y)) continue;
    if (R.has(x + 1, y) || R.has(x - 1, y) || R.has(x, y + 1) || R.has(x, y - 1)) marks.push([x, y]);
  }
  for (const [x, y] of marks) R.set(x, y, c);
}

function tower(R, x0, x1, gy, top, roofTop, o) {
  const w = x1 - x0 + 1;
  bricks(R, x0, top, w, gy - top);
  // trim band under the roof
  for (let x = x0; x <= x1; x++) { R.set(x, top, P.st3); R.set(x, top + 1, P.st2); }
  // vertical outlines: these are the corners players hold
  for (let y = top; y < gy; y++) { R.set(x0 - 1, y, P.stO); R.set(x1 + 1, y, P.stO); }
  // arrow slits
  for (const [sx, sy] of o.slits || []) {
    for (let y = sy; y < sy + 9; y++) { R.set(sx, y, P.win); R.set(sx + 1, y, P.win); }
    for (let y = sy - 1; y < sy + 10; y++) { R.set(sx - 1, y, P.st3); R.set(sx + 2, y, P.st3); }
    R.set(sx, sy - 1, P.st3); R.set(sx + 1, sy - 1, P.st3); R.set(sx, sy + 9, P.st3); R.set(sx + 1, sy + 9, P.st3);
  }
  if (o.banner) {
    const bx = (x0 + x1) / 2 - 6 | 0;
    for (let y = top + 6; y < top + 30; y++) for (let x = bx; x < bx + 12; x++) {
      const tip = y > top + 24 && Math.abs(x - (bx + 5.5)) < (y - (top + 24)) + 0.5;
      if (tip) continue;
      let c = P.coral;
      if (x === bx || x === bx + 11) c = P.coralD;
      if (y === top + 12 || y === top + 13) c = P.gold;
      R.set(x, y, c);
    }
    for (let x = bx - 1; x <= bx + 12; x++) R.set(x, top + 5, P.stO);
  }
  // cone roof with shingle rows, lit from the left
  const half = w / 2 + 5, cx = (x0 + x1) / 2;
  for (let y = roofTop; y <= top; y++) {
    const k = (y - roofTop) / (top - roofTop), hw = half * k;
    for (let x = Math.ceil(cx - hw); x <= Math.floor(cx + hw); x++) {
      const rel = (x - (cx - hw)) / Math.max(1, hw * 2);
      let c = P.roof1;
      if (rel < 0.3) c = P.roof0;
      if (rel > 0.8) c = P.roof2;
      if ((y - roofTop) % 4 === 3) c = rel < 0.3 ? P.roof1 : P.roof2;
      R.set(x, y, c);
    }
  }
  // roof outline
  for (let y = roofTop; y <= top; y++) {
    const k = (y - roofTop) / (top - roofTop), hw = half * k;
    R.set(Math.ceil(cx - hw) - 1, y, P.stO); R.set(Math.floor(cx + hw) + 1, y, P.stO);
  }
  for (let x = Math.ceil(cx - half) - 1; x <= Math.floor(cx + half) + 1; x++) R.set(x, top + 1, P.stO);
  R.set(Math.round(cx), roofTop - 1, P.stO);
  if (o.flag) {
    const px = Math.round(cx);
    for (let y = roofTop - 14; y < roofTop - 1; y++) R.set(px, y, P.stO);
    for (let y = 0; y < 6; y++) for (let x = 0; x < 9 - y; x++) R.set(px + 1 + x, roofTop - 14 + y, y === 0 || x === 8 - y ? P.coralD : P.coral);
  }
}

function crate(R, x, y) {
  for (let j = 0; j < 8; j++) for (let i = 0; i < 9; i++) {
    let c = P.goldD;
    if (i === 0 || j === 0 || i === 8 || j === 7) c = P.stO;
    else if (i === j || i === 8 - j) c = P.st3;
    else if (j === 1) c = P.gold;
    R.set(x + i, y + j, c);
  }
}
function barrel(R, x, y) {
  for (let j = 0; j < 10; j++) for (let i = 0; i < 8; i++) {
    let c = i < 3 ? P.rock1 : P.rock2;
    if (j === 2 || j === 7) c = P.stO;
    if (i === 0 || i === 7 || j === 0 || j === 9) c = P.stO;
    R.set(x + i, y + j, c);
  }
}
function lamp(R, x, gy) {
  for (let y = gy - 16; y < gy; y++) R.set(x, y, P.stO);
  R.rect(x - 2, gy - 20, 5, 4, P.stO);
  R.rect(x - 1, gy - 19, 3, 2, P.gold);
}

function buildForeground() {
  const R = new Raster(W, H);
  const top = 244;
  for (let y = top; y < H; y++) for (let x = 0; x < W; x++) {
    const row = Math.floor((y - top) / 8), by = (y - top) % 8, bx = (x + (row % 2 ? 10 : 0)) % 20;
    let c = P.fg1;
    if (by === 7 || bx === 0) c = P.fg2;
    else if (by === 0) c = P.fg0;
    R.set(x, y, c);
  }
  for (let x = 0; x < W; x++) { R.set(x, top, P.fg0); R.set(x, top - 1, P.stO); }
  // merlons
  for (let mx = -6; mx < W; mx += 44) {
    for (let y = 230; y < top; y++) for (let x = mx; x < mx + 26; x++) {
      if (x < 0 || x >= W) continue;
      let c = P.fg1;
      if (x - mx < 2 || y < 232) c = P.fg0;
      if (mx + 26 - x <= 3) c = P.fg2;
      if (y === 237) c = P.fg2;
      R.set(x, y, c);
    }
    for (let x = mx; x < mx + 26; x++) R.set(x, 229, P.stO);
    for (let y = 229; y < top; y++) { R.set(mx - 1, y, P.stO); R.set(mx + 26, y, P.stO); }
  }
  // our own pennant
  for (let y = 196; y < 230; y++) R.set(462, y, P.stO);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 13 - y; x++) R.set(449 + x + y, 197 + y, x === 0 || y === 0 ? P.navy : P.white);
  return R.canvas();
}

// ---------- drawing helpers used every frame ----------
export function pattern(ctx, color, level) {
  // the 4x4 Bayer matrix has 16 steps, so snap fades to them: one cached pattern per step
  level = Math.round(Math.max(0, Math.min(1, level)) * 16) / 16;
  const key = color + level;
  let p = SPR.patterns[key];
  if (!p) {
    const c = mk(4, 4), g = c.getContext('2d');
    g.fillStyle = color;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (bayer(x, y) < level) g.fillRect(x, y, 1, 1);
    p = SPR.patterns[key] = ctx.createPattern(c, 'repeat');
  }
  return p;
}

export function dither(ctx, x, y, w, h, color, level) {
  ctx.fillStyle = pattern(ctx, color, level);
  ctx.fillRect(x, y, w, h);
}

export function panel(ctx, x, y, w, h, { fill = P.navy, border = P.sky4 } = {}) {
  ctx.fillStyle = P.ink; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = border; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
}

export function crosshair(ctx, x, y, color = P.white, { outline = true, dotted = false } = {}) {
  x = Math.round(x); y = Math.round(y);
  const arms = [];
  for (let d = 3; d <= 6; d++) arms.push([d, 0], [-d, 0], [0, d], [0, -d]);
  if (outline) {
    ctx.fillStyle = P.ink;
    for (const [dx, dy] of arms) ctx.fillRect(x + dx - (dy ? 1 : 0), y + dy - (dx ? 1 : 0), dy ? 3 : 1, dx ? 3 : 1);
    ctx.fillRect(x - 1, y - 1, 3, 3);
  }
  ctx.fillStyle = color;
  for (const [dx, dy] of arms) { if (dotted && (Math.abs(dx) + Math.abs(dy)) % 2 === 0) continue; ctx.fillRect(x + dx, y + dy, 1, 1); }
  if (!dotted) ctx.fillRect(x, y, 1, 1);
}

export function drawThief(ctx, th, x, t, extra = {}) {
  const spr = (extra.white ? SPR.white : SPR.thief)[th.c.dir][th.pose];
  const gy = th.c.ground, top = gy - spr.height;
  ctx.save();
  ctx.beginPath();
  if (th.c.dir > 0) ctx.rect(th.c.edge, 0, W, H); else ctx.rect(0, 0, th.c.edge, H);
  ctx.clip();
  ctx.drawImage(spr, Math.round(x) - 6, top);
  if (extra.flash) {
    const fx = Math.round(x) + th.c.dir * 7, fy = gy - (th.pose === 'crouch' ? 6 : 10);
    ctx.fillStyle = P.white; ctx.fillRect(fx - 1, fy - 1, 3, 3);
    ctx.fillStyle = P.gold; ctx.fillRect(fx - 2, fy, 5, 1); ctx.fillRect(fx, fy - 2, 1, 5);
  }
  ctx.restore();
}

export function drawDecoy(ctx, d, x) {
  const spr = SPR.thief[d.c.dir].decoy, gy = d.c.ground;
  ctx.save();
  ctx.beginPath();
  if (d.c.dir > 0) ctx.rect(d.c.edge, 0, W, H); else ctx.rect(0, 0, d.c.edge, H);
  ctx.clip();
  ctx.drawImage(spr, Math.round(x) - 5, gy - 22);
  ctx.restore();
}

export function drawClouds(ctx, now, layer) {
  const list = layer === 'far'
    ? [[0, 30, 4, 0], [1, 52, 2.6, 160], [2, 88, 5, 330], [4, 40, 3.4, 260], [5, 110, 4.4, 420]]
    : [[3, 214, 7, 40], [1, 222, 9, 300], [2, 228, 11, 180]];
  for (const [i, y, speed, x0] of list) {
    const s = SPR.clouds[i], span = W + s.width;
    const x = ((x0 + now * speed) % span + span) % span - s.width;
    ctx.drawImage(s, Math.round(x), y);
  }
}
