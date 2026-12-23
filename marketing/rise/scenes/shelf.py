"""«Нейросеть разложит всё по полочкам.» A whirl of comments files itself onto three shelves, the lowest first."""
from kit import *
H, WD = 3.2, 6.7
def build(S):
    studio('#10312c', '#58b6a6', 1.0, .55, y=9, r=15, center=(0, 5)); a, b = S.w('sort', 1), S.w('sort', 4) + .1; por = Mat('shelf', '#f4faf8', .22, coat=.8, coatr=.06); root = empty('cab')
    for i in range(4): box(WD + .3, 3.0, .24, .1, 5, por, root, (0, .9, i * H))
    for s in (-1, 1): box(.26, 3.0, H * 3 + .24, .1, 5, por, root, (s * (WD / 2 + .1), .9, H * 1.5))
    box(WD, .1, H * 3, .02, 1, Mat('back', '#17453d', .5), root, (0, 2.3, H * 1.5)); T = lambda row, k: a + (row * 3 + k) / 9 * (b - a) * .92
    for row, (n, c, cards) in enumerate((('plate-ok', '#66e0cb', ('c-0', 'c-6', 'c-8')), ('plate-idea', '#ffc65c', ('c-2', 'c-4', 'c-7')), ('plate-bug', '#ff5d72', ('c-1', 'c-3', 'c-5')))):
        p = card(n, 2.9, .16, .16, edge='#ffffff', glow=.55); stand(p); p.location = (-1.55, -.72, row * H + .1); led = Mat('led' + str(row), '#ffffff', .4, emit=0, glow=c); box(WD - .3, .06, .06, .02, 2, led, root, (0, -.3, (row + 1) * H - .17)); on = T(row, 0) - .05; fade(led, 'Emission Strength', S, lambda t, on=on: 7 * smooth(seg(t, on, on + .12)))
        l = area((0, -.1, (row + 1) * H - .2), (0, 1.2, row * H), .3, 0, c, size_y=WD * .9, visible=False); l.rotation_euler = (0, 0, PI / 2); anim_light(l, S, lambda t, on=on: 150 * smooth(seg(t, on, on + .12)) + 420 * math.exp(-max(0, t - on) * 7) * (t > on))
        for k, cn in enumerate(cards):
            o = card(cn, 5.7, .13, .24); q = T(row, k); home = V((k - 1) * .16, 1.55 - k * .78, row * H + .86 + (2 - k) * .72); i = row * 3 + k; ph = i * 2.4
            def fly(t, q=q, home=home, ph=ph, k=k):
                w = seg(t, q - .34, q); e = 1 - (1 - w) ** 2.2; ang = ph + t * 2.1; free = V(math.cos(ang) * 3.6, -3.4 + 1.6 * math.sin(ang), 5.0 + 3.6 * math.sin(ph * 1.7 + t * .9)); front = V(home.x, -1.9, home.z + .25)
                p = free.lerp(front, min(1, e * 1.4)) if e < .714 else front.lerp(home, (e - .714) / .286); r = 1 - e
                return p, UP(.9 * math.sin(ang) * r, .5 * math.cos(ang * 1.3) * r - .06 - .16 * kick(t, q, 3, 8), .7 * math.sin(ang * .8 + 1) * r), pop(t, -.4 + (ph % 1) * .2, .4, 1.6) * lerp(.72, 1, e)
            move(o, fly, 0, S.last)
    sp = drawn('spark', .5, .12, 5, Mat('spark', '#ffffff', .12, coat=1., emit=.9, glow='#7ff0dc'), None, 1.5); move(sp, lambda t: (V(0, -2.1, lerp(-1.5, 3 * H + 1.5, smooth(seg(t, a - .5, b + .05))) ), (PI / 2, 0, t * 5), .55 * pop(t, .02, .3, 2) * (1 + .1 * math.sin(t * 14))), 0, S.last)
    sl = point((0, 0, 0), 260, '#8ff5e2', .5, sp)
    area((-7, -10, 13), (0, 0, 5), 5, 1500, '#fff6ea', visible=False); area((9, -4, 6), (0, 0, 5), 2, 900, '#ffffff', size_y=14)
    def cam(t): k = smooth(seg(t, .1, b + .1)); e = in3(seg(t, S.dur - .3, S.dur + .1)); y = lerp(-.42, .3, smooth(seg(t, 0, S.dur))); d = lerp(16.5, 19.5, k) - 5 * e; z = lerp(2.6, 5.9, k); return dict(at=V(math.sin(y) * d, -math.cos(y) * d, z - 1.2 * (1 - k)), to=V(0, 0, z + .75), lens=43, focus=V(0, -1, z), f=4, roll=.05 * math.sin(t * 1.6 + 1) * (1 - k))
    camera(cam, 0, S.last); glare(.35, 1.2)
