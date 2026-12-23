"""«Круг за кругом: быстрее, лучше, выше!» A broad band winds upward, every turn a new version, and the balloon flies up inside it."""
from kit import *
from shots import land
R, PITCH, TURNS = 4.3, 5.6, 5.4
def at(u, r=R): a = -PI / 2 + u * 2 * PI; return V(math.cos(a) * r, math.sin(a) * r, u * PITCH)
def build(S):
    studio('#1f6f61', None, 1.0, .6); wl = Mat('round', '#000000', 1., spec=0.); wn = wl.noise(.045, 2, .5); wl.set(**{'Emission Color': wl.mix(wn.step(.36, .64), '#0f4a40', '#43b09e'), 'Emission Strength': 1.0}); w_ = lathe([(38, -50), (38, 110)], 64, wl); w_.visible_shadow = False; f, b, h = S.w('faster'), S.w('better'), S.w('higher'); mt = Mat('band', '#5fcdbc', .24, coat=.9, coatr=.05); u_, v_, _ = mt.xyz(mt.coord('UV')); st = (u_ * (TURNS * 14) - v_ * 1.0).frac().gt(.5); mt.set(**{'Base Color': mt.mix(st, '#5fcdbc', '#3fa997')})
    ribbon([tuple(at(k / 24)) for k in range(-12, int(TURNS * 24))], 1.55, mt, None, 900, thick=.12); pr = [(0, .06), (f, .62), (b, 1.42), (h, 2.35), (S.dur + .1, 4.6)]
    def prog(t):
        T = [p for p, _ in pr]; P = [q for _, q in pr]; i = max(0, min(len(T) - 2, sum(t >= x for x in T) - 1)); a, c = T[i], T[i + 1]; k = (t - a) / (c - a); s = [(.62 - .06) / f * .75, 1.0, 1.35, 1.9, 5.2]; L = c - a; return (2 * k ** 3 - 3 * k * k + 1) * P[i] + (k ** 3 - 2 * k * k + k) * L * s[i] + (-2 * k ** 3 + 3 * k * k) * P[i + 1] + (k ** 3 - k * k) * L * s[i + 1]
    def when(u): return next((x / 60 for x in range(int(S.dur * 60) + 8) if prog(x / 60) >= u), 99)
    names = ['step-0', 'step-1', 'step-2', 'step-3']; turn = 0
    for k in range(int(TURNS * 5)):
        u = k / 5 + .02; n = f'num-{min(4, k // 5)}' if k % 5 == 4 else names[k % 5]; c = card(n, 3.5 if k % 5 != 4 else 3.3, .22, .3, edge='#ffffff' if k % 5 != 4 else '#0b332c', glow=.55); q = max(-1, when(u) - .42); p = at(u, R + .34); yaw = u * 2 * PI
        move(c, lambda t, p=p, yaw=yaw, q=q: (p + V(p.x, p.y, 0).normalized() * (1.4 * (1 - out3(seg(t, q, q + .3)))), UP(yaw, -.06, 0), pop(t, q, .32, 2.2)), 0, S.last)
    bl = land.balloon()
    move(bl, lambda t: (V(.5 * math.sin(t * 3), .5 * math.cos(t * 3), prog(t) * PITCH + 3.15), (.12 * math.sin(t * 4), .12 * math.cos(t * 3.4), t * 1.8), 4.4), 0, S.last); fl = point((0, 0, -.25), 220, '#ffc36b', .1, bl)
    rng = np.random.default_rng(4); n = 420; a = rng.random(n) * 6.28; r = rng.uniform(5.2, 12, n); swarm('dust', [box(.1, .1, .02, .01, 1, Mat('d0', '#ffffff', .4)), box(.1, .1, .02, .01, 1, Mat('d1', '#f3c766', .3, .6)), box(.1, .1, .02, .01, 1, Mat('d2', '#8ff0df', .4))], np.c_[np.cos(a) * r, np.sin(a) * r, rng.uniform(-3, TURNS * PITCH + 6, n)], rng.random((n, 3)) * 6, .5 + rng.random(n) * 1.2, rng.integers(0, 3, n))
    for z in (0, 10, 20, 30): area((-10, -9, z + 5), (0, 0, z), 3.5, 1300, '#fff3e2', visible=False); area((10, -5, z), (0, 0, z), 2, 700, '#ffffff', size_y=10); area((0, 10, z), (0, 0, z), 5, 500, '#a9fff0')
    def cam(t):
        u = prog(t - .05); a = -PI / 2 + u * 2 * PI - .12; d = lerp(16.5, 15.5, seg(t, 0, h)); z = u * PITCH; sh = sum((jitter(t, i, 14) * .13 * math.exp(-(t - q) * 9) for i, q in enumerate((f, b, h)) if t > q), V(0, 0, 0)); return dict(at=V(math.cos(a) * d, math.sin(a) * d, z - 1.6) + sh, to=V(0, 0, z + 1.9 + .8 * seg(t, h, S.dur)) + sh * .5, lens=lerp(40, 31, smooth(seg(t, f, S.dur))), focus=d - R, f=4.5, roll=lerp(.03, .16, smooth(seg(t, f, h + .2))))
    camera(cam, 0, S.last); glare(.35, 1.15)
