"""Чёрный мрамор: polished Nero Marquina, deep black with cloudy grey depths, crisp white veins and a thread of gold."""
from paint import *


def paint():
    x, y = grid()
    s = 1 / 260
    # Domain warping gives the stone its folded, flowing grain.
    qx = fbm(x * s, y * s, 5, seed=3)
    qy = fbm(x * s + 5.2, y * s + 1.3, 5, seed=4)
    rx = fbm(x * s + 4 * qx + 1.7, y * s + 4 * qy + 9.2, 6, seed=5)
    ry = fbm(x * s + 4 * qx + 8.3, y * s + 4 * qy + 2.8, 6, seed=6)
    body = fbm(x * s + 3 * rx, y * s + 3 * ry, 6, seed=7)

    img = canvas('#07070a')
    cloud = np.clip(body * 1.2 + 0.35, 0, 1) ** 2
    img = over(img, '#24242b', cloud * 0.6)
    img = over(img, '#12121a', np.clip(-body * 2, 0, 1) * 0.6)
    # Smoke inside the stone: wide, soft, grey drifts that follow the same flow as the veins.
    smoke = np.clip(fbm(x / 180 + rx * 2, y / 90 + ry * 2, 6, seed=8) * 2.2, 0, 1)
    img = over(img, '#3a3a44', smoke * 0.35)
    specks = (rng(2).random((H, W)) > 0.99965).astype(np.float32)
    img = over(img, '#b9b6c0', blur(specks, 0.7) * 0.9)

    # Veins: long folded bands across the slab (a sine of a warped diagonal), so they run like real calcite
    # seams instead of crawling everywhere. A few strong, more faint, and broken hairlines between them.
    warp = fbm(x / 520, y / 520, 4, seed=11) * 0.75 + fbm(x / 120, y / 120, 4, seed=12) * 0.12 + fbm(x / 30, y / 30, 3, seed=13) * 0.025

    def seam(angle, count, sharp, seed, offset=0.0):
        a = math.radians(angle)
        along = (x * math.cos(a) + y * math.sin(a)) / W
        phase = along * count + warp * (0.8 + 0.15 * (seed % 3)) + offset
        d = np.abs(np.sin(phase * math.pi))
        return np.exp(-(d / sharp) ** 2)

    breaks = lambda seed, bias: np.clip(fbm(x / 260, y / 260, 4, seed=seed) * 3 + bias, 0, 1)
    main = seam(32, 2.2, 0.03, 1) * breaks(41, 1.2)
    second = seam(40, 4.4, 0.018, 2, 0.4) * breaks(42, 0.5)
    third = seam(-35, 5.5, 0.012, 4, 0.2) * breaks(43, 0.1)
    crackle = np.exp(-(fbm(x / 110 + warp, y / 110, 5, seed=44) / 0.008) ** 2) * breaks(45, -0.4)
    img = over(img, '#8f8f99', blur(main, 9) * 0.22)  # the seam's milky halo under the polish
    img = over(img, '#9c9aa3', blur(second, 4) * 0.15)
    feather = blur(main, 14) * np.clip(np.abs(fbm(x / 12, y / 50, 3, seed=47)) * 4, 0, 1)
    img = over(img, '#b5b3bb', feather * 0.45)
    img = over(img, '#f6f3ec', main * 0.95)
    img = over(img, '#dedbd4', second * 0.8)
    img = over(img, '#a9a7b0', third * 0.55)
    img = over(img, '#c9c6cf', crackle * 0.5)
    # One thread of gold, like an inlay along a fault.
    gold = seam(36, 1.3, 0.009, 7, 0.65) * breaks(46, 0.6)
    img = over(img, '#6e4f1a', blur(gold, 4) * 0.35)
    img = over(img, '#ffd77e', gold)
    img = add(img, '#ffcf6a', blur(gold, 1.5) * 0.25)

    # Polish: a broad soft reflection of a window and a cool rim from the room.
    band = np.exp(-(((x - 0.62 * W) * 0.55 + (y - 0.5 * H) * 1.0) / 140) ** 2)
    img = add(img, '#cfd6ff', band * 0.06)
    img = add(img, '#ffffff', np.exp(-((y - 6) / 10) ** 2) * 0.05)
    img = vignette(img, 0.45)
    img = grain(img, 0.008, 9)
    return np.clip(img, 0, 1)


if __name__ == '__main__':
    import sys
    save(paint(), sys.argv[1] if len(sys.argv) > 1 else 'marble.webp', 86)
