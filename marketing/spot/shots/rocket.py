"""«Взлетай!» The rocket leaves the ground, with the ball at the window."""
from lib import *
from shots import gear as G, land
def build(S):
    go = S.w('fly', 0) + .12; reset(48, look='Khronos PBR Neutral', exposure=.2, bounces=6); world('sunrise.exr', .9, turn=2.6, back='#79c9ba'); backdrop(60, '#e9fbf3', '#79c9ba', (-2, 6), 42, 1., 240)
    r = G.rocket(); base = .62; lift = lambda t: base + (0 if t < go else 9.5 * (t - go) ** 2.1 + .5 * (t - go)); shake = lambda t: jitter(t, 3, 16) * (.05 * smooth(seg(t, 0, go)) * (1 - seg(t, go, go + .4)))
    move(r, lambda t: (V(0, 0, lift(t)) + shake(t), (0, 0, .35 + t * .5), 1.35), 0, S.last)
    # the pad and the meadow round it
    st, pad, mint = G.metal('pad-steel', '#b9c6c4', .3), Mat('pad', '#eef5f3', .35, coat=.4), Mat('pad-mint', '#4fbfad', .3, coat=.6); smudge(pad, .14, 2.2, .35); lathe(rounded([(0, -.3), (2.2, -.3), (2.2, 0), (2.02, .1), (1.2, .1), (1.05, -.02), (0, -.02)], .04, 5), 128, pad); lathe(rounded([(1.75, .095), (1.9, .095), (1.9, .115), (1.75, .115)], .008), 128, mint, close=True); lathe(rounded([(1.03, .06), (1.17, .06), (1.17, .13), (1.03, .13)], .02), 128, st, close=True)
    for i in range(16): a = i * PI / 8; G.screw(.045, st, None, (1.55 * math.cos(a), 1.55 * math.sin(a), .1), rot=i); b = ball(.045, G.glow_mat('padlamp', '#fff0c4', 6), None, 16, (2.09 * math.cos(a + .2), 2.09 * math.sin(a + .2), .07))
    tw = empty('tower', (-1.75, 1.0, 0))                                 # the service tower with its arm
    for sx in (-.28, .28):
        for sy in (-.28, .28): tube([(sx, sy, 0), (sx, sy, 5.4)], .035, st, tw, 4, smooth_=False)
    for k in range(12):
        z = k * .45
        for (ax, ay), (bx, by) in (((-.28, -.28), (.28, -.28)), ((.28, -.28), (.28, .28)), ((.28, .28), (-.28, .28)), ((-.28, .28), (-.28, -.28))): tube([(ax, ay, z), (bx, by, z + .45)], .014, st, tw, 2, smooth_=False); tube([(ax, ay, z), (bx, by, z)], .014, st, tw, 2, smooth_=False)
    arm = empty('arm', (.28, -.2, 3.0), tw); box(1.05, .16, .14, .02, 2, mint, arm, (.5, 0, 0)); move(arm, lambda t: (V(.28, -.2, 3.0), (0, 0, -.5 + 1.7 * smooth(seg(t, -.05, go))), None), 0, S.last)
    rng = np.random.default_rng(8); n = 9000; a = rng.random(n) * 6.28; d = 2.25 + rng.random(n) ** .6 * 9; P = np.c_[np.cos(a) * d, np.sin(a) * d, -.28 - np.maximum(0, d - 3) ** 2 * .012]; swarm('grass', land.tufts(), P, np.c_[rng.normal(size=(n, 2)) * .14, rng.random(n) * 6.28], 2.6 + rng.random(n) * 1.8, rng.integers(0, 3, n)); g = Mat('soil', '#2c8f78', .8); q = ball(1, g, None, 96, (0, 0, -42.27)); q.scale = (42,) * 3
    m = 70; a = rng.uniform(.15, PI - .15, m); d = 6.5 + rng.random(m) * 5; swarm('trees', land.trees(), np.c_[np.cos(a) * d, np.sin(a) * d, -.4 - np.maximum(0, d - 3) ** 2 * .012], np.c_[np.zeros((m, 2)), rng.random(m) * 6], 3.2 + rng.random(m) * 2.4, rng.integers(0, 5, m)); n = 500; a = rng.random(n) * 6.28; d = 2.4 + rng.random(n) * 5; swarm('flowers', land.flowers(), np.c_[np.cos(a) * d, np.sin(a) * d, -.27 - np.maximum(0, d - 3) ** 2 * .012], np.c_[rng.normal(size=(n, 2)) * .2, rng.random(n) * 6], 2.6 + rng.random(n) * 1.6, rng.integers(0, 3, n))
    # fire and smoke
    fm = Mat('fire', '#ffffff', 1.); z = fm.xyz(fm.coord())[2]; nz_ = fm.noise(5, 3, .6, stretch=(1, 1, .4)); k = (z * -.62) + (nz_ - .5) * .5; fm.set(**{'Base Color': '#000000', 'Emission Color': k.ramp((0, '#ffffff'), (.25, '#eafff8'), (.55, '#8ff0dc'), (1, '#f0c878')), 'Emission Strength': k.step(1.05, .1) * 16, 'Alpha': k.step(1.0, .55)}); fire = lathe([(.02, .06), (.2, 0), (.27, -.25), (.24, -.7), (.14, -1.25), (0, -1.75)], 48, fm, r); fire.location.z = -.33; move(fire, lambda t: (V(0, 0, -.33), None, V(1, 1, max(.001, seg(t, go - .22, go) * (.62 + .9 * seg(t, go, go + .5)) * (1 + .12 * math.sin(t * 71))))), 0, S.last)
    fl = point((0, 0, 0), 0, '#d9fff2', .3); move(fl, lambda t: (V(0, 0, max(.25, lift(t) - .9)), None, None), 0, S.last); curves(fl.data, 'energy', [900 * seg(f / FPS, go - .2, go + .1) for f in range(S.n)], 0)
    sm = Mat('smoke', '#ffffff', 1., spec=0.); src = []
    for i in range(4): o = ball(.5, sm, sub=4); v = np.zeros(len(o.data.vertices) * 3, 'f'); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3); v = np.array([Vector(p) * (1 + .55 * mnoise.fractal(Vector(p) * 2.6 + V(i * 7, 0, 0), .9, 2.1, 5)) for p in v]); o.data.vertices.foreach_set('co', v.astype('f').ravel()); o.data.update(); o.data.shade_smooth(); src.append(o)
    n = 230; a = rng.random(n) * 6.28; sp = 2.2 + rng.random(n) * 5.2; t0 = go - .2 + rng.random(n) * .55; ground_ = np.c_[np.cos(a) * .55, np.sin(a) * .55, np.full(n, .25)]; swarm('blast', src, ground_, rng.random((n, 3)) * 6, .55 + rng.random(n) * .95, rng.integers(0, 4, n), fly=dict(vel=np.c_[np.cos(a) * sp, np.sin(a) * sp, .5 + rng.random(n) * 2.2], spin=rng.normal(size=(n, 3)) * 1.2, t0=t0, g=0, drag=2.3, swell=4.5, floor=.1))
    n = 150; t0 = go + np.linspace(0, 1, n) ** .8 * (S.dur - go); zz = np.array([lift(x) - 1.6 for x in t0]); a = rng.random(n) * 6.28; swarm('trail', src, np.c_[np.cos(a) * .12, np.sin(a) * .12, np.maximum(.3, zz)], rng.random((n, 3)) * 6, .3 + rng.random(n) * .5, rng.integers(0, 4, n), fly=dict(vel=np.c_[np.cos(a) * .7, np.sin(a) * .7, -2.4 - rng.random(n)], spin=rng.normal(size=(n, 3)), t0=t0, g=0, drag=1.8, swell=6))
    cm = Mat('cumulus', '#fbfffe', 1, emit=.03)
    for i, (p, k) in enumerate((((-4.8, 9, 7.6), 6.5), ((5.2, 9, 10.6), 7), ((-4.2, 5, 13.6), 4.6), ((4.2, 5, 16.6), 5), ((-6, 11, 19.5), 8), ((3.4, 14, 5.2), 6))): c = land.cumulus(i, k, cm); c.location = p
    area((-7, -6, 10), (0, 0, 3), 2.2, 3000, '#fff0d2'); area((7, -2, 6), (0, 0, 3), 4, 700, '#d3fff4')
    def cam(t):
        k = seg(t, go - .05, S.dur); z = lift(t); q = in2(k); sh = jitter(t, 9, 14) * .16 * smooth(seg(t, go - .25, go + .1)) * (1 - .6 * k); return dict(at=V(lerp(2.5, 1.5, k), lerp(-8.2, -8.8, k), lerp(.75, 1.0, k) + q * 4.2) + sh, to=V(0, 0, lerp(2.9, max(2.9, z + .8), smooth(seg(t, go, go + .5)))) + sh * .4, lens=lerp(30, 36, k), focus=V(0, 0, z + 1.5), f=3.2, roll=lerp(.1, -.08, k))
    camera(cam, 0, S.last); glare(.4, 1.2)
