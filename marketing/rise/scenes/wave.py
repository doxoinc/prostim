"""«Обновление — сразу у всех!» The new version runs up a wall of phones from the bottom to the top."""
from kit import *
from scenes.wall import wall, DX, DZ
def build(S):
    studio('#0a2520', '#48b3a1', 1.0, .5, y=14, r=34, center=(0, 40)); t0 = S.w('out') + .06; end = S.w('all', 2) + .1; R, C = 8, 5; mats = {}; D = lambda c, r: t0 + (end - t0) * (r + (.5 if c % 2 else 0)) / R + abs(c - 2) * .03
    def scr(c, r): a = D(c, r); mats[(c, r)] = strip(f's{c}{r}', [SCREEN('feed-game'), SCREEN('fresh')], S, lambda t, a=a: float(t >= a + .17), 1.0); return mats[(c, r)]
    for g, c, r, home, u in wall(S, scr, C, R):
        a = D(c, r); s = -1 if c % 2 else 1
        move(g, lambda t, a=a, home=home, u=u, s=s: (home + V(0, -2.6 * math.sin(PI * seg(t, a, a + .5)), .5 * math.sin(PI * seg(t, a, a + .5))), UP(u * .13 + s * 2 * PI * io3(seg(t, a, a + .5)), 0, 0), 1), 0, S.last)
        q = card('update', 5.1, .2, .4, parent=g, glow=.6); move(q, lambda t, a=a: (V(0, -1.2, .5 + .5 * pop(t, a + .34, .3, 2)), None, pop(t, a + .34, .3, 2.4)), 0, S.last)
    lift = lambda t: lerp(3, 88, seg(t, t0, end + .05)); l = area((0, -6, 0), (0, 0, 0), 30, 0, '#bffff1', size_y=5, visible=False); curves(l, 'location', [(0, -7, lift(f / FPS)) for f in range(S.n)], 0); l.rotation_euler = (PI / 2, 0, 0); anim_light(l, S, lambda t: 7000 * smooth(seg(t, t0 - .1, t0 + .1)))
    area((-18, -20, 70), (0, 0, 44), 10, 7000, '#ffffff', visible=False); area((22, -8, 44), (0, 0, 44), 3, 4200, '#d8fff6', size_y=60); area((-22, -8, 40), (0, 0, 44), 3, 3600, '#ffffff', size_y=60)
    def cam(t): k = smooth(seg(t, 0, end)); z = lerp(5, 55, k) + 3 * seg(t, end, S.dur); d = lerp(24, 52, smooth(seg(t, .1, end + .1))); x = lerp(-5, 1.5, k); return dict(at=V(x, -d, z - lerp(7, 3, k)), to=V(0, 0, z + lerp(2, 5, k)), lens=40, focus=V(0, -1, z), f=5, roll=lerp(.12, -.02, k))
    camera(cam, 0, S.last); glare(.35, 1.15)
