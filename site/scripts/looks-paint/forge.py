"""Кузница искр: inside a smithy at night. A stone forge roaring on the left, an anvil on its stump with
a bar of white-hot steel on it, a fan of sparks thrown off the last blow, tools on the wall, and
everything lit warm from the fire and the metal."""
from paint import *

r = rng(11)


def stone_wall(x, y):
    # Rough stone blocks of uneven size.
    row_h = 46
    row = np.floor(y / row_h)
    widths = 90 + 40 * ((np.sin(row * 7.1) * 0.5 + 0.5))
    off = (np.sin(row * 3.7) * 0.5 + 0.5) * 60
    fx = (x + off) / widths
    col = np.floor(fx)
    fx -= col
    fy = y / row_h - row
    warp = fbm(x / 14, y / 14, 3, seed=3) * 0.06
    edge = np.minimum(np.minimum(fx, 1 - fx) * widths / row_h, np.minimum(fy, 1 - fy)) + warp
    stone = np.clip((edge - 0.04) * 12, 0, 1)
    seed = (np.sin(row * 12.9898 + col * 78.233) * 43758.5453) % 1
    tone = 0.5 + 0.5 * seed
    rough = fbm(x / 8, y / 8, 4, seed=4) * 0.5 + fbm(x / 50, y / 50, 3, seed=5)
    face = ramp(tone, [(0, '#120e0c'), (1, '#1e1916')]) * (0.75 + 0.4 * rough[..., None])
    # light from above-left catches the upper edges of the stones
    bevel = np.clip(1 - fy * 3, 0, 1) * stone
    img = face * stone[..., None] + rgb('#0c0908') * (1 - stone[..., None])
    return img, stone, bevel, rough


def flames(x, y, cx, base, width, height, seed):
    """Tongues of fire: noise rising and narrowing, hottest at the root."""
    u = (x - cx) / width
    v = np.clip((base - y) / height, 0, 1.4)
    rise = fbm(x / 11, (y + seed * 50) / 30, 5, seed=seed) * 0.9 + fbm(x / 5, y / 12, 3, seed=seed + 1) * 0.35
    shape = 1 - np.abs(u) * (1 + v * 1.2) - v * 0.95 + rise * 1.05
    return np.clip(shape * 2.2, 0, 1) * (y < base + 2) * (np.abs(u) < 1.1)


def anvil_shape():
    top = 198
    horn = bezier((650, top), (610, top - 2), (578, top + 2), (566, top + 6), 20)
    horn_under = bezier((566, top + 8), (590, top + 14), (630, top + 22), (668, top + 26), 20)
    pts = [*map(tuple, horn), *map(tuple, horn_under), (700, top + 28), (712, top + 52), (690, 282), (676, 292),
           (874, 292), (860, 282), (838, top + 52), (850, top + 28), (912, top + 24), (918, top + 12), (912, top)]
    return poly(pts), top


def paint():
    x, y = grid()
    img, stone, bevel, rough = stone_wall(x, y)

    # The forge: a stone hearth with an arched mouth on the left, glowing from inside.
    fx, fbase = 300, 252
    hearth = poly([(140, 130), (460, 130), (470, 330), (130, 330)])
    hood = poly([(120, 112), (480, 112), (500, 136), (100, 136)])
    chimney = poly([(200, -10), (400, -10), (440, 112), (160, 112)])
    img = over(img, '#1d1613', np.clip(hearth + chimney, 0, 1))
    img = over(img, '#2a201b', hood)
    blocks = stone_wall(x * 0.8 + 37, y * 0.8 + 11)[1] * 2 - 1
    img = img * (1 + 0.12 * blocks[..., None] * np.clip(hearth + chimney, 0, 1)[..., None])
    img = img * (1 + 0.35 * (rough[..., None] - 0.3) * np.clip(hood + hearth + chimney, 0, 1)[..., None])
    arch_d = np.hypot((x - fx) / 108, (y - 200) / 62)
    opening = np.clip((1 - arch_d) * 40, 0, 1) * (y < 200) + (np.abs(x - fx) < 108) * (y >= 200) * (y < 262)
    opening = blur(opening.astype(np.float32), 0.7)
    img = over(img, '#120402', opening)
    # Coals: a heap of lumps, glowing between them.
    coals = np.zeros((H, W), np.float32)
    lumps = np.zeros((H, W), np.float32)
    for _ in range(140):
        cxl = fx + r.normal(0, 60)
        cyl = 250 - abs(r.normal(0, 10)) + abs(cxl - fx) * 0.05
        rad = r.uniform(4, 9)
        e = ellipse(cxl, cyl, rad, rad * 0.75)
        lumps = np.maximum(lumps, e)
    heap = np.clip(1 - np.abs(x - fx) / 108, 0, 1) * np.clip((y - (238 + np.abs(x - fx) * 0.12)) / 4, 0, 1) * opening
    gaps = np.clip(heap - lumps * 0.85, 0, 1)
    lump_shade = lumps * heap
    img = img * (1 - heap[..., None]) + (rgb('#2a0c04') * lump_shade[..., None]
                                         + rgb('#ff6a18') * gaps[..., None] * 1.8
                                         + rgb('#ffcf6a') * (gaps ** 2)[..., None] * 1.4) * heap[..., None]
    img = add(img, '#ff4a10', blur(lump_shade, 1) * 0.35)
    fire = flames(x, y, fx, 246, 90, 88, 23) * opening
    fire2 = flames(x, y, fx - 40, 246, 50, 60, 25) * opening
    fire3 = flames(x, y, fx + 45, 246, 45, 55, 27) * opening
    heat = blur(np.clip(fire + fire2 * 0.7 + fire3 * 0.7, 0, 1.4), 1.5)
    img = img + ramp(np.clip(heat, 0, 1), [(0, '#000000'), (0.25, '#8a1a04'), (0.55, '#ff5a10'),
                                           (0.8, '#ffb040'), (1, '#fff0c0')]) * np.clip(heat * 1.4, 0, 1)[..., None]
    # Inside walls of the mouth glow orange.
    img = add(img, '#ff5010', opening * np.exp(-((y - 230) / 40) ** 2) * 0.45)
    fire_light = blur(heat + gaps * heap, 1)
    hearth_open = opening

    # The anvil on a wooden stump.
    stump = poly([(700, 290), (850, 290), (858, 330), (692, 330)])
    rings = np.sin(np.hypot(x - 775, (y - 290) * 4) / 3) * 0.5 + 0.5
    img = over(img, '#2b1a10', stump)
    img = multiply(img, '#000000', stump * rings * 0.25)
    anvil, top = anvil_shape()
    shade = np.clip(1 - (y - top) / 95, 0.15, 1) * (0.85 + 0.3 * fbm(x / 5, y / 5, 3, seed=31))
    steel = ramp(shade, [(0, '#0b0b0e'), (0.6, '#24262d'), (1, '#3a3e48')])
    img = img * (1 - anvil[..., None]) + steel * anvil[..., None]
    # Warm light from the forge rakes the left side and the top face; a cold blue rim on the right.
    top_face = anvil * np.clip(1 - (y - top) / 4, 0, 1)
    left_edge = np.clip(anvil - np.roll(anvil, 3, axis=1), 0, 1)
    right_edge = np.clip(anvil - np.roll(anvil, -2, axis=1), 0, 1)
    img = add(img, '#ff8a3a', top_face * 0.9 + left_edge * 0.8)
    img = add(img, '#ff9a4a', anvil * np.exp(-((x - 600) / 120) ** 2) * np.exp(-((y - top - 10) / 18) ** 2) * 0.35)
    img = add(img, '#ffd090', anvil * np.exp(-((x - 760) / 70) ** 2) * np.clip(1 - (y - top) / 10, 0, 1) * 0.8)
    img = add(img, '#5a7aa8', right_edge * 0.25)
    # The hot bar lying on the face, with tongs holding it.
    bar = poly([(706, top - 9), (806, top - 11), (808, top - 1), (708, top + 1)])
    hot = ramp(np.clip((x - 700) / 110, 0, 1), [(0, '#ff5a10'), (0.4, '#ffb030'), (0.8, '#fff0b0'), (1, '#ffe080')])
    img = img * (1 - bar[..., None]) + hot * bar[..., None] * 1.4
    tongs = lines([[(700, top - 6), (640, top - 30), (585, top - 54)], [(700, top - 3), (642, top - 22),
                                                                        (588, top - 40)]], 3.5)
    img = over(img, '#0e0c0c', tongs)
    img = add(img, '#ff9a4a', np.clip(tongs - np.roll(tongs, 2, axis=0), 0, 1) * 0.4)
    bar_light = blur(bar, 0.8)

    # Tools hanging on the wall to the right: a hammer, more tongs, a rasp.
    hooks = []
    for hx, length in ((990, 120), (1040, 140), (1090, 110)):
        hooks.append([(hx, 40), (hx, 40 + length)])
    tools = lines(hooks, [6, 4, 5])
    heads = poly([(970, 150), (1010, 150), (1010, 176), (970, 176)]) + poly([(1080, 150), (1100, 150), (1096, 200),
                                                                            (1084, 200)])
    tongs2 = lines([[(1040, 180), (1028, 205)], [(1040, 180), (1052, 205)]], 4)
    hang = np.clip(tools + heads + tongs2, 0, 1)
    img = over(img, '#0f0b0a', hang * 0.95)
    img = add(img, '#ff7a30', np.clip(hang - np.roll(hang, 2, axis=1), 0, 1) * 0.45)

    # Sparks: particles thrown from the blow, each drawn as a short streak along its arc.
    spark = np.zeros((H, W), np.float32)
    segs, weights = [], []
    for _ in range(230):
        sx0, sy0 = 768 + r.normal(0, 6), top - 10
        side = 1 if r.random() < 0.62 else -1
        ang = -math.pi / 2 + side * r.uniform(0.25, 1.35)
        speed = r.uniform(120, 420)
        t = r.uniform(0.05, 0.75) ** 1.4
        dt = r.uniform(0.02, 0.05)
        def at(tt):
            return (sx0 + math.cos(ang) * speed * tt, sy0 + math.sin(ang) * speed * tt + 380 * tt * tt)
        p0, p1 = at(max(t - dt, 0)), at(t)
        if p1[1] > 300:
            continue
        segs.append([p0, ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2), p1])
        weights.append(max(0.25, 1 - t * 1.1))
    for seg, wgt in zip(segs, weights):
        spark += tapered(seg, 0.3, 1.7) * wgt
    spark = np.clip(spark, 0, 1.5)
    embers = np.zeros((H, W), np.float32)
    for _ in range(90):
        ex, ey = r.uniform(150, 1150), r.uniform(10, 300)
        near = math.exp(-((ex - 760) / 280) ** 2 - ((ey - 180) / 140) ** 2) + math.exp(-((ex - 300) / 160) ** 2)
        if r.random() < near * 0.9 + 0.1:
            embers += ellipse(ex, ey, r.uniform(0.6, 1.6)) * r.uniform(0.4, 1)

    # Light: the fire, the bar and the sparks all light the room.
    light = fire_light * 1.6 + bar_light * 2.2 + spark * 0.2
    room = blur(light, 60) * 6 + blur(light, 20) * 2
    structure = np.clip(hearth + chimney + hood, 0, 1)
    wall_lit = (room * (0.35 + 0.65 * stone + 0.4 * bevel)) * (1 - structure) * (1 - anvil * 0.85) * (1 - stump * 0.7)
    wall_lit += room * structure * (1 - opening) * (0.45 + 0.4 * rough + 0.15 * blocks) * 0.8
    img = img + rgb('#ff7a2a') * wall_lit[..., None] * 0.55
    # Smoke drifting through the light.
    smoke = np.clip(fbm(x / 120, y / 60, 5, seed=41) + 0.1, 0, 1) * np.clip(1 - y / 320, 0, 1)
    img = add(img, '#ff9a5a', smoke * blur(light, 50) * 3)
    img = img + ramp(np.clip(spark, 0, 1), [(0, '#000000'), (0.3, '#ff7a20'), (1, '#fff4c8')]) * np.clip(
        spark, 0, 1)[..., None] * 1.4
    img = add(img, '#ffa040', glow(spark, (2, 6), (0.5, 0.25)) * 0.5)
    img = add(img, '#ffb050', glow(embers, (1.5, 4), (0.6, 0.3)))
    img = add(img, '#ffc060', glow(bar, (3, 12, 36), (0.8, 0.5, 0.3)) * 0.8)
    img = add(img, '#ff8a2a', glow(heat * 0.4, (8, 30), (0.4, 0.3)))
    # Floor.
    img = multiply(img, '#000000', np.clip((y - 292) / 30, 0, 1) * 0.5)
    img = vignette(img, 0.5)
    img = grain(img, 0.012, 4)
    img = img * 1.35
    img = img / (1 + np.clip(img.max(axis=2, keepdims=True) - 1, 0, None))
    return np.clip(img, 0, 1)


if __name__ == '__main__':
    import sys
    save(paint(), sys.argv[1] if len(sys.argv) > 1 else 'forge.webp', 84)
