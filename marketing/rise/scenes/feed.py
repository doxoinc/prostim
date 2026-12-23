"""«Лента сама найдёт, кому он нужен.» The camera climbs a wall of phones; the post lands in the hands it suits."""
from kit import *
from scenes.wall import wall, DX, DZ
MATCH = {(2, 4), (1, 3), (3, 4), (2, 5), (0, 4), (4, 5), (1, 5), (3, 2), (2, 2)}
def build(S):
    studio('#071512', '#1f6f61', 1.0, .5, y=14, r=30, center=(0, 52)); t0 = S.w('feed', 3) - .1; F = [f'feed-{k}' for k in ('rhythm', 'whale', 'kadr', 'pulse', 'palette', 'vizitka')]; mats = {}; delay = {}
    for n, key in enumerate(sorted(MATCH, key=lambda q: math.hypot(q[0] - 2, (q[1] + .5 * (q[0] % 2)) - 4))): delay[key] = t0 + n * .085
    def scr(c, r):
        hit = (c, r) in MATCH; i = (c * 2 + r) % 6; key = ('m', c, r) if hit else ('o', (c * 3 + r * 2) % 7)
        if key in mats: return mats[key]
        if hit:
            a = delay[(c, r)]; pics = [F[i], F[(i + 1) % 6], 'feed-game']; k = lambda t: io3(seg(t, .1, .55)) + back(seg(t, a, a + .3), 1.1)
        else:
            j = key[1]; pics = [F[j % 6], F[(j + 2) % 6], F[(j + 3) % 6]]; k = lambda t: io3(seg(t, .15 + j * .11, .6 + j * .11)) + io3(seg(t, 1.35 + j * .13, 1.8 + j * .13))
        mats[key] = strip('scr' + str(key), [SCREEN(p) for p in pics], S, k, .92, SCREEN('chrome')); return mats[key]
    for g, c, r, home, u in wall(S, scr):
        a = delay.get((c, r))
        if a is None: move(g, lambda t, home=home, u=u: (home + V(0, 1.4 * smooth(seg(t, t0, t0 + .7)), 0), None, 1), 0, S.last); continue
        move(g, lambda t, a=a, home=home, u=u: (home + V(0, -1.5 * back(seg(t, a + .06, a + .42), 2.4), 0), UP(u * .13 - .08 * kick(t, a + .06, 2.4, 5), .1 * kick(t, a + .06, 3, 6)), 1), 0, S.last)
        h = area(tuple(home + V(0, 1.2, 0)), tuple(home + V(0, 9, 0)), 7, 0, '#6fe6d0', size_y=12); anim_light(h, S, lambda t, a=a: 1500 * smooth(seg(t, a + .05, a + .25)) + 3800 * math.exp(-((t - a - .16) / .09) ** 2))
    area((-16, -14, 60), (0, 0, 40), 9, 5200, '#ffffff', visible=False); area((18, -6, 44), (0, 0, 44), 3, 3400, '#d8fff6', size_y=40); area((-18, -3, 40), (0, 0, 44), 3, 2600, '#ffffff', size_y=40)
    def cam(t):
        k = 1 - (1 - seg(t, -.25, 1.25)) ** 3; p = smooth(seg(t, t0 - .35, S.dur + .15)); z = lerp(4, 47, k) + 5.5 * p; up = 15 * in3(seg(t, S.dur - .3, S.dur + .1)) * 0
        return dict(at=V(lerp(4.5, -.6, smooth(seg(t, 0, 1.3))), lerp(-19, -40, p) + 0 * k, z - 3.0 * (1 - k)), to=V(0, 0, z + 3.2 * (1 - k) + 2.4 * p), lens=lerp(40, 46, p), focus=V(0, -1, z), f=5, roll=lerp(-.09, .02, smooth(seg(t, 0, 1.4))))
    camera(cam, 0, S.last); glare(.4, 1.1)
