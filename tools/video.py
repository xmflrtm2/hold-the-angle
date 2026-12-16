"""Demo video editor. Cuts the scenes tools/film.mjs recorded, puts captions and cards on them in the game's own
5x7 font and palette (one pixel size per shot), mixes the game's sound, and encodes a 1080p MP4 with
tools/encode.ps1 (Windows.Media.Editing, nothing to download).

    py -I tools/video.py [--film build/film] [--out build/video/hold-the-angle-demo.mp4] [--sheet] [--still]

    --sheet   only a contact sheet of every cut (build/video/sheet.jpg) and the timing list, no frames
    --still   frames and sound, no encoding

The edit itself is the EDIT list below: what to show, for how long, and what the captions say.
"""
import json, math, os, re, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw

sys.stdout.reconfigure(encoding='utf-8')
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
FPS, SR, OW, OH = 30, 44100, 1920, 1080


def arg(name, default):
    return sys.argv[sys.argv.index('--' + name) + 1] if '--' + name in sys.argv else default


FILM = arg('film', os.path.join(ROOT, 'build', 'film'))
OUT = arg('out', os.path.join(ROOT, 'build', 'video', 'hold-the-angle-demo.mp4'))
WORK = os.path.join(os.path.dirname(OUT), 'frames')

# ---------- the game's palette and 5x7 font, read from src/art.js so they cannot drift apart ----------
ART = open(os.path.join(ROOT, 'src', 'art.js'), encoding='utf-8').read()
P = {k: tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) for k, v in re.findall(r"(\w+): '(#[0-9a-f]{6})'", ART.split('export const P = {')[1].split('};')[0])}
FONT = {(a or b or c): d.split(' ') for a, b, c, d in re.findall(r"""(?:(\w)|'(.)'|"(.)"): '([01 ]{41})'""", ART)}


def text_w(s, sc=1):
    return (len(s) * 6 - 1) * sc if s else 0


def put_text(px, W, H, s, x, y, col, sc=1, outline=None, shadow=None):
    """Draws s into the pixel array px (H, W, 3) at game-pixel position x, y. Returns the width."""
    s = s.upper()

    def draw(dx, dy, c):
        cx = x + dx
        for ch in s:
            rows = FONT.get(ch) or FONT['?'] if ch != ' ' else None
            if rows:
                for j, r in enumerate(rows):
                    for i, bit in enumerate(r):
                        if bit == '1':
                            yy, xx = y + dy + j * sc, cx + i * sc
                            if 0 <= yy and yy + sc <= H and 0 <= xx and xx + sc <= W:
                                px[yy:yy + sc, xx:xx + sc] = c
            cx += 6 * sc
    if shadow:
        draw(0, 2 if outline else 1, shadow)
    if outline:
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, -1), (-1, 1), (1, 1)):
            draw(dx, dy, outline)
    draw(0, 0, col)
    return text_w(s, sc)


def rich(px, W, H, line, cx, y, sc=1):
    """A centred line where *words* in stars are gold. Outline in ink, like the game's own labels."""
    parts = re.split(r'(\*[^*]+\*)', line)
    plain = ''.join(p.strip('*') for p in parts)
    x = cx - text_w(plain.upper(), sc) // 2
    for p in parts:
        if not p:
            continue
        gold = p.startswith('*')
        p = p.strip('*')
        put_text(px, W, H, p, x, y, P['gold'] if gold else P['white'], sc, outline=P['ink'])
        x += len(p) * 6 * sc


def caption(px, W, H, text, y=None):
    """One or two lines (split with |) on an ink bar with a navy rim, near the bottom of the shot or at y."""
    lines = text.split('|')
    w = max(text_w(re.sub(r'\*', '', l).upper()) for l in lines) + 14
    h = 11 * len(lines) + 7
    x0 = (W - w) // 2; y0 = H - h - 8 if y is None else y
    px[y0:y0 + h, x0:x0 + w] = P['navy']
    px[y0 + 1:y0 + h - 1, x0 + 1:x0 + w - 1] = P['ink']
    for k, l in enumerate(lines):
        rich(px, W, H, l, W // 2, y0 + 4 + k * 11)


def dim(px, k, col=None):
    c = np.array(col or P['ink'], np.float32)
    return (px.astype(np.float32) * (1 - k) + c * k).astype(np.uint8)


# ---------- sources ----------
_cache = {}


def frame(scene, src, f):
    """A recorded frame as an (H, W, 3) array at the game's own resolution (480x270 game, 640x360 second screen)."""
    p = os.path.join(FILM, scene, '%s%05d.png' % (src, f))
    if not os.path.exists(p):  # past the end of a scene: hold its last frame
        names = sorted(n for n in os.listdir(os.path.join(FILM, scene)) if n.startswith(src))
        p = os.path.join(FILM, scene, names[-1])
    return np.array(Image.open(p).convert('RGB'))


def still(path):
    if path not in _cache:
        im = Image.open(os.path.join(ROOT, path)).convert('RGB')
        if im.size != (OW, OH):
            k = min(OW / im.size[0], OH / im.size[1]); im = im.resize((round(im.size[0] * k), round(im.size[1] * k)), Image.LANCZOS)
            bg = Image.new('RGB', (OW, OH), P['ink']); bg.paste(im, ((OW - im.size[0]) // 2, (OH - im.size[1]) // 2)); im = bg
        _cache[path] = np.array(im)
    return _cache[path]


def marks(scene):
    return json.load(open(os.path.join(FILM, scene + '.json'), encoding='utf-8'))


def first(scene, kind, after=0, n=1):
    """Frame of the n-th game event of this kind (hit, head, decoy, early, hurt, miss...) at or after a frame."""
    hits = [e['f'] for e in marks(scene)['events'] if e['kind'] == kind and e['f'] >= after]
    return hits[n - 1] if len(hits) >= n else None


def state_at(scene, state, n=1):
    hits = [s['f'] for s in marks(scene)['states'] if s['state'] == state]
    return hits[n - 1] if len(hits) >= n else None


def read_wav(path):
    w = wave.open(path); n = w.getnframes(); x = np.frombuffer(w.readframes(n), np.int16).reshape(-1, w.getnchannels()).astype(np.float32) / 32768
    if x.shape[1] == 1:
        x = np.repeat(x, 2, 1)
    return x


# ---------- the edit ----------
# A cut is a dict: kind clip (scene, src g|b, f0, f1, slow, zoom) | card (dur, bg, lines) | shot (image, dur).
# caps = [(t0, t1, text[, y])], seconds inside the cut; *words* in stars are gold; y = top of the bar in 480x270
# pixels (default: near the bottom). fx = the scene whose effects play under the cut (same frames).
def build_edit():
    P0 = state_at('run', 'play'); C0 = state_at('run', 'count'); R0 = state_at('run', 'results')
    heads = [e['f'] for e in marks('run')['events'] if e['kind'] == 'head']
    bait = first('run', 'baited')
    fail_early = first('fail', 'early'); fail_head = first('fail', 'head'); fail_hurt = [e['f'] for e in marks('fail')['events'] if e['kind'] == 'hurt']
    fail_end = state_at('fail', 'end')
    BY = 194  # on the second screen, above its own rules line
    E = []
    # cold open: two clean pre-aimed headshots, then the name
    E.append(dict(kind='clip', scene='run', src='g', f0=heads[0] - 28, f1=heads[0] + 24, fx='run'))
    dbl = next(i for i in range(1, len(heads)) if heads[i] - heads[i - 1] < 30)
    E.append(dict(kind='clip', scene='run', src='g', f0=heads[dbl - 1] - 26, f1=heads[dbl] + 26, fx='run'))
    E.append(dict(kind='card', dur=4.6, bg=('run', 'g', heads[1] + 40), lines=[
        ('HOLD THE ANGLE', 4, 70), ('*A ONE-MINUTE BOOTH GAME*', 1, 124),
        ('BUILT FOR THE CLOUD9 X JETBRAINS HACKATHON', 1, 146), ('CATEGORY 3: EVENT MINI GAME', 1, 158)]))
    # the idea
    E.append(dict(kind='clip', scene='title', src='g', f0=40, f1=250, caps=[
        (0, 3.5, 'A FAN WAITING IN LINE GETS ONE MINUTE', 222),
        (3.5, 7, 'TO TRY A REAL SHOOTER SKILL: *HOLDING AN ANGLE*', 222)]))
    # how to play: start, pre-aim, wait, click
    f0 = C0 - 28; tc = (C0 - f0) / FPS; th = (heads[0] - f0) / FPS
    E.append(dict(kind='clip', scene='run', src='g', f0=f0, f1=heads[1] + 22, fx='run', music=('runmusic', f0), caps=[
        (0, tc + 0.3, 'MOUSE ONLY. ONE CLICK TO START.'),
        (tc + 0.3, th - 1.0, 'AIM AT THE CORNER THE ARROW POINTS AT'),
        (th - 1.0, th - 0.05, '*WAIT...*'),
        (th - 0.05, (heads[1] + 22 - f0) / FPS, 'CLICK WHEN THEY PEEK. *HEADSHOTS* SCORE MORE.')]))
    # slow motion of the first shot, closer
    E.append(dict(kind='clip', scene='run', src='g', f0=heads[0] - 24, f1=heads[0] + 16, slow=3, zoom=(0, 104, 240, 135), caps=[
        (0, 4, 'PRE-AIMED, SO THE SHOT IS ONE CLICK, NOT A FLICK')]))
    # decoys: the peek at speed, then the same moment closer and slower
    E.append(dict(kind='clip', scene='run', src='g', f0=bait - 72, f1=bait - 15, fx='run', caps=[
        (0, 9, 'SOME PEEKS ARE JUST A HOOD ON A STICK')]))
    # closer: the hood rises (slowed), stops for a look (no face, no scarf), then the shot and its cost
    E.append(dict(kind='clip', scene='run', src='g', f0=bait - 15, f1=bait - 3, slow=3, zoom=(194, 125, 96, 54), caps=[
        (0, 9, 'SOME PEEKS ARE JUST A HOOD ON A STICK')]))
    E.append(dict(kind='clip', scene='run', src='g', f0=bait - 3, f1=bait - 2, slow=42, zoom=(194, 125, 96, 54), caps=[
        (0, 9, 'NO FACE, NO SCARF: A *DECOY*')]))
    E.append(dict(kind='clip', scene='run', src='g', f0=bait - 2, f1=bait + 21, slow=3, zoom=(123, 84, 240, 135), caps=[
        (0, 9, 'SHOOT ONE: *-60* AND A FORCED *RELOAD*')]))
    # racing today's #1
    E.append(dict(kind='clip', scene='run', src='g', f0=heads[3] - 20, f1=heads[4] + 20, fx='run', caps=[
        (0, 9, "THE BAR ON TOP: AHEAD OF TODAY'S #1 OR BEHIND, LIVE")]))
    # the second screen while the run goes on
    E.append(dict(kind='clip', scene='run', src='b', f0=heads[10] - 30, f1=heads[11] + 30, fx='run', caps=[
        (0, 2.8, 'A SECOND SCREEN FOR THE LINE: THE RUN, LIVE', BY),
        (2.8, 9, "TODAY'S BEST BESIDE IT. ONE PC, NO INTERNET", BY)]))
    # results, and the line sees the new #1
    E.append(dict(kind='clip', scene='run', src='g', f0=R0 + 4, f1=R0 + 150, fx='run', music=('runmusic', R0 + 4), caps=[
        (0, 2.1, 'AVERAGE REACTION IN MS: THE NUMBER FANS COMPARE'),
        (2.1, 9, 'NEW #1? LEAVE A 3-LETTER TAG')]))
    E.append(dict(kind='clip', scene='run', src='b', f0=R0 + 118, f1=R0 + 214, fx='run', caps=[(0, 9, 'EVERYONE IN LINE SEES THE NEW #1', BY)]))
    # the next fan plays against the new #1, and gets it wrong
    FC = state_at('fail', 'count'); RC = state_at('run', 'count')
    f0 = FC + 4; tp = (state_at('fail', 'play') - f0) / FPS; te = (fail_early - f0) / FPS
    E.append(dict(kind='clip', scene='fail', src='g', f0=f0, f1=fail_head + 30, fx='fail', music=('runmusic', RC + 4), caps=[
        (0, tp, 'THE NEXT FAN IN LINE PLAYS AGAINST KAN'),
        (tp, te, "PINK CROSSHAIR: KAN'S AIM, ON THE SAME PEEKS"),
        (te, te + 1.5, 'CLICK BEFORE THEY PEEK: *TOO EARLY*'),
        (te + 1.5, 9, 'FLICK LATE: FEWER POINTS')]))
    E.append(dict(kind='clip', scene='fail', src='g', f0=fail_hurt[0] - 60, f1=fail_hurt[0] + 16, fx='fail', caps=[
        (0, 9, 'WAIT TOO LONG AND THEY SHOOT FIRST')]))
    E.append(dict(kind='clip', scene='fail', src='g', f0=fail_hurt[2] - 30, f1=fail_end + 48, fx='fail', caps=[
        (0, 9, 'THREE HITS AND THE RUN IS OVER')]))
    # nobody playing
    E.append(dict(kind='clip', scene='idle', src='b', f0=0, f1=240, music=('bed', None), caps=[
        (0, 4, "NOBODY PLAYING? IT REPLAYS TODAY'S #1 RUN", BY),
        (4, 9, 'SO THE LINE SEES HOW #1 HOLDS THE ANGLES', BY)]))
    # booth-ready
    E.append(dict(kind='card', dur=9.5, bg=('idle', 'b', 300), lines=[
        ('READY FOR A LONG DAY', 2, 40),
        ('GOES BACK TO THE TITLE BY ITSELF AFTER EVERY RUN', 1, 84),
        ('200 RUNS IN A ROW: *0 ERRORS*, MEMORY FLAT', 1, 102),
        ('NO FRAME OVER 20 MS IN REAL-SPEED TESTS', 1, 120),
        ('RUNS OFFLINE: ONE PC, TWO WINDOWS', 1, 138),
        ('EVERY PIXEL AND EVERY SOUND IS MADE IN CODE', 1, 156)]))
    # built with JetBrains: what each tool did, with the numbers from the logs
    E.append(dict(kind='card', dur=7.5, bg=('run', 'g', heads[6] + 60), lines=[
        ('BUILT WITH JETBRAINS', 2, 40),
        ('*WEBSTORM* RUN CONFIGS, SHARED IN THE REPO:', 1, 84),
        ('BOOTH (SERVER + GAME + SECOND SCREEN), TESTS, BALANCE SIM', 1, 96),
        ('ONE CLICK STARTS THE WHOLE BOOTH ON ONE PC', 1, 108),
        ('*RIDER* INSPECTIONS ON THE WHOLE PROJECT:', 1, 132),
        ('*94* FINDINGS, FIXED DOWN TO *11*', 1, 144)]))
    E.append(dict(kind='card', dur=8, bg=('run', 'g', heads[7] + 60), lines=[
        ('JUNIE, RUN THROUGH JETBRAINS AIR', 2, 40),
        ('A WRITTEN BRIEF IN, A LOG OUT, THREE TIMES:', 1, 84),
        ('1. RULE TESTS FOR THE GAME CORE: *9 TESTS*', 1, 102),
        ('2. THE README', 1, 114),
        ('3. SOUND TESTS: *7 TESTS*', 1, 126),
        ('ALL THREE TOGETHER: *1.64* AI CREDITS', 1, 150)]))
    E.append(dict(kind='card', dur=8.5, bg=('run', 'g', heads[13] + 60), lines=[
        ('THEN WE TRIED TO BREAK IT', 2, 40),
        ('EVERY AI CHANGE WAS READ, THEN TESTED BY PLANTING BUGS:', 1, 84),
        ('SPAM-CLICKING MADE FREE IN A COPY OF THE CODE', 1, 102),
        ('-> THE BALANCE TEST FAILED: *SPAM 3811* VS *CASUAL 2579*', 1, 114),
        ('THREE BUGS PLANTED IN THE SOUND: ALL THREE CAUGHT', 1, 132),
        ('NPM TEST: *16 PASS, 0 FAIL*', 1, 150),
        ('ONE DEVELOPER WITH AI AGENTS: CLAUDE CODE AND JUNIE', 1, 174)]))
    E.append(dict(kind='card', dur=6, bg=('run', 'g', heads[2] + 30), lines=[
        ('HOLD THE ANGLE', 4, 82), ('PLAY IT IN YOUR BROWSER', 1, 136), ('LINKS IN THE DESCRIPTION', 1, 152)]))
    for c in E:
        for txt in [x[2] for x in c.get('caps', [])] + [x[0] for x in c.get('lines', [])]:
            bad = set(txt) - set(FONT) - set(' *|')
            assert not bad, 'no glyph for %r in %r' % (''.join(sorted(bad)), txt)
    return E


# ---------- render ----------
def cut_frames(c):
    if c['kind'] == 'clip':
        return (c['f1'] - c['f0']) * c.get('slow', 1)
    return round(c['dur'] * FPS)


def source_px(c, k):
    """The cut's own picture for frame k, at the source's resolution."""
    if c['kind'] == 'clip':
        px = frame(c['scene'], c['src'], c['f0'] + k // c.get('slow', 1))
        if c.get('zoom'):
            x, y, w, h = c['zoom']
            px = np.array(Image.fromarray(px[y:y + h, x:x + w]).resize((px.shape[1], px.shape[0]), Image.NEAREST))
        return px
    if c['kind'] == 'card':
        sc_, src, f = c['bg']
        return dim(frame(sc_, src, f), 0.8)
    return None


def render_frame(c, k):
    """Frame k of cut c as a 1920x1080 RGB array: the picture at a whole-number scale, then a 480x270
    layer of captions and card text on top at x4 (the game's own pixel size)."""
    t = k / FPS
    px = source_px(c, k)
    if px is None:
        base = still(c['image']).copy()
    else:
        s = OW // px.shape[1]
        base = np.array(Image.fromarray(px).resize((px.shape[1] * s, px.shape[0] * s), Image.NEAREST))
    lay = np.zeros((270, 480, 3), np.uint8); lay[:] = (255, 0, 255)  # magenta = see-through
    for s_, scale, y in c.get('lines', []):
        if scale > 1:
            put_text(lay, 480, 270, s_, 240 - text_w(s_, scale) // 2, y, P['white'], scale, outline=P['ink'], shadow=P['navy'])
        else:
            rich(lay, 480, 270, s_, 240, y)
    for t0, t1, txt, *pos in c.get('caps', []):
        if t0 <= t < t1:
            caption(lay, 480, 270, txt, pos[0] if pos else None)
    mask = ~np.all(lay == (255, 0, 255), axis=2)
    if mask.any():
        big = np.array(Image.fromarray(lay).resize((OW, OH), Image.NEAREST))
        m = np.array(Image.fromarray(mask.astype(np.uint8) * 255).resize((OW, OH), Image.NEAREST)) > 0
        base[m] = big[m]
    return base


def mix_sound(edit, total):
    """Effects cut with the pictures; music unbroken underneath. It starts on the title music (bed); a cut with
    music=(track, frame) switches to that track at that frame (so the run's music lines up with its pictures),
    music=(track, None) goes back to a track where it left off; 0.8 s crossfades between them."""
    tracks = {}
    tr = lambda n: tracks.setdefault(n, read_wav(os.path.join(FILM, n + '.wav')))
    N = int(total / FPS * SR)
    fx = np.zeros((N + SR, 2), np.float32)
    plan = [(0, 'bed', 0)]  # (start sample in the video, track, start sample in the track or None)
    pos = 0
    for c in edit:
        n = cut_frames(c); a = int(pos / FPS * SR); m = int(n / FPS * SR)
        if c.get('fx'):
            f0 = c['f0']
            s = tr(c['fx'])[int(f0 / FPS * SR):int(f0 / FPS * SR) + m].copy()
            e = min(len(s) // 2, int(0.03 * SR))
            if e:
                s[:e] *= np.linspace(0, 1, e)[:, None]; s[-e:] *= np.linspace(1, 0, e)[:, None]
            fx[a:a + len(s)] += s
        if c.get('music'):
            name, f = c['music']
            plan.append((a, name, None if f is None else int(f / FPS * SR)))
        pos += n
    mus = np.zeros((N + SR, 2), np.float32)
    used = {}  # where each track stopped, for (track, None)
    X = int(0.8 * SR)  # crossfade between music pieces
    for i, (a, name, off) in enumerate(plan):
        b = plan[i + 1][0] if i + 1 < len(plan) else N
        src = tr(name)
        if off is None:
            off = used.get(name, 0)
        seg = np.zeros(((b - a) + X, 2), np.float32)
        got = src[off:off + len(seg)]
        seg[:len(got)] = got
        if len(got) < len(seg):  # the recording ran out: fade what there is instead of stopping dead
            q = min(len(got), int(0.5 * SR))
            if q: seg[len(got) - q:len(got)] *= np.linspace(1, 0, q)[:, None]
            print('music: %s ran out %.2f s early' % (name, (len(seg) - len(got)) / SR), flush=True)
        used[name] = off + (b - a)
        if i > 0:
            seg[:X] *= np.linspace(0, 1, X)[:, None]
        if i + 1 < len(plan):
            seg[b - a:] *= np.linspace(1, 0, len(seg) - (b - a))[:, None]
        else:  # fade out at the very end
            seg = seg[:b - a]; q = min(len(seg), int(2.0 * SR)); seg[-q:] *= np.linspace(1, 0, q)[:, None] ** 2
        mus[a:a + len(seg)] += seg
    rms = lambda d: 20 * math.log10(float(np.sqrt((d ** 2).mean())) + 1e-9)
    print('stems: fx', round(rms(fx[:N]), 1), 'music', round(rms(mus[:N]), 1), flush=True)
    # keep the music a little under the effects (the game ducks it for footsteps; here any effect does it),
    # so a click, a bell or a hit is never buried. Fast to dip, 0.3 s to come back, at most -3.7 dB.
    hop = int(0.01 * SR)
    lvl = np.abs(fx[:N]).max(axis=1)
    lvl = lvl[:len(lvl) // hop * hop].reshape(-1, hop).max(axis=1)
    want = 1 - 0.35 * np.clip(lvl / 0.08, 0, 1)
    g = np.empty_like(want); cur = 1.0; back = math.exp(-0.01 / 0.3)
    for i, v in enumerate(want):
        cur = v if v < cur else v + (cur - v) * back
        g[i] = cur
    gain = np.interp(np.arange(N), np.arange(len(g)) * hop + hop / 2, g)
    print('music duck: under effects', round(float((gain < 0.95).mean()) * 100), '% of the time', flush=True)
    out = fx[:N] + mus[:N] * 0.9 * gain[:, None]
    out *= 10 ** ((-17.5 - rms(out)) / 20)
    out = np.tanh(out * 1.05) / 1.05
    out *= min(1, 0.93 / float(abs(out).max()))
    q = int(0.02 * SR); out[:q] *= np.linspace(0, 1, q)[:, None]
    print('sound: rms', round(rms(out), 1), 'dBFS, peak', round(float(abs(out).max()), 3), flush=True)
    return out


def write_wav(path, x):
    w = wave.open(path, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()); w.close()


def render_all(edit, total):
    for n in os.listdir(WORK):
        os.remove(os.path.join(WORK, n))
    fi = 0
    for c in edit:
        for k in range(cut_frames(c)):
            Image.fromarray(render_frame(c, k)).save(os.path.join(WORK, 't%06d.jpg' % fi), quality=93)
            fi += 1
            if fi % 300 == 0:
                print('frames', fi, '/', total, flush=True)


def main():
    edit = build_edit()
    total = sum(cut_frames(c) for c in edit)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    t = 0
    for i, c in enumerate(edit):
        n = cut_frames(c)
        print('%2d  %5.1f s  +%4.1f s  %-5s %s' % (i, t / FPS, n / FPS, c['kind'], ' / '.join(x[2] for x in c.get('caps', [])) or (c.get('lines') or [[c.get('image', '')]])[0][0]))
        t += n
    print('total %.1f s (%d frames)' % (total / FPS, total), flush=True)
    if '--sheet' in sys.argv:
        tiles = []
        for c in edit:
            n = cut_frames(c)
            for k in (0, n // 2, n - 1):
                tiles.append(Image.fromarray(render_frame(c, k)).resize((480, 270)))
        cols = 6; rows = (len(tiles) + cols - 1) // cols
        sheet = Image.new('RGB', (cols * 480, rows * 270), P['ink'])
        for i, im in enumerate(tiles):
            sheet.paste(im, ((i % cols) * 480, (i // cols) * 270))
        sheet.save(os.path.join(os.path.dirname(OUT), 'sheet.jpg'), quality=88)
        return
    os.makedirs(WORK, exist_ok=True)
    if '--sound' in sys.argv and len(os.listdir(WORK)) == total:
        print('frames kept, sound only', flush=True)
    else:
        render_all(edit, total)
    wav = os.path.join(os.path.dirname(OUT), 'mix.wav')

    write_wav(wav, mix_sound(edit, total))
    if '--still' in sys.argv:
        return
    q = lambda p: "'" + os.path.abspath(p).replace("'", "''") + "'"
    ps = f"& ([scriptblock]::Create((Get-Content -Raw -Encoding UTF8 {q(os.path.join(HERE, 'encode.ps1'))}))) -Frames {q(WORK)} -Audio {q(wav)} -Out {q(OUT)} -Fps 30 -Exact"
    r = subprocess.run(['powershell', '-NoProfile', '-Command', ps], capture_output=True, text=True)
    print(r.stdout[-800:], r.stderr[-800:], flush=True)


if __name__ == '__main__':
    main()
