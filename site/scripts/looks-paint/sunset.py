"""Закат над морем: the sun half under the horizon, a bank of clouds lit pink and gold from below,
hazy islands, a sea that catches a long column of glitter, and a palm leaning in from the right."""
from paint import *

HY = 206          # horizon
SX, SR = 540, 44  # sun


def sky(x, y):
    img = vgrad([(0, '#160f3a'), (0.18, '#2e1752'), (0.36, '#6b2463'), (0.5, '#b8395f'),
                 (0.58, '#e2574f'), (0.62, '#f58a4f'), (HY / H, '#ffd27a')])
    # Warm light pooling around the sun.
    d = np.hypot((x - SX) / 1.6, (y - HY) * 1.15)
    img = add(img, '#ff7a3a', np.exp(-(d / 260) ** 2) * 0.35)
    img = add(img, '#ffd080', np.exp(-(d / 90) ** 2) * 0.4)
    return img


def clouds(img, x, y):
    # Long bands of stratocumulus, lumpy along their tops, flatter underneath.
    band = (np.exp(-((y - 70) / 34) ** 2) * 0.9 + np.exp(-((y - 138) / 20) ** 2) * 0.8
            + np.exp(-((y - 176) / 9) ** 2) * 0.55)
    shape = fbm(x / 210, y / 46, 6, seed=11) * 0.9 + fbm(x / 60, y / 18, 4, seed=12) * 0.25
    dens = np.clip((shape + band - 0.62) * 2.6, 0, 1)
    dens = blur(dens, 1.2)
    # Light comes from the sun below: the lower edge of each cloud glows, the top stays in shadow.
    below = np.roll(dens, -5, axis=0)
    rim = np.clip(dens - below, 0, 1) * 2.2
    toward = np.exp(-((x - SX) / 420) ** 2)
    rim *= 0.45 + 0.9 * toward
    height = np.clip((HY - y) / HY, 0, 1)
    shadow = ramp(height, [(0, '#8a3456'), (0.4, '#5b2454'), (0.75, '#2b1846'), (1, '#1a1236')])
    img = img * (1 - dens[..., None] * 0.95) + shadow * dens[..., None] * 0.95
    img = multiply(img, '#4a2a6a', np.clip(dens - np.roll(dens, 6, axis=0), 0, 1) * 0.5)
    rim_col = ramp(np.clip(toward, 0, 1), [(0, '#ff4f7a'), (0.6, '#ff7f50'), (1, '#ffc060')])
    img = img + rim_col * np.clip(rim, 0, 1.2)[..., None] * 0.55
    # Silver lining right above the sun, and a few thin high streaks.
    img = add(img, '#ffe0a0', np.clip(rim, 0, 1) * np.exp(-((x - SX) / 120) ** 2) * 0.45)
    streak = np.clip(fbm(x / 400, y / 6, 4, seed=13) * 1.6 - 0.6, 0, 1) * np.exp(-((y - 112) / 10) ** 2)
    img = add(img, '#ff9a7a', streak * 0.35)
    return img


def islands(img, x, y):
    out = img
    for base, amp, scale, seed, col, haze, x0, x1 in [
        (HY, 26, 140, 21, '#5a2650', 0.55, -50, 300),
        (HY, 16, 90, 22, '#6e2c55', 0.65, 860, 1250),
        (HY, 9, 60, 23, '#7c3357', 0.7, 680, 820),
    ]:
        xs = np.arange(W, dtype=np.float32)
        env = np.clip(np.minimum(xs - x0, x1 - xs) / 80, 0, 1) ** 0.7
        ridge = base - env * amp * (0.55 + 0.45 * fbm(xs / scale, np.full_like(xs, seed), 4, seed=seed) * 1.6)
        mask = np.clip(y - ridge[None, :] + 0.5, 0, 1) * (y <= HY + 0.5)
        col_arr = rgb(col) * (1 - haze) + np.array([1.0, 0.62, 0.45], np.float32) * haze * 0.6
        out = out * (1 - mask[..., None]) + col_arr * mask[..., None]
    return out


def sun(img, x, y):
    d = np.hypot(x - SX, y - (HY + 10))
    disk = np.clip(SR - d + 0.7, 0, 1) * (y < HY + 0.5)
    limb = np.clip(1 - (d / SR) ** 2, 0, 1) ** 0.4
    col = ramp(limb, [(0, '#ff8a3a'), (0.5, '#ffd27a'), (1, '#fff6d8')])
    img = img * (1 - disk[..., None]) + col * disk[..., None]
    light = disk * 1.0
    img = add(img, '#ffa040', glow(light, (6, 22, 70), (0.5, 0.35, 0.3)) * 0.4)
    return img


def sea(img, x, y):
    dz = np.clip(y - HY, 0, None)
    under = y > HY
    depth = dz / (H - HY)
    base = ramp(depth, [(0, '#e0784f'), (0.06, '#a8385a'), (0.3, '#4a1a4c'), (1, '#0e0820')])
    # Waves: horizontal streaks, squashed toward the horizon.
    sx = 1 + dz * 0.6
    wv = fbm(x / (14 + dz * 1.4), (dz ** 1.35) / 3.2, 5, seed=31)
    wv2 = fbm(x / (40 + dz * 3), (dz ** 1.25) / 7, 4, seed=32)
    crest = np.clip(wv * 1.4 + wv2 * 0.5, -1, 1)
    sky_ref = ramp(np.clip(1 - depth * 2.2, 0, 1), [(0, '#3a1a50'), (0.6, '#b8395f'), (1, '#ffb070')])
    water = base * (0.7 + 0.45 * crest[..., None]) + sky_ref * np.clip(crest, 0, 1)[..., None] * 0.25
    # Glitter: a column under the sun, wider near us, broken into many little flashes.
    width = 16 + dz * 1.05
    col = np.exp(-((x - SX) / width) ** 2)
    flicker = fbm(x / (3 + dz * 0.25), dz ** 1.2 / 1.2, 3, seed=33)
    flash = np.clip((crest * 0.8 + flicker * 0.9) * 2.2 - 0.25, 0, 1) ** 2
    water = water + rgb('#ffc070') * (col * (0.25 + flash * 2.4) * np.exp(-depth * 0.9))[..., None]
    water = water + rgb('#fff4d0') * (col * np.clip(flash - 0.6, 0, 1) * 2)[..., None]
    # A wider, softer smear of warm light on the water.
    water = add(water, '#ff8a5a', np.exp(-((x - SX) / (90 + dz * 2.2)) ** 2) * 0.22 * np.exp(-depth * 2))
    # Haze line on the horizon.
    water = add(water, '#ffc08a', np.exp(-(dz / 3) ** 2) * 0.35)
    return np.where(under[..., None], water, img)


def boat(img):
    # A small sailboat far out, a silhouette against the glare.
    bx, by = 812, HY + 9
    hull = poly([(bx - 14, by - 3), (bx + 15, by - 3), (bx + 10, by + 1), (bx - 10, by + 1)])
    sail = poly([(bx - 1, by - 34), (bx - 1, by - 4), (bx - 16, by - 4)])
    jib = poly([(bx + 1, by - 28), (bx + 1, by - 4), (bx + 11, by - 4)])
    mask = np.clip(hull + sail + jib, 0, 1)
    img = over(img, '#1e0e2a', mask * 0.95)
    # its reflection, broken by the waves
    x, y = grid()
    refl = np.roll(mask[::-1], 2 * by - H + 1, axis=0) if False else None
    shadow = np.exp(-((x - bx) / 8) ** 2) * np.exp(-((y - by - 7) / 5) ** 2) * (np.sin(y * 2.2) > -0.2)
    img = over(img, '#3a1840', shadow * 0.45)
    return img


def palm(img):
    # Trunk leaning in from the right edge, in segments.
    trunk = bezier((1150, 330), (1130, 250), (1080, 150), (1012, 92), 60)
    mask = tapered(trunk, 20, 9)
    rings = lines([[(px - 7, py + 1), (px + 7, py - 2)] for px, py in trunk[::3]], 1.4)
    crown = (1010, 92)
    fronds = []
    r = rng(41)
    for ang, length, droop in [(-170, 150, 40), (-140, 140, 55), (-110, 110, 50), (-75, 100, 45),
                               (-40, 130, 60), (-10, 140, 70), (20, 110, 75), (160, 120, 60),
                               (195, 140, 70), (60, 90, 60)]:
        a = math.radians(ang)
        end = (crown[0] + math.cos(a) * length, crown[1] + math.sin(a) * length * 0.6 + droop)
        mid = (crown[0] + math.cos(a) * length * 0.55, crown[1] + math.sin(a) * length * 0.55 - 18)
        spine = bezier(crown, mid, end, steps=40)
        fronds.append(tapered(spine, 7, 1))
        # leaflets hanging off the spine
        for i in range(3, 39, 2):
            px, py = spine[i]
            tx, ty = spine[min(i + 1, 39)] - spine[i - 1]
            n = math.hypot(tx, ty) or 1
            tx, ty = tx / n, ty / n
            t = i / 40
            L = 30 * math.sin(math.pi * (0.15 + t * 0.85)) + 6
            for side in (-1, 1):
                a = math.atan2(ty, tx) + side * 0.95
                dx, dy = math.cos(a), math.sin(a) + 0.9
                m = math.hypot(dx, dy)
                ex, ey = px + dx / m * L + r.normal(), py + dy / m * L + r.normal()
                fronds.append(tapered([(px, py), ((px + ex) / 2 + tx * 3, (py + ey) / 2 + ty * 3), (ex, ey)], 3.2, 0.4))
    leaves = np.clip(sum(fronds), 0, 1)
    sil = np.clip(mask + leaves, 0, 1)
    img = over(img, '#120a22', sil)
    img = over(img, '#2a1530', np.clip(rings * mask, 0, 1) * 0.5)
    # Warm rim light on the side facing the sun.
    rim = np.clip(sil - np.roll(sil, -2, axis=1), 0, 1) * np.clip(mask * 2, 0, 1)
    img = add(img, '#ff8a4a', rim * 0.35)
    return img


def paint():
    x, y = grid()
    img = sky(x, y)
    img = clouds(img, x, y)
    img = sun(img, x, y)
    img = islands(img, x, y)
    img = sea(img, x, y)
    img = boat(img)
    img = palm(img)
    img = img / (1 + np.clip(img.max(axis=2, keepdims=True) - 1, 0, None))
    img = vignette(img, 0.3)
    img = grain(img, 0.01, 5)
    return np.clip(img, 0, 1)


if __name__ == '__main__':
    import sys
    save(paint(), sys.argv[1] if len(sys.argv) > 1 else 'sunset.webp', 84)
