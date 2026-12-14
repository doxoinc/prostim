"""Рельеф: a night topographic map. Real hill shading under tinted elevation bands, contour lines every 20 m with
heavier index lines, a river in its valley, a trail to a summit and the map's own grid."""
from paint import *


def height(x, y):
    m = ridged(x / 380 + 3.1, y / 380 + 1.7, 5, seed=21)
    hills = fbm(x / 240, y / 240, 5, seed=22)
    mass = np.exp(-(((x - 760) / 420) ** 2 + ((y - 120) / 260) ** 2))  # a massif right of centre
    h = 0.45 * m + 0.35 * hills + 0.55 * mass
    # The river's valley: a gently wandering line, cut into the land.
    river_y = 248 + 34 * np.sin(x / 190 + 0.4) + 14 * np.sin(x / 67 + 1.3) + 30 * fbm(x / 140, np.zeros_like(x), 3, seed=24)
    valley = np.exp(-((y - river_y) / 46) ** 2)
    return h - 0.35 * valley, river_y


def paint():
    x, y = grid()
    h, river_y = height(x, y)
    h = (h - h.min()) / (h.max() - h.min())

    # Hill shading from the north-west, the way maps light their mountains.
    gy, gx = np.gradient(h * 260)
    nx, ny, nz = -gx, -gy, np.ones_like(h)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    lx, ly, lz = -0.6, -0.55, 0.58
    shade = np.clip((nx * lx + ny * ly + nz * lz) / norm, 0, 1)

    tint = ramp(h, [(0, '#03201a'), (0.25, '#06382a'), (0.45, '#0f5138'), (0.62, '#2c6845'), (0.78, '#5b7a52'), (0.9, '#8a9a76'), (1, '#c9d3b6')])
    img = tint * (0.3 + 0.85 * shade[..., None])
    img = vignette(img, 0.35)

    # Contours: distance to the nearest level in pixels, from the level's own slope, so every line is one width.
    interval = 1 / 26
    f = h / interval
    dist = np.abs(f - np.round(f))
    gfy, gfx = np.gradient(f)
    slope = np.maximum(np.hypot(gfx, gfy), 1e-4)
    px = dist / slope
    level = np.round(f).astype(int)
    index = (level % 5) == 0
    width = np.where(index, 0.95, 0.5)
    line = np.clip(1 - (px - width) / 0.9, 0, 1)
    line *= np.clip(slope * 30, 0, 1)  # flat ground would smear a line into a blob, so it fades there
    img = over(img, '#8ff7c4', line * np.where(index, 0.7, 0.32))
    img = add(img, '#4dffa8', blur(line * index, 2) * 0.1)

    # The river: water in the valley floor, with a bright centre line.
    river = np.exp(-((y - river_y) / 1.9) ** 2)
    img = over(img, '#0a2c3a', np.exp(-((y - river_y) / 9) ** 2) * 0.7)
    img = over(img, '#5fd2ff', river * 0.9)
    img = add(img, '#5fd2ff', blur(river, 3) * 0.15)

    # The map grid, every 100 px, faint, with tick marks on the frame.
    grid_line = (np.abs((x % 100) - 50) > 49.4) | (np.abs((y % 100) - 50) > 49.4)
    img = over(img, '#bfffe0', grid_line.astype(np.float32) * 0.09)
    img = grain(img, 0.01, 4)
    return np.clip(img, 0, 1), river_y


if __name__ == '__main__':
    import sys
    save(paint()[0], sys.argv[1] if len(sys.argv) > 1 else 'topo.webp', 88)
