# Packs the game for itch.io (HTML5 upload): index.html, favicon.svg and src/ only.
#   py -I tools/build_itch.py        ->  build/itch/hold-the-angle-web.zip
import os
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'build', 'itch', 'hold-the-angle-web.zip')


def files():
    yield 'index.html'
    yield 'favicon.svg'
    for d, _, names in os.walk(os.path.join(ROOT, 'src')):
        for n in sorted(names):
            if n.endswith('.js'):
                yield os.path.relpath(os.path.join(d, n), ROOT).replace(os.sep, '/')


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    total = 0
    with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for f in files():
            z.write(os.path.join(ROOT, f), f)
            total += os.path.getsize(os.path.join(ROOT, f))
            print(' ', f)
    print('%d KB of files -> %s (%d KB)' % (total // 1024, OUT, os.path.getsize(OUT) // 1024))


if __name__ == '__main__':
    main()
