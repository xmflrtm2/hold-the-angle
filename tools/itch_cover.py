# The itch.io cover (630x500) from a real game frame, at a single pixel scale (x2), in the game's font.
#   py -I tools/itch_cover.py   ->  build/itch/cover-630x500.png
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
OUT = os.path.join(ROOT, 'build', 'itch', 'cover-630x500.png')


def main():
    big = np.array(Image.open(SRC).convert('RGB'))
    game = big[::4, ::4].copy()                      # back to the game's own 480x270 pixels
    assert game.shape == (270, 480, 3), game.shape
    W, H = 315, 250                                 # x2 = 630x500
    px = game[20:20 + H, 0:W].copy()                # left tower corner, the thief, both crosshairs
    px[0:58] = V.P['navy']                        # solid title band over the HUD
    px[57:58] = V.P['ink']
    title = 'HOLD THE ANGLE'
    V.put_text(px, W, H, title, (W - V.text_w(title, 3)) // 2, 10, V.P['white'], 3, outline=V.P['ink'], shadow=V.P['ink'])
    V.rich(px, W, H, 'PRE-AIM. *HOLD.* CLICK WHEN THEY PEEK.', W // 2, 40)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    Image.fromarray(px).resize((W * 2, H * 2), Image.NEAREST).save(OUT, optimize=True)
    print(OUT, os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    main()
