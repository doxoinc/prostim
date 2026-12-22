"""A little country that stands on the phone's glass: cliffs, a river with a fall, a wood, a bridge, houses, a lighthouse."""
from lib import *

W, L = 4.62, 10.2                                             # the glass it stands on
def _s(x, a, b): k = np.clip((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k)
_g = np.random.default_rng(11).random((4, 64, 64))
def nz(x, y, f=1.0, layer=0):
    """Smooth value noise for whole arrays."""
    x, y = np.asarray(x) * f + 40.3, np.asarray(y) * f + 71.7; i, j = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x - i, y - j; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v); g = _g[layer]
    return (g[i % 64, j % 64] * (1 - u) + g[(i + 1) % 64, j % 64] * u) * (1 - v) + (g[i % 64, (j + 1) % 64] * (1 - u) + g[(i + 1) % 64, (j + 1) % 64] * u) * v
def fbm(x, y, f=1.0, o=4, layer=0): return sum(nz(x, y, f * 2 ** k, (layer + k) % 4) * .5 ** k for k in range(o)) / (2 - .5 ** (o - 1))
def river(x): return -1.25 + .42 * np.sin(x * 1.25 + .4) + .12 * np.sin(x * 3.1)
TOP = (.62, 2.75)
PATH = [(-.25, -5.0), (-.35, -4.2), (.15, -3.3), (.35, -2.4), (.3, -1.35), (.25, -.45), (-.45, .25), (-1.15, 1.05), (-1.3, 2.05), (-.85, 2.95), (-.2, 3.5), (.45, 3.35), (.62, 2.75)]
def spline(P, n=240):
    P = np.array([P[0]] + P + [P[-1]], float); out = []
    for i in range(len(P) - 3):
        a, b, c, d = P[i:i + 4]
        for t in np.linspace(0, 1, n // (len(P) - 3), endpoint=False): out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [P[-2]])
TRAIL = spline(PATH)
def off_trail(x, y): return np.min(np.stack([np.hypot(x - a, y - b) for a, b in TRAIL[::3]]), 0)
def raw(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float); wx, wy = x + (fbm(x, y, 1.3) - .5) * .7, y + (fbm(x, y, 1.3, layer=2) - .5) * .7
    h = .34 + .16 * (fbm(x, y, .8) - .3) + .26 * _s(y, -.9, .2)
    d = np.hypot((wx - TOP[0]) / 1.9, (wy - TOP[1]) / 2.0); hill = np.clip(1.12 - d, 0, 1) * 2.55
    d2 = np.hypot((wx + 1.55) / .9, (wy - 4.0) / 1.1); hill = np.maximum(hill, np.clip(1.05 - d2, 0, 1) * 1.7)
    d3 = np.hypot((wx - 1.75) / .8, (wy + 3.1) / .9); hill = np.maximum(hill, np.clip(1 - d3, 0, 1) * .85)
    q = hill / .52; k = np.floor(q); hill = (k + _s(q - k, .62, .97)) * .52 + (q - k) * .035
    h = h + hill; r = np.abs(y - river(x)); h = h * (1 - _s(-r, -.62, -.3)) + (-.02) * _s(-r, -.62, -.3)
    return h
def height(x, y): return raw(x, y)
def ground(x, y): return float(raw(np.array([x]), np.array([y]))[0])
WATER = .15

def terrain(parent):
    nx, ny = 420, 900; x = np.linspace(-W / 2, W / 2, nx); y = np.linspace(-L / 2, L / 2, ny); X, Y = np.meshgrid(x, y); Z = raw(X, Y)
    gy, gx = np.gradient(Z, y, x); slope = np.hypot(gx, gy); t = off_trail(X.ravel(), Y.ravel()).reshape(X.shape); on = 1 - _s(t, .13, .21); on *= Z > WATER - .02
    Z -= on * .035 * (slope < 1.2); rock = _s(slope, .75, 1.5); lay = np.sin(Z * 46 + fbm(X, Y, 3) * 9) * .5 + fbm(X * 3, Z * 12 + Y * 3, 2.0, 3)
    nrm = np.stack([-gx, -gy, np.ones_like(gx)], -1); nrm /= np.linalg.norm(nrm, axis=-1)[..., None]; push = rock * (lay - .5) * .085 + (1 - rock) * (fbm(X, Y, 9, 3) - .5) * .02
    P = np.stack([X, Y, Z], -1) + nrm * push[..., None]
    m_edge = np.maximum(np.abs(X) - (W / 2 - .012), np.abs(Y) - (L / 2 - .012)) > 0; P[..., 0] = np.clip(P[..., 0], -W / 2, W / 2); P[..., 1] = np.clip(P[..., 1], -L / 2, L / 2)
    # Rounded like the glass below it: whatever is outside the corner is pulled onto its curve.
    r = .62; cx, cy = np.abs(P[..., 0]) - (W / 2 - r), np.abs(P[..., 1]) - (L / 2 - r); far = np.hypot(np.maximum(cx, 0), np.maximum(cy, 0)); k = np.where((cx > 0) & (cy > 0) & (far > r), r / np.maximum(far, 1e-6), 1)
    P[..., 0] = np.where(k < 1, np.sign(P[..., 0]) * ((W / 2 - r) + cx * k), P[..., 0]); P[..., 1] = np.where(k < 1, np.sign(P[..., 1]) * ((L / 2 - r) + cy * k), P[..., 1])
    V_ = P.reshape(-1, 3); i = np.arange(nx * ny).reshape(ny, nx); F = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    ring = np.concatenate([i[0, :], i[1:, -1], i[-1, -2::-1], i[-2:0:-1, 0]]); base = len(V_); steps = 14; walls, faces = [], []; n = len(ring)
    for s in range(1, steps + 1): w = V_[ring].copy(); w[:, 2] *= 1 - s / steps; wob = (nz(w[:, 0] * 6 + w[:, 1] * 6, w[:, 2] * 14, 1.5) - .5) * .05 * (s < steps); c = w[:, :2] / np.linalg.norm(w[:, :2], axis=1)[:, None]; w[:, :2] += c * (wob - .015)[:, None]; walls.append(w)
    prev = ring
    for s in range(steps): cur = base + s * n + np.arange(n); faces.append(np.stack([prev, cur, np.roll(cur, -1), np.roll(prev, -1)], -1)); prev = cur
    V2 = np.concatenate([V_] + walls); F2 = np.concatenate([F] + faces); z = np.zeros(len(V2)); A = lambda q, side: np.concatenate([q.ravel(), np.full(steps * n, side)])
    m = Mat('land', rough=.85); r_, p_, sd = m.attr('rock'), m.attr('path'), m.attr('side'); co = m.coord('Object'); zz = m.xyz(co)[2]; n1, n2 = m.noise(7, 5, .6, co), m.noise(34, 4, .65, co)
    grass = m.mix(n1.step(.35, .65), '#1f7a66', '#4fb79c'); stone = m.mix((n2 * .6 + m.noise(3.2, 4, .6, co, (1, 1, 9)) * .8 - .2).step(.25, .75), '#6f7f7f', '#e4e7e1'); stone = m.mix(m.noise(1.7, 3, .5, co).step(.5, .7) * .55, stone, '#57a694')
    earth = m.mix((zz * 30 + n1 * 7).sin() * .5 + .5, '#5c4a3d', '#a58a6d'); sand = m.mix(n2, '#d9c7a3', '#f6ead0')
    col = m.mix(r_, grass, stone); col = m.mix(p_, col, sand); col = m.mix(sd, col, earth); wet = zz.step(WATER + .05, WATER - .03) if False else (zz * -1).step(-(WATER + .07), -(WATER - .02)) * (sd * -1 + 1); col = m.mix(wet * .75, col, '#1c5c55')
    m.set(**{'Base Color': col, 'Roughness': wet * -.55 + .86}); m.bump(n2 * .5 + m.voronoi(26, at=co) * .6 * r_ + n1 * .3, .55, .03)
    return quads('land', V2, F2, m, parent, True, dict(rock=A(rock * (1 - on), 0), path=A(on, 0), side=A(z[:nx * ny], 1.0)))

def leaf_mesh(n, spread, size, rng, center=(0, 0, 0), squash=1.0, hollow=.55):
    """n little folded leaves in a ball, darker inside."""
    d = rng.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; r = spread * (hollow + (1 - hollow) * rng.random(n) ** .5); c = d * r[:, None]; c[:, 2] *= squash; c += np.array(center)
    a = d + rng.normal(size=(n, 3)) * .55; a /= np.linalg.norm(a, axis=1)[:, None]; b = np.cross(a, rng.normal(size=(n, 3))); b /= np.linalg.norm(b, axis=1)[:, None]; s = size * (.7 + .6 * rng.random(n)); u, v, w = b * s[:, None], np.cross(a, b) * s[:, None] * .5, a * s[:, None] * .22
    V_ = np.stack([c - u, c + v * .9 + w, c + u, c - v * .9 + w, c + w * -.2], 1).reshape(-1, 3); i = np.arange(n)[:, None] * 5; F = np.concatenate([i + np.array([[0, 4, 1]]), i + np.array([[1, 4, 2]]), i + np.array([[2, 4, 3]]), i + np.array([[3, 4, 0]])])
    return V_, F, np.repeat(np.clip((np.linalg.norm(c - np.array(center), axis=1) / spread - .5) * 2, 0, 1), 5), np.repeat(rng.random(n), 5)
def foliage(name, a, b, c):
    m = Mat(name, rough=.5, spec=.35); o, r = m.attr('out'), m.attr('var'); col = m.mix(o, a, m.mix(r, b, c)); m.set(**{'Base Color': col}); return thin(m, .3, m.mix(.4, col, '#c8ffe6'))
def trees():
    bark = Mat('bark', '#6b5140', .9); bark.set(**{'Base Color': bark.mix(bark.noise(30, 4, .6, stretch=(1, 1, .15)), '#4a372b', '#a78a72')}); bark.bump(bark.noise(40, 4, .6, stretch=(1, 1, .12)), .8, .01)
    kinds = [foliage('leaf-a', '#0f4a40', '#2f9c86', '#6fd6c0'), foliage('leaf-b', '#17584a', '#58c3a8', '#a9ecd9'), foliage('leaf-c', '#0c3b38', '#1f7d72', '#3fae9c')]; out = []
    for k in range(3):
        rng = np.random.default_rng(20 + k); parts = [tube([(0, 0, -.05), (.012, 0, .12), (-.012, .01, .26), (.01, 0, .42)], .026, bark, radii=[1.5, 1, .8, .4], res=3)]; vs, fs, os_, rs = [], [], [], []; n0 = 0
        blobs = [((0, 0, .52), .2)] + [((math.cos(a) * .13, math.sin(a) * .13, .36 + .07 * rng.random()), .13 + .03 * rng.random()) for a in np.linspace(0, 2 * PI, 6)[:-1] + rng.random()] + [((.05, -.03, .68), .12)]
        for c, r in blobs:
            parts.append(tube([(0, 0, .18), (c[0] * .5, c[1] * .5, (c[2] + .2) / 2), c], .011, bark, radii=[1.2, .8, .3], res=2)); a = leaf_mesh(520, r, .021, rng, c, .85); vs.append(a[0]); fs.append(a[1] + n0); os_.append(a[2]); rs.append(a[3]); n0 += len(a[0])
        parts.append(quads('leaves', np.concatenate(vs), np.concatenate(fs), kinds[k], attrs=dict(out=np.concatenate(os_), var=np.concatenate(rs)))); out.append(join(parts, f'tree{k}'))
    for k in range(2):                                         # firs: whorls of boughs with needles
        rng = np.random.default_rng(40 + k); parts = [tube([(0, 0, -.05), (0, 0, .4), (0, 0, .84)], .013, bark, radii=[1.5, .8, .1], res=3)]; vs, fs, os_, rs = [], [], [], []; n0 = 0
        for lev in np.linspace(.1, .84, 19):
            R = .235 * (1 - lev / .88) ** .9 + .014; cnt = max(6, int(17 * R / .235))
            for a in np.linspace(0, 2 * PI, cnt, endpoint=False) + rng.random() * 3:
                m = max(6, int(24 * R / .235)); s = np.linspace(.08, 1, m); base = np.stack([np.cos(a) * s * R, np.sin(a) * s * R, lev - .1 * s ** 1.5 * R / .2 + .012 * s], 1)
                for side in (-1, 1, 0):
                    dr = np.array([math.cos(a + side * .95), math.sin(a + side * .95), .12 if side else .5]); ln = .046 * (1.12 - s * .8) + .012; tip = base + dr * ln[:, None]; wv = np.array([-dr[1], dr[0], 0]) * .0085
                    vs.append(np.stack([base - wv, base + wv, tip], 1).reshape(-1, 3)); fs.append(np.arange(3 * m).reshape(-1, 3) + n0); n0 += 3 * m; os_.append(np.repeat(s, 3)); rs.append(np.repeat(rng.random(m), 3))
        parts.append(quads('needles', np.concatenate(vs), np.concatenate(fs), kinds[2 - k], attrs=dict(out=np.concatenate(os_), var=np.concatenate(rs)))); out.append(join(parts, f'fir{k}'))
    return out
def tufts():
    m = Mat('grass', rough=.5); h, r = m.attr('out'), m.attr('var'); i = m.rand(); col = m.mix(h, '#1d6b5a', m.mix(i, '#4fc2a5', '#a5ecd6')); col = m.mix(r.gt(.93) * .6, col, '#e9e2b0'); m.set(**{'Base Color': col}); thin(m, .32, m.mix(.4, col, '#d6ffea')); out = []
    for k in range(3):
        rng = np.random.default_rng(60 + k); vs, fs, hs, rs = [], [], [], []; n0 = 0
        for b in range(12):
            a, lean, ln, w = rng.random() * 6.28, .25 + .5 * rng.random(), .07 + .06 * rng.random(), .0042; o = np.array([rng.normal() * .022, rng.normal() * .022, 0]); d = np.array([math.cos(a), math.sin(a), 0]); sd = np.array([-d[1], d[0], 0]) * w; q = rng.random()
            for s in range(4): t = s / 3; c = o + d * lean * ln * t * t + np.array([0, 0, ln * t * (1 - .2 * lean * t)]); vs += [c - sd * (1 - t * .92), c + sd * (1 - t * .92)]; hs += [t, t]; rs += [q, q]
            fs += [(n0 + 2 * s, n0 + 2 * s + 1, n0 + 2 * s + 3, n0 + 2 * s + 2) for s in range(3)]; n0 += 8
        out.append(quads(f'tuft{k}', vs, fs, m, smooth=True, attrs=dict(out=hs, var=rs)))
    return out
def flowers():
    stem = Mat('stem', '#2c8f79', .6); out = []
    for k, (p, c) in enumerate((('#ffffff', '#f0c25a'), ('#f3cf74', '#fff6da'), ('#bff3e4', '#ffffff'))):
        pm, cm = thin(Mat(f'petal{k}', p, .45), .3, p), Mat(f'eye{k}', c, .6); parts = [tube([(0, 0, 0), (.004, 0, .05), (0, 0, .1)], .0022, stem, res=1), ball(.0085, cm, loc=(0, 0, .103), sub=2)]
        for i in range(6):
            a = i * PI / 3; q = ball(.013, pm, sub=2); q.data.transform(Matrix.Scale(.22, 4, (0, 0, 1)) @ Matrix.Scale(.6, 4, (0, 1, 0))); q.data.transform(Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((.018, 0, .1)) @ Matrix.Rotation(-.35, 4, 'Y')); parts.append(q)
        out.append(join(parts, f'flower{k}'))
    return out
def stones(m=None):
    m = m or Mat('stone', rough=.8); n1 = m.noise(6, 5, .6); m.set(**{'Base Color': m.mix(n1, '#7f8d8c', '#eef0ea')}); m.bump(m.noise(18, 5, .6) + m.voronoi(9) * .5, .5, .02); out = []
    for k in range(4):
        o = ball(.1, m, sub=4, name=f'stone{k}')
        for v in o.data.vertices: c = v.co.normalized(); q = mnoise.noise(c * 1.6 + Vector((k * 5, 0, 0))) * .4 + abs(mnoise.noise(c * 3.7 + Vector((0, k * 3, 0)))) * -.2; v.co = c * .1 * (1 + q); v.co.z *= .72
        o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=.7); out.append(o)
    return out

def lighthouse(parent=None):
    g = empty('lighthouse', parent=parent); wh, mt, ro = Mat('lh-white', '#fbfbf7', .42, coat=.4), Mat('lh-mint', '#3fb5a2', .38, coat=.5), Mat('lh-roof', '#1c5f57', .35, coat=.6); ir = Mat('lh-iron', '#2b3836', .4, .8); gl = Mat('lh-glass', '#ffffff', .03, trans=1., ior=1.35); la = Mat('lh-lamp', '#ffedb8', .5, emit=26., glow='#ffd98a')
    for i in range(5): z0, z1 = i * .19, (i + 1) * .19; r = lambda z: .165 - z * .062; o = lathe(rounded([(0, z0), (r(z0), z0), (r(z1), z1), (0, z1)], .006), 48, wh if i % 2 == 0 else mt, g)
    lathe(rounded([(0, -.04), (.215, -.04), (.215, .0), (.19, .012), (.19, .03), (0, .03)], .01), 48, wh, g); lathe(rounded([(0, .95), (.17, .95), (.175, .975), (.17, .99), (0, .99)], .006), 48, ir, g)
    for i in range(20): a = i * PI / 10; tube([(math.cos(a) * .162, math.sin(a) * .162, .99), (math.cos(a) * .162, math.sin(a) * .162, 1.06)], .0032, ir, g, 2, smooth_=False)
    for z in (1.025, 1.06): tube([(math.cos(a) * .162, math.sin(a) * .162, z) for a in np.linspace(0, 2 * PI, 40, endpoint=False)], .0036, ir, g, 2, smooth_=False, cyclic=True)
    lathe([(.082, .99), (.082, 1.16)], 32, gl, g); ball(.034, la, g, 24, (0, 0, 1.075))
    for i in range(8): a = i * PI / 4; tube([(math.cos(a) * .085, math.sin(a) * .085, .99), (math.cos(a) * .085, math.sin(a) * .085, 1.16)], .004, ir, g, 2, smooth_=False)
    lathe(rounded([(0, 1.16), (.108, 1.16), (.106, 1.175), (.05, 1.24), (.012, 1.27), (.008, 1.31), (0, 1.315)], .008), 40, ro, g); ball(.012, ir, g, 16, (0, 0, 1.32))
    dm = Mat('lh-door', '#1c5f57', .5); box(.07, .02, .12, .008, 3, dm, g, (0, -.166, .075))
    for z, a in ((.34, .5), (.53, -.6), (.72, .2)): r = .165 - z * .062; w = box(.032, .012, .05, .005, 2, Mat('lh-win', '#ffe9b0', .3, emit=2.2, glow='#ffd98a'), g, (math.sin(a) * r, -math.cos(a) * r, z), (0, 0, a))
    lp = point((0, 0, 1.075), 7, '#ffdc9a', .03, g); return g
def house(k=0, parent=None):
    g = empty('house', parent=parent); wall = Mat(f'wall{k}', ['#fffaf0', '#eaf7f3', '#fbf4e2'][k % 3], .8); wall.bump(wall.noise(40, 4), .2, .004); wood = Mat(f'beam{k}', '#8a6a50', .7); wood.set(**{'Base Color': wood.mix(wood.noise(14, 4, .6, stretch=(1, 1, 8)), '#6b4e3a', '#b18e70')}); tile = Mat(f'tile{k}', ['#1f6f64', '#2f9686', '#3a6d78'][k % 3], .5, coat=.3); lit = Mat(f'lit{k}', '#ffe9b0', .3, emit=3., glow='#ffcf7a')
    w, d, h, rh = .3, .24, .17, .13; mesh('body', [(-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), (-w / 2, d / 2, 0), (-w / 2, -d / 2, h), (w / 2, -d / 2, h), (w / 2, d / 2, h), (-w / 2, d / 2, h), (-w / 2, 0, h + rh), (w / 2, 0, h + rh)], [(0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 9, 5), (3, 0, 4, 8, 7), (4, 5, 9, 8), (6, 7, 8, 9)], wall, False, g)
    ang = math.atan2(rh, d / 2); ln = math.hypot(rh, d / 2) + .035; shingle = box(.036, .044, .008, .003, 1, tile); pos, rot = [], []
    for side in (-1, 1):
        for r in range(6):
            for c in range(10): s = (r + .2) / 6 * ln; pos.append(((c - 4.5 + (r % 2) * .5) * .036, side * (math.cos(ang) * s), h + rh + .012 - math.sin(ang) * s)); rot.append((-side * (ang - .1), 0, 0))
    swarm(f'roof{k}', [shingle], pos, rot, parent=g); box(w + .05, .014, .014, .004, 2, wood, g, (0, 0, h + rh + .016))
    for x in (-w / 2, w / 2):
        for y in (-d / 2, d / 2): box(.016, .016, h, .003, 1, wood, g, (x, y, h / 2))
    box(.06, .012, .105, .004, 2, wood, g, (-.06, -d / 2, .053)); ball(.004, lit, g, 12, (-.042, -d / 2 - .009, .053)); box(.075, .008, .06, .003, 1, lit, g, (.065, -d / 2, .095)); box(.082, .012, .007, .002, 1, wood, g, (.065, -d / 2 - .001, .095)); box(.007, .012, .066, .002, 1, wood, g, (.065, -d / 2 - .001, .095))
    box(.045, .045, .14, .006, 2, Mat(f'chim{k}', '#c9cdc6', .9), g, (.09, .05, h + rh + .02)); return g
def bridge(a, b, parent=None, sag=.1, arch=.16):
    g = empty('bridge', parent=parent); wood = Mat('plank', '#a5825f', .75); wood.set(**{'Base Color': wood.mix(wood.noise(9, 5, .6, stretch=(1, 9, 1)), '#7a5b40', '#d3b18a')}); wood.bump(wood.noise(16, 5, .6, stretch=(1, 12, 1)), .5, .006); rope = Mat('rope', '#e6d9b8', .9); rope.bump(rope.xyz(rope.coord('UV'))[0] * 900, .3, .002)
    A, B = Vector(a), Vector(b); d = B - A; n = 17; ang = math.atan2(d.y, d.x); at = lambda t: A.lerp(B, t) + Vector((0, 0, arch * math.sin(PI * t))); side = Vector((-math.sin(ang), math.cos(ang), 0)) * .15; rng = np.random.default_rng(5)
    for i in range(n): t = (i + .5) / n; p = at(t); s = at(min(1, t + .02)) - at(max(0, t - .02)); box(d.length / n * .84, .33 + rng.random() * .02, .022, .005, 2, wood, g, p, (rng.normal() * .02, -math.atan2(s.z, s.xy.length), ang + rng.normal() * .02))
    for sd in (-1, 1):
        for i in range(6): t = i / 5; p = at(t) + side * sd; box(.024, .024, .2, .005, 2, wood, g, p + Vector((0, 0, .07)))
        tube([tuple(at(t) + side * sd + Vector((0, 0, .155 - .018 * abs(math.sin(PI * t * 5))))) for t in np.linspace(0, 1, 41)], .0065, rope, g, 3, smooth_=False); tube([tuple(at(t) + side * sd * .92 + Vector((0, 0, -.022))) for t in np.linspace(0, 1, 21)], .014, wood, g, 3, smooth_=False)
    return g
def cloud(seed, size=1.0, mat=None, parent=None):
    rng = np.random.default_rng(seed); parts = []
    for i in range(9): x = (i - 4) * .1 + rng.normal() * .02; r = .15 * (1 - (abs(i - 4) / 5.2) ** 2) + .025 * rng.random(); parts.append(ball(r, mat, sub=4, loc=(x, rng.normal() * .035, r * .35)))
    for i in range(6): parts.append(ball(.055 + .03 * rng.random(), mat, sub=3, loc=(rng.uniform(-.32, .32), rng.uniform(-.1, .1), rng.uniform(.0, .06))))
    o = join(parts, f'cloud{seed}', parent); r = modify(o, 'REMESH', mode='VOXEL', voxel_size=.011); modify(o, 'SMOOTH', factor=.7, iterations=22); bake_mesh(o)
    v = np.zeros(len(o.data.vertices) * 3, 'f'); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3); q = np.array([mnoise.fractal(Vector(p) * 7, .7, 2.1, 5) for p in v]); nr = np.zeros(len(v) * 3, 'f'); o.data.vertices.foreach_get('normal', nr); v += nr.reshape(-1, 3) * (q * .009)[:, None]; o.data.vertices.foreach_set('co', v.ravel()); o.data.shade_smooth(); o.scale = (size,) * 3; return o
def cumulus(seed, size=1.0, mat=None, parent=None):
    """A heap of cloud with a flat base: big lobes, puffs on the lobes, small puffs on those, and a curdled skin."""
    rng = np.random.default_rng(100 + seed); parts = []; n = 6; lobes = []
    for i in range(n): u = (i - (n - 1) / 2) / (n / 2); r = (.3 - .17 * u * u) * rng.uniform(.82, 1.12); lobes.append((Vector((u * .52 + rng.normal() * .03, rng.normal() * .07, r * .62)), r))
    lobes.append((Vector((rng.uniform(-.16, .16), .02, .42)), .23)); puffs = list(lobes)
    for lv, (cnt, k) in enumerate(((11, .46), (3, .5))):
        new = []
        for c, r in (lobes if lv == 0 else fresh):
            for _ in range(cnt):
                d = Vector((rng.normal(), rng.normal() - .25, rng.normal() * .8 + .35)).normalized(); q = r * k * rng.uniform(.7, 1.2); p = c + d * (r * .86)
                if p.z > .02: new.append((p, q))
        fresh = new; puffs += new
    for c, r in puffs: parts.append(ball(r, mat, sub=3 if r > .1 else 2, loc=tuple(c)))
    o = join(parts, f'cumulus{seed}', parent); modify(o, 'REMESH', mode='VOXEL', voxel_size=.013); modify(o, 'SMOOTH', factor=.5, iterations=5); bake_mesh(o)
    v = np.zeros(len(o.data.vertices) * 3, 'f'); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3); nr = np.zeros(len(v) * 3, 'f'); o.data.vertices.foreach_get('normal', nr)
    q = np.array([.030 * (.45 - abs(mnoise.noise(Vector(p) * 9))) + .014 * (.45 - abs(mnoise.noise(Vector(p) * 21))) for p in v]); v += nr.reshape(-1, 3) * q[:, None]; v[:, 2] = np.where(v[:, 2] < 0, v[:, 2] * .22, v[:, 2]); o.data.vertices.foreach_set('co', v.ravel()); o.data.shade_smooth(); o.scale = (size,) * 3; return o
def balloon(parent=None):
    g = empty('balloon', parent=parent); m = Mat('envelope', rough=.42, coat=.3); x, y, z = m.xyz(m.coord()); a = m.node('ShaderNodeMath', operation='ARCTAN2'); m.t.links.new(y.s, a.inputs[0]); m.t.links.new(x.s, a.inputs[1]); st = (N(m.t, a.outputs[0]) * (12 / PI)).frac().abs(); k = (N(m.t, a.outputs[0]) * 6).sin().gt(0); m.set(**{'Base Color': m.mix(k, '#fdfdfb', '#4cc0ad')})
    prof = [(.05, -.3), (.085, -.27), (.17, -.14), (.235, 0), (.26, .11), (.24, .22), (.17, .31), (.08, .355), (0, .365)]; P = spline(prof, 60); v, f = [], []; n = 96
    for r, z_ in P: v += [(r * (1 + .022 * abs(math.sin(i / n * PI * 12)) ** .6) * math.cos(2 * PI * i / n), r * (1 + .022 * abs(math.sin(i / n * PI * 12)) ** .6) * math.sin(2 * PI * i / n), z_) for i in range(n)]
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(P) - 1) for i in range(n)]; mesh('env', v, f, m, True, g)
    ws = Mat('wicker', '#b38a5c', .8); ws.bump((ws.xyz(ws.coord())[2] * 500).sin() + (ws.xyz(ws.coord())[0] * 420).sin(), .6, .004); box(.075, .075, .06, .012, 3, ws, g, (0, 0, -.44)); rp = Mat('line', '#e6d9b8', .8)
    for sx in (-1, 1):
        for sy in (-1, 1): tube([(sx * .034, sy * .034, -.41), (sx * .045, sy * .045, -.29)], .0022, rp, g, 1, smooth_=False)
    return g
def water(parent):
    m = Mat('river', '#2aa593', .06, spec=.6); co = m.coord('Object'); n = m.noise(3.2, 3, .5, co, (1, 2.4, 1), 1.2); f = m.attr('foam'); wav = m.noise(20, 5, .6, co, (1, 2.2, 1), .6); foam = (f * 1.3 + wav * .9 - .55).step(.45, .62); m.set(**{'Base Color': m.mix(foam, m.mix(n, '#0e6a63', '#48cdb8'), '#ffffff'), 'Roughness': foam * .5 + .05}); m.bump(n * .7 + m.noise(14, 3, .5, co, (1, 2, 1), .6) * .3, .35, .03)
    nx, ny = 200, 80; x = np.linspace(-W / 2 + .012, W / 2 - .012, nx); s = np.linspace(-.75, .75, ny); X, S_ = np.meshgrid(x, s); Y = river(X) + S_; Z = np.full_like(X, WATER) + (fbm(X, Y, 5, 2) - .5) * .012; near = np.clip(1 - np.abs(raw(X, Y) - WATER) * 9, 0, 1); near = np.maximum(near, np.clip(1 - np.hypot(X - 1.62, Y + .72) * 2.2, 0, 1) * 1.2)
    i = np.arange(nx * ny).reshape(ny, nx); return quads('river', np.stack([X, Y, Z], -1).reshape(-1, 3), np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4), m, parent, True, dict(foam=near.ravel()))

def country(S=None, born=None, seed=3, lush=1.0, parent=None, late=None):
    """Everything together. born: the second when it starts to grow, from the ball's feet outwards."""
    root = empty('country', parent=parent); rng = np.random.default_rng(seed); terrain(root); water(root); when = (lambda p, extra=0: born + .1 + np.hypot(p[:, 0], (p[:, 1] + 3.4)) * .075 + rng.random(len(p)) * .16 + extra) if born is not None else (lambda p, extra=0: None)
    def places(n, ok, margin=.1):
        p = np.stack([rng.uniform(-W / 2 + margin, W / 2 - margin, n), rng.uniform(-L / 2 + margin, L / 2 - margin, n)], 1); z = raw(p[:, 0], p[:, 1]); e = .02; sl = np.hypot(raw(p[:, 0] + e, p[:, 1]) - z, raw(p[:, 0], p[:, 1] + e) - z) / e; t = off_trail(p[:, 0], p[:, 1]); k = ok(p[:, 0], p[:, 1], z, sl, t); return np.c_[p, z][k]
    g = places(int(120000 * lush), lambda x, y, z, s, t: (s < .85) & (z > WATER + .06) & (t > .17 + .05 * nz(x, y, 7)) & (nz(x, y, 2.2) > .12)); n = len(g); sc = .55 + .75 * nz(g[:, 0], g[:, 1], 1.7, 2) + rng.random(n) * .25; swarm('grass', tufts(), g - [0, 0, .008], np.c_[rng.normal(size=n) * .12, rng.normal(size=n) * .12, rng.random(n) * 6.28], sc, rng.integers(0, 3, n), parent=root, born=when(g))
    f = places(9000, lambda x, y, z, s, t: (s < .6) & (z > WATER + .08) & (t > .2) & (nz(x, y, 1.9, 1) > .6)); n = len(f); swarm('flowers', flowers(), f, np.c_[rng.normal(size=n) * .2, rng.normal(size=n) * .2, rng.random(n) * 6.28], .75 + rng.random(n) * .6, (nz(f[:, 0], f[:, 1], .9, 3) * 3).astype(int) % 3, parent=root, born=when(f, .15))
    keep = [(TOP[0], TOP[1], .5), (-1.45, -2.75, .42), (1.35, .4, .4), (-1.55, .45, .38), (1.62, -.5, .5)]
    t = places(1500, lambda x, y, z, s, t: (s < .7) & (z > WATER + .1) & (t > .36) & (nz(x, y, 1.25, 1) + .35 * (y > 1) > .56) & ~((y < -3.6) & (np.abs(x) < 1.1)), .2); t = t[[all(math.hypot(p[0] - a, p[1] - b) > c for a, b, c in keep) for p in t]]; sel = []
    for p in t:
        if all((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 > .19 ** 2 for q in sel): sel.append(p)
    t = np.array(sel[:int(150 * lush)]); n = len(t); hi = t[:, 2] > 1.05; pick = np.where(hi | (rng.random(n) < .3), rng.integers(0, 2, n), rng.integers(2, 5, n)); ts = trees(); ts = ts[3:] + ts[:3]; swarm('wood', ts, t - [0, 0, .01], np.c_[np.zeros((n, 2)), rng.random(n) * 6.28], .62 + rng.random(n) * .55, pick, parent=root, born=when(t, .12))
    r = places(5200, lambda x, y, z, s, t: (z > -.02) & ((np.abs(z - WATER) < .09) | ((s > .5) & (s < 1.6)) | (nz(x, y, 6) > .93)) & (t > .16)); n = len(r); swarm('stones', stones(), r, rng.random((n, 3)) * 6.28, .1 + rng.random(n) ** 3 * .85, rng.integers(0, 4, n), parent=root, born=when(r))
    edge = TRAIL[::4]; q = []
    for (a, b), (c, d) in zip(edge, edge[1:]):
        nrm_ = np.array([-(d - b), c - a]); nrm_ /= np.linalg.norm(nrm_) + 1e-9
        for sd in (-1, 1): x, y = np.array([a, b]) + nrm_ * sd * .165; z = ground(x, y); q.append((x, y, z)) if z > WATER + .05 and abs(x) < W / 2 - .05 and abs(y) < L / 2 - .05 else None
    q = np.array(q); n = len(q); swarm('kerb', [o for o in stones(Mat('kerb', rough=.8))], q, rng.random((n, 3)) * 6.28, .26 + rng.random(n) * .22, rng.integers(0, 4, n), parent=root, born=when(q))
    things = []
    lh = put(lighthouse(root), (TOP[0], TOP[1], ground(*TOP) - .01), (0, 0, .3), 1.05); things.append((lh, .55))
    for k, (x, y, a) in enumerate(((-1.45, -2.75, .5), (1.35, .4, -.5), (-1.55, .45, .35))): things.append((put(house(k, root), (x, y, ground(x, y) - .012), (0, 0, a), 1.45), .35 + k * .08))
    things.append((bridge((.28, -1.98, .37), (.27, -.62, .43), root), .3))
    cm = Mat('cloud', '#ffffff', .9, sss=.5, ssss=.12); cl = [put(cloud(i, sz, cm, root), p) for i, (p, sz) in enumerate((((-1.75, 1.6, 2.75), 1.5), ((1.75, 3.9, 3.35), 1.7), ((1.95, -1.4, 1.95), 1.1), ((-2.0, -3.0, 1.6), .85), ((-.6, 4.7, 3.9), 1.9)))]
    bl = put(balloon(root), (-1.15, -.6, 2.35), None, 1.15)
    return dict(root=root, things=things, clouds=cl, balloon=bl, lighthouse=lh)
