"""Глитч: a bright abstract poster (a gradient sun, a chrome grid, colour bars) after the signal broke:
torn slices, colour channels slipping apart, smeared runs of sorted pixels, blocky compression damage
and the fine lines of a screen."""
from paint import *

r = rng(13)


def poster():
    x, y = grid()
    img = vgrad([(0, '#07030f'), (0.55, '#160a2e'), (1, '#05030a')])
    # A sun of stripes.
    d = np.hypot(x - 560, y - 150)
    sun = np.clip(128 - d + 0.7, 0, 1)
    band = (np.sin((y - 22) / 9 * math.pi) > -0.2 + (y - 60) / 260 * 1.6) | (y < 120)
    sun *= band
    col = ramp(np.clip((y - 22) / 256, 0, 1), [(0, '#fff06a'), (0.35, '#ff7a3c'), (0.65, '#ff2f8f'), (1, '#7a2cff')])
    img = img * (1 - sun[..., None]) + col * sun[..., None]
    img = add(img, '#ff3c9a', np.exp(-(d / 190) ** 2) * 0.25)
    # A floor grid running to the horizon.
    floor = y > 210
    depth = 1 / np.clip(y - 205, 1, None)
    gx = np.abs(((x - 560) * depth * 18) % 1 - 0.5)
    gy = np.abs((depth * 260) % 1 - 0.5)
    grid_line = (np.clip(1 - gx * 9 / np.clip(depth * 30, 0.6, 6), 0, 1) + np.clip(1 - gy * 14, 0, 1)) * floor
    img = np.where(floor[..., None], rgb('#0a0418') * 1.0, img)
    img = add(img, "#20e6ff", blur(np.clip(grid_line, 0, 1), 0.7) * 0.9)
    img = add(img, '#ff2fb0', np.exp(-((y - 210) / 5) ** 2) * 0.9)
    # Colour bars on the right, like a broken test card.
    bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0']
    for i, c in enumerate(bars):
        x0 = 880 + i * 38
        m = ((x >= x0) & (x < x0 + 38) & (y > 40) & (y < 210)).astype(np.float32)
        img = over(img, c, m)
    m = ((x >= 880) & (x < 1146) & (y >= 210) & (y < 236)).astype(np.float32)
    img = over(img, '#101010', m)
    for i, c in enumerate(['#00214c', '#ffffff', '#32006a']):
        m = ((x >= 880 + i * 60) & (x < 940 + i * 60) & (y >= 214) & (y < 232)).astype(np.float32)
        img = over(img, c, m)
    # Chrome glints and a few stars.
    s = (r.random((H, W)) > 0.9985) * (y < 200)
    img = add(img, '#ffffff', blur(s.astype(np.float32), 0.6) * 2.5)
    return img


def slices(img, count, max_shift):
    out = img.copy()
    for _ in range(count):
        y0 = r.integers(0, H - 2)
        h = int(r.choice([1, 2, 3, 4, 6, 9, 14, 22, 30]))
        dx = int(r.normal(0, max_shift))
        out[y0:y0 + h] = np.roll(out[y0:y0 + h], dx, axis=1)
    return out


def pixel_sort(img, bands):
    out = img.copy()
    lum = img @ np.array([0.3, 0.59, 0.11], np.float32)
    for y0, y1, lo in bands:
        for yy in range(y0, y1):
            row, l = out[yy], lum[yy]
            mask = l > lo
            # sort each run of bright pixels by brightness, so it smears into a gradient
            edges = np.flatnonzero(np.diff(np.concatenate([[0], mask.astype(np.int8), [0]])))
            for a, b in zip(edges[::2], edges[1::2]):
                if b - a > 6:
                    order = np.argsort(l[a:b])
                    out[yy, a:b] = row[a:b][order]
    return out


def blocks(img, count):
    out = img.copy()
    for _ in range(count):
        bs = int(r.choice([8, 16, 16, 32]))
        bx, by = r.integers(0, W // bs) * bs, r.integers(0, H // bs) * bs
        w, h = bs * r.integers(1, 6), bs * r.integers(1, 2)
        kind = r.random()
        region = out[by:by + h, bx:bx + w]
        if kind < 0.4:      # flat block of its mean colour, quantized
            out[by:by + h, bx:bx + w] = np.round(region.mean(axis=(0, 1)) * 4) / 4
        elif kind < 0.75:   # copied from somewhere else
            sx, sy = r.integers(0, W - w), r.integers(0, H - h)
            out[by:by + h, bx:bx + w] = img[sy:sy + region.shape[0], sx:sx + region.shape[1]]
        else:               # one channel blown out
            ch = r.integers(0, 3)
            out[by:by + h, bx:bx + w, ch] = np.clip(region[..., ch] * 2.2 + 0.2, 0, 1)
    return out


def paint():
    x, y = grid()
    img = poster()
    img = pixel_sort(img, [(40, 64, 0.45), (128, 150, 0.35), (172, 182, 0.5), (236, 262, 0.3)])
    img = blocks(img, 26)
    img = slices(img, 38, 18)
    # Colour channels slip: red one way, blue the other, more in a few torn bands.
    shift = np.full(H, 5)
    for _ in range(9):
        y0 = r.integers(0, H - 20)
        shift[y0:y0 + r.integers(3, 24)] = r.integers(12, 40)
    out = img.copy()
    for yy in range(H):
        out[yy, :, 0] = np.roll(img[yy, :, 0], shift[yy])
        out[yy, :, 2] = np.roll(img[yy, :, 2], -shift[yy])
    img = out
    # Noise bars: rows of static.
    for _ in range(6):
        y0 = r.integers(0, H - 6)
        h = r.integers(1, 5)
        img[y0:y0 + h] = img[y0:y0 + h] * 0.3 + r.random((h, W, 1)) * 0.7
    # Screen: fine scanlines, a soft bloom and a dark edge.
    img = img * (0.82 + 0.18 * (np.sin(y * math.pi / 1.5) * 0.5 + 0.5))[..., None]
    img = img + blur(np.clip(img - 0.55, 0, 1), 6) * 0.6
    img = vignette(img, 0.4)
    img = grain(img, 0.02, 4)
    return np.clip(img, 0, 1)


if __name__ == '__main__':
    import sys
    save(paint(), sys.argv[1] if len(sys.argv) > 1 else 'glitch.webp', 86)
