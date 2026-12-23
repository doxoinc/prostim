"""What the players see: the balloon flies up the country and gathers stars. A bit taller than the phone's screen shows, so the film
can go through the glass and stay in the same picture (1080 × 2364)."""
from scenes.land_day import *
KEYS = [(0, (.35, -4.3, .95)), (.55, (.42, -3.5, 1.05)), (1.1, (.15, -2.4, 1.18)), (1.7, (-.35, -1.2, 1.4)), (2.3, (-.05, .1, 1.75)), (2.9, (.35, 1.2, 2.25)), (3.6, (.1, 2.1, 2.9))]
def fly(t):
    T = [k for k, _ in KEYS]; P = np.array([p for _, p in KEYS]); i = max(0, min(len(T) - 2, sum(t >= x for x in T) - 1)); a, b, c, d = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]; k = (t - T[i]) / (T[i + 1] - T[i])
    return V(*(.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k ** 3)))
def build(S, still=False):
    c = country(S); s = bpy.context.scene; s.render.resolution_x, s.render.resolution_y = 1080, 2364; A, B = 0, S.last; b = c['balloon']; T = S.dur / 2.9
    F = lambda t: fly(t / T)
    def hero(t): v = F(t + .06) - F(t - .06); return F(t) + V(0, 0, .02 * math.sin(t * 5)), (-v.y * .9 * .5 + .02 * math.sin(t * 3), v.x * 1.1, t * .5), .8
    move(b, hero, A, B); at = [.45 + .2 * k for k in range(13)]
    for i, (a, st) in enumerate(zip(at, stars([F(a * T) + V(0, 0, .02) for a in at], .075))):
        p = st.location.copy(); move(st, lambda t, p=p, a=a * T, i=i: (p + V(0, 0, .5 * out3(seg(t, a, a + .22)) + .02 * math.sin(t * 5 + i)), (PI / 2, 0, t * 3 + i * .5 + 9 * out3(seg(t, a, a + .25))), max(.0001, .075 * (1 + .5 * seg(t, a, a + .08) - 1.5 * smooth(seg(t, a + .08, a + .24))))), A, B)
    for i, o in enumerate(c['clouds']): p = o.location.copy(); move(o, lambda t, p=p, i=i: (p + V(.16 * (t - 1.4) * (1 if i % 2 else -1), 0, 0), None, None), A, B)
    def cam(t):
        f = F(t - .16); g = F(t + .5); return dict(at=V(f.x * .55 + .16 * math.sin(t * 1.1), f.y - 2.05, f.z + .42), to=V(g.x * .7, g.y + .6, g.z + .16), lens=27, focus=hero(t)[0], f=3.2, roll=.05 * math.sin(t * 2.4))
    camera(cam, A, B); glare(.3, 1.2); return c
