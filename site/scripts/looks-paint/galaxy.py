"""Галактика: a barred spiral seen at an angle. A warm core, blue arms knotted with pink star nurseries,
dark dust lanes along the arms, and a deep field of stars and far galaxies behind it."""
from paint import *


def stars(img, count, seed, size=(0.4, 1.4), bright=(0.3, 1.0), spikes=0):
    r = rng(seed)
    light = np.zeros(img.shape[:2], np.float32)
    colour = np.zeros_like(img)
    xs, ys = r.random(count) * W, r.random(count) * H
    temps = r.random(count)
    palette = [rgb('#9fc3ff'), rgb('#dfe9ff'), rgb('#fff4e0'), rgb('#ffd6a3'), rgb('#ffb28a')]
    for sx, sy, t in zip(xs, ys, temps):
        s = size[0] + (size[1] - size[0]) * r.random() ** 3
        b = bright[0] + (bright[1] - bright[0]) * r.random() ** 2
        x0, x1 = int(max(sx - 6, 0)), int(min(sx + 7, W))
        y0, y1 = int(max(sy - 6, 0)), int(min(sy + 7, H))
        yy, xx = np.mgrid[y0:y1, x0:x1]
        g = np.exp(-((xx - sx) ** 2 + (yy - sy) ** 2) / (2 * s * s)) * b
        c = palette[min(int(t * len(palette)), len(palette) - 1)]
        light[y0:y1, x0:x1] += g
        colour[y0:y1, x0:x1] += g[..., None] * c
    return colour


def paint(cx=740, cy=150, tilt=-0.38, incline=0.42, radius=330):
    x, y = grid()
    img = canvas('#020208')
    # Far background: a faint wash of the galaxy's own light and a few ghostly far galaxies.
    wash = np.clip(fbm(x / 500, y / 500, 4, seed=2) + 0.2, 0, 1)
    img = add(img, '#1a1440', wash * 0.25)
    img = add(img, '#0b2a40', np.clip(fbm(x / 300 + 9, y / 300, 4, seed=3), 0, 1) * 0.3)
    neb = np.clip(fbm(x / 260 + 2, y / 200, 6, seed=4) * 2.2 - 0.15, 0, 1) * np.exp(-((x - 180) / 320) ** 2)
    img = add(img, "#5a2a7a", neb * 0.8)
    img = add(img, "#c04a8a", neb ** 2 * 0.6)

    # Galaxy coordinates: rotate, then stretch the short axis back to a disc.
    dx, dy = x - cx, y - cy
    gx = dx * math.cos(tilt) + dy * math.sin(tilt)
    gy = (-dx * math.sin(tilt) + dy * math.cos(tilt)) / incline
    r = np.hypot(gx, gy) / radius
    theta = np.arctan2(gy, gx)
    pitch = math.radians(16)
    phase = theta - np.log(np.maximum(r, 0.02)) / math.tan(pitch)
    clump = fbm(gx / 40, gy / 40, 5, seed=7)
    arm = ((np.cos(2 * phase) + 1) / 2) ** 3 * (0.75 + 0.5 * clump)
    lane = ((np.cos(2 * (phase + 0.42)) + 1) / 2) ** 8
    disc = np.exp(-r / 0.28) * (r < 1.25)
    reach = np.clip((r - 0.08) * 5, 0, 1)
    bar = np.exp(-((gx / radius) / 0.2) ** 2 - ((gy / radius) / 0.06) ** 2)

    light = disc * (0.25 + 1.6 * arm * reach) + bar * 0.9
    core = np.exp(-(r / 0.06) ** 2) * 1.5 + np.exp(-(r / 0.15) ** 2) * 0.55
    galaxy = ramp(np.clip(r * 1.4, 0, 1), [(0, '#fff1d2'), (0.18, '#ffd9a0'), (0.4, '#b9c6ff'), (1, '#6f8cff')]) * light[..., None]
    galaxy += rgb('#ffe2b0') * core[..., None]
    # Dust: dark lanes on the inner edge of the arms, stronger towards the near side of the disc.
    dust = lane * disc * reach * (0.7 + 0.6 * np.clip(fbm(gx / 25, gy / 25, 4, seed=9) + 0.3, 0, 1))
    near = np.clip(0.5 + gy / radius * 0.8, 0.2, 1)
    galaxy *= (1 - np.clip(dust * 4 * near, 0, 0.95))[..., None]

    # Star nurseries along the arms: small pink knots and blue clusters.
    rr = rng(11)
    knots = np.zeros((H, W), np.float32)
    blues = np.zeros((H, W), np.float32)
    for _ in range(800):
        ang = rr.random() * 2 * math.pi
        rad = 0.15 + rr.random() * 0.85
        ph = ang - math.log(rad) / math.tan(pitch)
        if ((math.cos(2 * ph) + 1) / 2) ** 3 < rr.random() * 0.6 + 0.2:
            continue
        kx = rad * radius * math.cos(ang)
        ky = rad * radius * math.sin(ang) * incline
        px = cx + kx * math.cos(tilt) - ky * math.sin(tilt)
        py = cy + kx * math.sin(tilt) + ky * math.cos(tilt)
        if 0 <= px < W and 0 <= py < H:
            (knots if rr.random() < 0.3 else blues)[int(py), int(px)] += 0.3 + rr.random() * 0.7
    galaxy += rgb('#ff6fae') * blur(knots, 0.9)[..., None] * 4
    galaxy += rgb('#a9c4ff') * blur(blues, 0.8)[..., None] * 3
    galaxy += rgb('#ff7ab8') * blur(knots, 4)[..., None] * 3

    img += galaxy
    img += blur(galaxy, 8) * 0.5 + blur(galaxy, 30) * 0.35
    img += stars(img, 2600, 21, (0.35, 0.9), (0.15, 0.9))
    img += stars(img, 40, 22, (0.8, 1.5), (0.6, 1.6))
    # A few bright foreground stars with soft cross spikes.
    rs = rng(23)
    spikes = np.zeros((H, W), np.float32)
    for _ in range(9):
        sx, sy = rs.random() * W, rs.random() * H
        if abs(sx - cx) < 260 and abs(sy - cy) < 110:
            continue
        L = 4 + rs.random() * 7
        b = 0.35 + rs.random() * 0.5
        x0, x1, y0, y1 = int(max(sx - 3 * L, 0)), int(min(sx + 3 * L, W)), int(max(sy - 3 * L, 0)), int(min(sy + 3 * L, H))
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        ax, ay = np.abs(xx - sx), np.abs(yy - sy)
        spike = np.exp(-ay ** 2 / 0.35) * np.exp(-ax / L) + np.exp(-ax ** 2 / 0.35) * np.exp(-ay / L)
        spike += np.exp(-(ax ** 2 + ay ** 2) / 2.2) * 1.5
        spikes[y0:y1, x0:x1] += spike * b
    img += rgb('#e6eeff') * glow(spikes, (1.2, 4), (0.4, 0.25))[..., None] * 0.8
    img = tonemap(img, 1.25)
    img = grain(img, 0.006, 3)
    return np.clip(img, 0, 1)


if __name__ == '__main__':
    import sys
    save(paint(), sys.argv[1] if len(sys.argv) > 1 else 'galaxy.webp', 88)
