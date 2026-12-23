"""«Код открыт? Сделай свою ветку и развивай вместе.» A tree grows out of the project, and other people's versions hang on it."""
from kit import *
def bez(P, n=40):
    P = np.array(P, float); m = len(P) - 1; Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for k in range(n + 1): u = min(k / n * m, m - 1e-6); i = int(u); t = u - i; a, b, c, d = Q[i:i + 4]; out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)
def limb(P, r0, r1, mat, S, a, b, knots=0.0):
    """A bough that grows between the seconds a and b."""
    Q = bez(P, 60); n = len(Q); rad = [lerp(r0, r1, (i / (n - 1)) ** .8) * (1 + knots * math.sin(i * 1.3) * .5) for i in range(n)]; o = tube([tuple(q) for q in Q], 1.0, mat, None, 6, 'limb', False, radii=rad); o.data.use_fill_caps = True; o.data.bevel_factor_mapping_end = 'SPLINE'
    for f in range(S.n): o.data.bevel_factor_end = max(.0001, io3(seg(f / FPS, a, b)) if b - a > .6 else out3(seg(f / FPS, a, b))); o.data.keyframe_insert('bevel_factor_end', frame=f)
    curves(o, 'hide_render', [float(f / FPS < a + .02) for f in range(S.n)], 0)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; L /= L[-1]; T = np.gradient(Q, axis=0); bud = ball(1, mat, None, 24, name='bud')      # a rounded growing end instead of a sawn one
    def grow(t): e = io3(seg(t, a, b)) if b - a > .6 else out3(seg(t, a, b)); p = V(*[np.interp(e, L, Q[:, k]) for k in range(3)]); d = V(*[np.interp(e, L, T[:, k]) for k in range(3)]); r = float(np.interp(e, L, rad)); return p, tuple(d.to_track_quat('Z', 'Y').to_euler()), V(r, r, r * 1.7) * max(.0001, float(e > .001))
    move(bud, grow, 0, S.last)
    return Q
def build(S):
    studio('#8ed8ca', '#e6fbf5', 1.0, .6, y=16, r=26, center=(0, 16)); o0 = S.w('open', 1) - .04; b0 = S.w('branch', 1) - .12; b1 = S.w('branch', 2); t0, t1 = S.w('together', 1) - .1, S.w('together', 2) + .12
    bark = Mat('bark', '#2f7f70', .5, coat=.35, coatr=.2); n = bark.noise(2.2, 4, .6, stretch=(3.4, 3.4, .5)); bark.set(**{'Base Color': bark.mix(n.step(.35, .7), '#1c5a4f', '#54b8a5')}); bark.bump(n, .5, .06)
    # the ground it stands on: a disc of lawn
    lawn = Mat('lawn', '#3f9c88', .85, sss=.1); nz_ = lawn.noise(1.4, 4); lawn.set(**{'Base Color': lawn.mix(nz_, '#2d8371', '#66c7b3')}); g_ = lathe(rounded([(0, -1.4), (3.2, -1.4), (4.6, -.5), (4.7, -.1), (4.2, 0), (0, .06)], .12, 5), 128, lawn); g_.location = (0, .8, 0)
    trunk = limb([(0, .9, 0), (.22, .9, 2.6), (-.25, 1.0, 5.6), (.3, .9, 9), (-.2, .9, 13), (.15, .9, 17), (0, .9, 21.5)], .72, .12, bark, S, b0 - .5, t1 - .05, .06)
    m = card('v-main', 3.7, .2, .32, glow=.5); hh = m['h'] / 2; code = [card(c, 3.7, .12, .12, edge='#2b3536', glow=.8) for c in ('code-a', 'code-good', 'code-c')]
    move(m, lambda t: (V(0, -.9, hh + .1 + 5 * (1 - in2(seg(t, -.1, .2))) + .3 * kick(t, .2, 3, 7)), UP(.2 * math.sin(t * 1.6) + .45 * (1 - smooth(seg(t, 0, .6))), -.12 * math.sin(PI * seg(t, o0, o0 + .5)), 0), 1), 0, S.last)
    for i, c in enumerate(code): q = o0 + i * .07; s = 1 if i % 2 else -1; move(c, lambda t, q=q, i=i, s=s: (V(s * .55 * out3(seg(t, q, q + .3)), -.75 - 1.1 * back(seg(t, q, q + .32), 1.8), lerp(2.4, 1.0 + (2 - i) * .82, out3(seg(t, q, q + .3))) - 6 * in3(seg(t, b0 - .1, b0 + .4))), UP(-s * .16, -.05, s * .05), pop(t, q, .26, 1.8)), 0, S.last)
    lw = Mat('leaf', '#5fcdbc', .5, sss=.25, ssss=.1); lw.set(**{'Base Color': lw.mix(lw.rand(), '#3ea692', '#a5ecdd')}); lg = Mat('leaf-gold', '#f0c266', .4, coat=.3); lt = Mat('leaf-white', '#f8fffc', .5, sss=.2, ssss=.1)
    def leaf(mat): k = 16; P = [(.20 * math.sin(PI * i / k) ** .8, i / k * .62) for i in range(k + 1)] + [(-.20 * math.sin(PI * i / k) ** .8, i / k * .62) for i in range(k - 1, 0, -1)]; o = slab(P, -.012, .012, .008, 2, mat, None, 'leaf'); o.data.transform(Matrix.Rotation(PI / 2, 4, 'X')); return o
    rng = np.random.default_rng(8); lp, lr, lb = [], [], []
    def leaves(Q, a, b, n, spread, lo=.25):
        for _ in range(n): k = lo + (1 - lo) * rng.random() ** .7; i = int(k * (len(Q) - 1)); d = rng.normal(size=3) * spread; p = Q[i] + d * [1, .8, .8]; p[1] = max(p[1], -.45); lp.append(p); lr.append(rng.random(3) * 6.28); lb.append(lerp(a, b, k) + .05 + rng.random() * .22)
    leaves(trunk, b0 - .4, t1, 1500, .95, .4); V_ = [('v-night', 1, 6.3, 3.3, b1 - .22, b1 + .1, 3.7), ('v-pair', -1, 9.6, 3.3, t0, t0 + .3, 3.9), ('v-winter', 1, 12.4, 3.2, t0 + .16, t0 + .46, 4.0), ('v-autumn', -1, 15.4, 3.1, t0 + .3, t0 + .6, 3.8), ('v-race', 1, 18.2, 2.9, t0 + .44, t0 + .74, 3.6)]
    for n_, s, z, w, a, b, x in V_:
        i = int(np.argmin(np.abs(trunk[:, 2] - (z - 1.6)))); p = trunk[i]; Q = limb([tuple(p), (s * x * .4, .5, z - .7), (s * x * .78, 0, z + .5), (s * x * .98, -.3, z + 1.35)], .3, .07, bark, S, a, b, .05); leaves(Q, a, b, 420, .62)
        c = card(n_, w, .16, .28, glow=.5); q = b - .06; h_ = c['h'] / 2; at = V(s * x * .62, -1.35, z + .1); sw = lambda t, q=q, s=s: s * .32 * math.exp(-max(0, t - q) * 2.6) * math.cos((t - q) * 8)
        move(c, lambda t, at=at, h_=h_, q=q, s=s, sw=sw: (at + V(math.sin(sw(t)) * h_, 0, -h_ * 0 + (1 - math.cos(sw(t))) * h_), UP(-s * .18 + .05 * math.sin(t * 2), 0, sw(t)), pop(t, q, .34, 2.2)), 0, S.last)
    for j in range(11):                                  # boughs with nothing on them but leaves: the crown
        z = 4.6 + j * 1.5; s = -1 if j % 2 else 1; i = int(np.argmin(np.abs(trunk[:, 2] - z))); p = trunk[i]; x = 3.6 - .16 * j; a = lerp(b1 - .1, t0 + .5, j / 10); Q = limb([tuple(p), (s * x * .45, 1.7, z + .5), (s * x, 2.2, z + 1.9 + .4 * math.sin(j * 2.1))], .2, .04, bark, S, a, a + .32, .05); leaves(Q, a, a + .32, 330, .75, .35)
    n = len(lp); swarm('leaves', [leaf(lw), leaf(lg), leaf(lt)], np.array(lp), np.array(lr), .85 + rng.random(n) * .95, np.where(rng.random(n) < .1, 1, np.where(rng.random(n) < .14, 2, 0)), born=np.array(lb), grow=.3)
    area((-9, -12, 20), (0, 0, 9), 5, 2600, '#fff4e2', visible=False); area((10, -4, 10), (0, 0, 9), 2.4, 1200, '#ffffff', size_y=24); area((-10, 0, 10), (0, 0, 9), 2.4, 900, '#d5fff6', size_y=24)
    def cam(t):
        z = float(path([(0, 2.6), (b0 - .1, 2.9), (b1 + .15, 6.3, io3), (t0 + .02, 7.2), (t1 + .15, 13.4, io3), (S.dur, 14.6)], t)); d = float(path([(0, 12), (b0, 13.6), (b1 + .15, 14.4), (t0, 15.4), (t1 + .15, 26), (S.dur, 27.5)], t)); y = lerp(.36, -.26, smooth(seg(t, 0, S.dur))); up = 14 * in3(seg(t, S.dur - .24, S.dur + .08)); sh = jitter(t, 2, 14) * .16 * math.exp(-max(0, t - .2) * 9) * (t > .2)
        return dict(at=V(math.sin(y) * d, -math.cos(y) * d, z - .6 + up) + sh, to=V(0, 0, z + .9 + 1.3 * smooth(seg(t, t0, t1)) + up * 1.1) + sh * .5, lens=43, focus=V(0, -1, z), f=4, roll=.03 * math.sin(t * 1.5))
    camera(cam, 0, S.last); glare(.2, 1.3)
