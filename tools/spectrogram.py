"""Draws one spectrogram tile per WAV file into a single PNG, to look at sounds without hearing them.
   py -I tools/spectrogram.py build/sounds out.png [prefix]
Frequency is on a log scale from 60 Hz (bottom) to 16 kHz (top); time runs left to right."""
import sys, wave, glob, os
import numpy as np
from PIL import Image, ImageDraw

src, dst = sys.argv[1], sys.argv[2]
prefix = sys.argv[3] if len(sys.argv) > 3 else ''
files = sorted(f for f in glob.glob(os.path.join(src, '*.wav')) if os.path.basename(f).startswith(prefix))

TW, TH, SEC = 300, 150, 1.6
F_LO, F_HI = 60.0, 16000.0
# dark blue -> violet -> orange -> pale yellow
STOPS = np.array([[8, 10, 30], [60, 20, 110], [190, 60, 90], [250, 160, 50], [255, 250, 200]], float)

def colour(v):
    v = np.clip(v, 0, 1) * (len(STOPS) - 1)
    i = np.minimum(v.astype(int), len(STOPS) - 2)
    t = (v - i)[..., None]
    return (STOPS[i] * (1 - t) + STOPS[i + 1] * t).astype(np.uint8)

def tile(path):
    with wave.open(path) as w:
        sr, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
        x = np.frombuffer(w.readframes(n), np.int16).astype(float) / 32768
    x = x.reshape(-1, ch).mean(axis=1)
    sec = SEC if 'scene' not in path and 'loop' not in path else min(len(x) / sr, 12)
    x = x[: int(sec * sr)]
    N, hop = 2048, max(64, int(sec * sr / TW))
    win = np.hanning(N)
    pad = np.concatenate([np.zeros(N // 2), x, np.zeros(N)])
    cols = []
    for c in range(TW):
        s = c * hop
        seg = pad[s:s + N] * win
        cols.append(np.abs(np.fft.rfft(seg)))
    S = np.array(cols).T  # freq x time
    freqs = np.fft.rfftfreq(N, 1 / sr)
    rows = np.geomspace(F_HI, F_LO, TH)
    idx = np.clip(np.searchsorted(freqs, rows), 0, len(freqs) - 1)
    img = 20 * np.log10(S[idx] + 1e-9)
    img = (img - (img.max() - 70)) / 70
    pic = Image.fromarray(colour(img), 'RGB')
    d = ImageDraw.Draw(pic)
    for f in (100, 1000, 10000):
        y = int(np.log(F_HI / f) / np.log(F_HI / F_LO) * TH)
        d.line([(0, y), (6, y)], fill=(255, 255, 255))
        d.text((8, y - 6), '%gk' % (f / 1000) if f >= 1000 else '%g' % f, fill=(200, 200, 200))
    d.text((4, 2), os.path.basename(path)[:-4] + '  %.1fs' % sec, fill=(255, 255, 255))
    return pic

tiles = [tile(f) for f in files]
cols = 4
rows = (len(tiles) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (TW + 4), rows * (TH + 4)), (0, 0, 0))
for i, t in enumerate(tiles):
    sheet.paste(t, ((i % cols) * (TW + 4), (i // cols) * (TH + 4)))
sheet.save(dst)
print('wrote', dst, len(tiles), 'tiles')
