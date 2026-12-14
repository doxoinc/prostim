"""Карбон: 2×2 twill carbon fibre under a deep clear coat. Each tow is a bundle of fibres with its own sheen,
so the weave flips between light and dark as the surface curves away from the light."""
from paint import *


def paint():
    x, y = grid()
    cell = 15.0
    # The panel bends gently, so the weave is laid on slightly curved coordinates.
    bx = x + 10 * np.sin(y / 140) + 6 * fbm(x / 300, y / 300, 2, seed=3) * 10
    by = y + 4 * np.sin(x / 260)
    i = np.floor(bx / cell)
    j = np.floor(by / cell)
    u = bx / cell - i  # across the cell, 0..1
    v = by / cell - j
    warp_on_top = ((i + j) % 4) < 2  # 2×2 twill: the diagonal steps

    # A tow is a flat ribbon: bright in the middle, rolling into shade at its edges, with a dark gap between tows.
    across = np.where(warp_on_top, v, u)
    along = np.where(warp_on_top, bx, by)
    roll = np.sin(np.clip(across, 0, 1) * math.pi) ** 0.35
    gap = 0.3 + 0.7 * np.clip(np.minimum(across, 1 - across) * 9, 0, 1)
    # The tow dips under the crossing tow at its ends.
    ends = np.where(warp_on_top, u, v)
    ends = (i + j) % 2 == 0
    dip_coord = np.where(warp_on_top, ((bx / cell) % 2) / 2, ((by / cell) % 2) / 2)
    dip = 0.7 + 0.3 * np.sin(dip_coord * math.pi) ** 0.4

    # Fibres: fine streaks along the tow, each a slightly different brightness.
    fib = np.where(warp_on_top, noise(bx / 30, by * 1.2, seed=11), noise(bx * 1.2, by / 30, seed=12))
    fib2 = np.where(warp_on_top, noise(bx / 8, by * 3.2, seed=13), noise(bx * 3.2, by / 8, seed=14))

    # Anisotropic sheen: horizontal tows catch a light that drifts across the panel, vertical ones the opposite.
    light = 0.5 + 0.5 * np.sin((x / W) * 4.2 + (y / H) * 1.6 + 0.6)
    sheen = 0.3 + 0.7 * np.where(warp_on_top, light, 1 - light) ** 1.3
    base = (0.06 + 0.30 * sheen * roll * dip) * (1 + 0.35 * fib + 0.25 * fib2)
    base *= gap
    base = np.clip(base, 0, 1)
    img = np.stack([base * 0.92, base * 0.95, base * 1.08], -1)  # carbon reads faintly cool

    # Clear coat: depth darkens the far side, a soft reflection of a long strip light lies across the top.
    depth = 0.85 + 0.15 * np.clip(1 - y / H, 0, 1)
    img *= depth[..., None]
    strip = np.exp(-((y - 54 - x * 0.06) / 22) ** 2) * np.clip(1 - np.abs(x / W - 0.45) * 1.6, 0, 1)
    img = add(img, '#e8eeff', strip * 0.16)
    img = add(img, '#ffffff', np.exp(-((y - 50 - x * 0.06) / 3.5) ** 2) * np.clip(1 - np.abs(x / W - 0.45) * 2.2, 0, 1) * 0.12)
    img = vignette(img, 0.5)
    img = grain(img, 0.006, 5)
    return np.clip(img, 0, 1)


if __name__ == '__main__':
    import sys
    save(paint(), sys.argv[1] if len(sys.argv) > 1 else 'carbon.webp', 88)
