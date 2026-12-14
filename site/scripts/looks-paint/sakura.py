"""Сакура: a spring dusk. A big pale moon, misty mountains and a lake far off, and two old cherry
branches reaching in from the corners, heavy with hundreds of five-petal blossoms."""
from paint import *

r = rng(7)


def branch(pts_out, x, y, ang, length, width, depth, tips):
    """One limb: a slightly wandering stroke, then two or three smaller limbs off its end and sides."""
    pts = [(x, y)]
    a = ang
    steps = 8
    for i in range(steps):
        a += r.normal(0, 0.16)
        x += math.cos(a) * length / steps
        y += math.sin(a) * length / steps
        pts.append((x, y))
    pts_out.append((pts, width, width * 0.62))
    if depth == 0 or width < 1.2:
        tips.append((x, y))
        return
    kids = 2 if depth > 2 else 3
    for k in range(kids):
        spread = r.uniform(0.3, 0.75) * (1 if k % 2 else -1)
        start = pts[-1] if k == 0 else pts[r.integers(3, steps)]
        branch(pts_out, start[0], start[1], a + spread + r.normal(0, 0.1), length * r.uniform(0.55, 0.78),
               width * 0.62, depth - 1, tips)
    # a few twigs along the way carry flowers too
    for i in range(2, steps, 3):
        tips.append(pts[i])


def flowers(centres, size, w=W, h=H):
    """Five-petal blossoms drawn at 4x: returns masks for petal tones and for the centres."""
    layers = [Image.new('L', (w * SS, h * SS), 0) for _ in range(4)]
    draws = [ImageDraw.Draw(im) for im in layers]
    for cx, cy in centres:
        s = size * r.uniform(0.6, 1.15)
        rot = r.uniform(0, 2 * math.pi)
        tone = r.integers(0, 3)
        squash = r.uniform(0.55, 1.0)       # flowers seen at an angle
        tilt = r.uniform(0, math.pi)
        for p in range(5):
            a = rot + p * 2 * math.pi / 5
            pts = []
            for t in np.linspace(0, 2 * math.pi, 18):
                # a petal: an egg shape with a little notch at its tip
                px = (math.cos(t) * 0.5 + 0.55) * s
                py = math.sin(t) * 0.34 * s * (1 - 0.25 * max(0, math.cos(t)) ** 8)
                if math.cos(t) > 0.97:
                    px -= 0.12 * s
                qx = px * math.cos(a) - py * math.sin(a)
                qy = px * math.sin(a) + py * math.cos(a)
                ux = qx * math.cos(tilt) - qy * math.sin(tilt)
                uy = (qx * math.sin(tilt) + qy * math.cos(tilt)) * squash
                vx = ux * math.cos(-tilt) - uy * math.sin(-tilt)
                vy = ux * math.sin(-tilt) + uy * math.cos(-tilt)
                pts.append(((cx + vx) * SS, (cy + vy) * SS))
            draws[tone].polygon(pts, fill=255)
        rr = s * 0.16 * SS
        draws[3].ellipse([cx * SS - rr, cy * SS - rr, cx * SS + rr, cy * SS + rr], fill=255)
    return [np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255 for im in layers]


def tree_layer(img, roots, size, cols, depth_haze=0.0):
    strokes, tips = [], []
    for x, y, ang, length, width, depth in roots:
        branch(strokes, x, y, ang, length, width, depth, tips)
    wood = np.clip(sum(tapered(p, w0, w1) for p, w0, w1 in strokes), 0, 1)
    bark_shade = fbm(*grid(), 3, seed=5)
    img = over(img, cols['wood'], wood)
    # moonlit top edge of the bark
    top = np.clip(wood - np.roll(wood, 2, axis=0), 0, 1)
    img = add(img, cols['bark_light'], top * 0.35)
    img = multiply(img, '#000000', wood * np.clip(bark_shade, 0, 1) * 0.25)
    # Blossom clusters around the tips.
    centres = []
    for tx, ty in tips:
        for _ in range(r.integers(4, 9)):
            centres.append((tx + r.normal(0, size * 1.6), ty + r.normal(0, size * 1.3)))
    back = flowers(centres[::2], size * 0.9)
    front = flowers(centres[1::2], size)
    for layer, dim in ((back, 0.78), (front, 1.0)):
        for tone, col in enumerate(cols['petals']):
            c = rgb(col) * dim
            img = over(img, c, layer[tone])
            # soft pink glow of the petals
        petals = np.clip(layer[0] + layer[1] + layer[2], 0, 1)
        img = multiply(img, cols['petal_shadow'], (petals - blur(petals, 1.5)).clip(0, 1) * 0.0)
        img = over(img, cols['centre'], layer[3] * 0.85)
        img = add(img, '#ffd0e0', blur(petals, 6) * 0.08 * dim)
    return img


def paint():
    x, y = grid()
    img = vgrad([(0, '#1d1a46'), (0.3, '#3e3470'), (0.55, '#8a69a8'), (0.72, '#d99bb8'), (0.82, '#f5c3c5'),
                 (1, '#f0b8c8')])
    # Moon with a halo.
    mx, my, mr = 560, 86, 44
    d = np.hypot(x - mx, y - my)
    img = add(img, '#ffe9f0', np.exp(-(d / 160) ** 2) * 0.25 + np.exp(-(d / 70) ** 2) * 0.2)
    disk = np.clip(mr - d + 0.7, 0, 1)
    maria = np.clip(fbm(x / 26, y / 26, 4, seed=8) * 1.2, 0, 1)
    moon = ramp(maria, [(0, '#fff8f0'), (1, '#e8d6dc')])
    img = img * (1 - disk[..., None]) + moon * disk[..., None]
    # Stars in the upper sky.
    s = r.random((H, W)) > 0.9988
    img = add(img, '#ffffff', blur(s.astype(np.float32) * (y < 150), 0.6) * 3 * np.clip(1 - y / 160, 0, 1))
    # Mountains in layers of mist.
    xs = np.arange(W, dtype=np.float32)
    for base, amp, scale, seed, col, mist in [(214, 70, 260, 2, '#9a7cb4', 0.6), (240, 48, 150, 3, '#6e5a98', 0.5),
                                              (264, 30, 90, 4, '#463c78', 0.4)]:
        ridge = base - amp * np.clip(ridged(xs / scale, np.full_like(xs, seed * 3.1), 5, seed=seed), 0, 1)
        m = np.clip(y - ridge[None, :] + 0.5, 0, 1)
        img = over(img, col, m)
        img = add(img, '#f6c8d8', m * np.exp(-((y - ridge[None, :]) / 6) ** 2) * 0.1)
        fog = np.clip(fbm(x / 220, y / 30, 4, seed=seed + 10) + 0.3, 0, 1)
        img = over(img, '#f0bccf', np.exp(-((y - base - 6) / 18) ** 2) * fog * mist)
    # A still lake with the moon's reflection.
    lake = y > 286
    refl = np.exp(-((x - mx) / 20) ** 2) * (np.sin(y * 1.7 + fbm(x / 30, y / 3, 3, seed=1) * 4) > 0.2)
    img = np.where(lake[..., None], img * 0.75 + rgb('#2c2658') * 0.25, img)
    img = add(img, '#fff0f4', refl * lake * 0.35)
    # Out-of-focus blossoms floating in the air.
    bok = np.zeros((H, W), np.float32)
    for _ in range(46):
        bx, by, br = r.random() * W, r.random() * H, r.uniform(4, 12)
        bok += ellipse(bx, by, br) * r.uniform(0.2, 0.55)
    img = add(img, '#ffb6d0', blur(bok, 2.5) * 0.45)
    cols = dict(wood='#2b1826', bark_light='#c79ab8', petals=['#ffd5e4', '#f7aac8', '#ffeef4'],
                petal_shadow='#b0587e', centre='#c2386e')
    img = tree_layer(img, [(-20, -10, 0.3, 300, 24, 5), (-30, 150, -0.05, 190, 14, 4)], 9, cols)
    img = tree_layer(img, [(1230, 340, -2.3, 250, 26, 5), (1230, 40, 2.95, 170, 14, 4)], 9, cols)
    img = vignette(img, 0.3)
    img = grain(img, 0.008, 3)
    return np.clip(img, 0, 1)


if __name__ == '__main__':
    import sys
    save(paint(), sys.argv[1] if len(sys.argv) > 1 else 'sakura.webp', 84)
