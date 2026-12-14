"""Paints every raster theme into src/looks/<id>.webp. Needs Python 3 with numpy and Pillow.

    python3 scripts/looks-paint/make.py            all of them
    python3 scripts/looks-paint/make.py sunset     only the ones named
"""
import importlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'src', 'looks')
sys.path.insert(0, HERE)

THEMES = ['marble', 'carbon', 'topo', 'galaxy', 'sunset', 'sakura', 'neon', 'forge', 'glitch', 'pixel']

from paint import save, to8  # noqa: E402
from PIL import Image  # noqa: E402


def make(name):
    mod = importlib.import_module(name)
    path = os.path.join(OUT, f'{name}.webp')
    result = mod.paint()
    if name == 'topo':
        result = result[0]
    if name == 'neon':
        base, lit = result
        save(base, path, 84)
        save(lit, os.path.join(OUT, 'neon-on.webp'), 80)
    elif name == 'pixel':
        Image.fromarray(to8(result), 'RGB').save(path, 'WEBP', lossless=True, method=6)
    else:
        save(result, path, 86 if name in ('marble', 'glitch') else 84)
    print(f'{name}.webp {os.path.getsize(path) / 1024:.0f} KB')


if __name__ == '__main__':
    for name in sys.argv[1:] or THEMES:
        make(name)
