"""«Кто помог — тому награда.» A cut gold spark drops behind the helper, and coins burst out of the stand."""
from lib import *
from shots import gear as G
from shots.pins import pearl
def build(S):
    hit = S.w('reward', 1) - .02; came = S.w('helped', 1) - .06; reset(56, look='Khronos PBR Neutral', exposure=0.); world('studio.exr', .34, turn=1.3, back='#0b1f1b'); backdrop(15, '#2d7d6e', '#081714', (0, 4.6), 14)
    por, gd = Mat('stand', '#f6faf8', .2, coat=1., coatr=.04), G.gold('band-gold', .2); smudge(por, .05, 2.4, .2); st = empty('stand')
    lathe(rounded([(0, 0), (2.3, 0), (2.3, .34), (2.12, .44), (1.7, .44), (1.7, .92), (1.52, 1.02), (0, 1.02)], .07, 6), 160, por, st); lathe(rounded([(2.29, .13), (2.33, .13), (2.33, .2), (2.29, .2)], .012), 160, gd, st, close=True); lathe(rounded([(1.69, .6), (1.735, .6), (1.735, .72), (1.69, .72)], .015), 160, gd, st, close=True); lathe(rounded([(1.2, 1.015), (1.26, 1.015), (1.26, 1.035), (1.2, 1.035)], .006), 128, gd, st, close=True)
    q = drawn('spark', .03, .01, 3, gd, st, .42); q.location = (0, -1.71, .2 + .46); q.rotation_euler = (PI / 2, 0, 0); q.hide_render = True
    fl = Mat('floor', '#0e2a26', .16, coat=.4); smudge(fl, .1, 1.2, .2); ball(1, fl, None, 96, (0, 0, -.02)).scale = (40, 40, .02)
    b = pearl(.52)
    def hero(t):
        if t < came: k = seg(t, -.2, came); z = 1.02 + .52 + 4.6 * (1 - k * k); x = -1.5 * (1 - k); st_ = 1 + .12 * k
        else: q = t - came; h = abs(math.cos(q * PI / .62 + PI / 2)) * math.exp(-q * 1.7) * 1.0 if t < hit else 0; z = 1.02 + .52 + h; x = 0; st_ = 1 - .2 * math.exp(-q * 12) * math.cos(q * 26)
        if t >= hit: q = t - hit; z += .75 * abs(math.sin(min(q, 1.0) * PI / .5)) * math.exp(-q * 1.6); st_ = 1 - .22 * math.exp(-q * 12) * math.cos(q * 24)
        return V(x, -.75, z), None, V(1 / math.sqrt(st_), 1 / math.sqrt(st_), st_)
    move(b, hero, 0, S.last); s = G.star(None, 1.0); C = V(0, .55, 3.3)
    def medal(t):
        k = seg(t, hit - .42, hit); z = 8 * (1 - in2(k)); q = max(0, t - hit); w = 6.2832 * (1 - out3(seg(t, hit - .42, hit + .16))) + .3 * math.sin(q * 2.6) * math.exp(-q * .6); return C + V(0, 0, z - .35 * math.exp(-q * 9) * math.cos(q * 20) * (t >= hit) + .35 * (t >= hit) * (math.exp(-q * 30))), tuple((Matrix.Rotation(w, 3, 'Z') @ Matrix.Rotation(PI / 2, 3, 'X')).to_euler()), 1.12 * (1 + .16 * math.exp(-q * 8) * math.cos(q * 24) * (t >= hit))
    move(s, medal, 0, S.last); rng = np.random.default_rng(6); n = 300; a = rng.uniform(-.5, PI + .5, n); sp = 1.6 + rng.random(n) * 3.4; t0 = hit + rng.random(n) ** 1.6 * .5; p0 = np.c_[np.cos(a) * 1.25, .5 + np.sin(a) * .8, np.full(n, .8)]
    vel = np.c_[np.cos(a) * sp, np.sin(a) * sp * .8, 5 + rng.random(n) * 5.5]; swarm('coins', [G.coin()], p0, rng.random((n, 3)) * 6.28, .62 + rng.random(n) * .5, fly=dict(vel=vel, spin=rng.normal(size=(n, 3)) * 5, t0=t0, g=11, floor=.06))
    m = 150; a = rng.random(m) * 6.28; r = 2.5 + rng.random(m) ** .6 * 3; swarm('pile', [G.coin()], np.c_[np.cos(a) * r, np.sin(a) * r - .3, .03 + rng.random(m) * .05], np.c_[rng.normal(size=(m, 2)) * .1, rng.random(m) * 6], np.full(m, .9))
    t_ = drawn('+50', .3, .05, 6, G.gold('plus-gold', .13, '#f6c964'), None, 1.5); g_ = S.w('reward', 1) + .3; move(t_, lambda t: (V(.62, -3.0, lerp(.1, .5, back(seg(t, g_, g_ + .3), 2))), (PI / 2 - .12, 0, .1 * math.sin((t - g_) * 4)), max(.001, back(seg(t, g_, g_ + .3), 2.6)) * .72), 0, S.last)
    area((-5, -6, 8), (0, 0, 2), 2.6, 640, '#fff0d8'); area((6, -2, 5), (0, 0, 2), 2.4, 330, '#d6fff5'); area((0, 6, 6), (0, 0, 2.6), 6, 620, '#ffe9bf', size_y=1.4); area((0, -7, .8), (0, 0, 2.4), 4, 40, '#fff6e6', size_y=1); l = point((0, -.2, 3.2), 0, '#ffd98a', .6); curves(l.data, 'energy', [420 * math.exp(-max(0, f / FPS - hit) * 5) * (f / FPS >= hit) for f in range(S.n)], 0)
    def cam(t):
        k = io3(seg(t, hit - .5, hit + .12)); e = seg(t, 0, S.dur); a = lerp(-.55, .26, smooth(e)); d = lerp(6.0, 9.6, k) - .7 * seg(t, hit, S.dur); sh = jitter(t, 7, 13) * .26 * math.exp(-max(0, t - hit) * 7) * (t > hit) + jitter(t, 2, 13) * .09 * math.exp(-max(0, t - came) * 9) * (t > came)
        return dict(at=V(math.sin(a) * d, -math.cos(a) * d, lerp(1.5, 2.5, k)) + sh, to=V(0, 0, lerp(2.5, 3.25, k)) + sh * .5, lens=lerp(36, 40, k), focus=V(0, -.75, 1.6).lerp(V(0, .2, 3), k), f=lerp(3, 6, k), roll=lerp(-.12, .03, k))
    camera(cam, 0, S.last); glare(.4, 1.15)
