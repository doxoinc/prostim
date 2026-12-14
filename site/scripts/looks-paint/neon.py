"""Неоновая вывеска: a GAME ON sign on an old brick wall. Bent-glass letters in pink and lime, a gamepad
in cyan between the words with a d-pad, four buttons and two sticks, and the glow spilling onto the bricks.
Writes two pictures: the wall with the sign (the word ON unlit), and the light of ON alone on black,
which the page lays over the wall with a screen blend and makes flicker."""
from paint import *
from PIL import ImageFont

FONT = '/usr/share/fonts/opentype/inter/InterDisplay-Black.otf'
r = rng(5)


def text_mask(text, x, y, size, skew=-0.12):
    im = Image.new('L', (W * SS, H * SS), 0)
    d = ImageDraw.Draw(im)
    font = ImageFont.truetype(FONT, int(size * SS))
    d.text((x * SS, y * SS), text, font=font, fill=255, anchor='ls')
    im = im.transform(im.size, Image.AFFINE, (1, skew, -skew * y * SS, 0, 1, 0), Image.BICUBIC)
    return np.asarray(im.resize((W, H), Image.LANCZOS), np.float32) / 255


def tube(mask, width=1.0):
    """A glass tube bent along the outline of a filled shape."""
    m = blur(mask, width)
    return np.clip(1 - np.abs(m - 0.5) * (5.5 / width), 0, 1)


def ring(cx, cy, rad, width=2.4):
    d = np.hypot(*(np.array(grid()) - np.array([cx, cy])[:, None, None]))
    return np.clip(1 - np.abs(d - rad) / (width / 2), 0, 1)


def gamepad(cx, cy, s=1.0):
    x, y = grid()
    body = np.zeros((H, W), np.float32)
    # A soft union of a wide body and two grips, so the outline flows like bent glass.
    def rrect(x0, y0, x1, y1, rad):
        qx = np.maximum(np.maximum(x0 + rad - x, x - (x1 - rad)), 0)
        qy = np.maximum(np.maximum(y0 + rad - y, y - (y1 - rad)), 0)
        return np.clip(rad - np.hypot(qx, qy) + 0.5, 0, 1)
    body = rrect(cx - 118 * s, cy - 58 * s, cx + 118 * s, cy + 34 * s, 44 * s)
    for side in (-1, 1):
        gx, gy = cx + side * 88 * s, cy + 28 * s
        ang = side * 0.42
        dx, dy = x - gx, y - gy
        u = dx * math.cos(ang) + dy * math.sin(ang)
        v = -dx * math.sin(ang) + dy * math.cos(ang)
        body = np.maximum(body, np.clip(1 - ((u / (40 * s)) ** 2 + (v / (60 * s)) ** 2), 0, 1) * 40)
    body = np.clip(blur(np.clip(body, 0, 1), 6 * s) * 2.2 - 0.6, 0, 1)
    outline = tube(body, 1.3)
    # Shoulder buttons: two short arcs over the top corners.
    sh = np.zeros((H, W), np.float32)
    for side in (-1, 1):
        sx = cx + side * 78 * s
        d = np.hypot((x - sx) / 1.0, (y - (cy - 30 * s)) / 1.0)
        arc = np.clip(1 - np.abs(d - 44 * s) / 1.2, 0, 1) * (y < cy - 62 * s) * (np.abs(x - sx) < 30 * s)
        sh += arc
    # D-pad: the outline of a plus.
    px, py = cx - 66 * s, cy - 14 * s
    plus = np.maximum(rrect(px - 21 * s, py - 7 * s, px + 21 * s, py + 7 * s, 3 * s),
                      rrect(px - 7 * s, py - 21 * s, px + 7 * s, py + 21 * s, 3 * s))
    dpad = tube(plus, 1.0)
    # Face buttons: four small rings in a diamond, each its own colour.
    bx, by = cx + 66 * s, cy - 14 * s
    buttons = [ring(bx + dx * 17 * s, by + dy * 17 * s, 7.5 * s, 2.3) for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0))]
    # Sticks: double rings, the inner one smaller.
    sticks = sum(ring(cx + side * 34 * s, cy + 12 * s, 14 * s, 2.4) + ring(cx + side * 34 * s, cy + 12 * s, 5.5 * s, 2)
                 for side in (-1, 1))
    # Select and start: two little slanted pills.
    pills = lines([[(cx - 22 * s, cy - 28 * s), (cx - 10 * s, cy - 32 * s)], [(cx + 10 * s, cy - 32 * s),
                                                                             (cx + 22 * s, cy - 28 * s)]], 2.4)
    return outline + sh, dpad, buttons, sticks, pills


def light(core, colour, power=1.0):
    """What a lit tube puts out: a white-hot core, the colour around it, and a wide glow."""
    c = rgb(colour)
    hot = np.clip(core, 0, 1)
    out = (c * 0.35 + 0.65)[None, None] * hot[..., None] * 1.6
    out += c * glow(hot, (1.5, 5, 16, 46), (1.3, 0.9, 0.5, 0.3))[..., None] * power
    return out


def wall():
    x, y = grid()
    img = canvas('#140d14')
    row_h, brick_w = 26, 74
    row = np.floor(y / row_h)
    off = (row % 2) * brick_w / 2
    col = np.floor((x + off) / brick_w)
    fx = (x + off) / brick_w - col
    fy = y / row_h - row
    # mortar joints, a little rough
    jitter = fbm(x / 9, y / 9, 3, seed=2) * 0.05
    joint = np.minimum(np.minimum(fx, 1 - fx) * brick_w / row_h, np.minimum(fy, 1 - fy)) + jitter
    brick = np.clip((joint - 0.06) * 18, 0, 1)
    seed = (np.sin(row * 12.9898 + col * 78.233) * 43758.5453) % 1
    tone = 0.55 + 0.45 * seed
    face = ramp(tone, [(0, '#1c0f12'), (0.5, '#28141a'), (1, '#341a1c')])
    grit = fbm(x / 6, y / 6, 4, seed=3) * 0.5 + fbm(x / 40, y / 40, 3, seed=4) * 0.6
    face = face * (0.8 + 0.35 * grit[..., None])
    # chipped corners and a bevel catching light from above
    bevel = np.clip((fy - 0.1) * 6, 0, 1) * np.clip((0.95 - fy) * 6, 0, 1)
    face = face * (0.75 + 0.25 * bevel[..., None])
    mortar = rgb('#16100f') * (0.8 + 0.4 * fbm(x / 4, y / 4, 2, seed=6)[..., None])
    img = face * brick[..., None] + mortar * (1 - brick[..., None])
    # Old paint and soot.
    soot = np.clip(fbm(x / 160, y / 90, 5, seed=8) + 0.1, 0, 1)
    img = img * (1 - soot[..., None] * 0.45)
    # A bump map so the glow rakes across the bricks.
    return img, brick, grit


def paint():
    x, y = grid()
    img, brick, grit = wall()
    cx, cy = 645, 170
    pad_outline, dpad, buttons, sticks, pills = gamepad(cx, cy, 0.95)
    game = tube(text_mask('GAME', 165, 205, 112), 1.4)
    on = tube(text_mask('ON', 817, 205, 112), 1.4)
    # A short underline under the words, the kind sign makers add.
    under = lines([[(195, 228), (457, 228)], [(845, 228), (1025, 228)]], 2.6)

    sign = (light(game, '#ff3fa8', 1.0) + light(under * 0.9, '#ff3fa8', 0.6)
            + light(pad_outline, '#2ee6ff', 1.0) + light(dpad, '#2ee6ff', 0.8) + light(sticks, '#2ee6ff', 0.7)
            + light(pills, '#b37bff', 0.7))
    for b, c in zip(buttons, ('#ffe14a', '#ff4a6a', '#5bff8a', '#5aa8ff')):
        sign += light(b, c, 0.8)
    on_light = light(on, '#b8ff3c', 1.0)

    # Spill: the glow lights up brick faces more than mortar, with a little texture.
    spill = blur(sign + on_light * 0.6, 26)
    img = img + spill * (0.3 + 0.7 * brick[..., None]) * (0.7 + 0.5 * grit[..., None]) * 1.8
    # Unlit glass of ON: grey tubes that only show where light grazes them.
    glass = on * 0.18
    img = img + glass[..., None] * rgb('#9aa69a')
    # Brackets holding the tubes to the wall, and a cable.
    holders = np.zeros((H, W), np.float32)
    for hx in (225, 345, 445, 865, 995):
        holders += ellipse(hx, 236, 3.2)
    cable = lines([bezier((1030, 236), (1110, 250), (1150, 300), (1170, 330))], 3)
    img = over(img, '#08060a', np.clip(holders + cable, 0, 1) * 0.9)
    img = img + sign
    img = vignette(img, 0.45)
    img = grain(img, 0.012, 2)
    base = img / (1 + np.clip(img.max(axis=2, keepdims=True) - 1, 0, None))
    lit = on_light / (1 + np.clip(on_light.max(axis=2, keepdims=True) - 1, 0, None))
    return np.clip(base, 0, 1), np.clip(lit, 0, 1)


if __name__ == '__main__':
    import sys
    out = sys.argv[1] if len(sys.argv) > 1 else 'neon.webp'
    base, lit = paint()
    save(base, out, 84)
    save(lit, out.replace('neon.', 'neon-on.'), 80)
    if out.endswith('.png'):
        both = 1 - (1 - base) * (1 - lit)
        save(both, out.replace('neon.', 'neon-both.'))
