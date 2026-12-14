"""8 бит: an original pixel-art level, drawn at 300x80 and scaled up 4x with hard pixels. A dusk sky
in dithered bands, layered hills, a waterfall, a ruined tower, floating platforms with coins and a chest,
a small knight mid-jump and a slime waiting below."""
from paint import *

PW, PH = 300, 80
P = {k: rgb(v) for k, v in {
    'sky0': '#1a1c4a', 'sky1': '#2e2f7a', 'sky2': '#5a3c9a', 'sky3': '#a2508f', 'sky4': '#e8746a', 'sky5': '#ffb36a',
    'sun': '#fff0a8', 'cloud': '#ffd2b4', 'cloudd': '#d98a8f',
    'mt0': '#3b2f6e', 'mt1': '#5a4a92', 'snow': '#e4dcff',
    'hill0': '#1f4a5a', 'hill1': '#2b6a6a', 'tree': '#16383f', 'tree1': '#1f5a55',
    'grass': '#5ad25a', 'grass1': '#34a045', 'dirt': '#8a4e2e', 'dirt1': '#6a3622', 'dirt2': '#4a2418',
    'stone': '#7a7a9a', 'stone1': '#55557a', 'stone2': '#34345a',
    'water': '#4ab4ff', 'water1': '#9ae0ff', 'white': '#ffffff',
    'coin': '#ffd23a', 'coin1': '#ff9a1a', 'coin2': '#fff6b0',
    'chest': '#b8682a', 'chest1': '#7a3a1a', 'gold': '#ffd23a',
    'skin': '#ffc8a0', 'steel': '#cfd8ff', 'steel1': '#8a94c8', 'cape': '#ff3a5a', 'cape1': '#b01a3a', 'ink': '#14101e',
    'slime': '#5aff9a', 'slime1': '#1ab46a', 'eye': '#14101e',
}.items()}

img = np.zeros((PH, PW, 3), np.float32)


def put(x, y, c):
    if 0 <= x < PW and 0 <= y < PH:
        img[y, x] = P[c]


def rect(x0, y0, x1, y1, c):
    img[max(y0, 0):min(y1, PH), max(x0, 0):min(x1, PW)] = P[c]


def sprite(x, y, rows, key):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != '.':
                put(x + i, y + j, key[ch])


BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16


def sky():
    stops = ['sky0', 'sky1', 'sky2', 'sky3', 'sky4', 'sky5']
    for yy in range(PH):
        t = min(yy / 52, 0.999) * (len(stops) - 1)
        i, f = int(t), t - int(t)
        for xx in range(PW):
            img[yy, xx] = P[stops[min(i + (f > BAYER[yy % 4, xx % 4]), len(stops) - 1)]]
    # sun
    for yy in range(PH):
        for xx in range(PW):
            d = math.hypot(xx - 196, yy - 38)
            if d < 9:
                img[yy, xx] = P['sun']
            elif d < 11 and BAYER[yy % 4, xx % 4] < 0.5:
                img[yy, xx] = P['sun'] * 0.6 + img[yy, xx] * 0.4
    # clouds: lumpy rows of rounded blocks with a darker underside
    for cx, cy, w in ((40, 14, 26), (120, 8, 20), (238, 16, 30), (282, 6, 14)):
        for k in range(w):
            hgt = 2 + int(2.5 * math.sin(k / w * math.pi) + 1.5 * math.sin(k * 0.9))
            for j in range(hgt):
                put(cx + k, cy - j, 'cloud')
            put(cx + k, cy + 1, 'cloudd')


def ridge(base, amp, freq, seed, c, cap=None):
    for xx in range(PW):
        h = base - int(amp * (0.5 + 0.5 * math.sin(xx * freq + seed) * math.cos(xx * freq * 0.37 + seed * 2)))
        for yy in range(max(h, 0), PH):
            img[yy, xx] = P[c]
        if cap and h < base - amp * 0.62:
            for yy in range(h, min(h + 3, PH)):
                if (xx + yy) % 2 == 0 or yy == h:
                    img[yy, xx] = P[cap]


def trees(base, c, c1, step, seed):
    rr = rng(seed)
    for xx in range(2, PW, step):
        h = int(rr.integers(4, 9))
        x0 = xx + int(rr.integers(-1, 2))
        for j in range(h):
            half = max(0, (h - j) // 2)
            for k in range(-half, half + 1):
                put(x0 + k, base - j, c if k <= 0 else c1)
        put(x0, base + 1, 'dirt2')


def ground():
    top = 66
    for xx in range(PW):
        if 150 <= xx < 172:
            continue    # a gap with water
        rect(xx, top, xx + 1, PH, 'dirt')
        put(xx, top, 'grass')
        put(xx, top + 1, 'grass1' if xx % 3 else 'grass')
        if xx % 5 == 0:
            put(xx, top - 1, 'grass')
    # dirt pattern: brick-like stones and pebbles
    for yy in range(top + 3, PH):
        for xx in range(PW):
            if 150 <= xx < 172:
                continue
            if (yy - top) % 5 == 0 or ((xx + (yy // 5) * 4) % 9 == 0):
                img[yy, xx] = P['dirt1']
            elif (xx * 7 + yy * 13) % 23 == 0:
                img[yy, xx] = P['dirt2']
    # water in the gap, with a highlight line
    rect(150, 70, 172, PH, 'water')
    for xx in range(150, 172):
        if xx % 4 < 2:
            put(xx, 70, 'water1')


def waterfall():
    # From a rocky ledge on the hill down into the gap.
    for yy in range(34, 42):
        for xx in range(150 - (yy - 34) // 2, 172 + (yy - 34) // 2):
            put(xx, yy, 'stone2' if (xx + yy) % 3 else 'stone1')
    for xx in range(150, 172):
        put(xx, 33, 'grass1' if xx % 2 else 'grass')
    for yy in range(38, 70):
        for xx in range(156, 166):
            c = 'water1' if (xx + yy * 2) % 5 == 0 else 'water'
            if (xx + yy) % 7 == 0:
                c = 'white'
            put(xx, yy, c)
    for xx in range(152, 170, 2):
        put(xx, 69, 'white')


def tower():
    x0, y0 = 248, 30
    rect(x0, y0, x0 + 16, 66, 'stone1')
    for yy in range(y0, 66):
        for xx in range(x0, x0 + 16):
            if (yy - y0) % 4 == 0 or (xx - x0 + ((yy - y0) // 4) % 2 * 4) % 8 == 0:
                put(xx, yy, 'stone2')
            elif xx == x0 + 1:
                put(xx, yy, 'stone')
    for k in range(0, 16, 4):  # battlements, one broken
        if k != 8:
            rect(x0 + k, y0 - 3, x0 + k + 2, y0, 'stone1')
    rect(x0 + 6, 52, x0 + 10, 66, 'ink')  # door
    rect(x0 + 6, 38, x0 + 9, 42, 'coin')  # lit window


def platform(x0, y0, w):
    for k in range(w):
        put(x0 + k, y0, 'stone')
        put(x0 + k, y0 + 1, 'stone1')
        put(x0 + k, y0 + 2, 'stone2' if k % 4 else 'stone1')
        if k % 4 == 0:
            put(x0 + k, y0 + 1, 'stone2')


COIN = ['.yy.', 'yWyo', 'yWyo', 'yWyo', '.oo.']
KNIGHT = [
    '....sss.....',
    '...sssss....',
    '...sKKKs....',
    '...sssss..w.',
    'rr.SsssS.ww.',
    'rrSSsssSSw..',
    'rrr.SSSS.k..',
    '.rr.sSSs....',
    '..r.s..s....',
    '...ss...ss..',
]
SLIME = ['..gggg..', '.gggggg.', 'gGgegGeg', 'gggggggg', 'GGGGGGGG']
CHEST = ['bbbbbbbb', 'byyyyyyb', 'bbbyybbb', 'BbbbbbbB', 'BbbbbbbB']


def paint():
    sky()
    ridge(52, 22, 0.045, 1.3, 'mt0', 'snow')
    ridge(56, 14, 0.07, 3.1, 'mt1')
    ridge(62, 10, 0.09, 0.4, 'hill0')
    trees(62, 'tree', 'tree1', 7, 3)
    ridge(66, 6, 0.13, 2.2, 'hill1')
    waterfall()
    tower()
    ground()
    platform(60, 48, 20)
    platform(108, 38, 14)
    platform(186, 46, 16)
    for cx in (64, 70, 76, 190, 196, 202):
        sprite(cx, 40 if cx < 100 else (30 if cx < 150 else 38), COIN, {'y': 'coin', 'W': 'coin2', 'o': 'coin1'})
    sprite(111, 33, CHEST, {'b': 'chest', 'B': 'chest1', 'y': 'gold'})
    # the knight mid-jump between platforms, with a motion trail
    sprite(90, 24, KNIGHT, {'s': 'steel', 'S': 'steel1', 'r': 'cape', 'K': 'ink', 'w': 'white', 'k': 'gold'})
    for k, a in ((86, 0.5), (83, 0.3), (80, 0.15)):
        for j in range(3):
            if 0 <= 31 + j * 2 < PH:
                img[31 + j * 2, k] = img[31 + j * 2, k] * (1 - a) + P['white'] * a
    sprite(206, 61, SLIME, {'g': 'slime', 'G': 'slime1', 'e': 'eye'})
    sprite(30, 61, SLIME, {'g': 'slime', 'G': 'slime1', 'e': 'eye'})
    # a little score line, drawn in blocks: hearts at the top left
    for i in range(3):
        sprite(4 + i * 7, 3, ['.c.c.', 'ccccc', '.ccc.', '..c..'], {'c': 'cape'})
    big = np.repeat(np.repeat(img, 4, axis=0), 4, axis=1)
    return big


if __name__ == '__main__':
    import sys
    out = sys.argv[1] if len(sys.argv) > 1 else 'pixel.webp'
    arr = to8(paint())
    im = Image.fromarray(arr, 'RGB')
    if out.endswith('.png'):
        im.save(out, optimize=True)
    else:
        im.save(out, 'WEBP', lossless=True, method=6)
