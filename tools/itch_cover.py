# Store covers from a real game frame, at a single pixel scale, in the game's font.
#   py -I tools/itch_cover.py   ->  build/itch/cover-630x500.png        (itch.io, x2)
#                                   build/devpost/thumbnail-1215x810.png (Devpost, 3:2, x3)
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.argv = sys.argv[:1]
sys.path.insert(0, HERE)
import video as V  # noqa: E402  (font, palette and text helpers)

SRC = os.path.join(ROOT, 'devlog', 'shots', '33-run-peek-1080p.png')   # 1920x1080 = the 480x270 frame x4
# (output, crop top, crop width, crop height, title band height, pixel scale)
COVERS = [
    (os.path.join(ROOT, 'build', 'itch', 'cover-630x500.png'), 20, 315, 250, 58, 2),
    (os.path.join(ROOT, 'build', 'devpost', 'thumbnail-1215x810.png'), 0, 405, 270, 80, 3),
]


def cover(game, out, top, W, H, band, scale):
    px = game[top:top + H, 0:W].copy()              # left tower corner, the thief, both crosshairs
    px[0:band] = V.P['navy']                        # solid title band over the HUD
    px[band - 1:band] = V.P['ink']
    title = 'HOLD THE ANGLE'
    V.put_text(px, W, H, title, (W - V.text_w(title, 3)) // 2, band - 48, V.P['white'], 3, outline=V.P['ink'], shadow=V.P['ink'])
    V.rich(px, W, H, 'PRE-AIM. *HOLD.* CLICK WHEN THEY PEEK.', W // 2, band - 18)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    Image.fromarray(px).resize((W * scale, H * scale), Image.NEAREST).save(out, optimize=True)
    print(out, os.path.getsize(out) // 1024, 'KB')


def main():
    big = np.array(Image.open(SRC).convert('RGB'))
    game = big[::4, ::4].copy()                      # back to the game's own 480x270 pixels
    assert game.shape == (270, 480, 3), game.shape
    for c in COVERS:
        cover(game, *c)


if __name__ == '__main__':
    main()
