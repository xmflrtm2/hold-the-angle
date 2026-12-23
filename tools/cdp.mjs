// Shared by tools/drive.mjs and tools/film.mjs: start the PC's own Edge or Chrome without a window and talk
// to its pages over the DevTools protocol. No packages: Node's own fetch and WebSocket.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = ms => new Promise(r => setTimeout(r, ms));
const PROFILE = 'hta-drive-'; // the start of every profile folder's name
const W = 480, H = 270;

const BROWSERS = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);


// ---------- cleaning up ----------
const WIN = process.platform === 'win32';
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const kill = pid => { try { if (WIN) execFileSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore' }); else process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } };
const remove = dir => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch { /* still in use: the next launch clears it away */ } };

// A script that is stopped from outside (a closed terminal, a time limit) cannot clean up: its browser keeps running and
// its profile stays. Clear those away. A running browser has a "lockfile" in its profile, and "owner" there holds two
// process ids: the script's and the browser's.
function clearOld() {
  if (!WIN) return;
  for (const name of readdirSync(tmpdir()).filter(n => n.startsWith(PROFILE))) {
    const dir = join(tmpdir(), name);
    try {
      if (readdirSync(dir).includes('lockfile')) {
        const [script, browser] = readFileSync(join(dir, 'owner'), 'utf8').split(' ').map(Number);
        if (alive(script)) continue;
        kill(browser);
      } else if (Date.now() - statSync(dir).mtimeMs < 60000) continue; // just being made
      remove(dir);
    } catch { /* gone meanwhile, or not to be read: leave it */ }
  }
}

// ---------- the browser ----------
export async function launch() {
  const exe = BROWSERS.find(p => existsSync(p));
  if (!exe) throw new Error('no Edge or Chrome found; set BROWSER=<path>');
  clearOld();
  const port = 9300 + Math.floor(Math.random() * 600);
  const profile = mkdtempSync(join(tmpdir(), PROFILE));
  const proc = spawn(exe, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--window-size=1920,1080',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-component-update', '--disable-background-networking', '--disable-features=OptimizationHints', // no downloads of its own
    'about:blank',
  ], { stdio: 'ignore' });
  const base = `http://127.0.0.1:${port}`;
  let ver = null;
  for (let i = 0; i < 100 && !ver; i++) {
    try { ver = await (await fetch(base + '/json/version')).json(); } catch { await sleep(100); }
  }
  // Edge hands over to another process, so the one started here is not the browser: ask the browser for its own id.
  let pid = proc.pid, open = true;
  if (ver) {
    const ws = new WebSocket(ver.webSocketDebuggerUrl);
    const answer = new Promise(res => { ws.onmessage = e => res(JSON.parse(e.data).result); ws.onerror = () => res(); });
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'SystemInfo.getProcessInfo' }));
    pid = (await answer)?.processInfo.find(p => p.type === 'browser')?.id ?? pid;
    ws.close();
  }
  writeFileSync(join(profile, 'owner'), `${process.pid} ${pid}`);
  const close = () => { if (open) { open = false; kill(pid); remove(profile); } };
  process.once('exit', close); // a script that stops half way closes its browser too
  if (!ver) { close(); throw new Error('the browser did not start'); }
  return { base, close };
}

export class Tab {
  static async open(base, url = 'about:blank') {
    const list = await (await fetch(base + '/json/list')).json();
    let t = list.find(x => x.type === 'page' && x.url === 'about:blank' && !Tab.used.has(x.id));
    if (!t) {
      // a second page gets its own window: a new tab in the same window would hide the first one,
      // and a hidden page stops drawing (requestAnimationFrame waits until it is shown)
      const v = await (await fetch(base + '/json/version')).json();
      const bw = new WebSocket(v.webSocketDebuggerUrl);
      await new Promise((res, rej) => { bw.onopen = res; bw.onerror = rej; });
      const id = await new Promise(res => { bw.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) res(m.result.targetId); }; bw.send(JSON.stringify({ id: 1, method: 'Target.createTarget', params: { url: 'about:blank', newWindow: true } })); });
      bw.close();
      for (let i = 0; i < 50 && !t; i++) { t = (await (await fetch(base + '/json/list')).json()).find(x => x.id === id); if (!t) await sleep(50); }
    }
    Tab.used.add(t.id);
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const tab = new Tab(ws);
    await tab.send('Page.enable'); await tab.send('Runtime.enable'); await tab.send('Log.enable');
    await tab.size(1920, 1080);
    if (url !== 'about:blank') await tab.go(url);
    return tab;
  }

  constructor(ws) {
    this.ws = ws; this.n = 0; this.wait = new Map(); this.handlers = {}; this.errors = [];
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id) {
        const w = this.wait.get(m.id); this.wait.delete(m.id);
        if (m.error) w.rej(new Error(m.error.message)); else w.res(m.result);
      } else (this.handlers[m.method] || []).forEach(f => f(m.params));
    };
    this.on('Runtime.exceptionThrown', p => this.errors.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text)));
    this.on('Runtime.consoleAPICalled', p => { if (p.type === 'error' || p.type === 'warning') this.errors.push(p.type + ': ' + p.args.map(a => a.value ?? a.description).join(' ')); });
    this.on('Log.entryAdded', p => { if (p.entry.level === 'error') this.errors.push('log: ' + p.entry.text + ' ' + (p.entry.url || '')); });
  }

  send(method, params = {}) {
    const id = ++this.n;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => this.wait.set(id, { res, rej }));
  }

  on(method, f) { (this.handlers[method] ||= []).push(f); }

  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }

  async go(url) {
    const loaded = new Promise(r => { const f = () => r(); this.on('Page.loadEventFired', f); });
    await this.send('Page.navigate', { url });
    await loaded;
    for (let i = 0; i < 100 && !(await this.eval('!!window.__hta')); i++) await sleep(50);
  }

  async size(w, h) {
    this.w = w; this.h = h;
    await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  }

  // game pixel -> page pixel, through the canvas's real box
  async toPage(gx, gy) {
    const r = await this.eval('(() => { const b = document.querySelector("canvas").getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; })()');
    return { x: r[0] + gx / W * r[2], y: r[1] + gy / H * r[3] };
  }

  async move(gx, gy) {
    const p = await this.toPage(gx, gy);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none', pointerType: 'mouse' });
  }

  async click(gx, gy) {
    const p = await this.toPage(gx, gy);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none', pointerType: 'mouse' });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
  }

  // a phone held sideways: touch input, a coarse pointer, a small screen with a high pixel density
  async phone(w = 844, h = 390) {
    this.w = w; this.h = h;
    await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 3, mobile: true, screenOrientation: w > h ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }

  // one finger: 'touchStart' and 'touchMove' take a game position, 'touchEnd' lifts it where it is
  async touch(type, gx, gy) {
    const p = type === 'touchEnd' || type === 'touchCancel' ? null : await this.toPage(gx, gy);
    await this.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
  }

  async tap(gx, gy) { await this.touch('touchStart', gx, gy); await sleep(40); await this.touch('touchEnd'); }

  async key(k) {
    const named = { ' ': ['Space', 32, ' '], Enter: ['Enter', 13, '\r'], Escape: ['Escape', 27, ''], Backspace: ['Backspace', 8, ''], Shift: ['ShiftLeft', 16, ''] };
    const [code, vk, text] = named[k] || ['Key' + k.toUpperCase(), k.toUpperCase().charCodeAt(0), k];
    await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, text });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  }

  async shot(file) {
    const jpg = file.endsWith('.jpg');
    const r = await this.send('Page.captureScreenshot', jpg ? { format: 'jpeg', quality: 92 } : { format: 'png' });
    writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
}
Tab.used = new Set();
