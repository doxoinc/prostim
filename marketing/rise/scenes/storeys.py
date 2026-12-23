"""«Оценивают. Спорят. Находят баги. Нейросеть разложит всё по полочкам.» One take up a tower: a storey for every word, and then
the camera follows the card with the bug to the shelves above, where it is the last one to be filed. The shots `rate` and `shelf`
are two halves of this scene (run.py)."""
from kit import *
from shots import bugs
G, H, WD, ZC = 7.0, 3.2, 6.7, 22.5
def build(S):
    studio('#0b2c27', '#3fa292', 1.0, .6, y=11, r=17, center=(0, 5)); a, b, c = S.w('rate') + .06, S.w('argue') + .06, S.w('bugs', 1) + .02; f0, f1 = S.w('sort', 1), S.w('sort', 4) + .1; r0 = S.w('bugs', 1) + .5; r1 = max(r0 + .7, S.w('sort') + .42)     # f: filing, r: the ride
    m = Mat.__new__(Mat); m.m = bpy.data.materials['backdrop']; m.t = m.m.node_tree; m.b = next(n for n in m.t.nodes if n.type == 'BSDF_PRINCIPLED'); low = N(m.t, m.b.inputs['Emission Color'].links[0].from_socket); x, _, z = m.xyz(m.coord()); d = ((x * 1.25) ** 2 + (z - ZC - 5) ** 2)._m('SQRT'); m.set(**{'Emission Color': m.mix(d.step(.8, 15), '#58b6a6', low)})
    # the first storey: the mark
    r = card('rate', 5.0, .3, .36); gold_ = Mat('star-gold', '#ffc23d', .24, .75, coat=.6, coatr=.05, emit=.28, glow='#ffb52e')
    def one(t): k = seg(t, a - .22, a); return V(0, -5 * (1 - k) ** 2, -.9 - .35 * kick(t, a, 4, 8)), UP(.5 * (1 - k) ** 2, -.5 * (1 - k) - .1 * kick(t, a, 4, 8), 0), max(.001, float(k > 0))
    move(r, one, 0, S.last)
    for i in range(5): s = star5(.5, .26, gold_); q = a + .08 + i * .055; move(s, lambda t, i=i, q=q: (V((i - 2) * 1.02, -.55, 1.05 + .22 * math.cos((i - 2) * .5) + 1.4 * (1 - out3(seg(t, q, q + .22)))), UP(5 * (1 - out3(seg(t, q, q + .5))) + .16 * math.sin(t * 3 + i)), pop(t, q, .3, 2.8)), 0, S.last)
    # the second: two opinions run into each other
    for i, (n, x, z, s) in enumerate((('talk-0', -.35, G + .35, -1), ('talk-1', .35, G - 1.75, 1))):
        o = card(n, 5.2, .26, .4, edge='#f3f8f6' if i else '#f0c266'); q = b + i * .2
        move(o, lambda t, x=x, z=z, s=s, q=q, i=i: (V(x + s * 9 * (1 - seg(t, q - .2, q)) ** 2 - s * .55 * kick(t, q, 3.4, 6) + (s * .5 * kick(t, b + .2, 3.4, 6) if i == 0 else 0), -.4 * i, z + .1 * math.sin(t * 7 + i * 3)), UP(s * .1, 0, s * (.05 + .1 * kick(t, q, 3, 6)) + .025 * math.sin(t * 9 + i * 2)), 1), 0, S.last)
    # the shelves, three storeys tall
    por = Mat('shelf', '#f4faf8', .22, coat=.8, coatr=.06); root = empty('cab', (0, 0, ZC))
    for i in range(4): box(WD + .3, 3.0, .24, .1, 5, por, root, (0, .9, i * H))
    for s in (-1, 1): box(.26, 3.0, H * 3 + .24, .1, 5, por, root, (s * (WD / 2 + .1), .9, H * 1.5))
    box(WD, .1, H * 3, .02, 1, Mat('back', '#17453d', .5), root, (0, 2.3, H * 1.5)); T = lambda row, k: f0 + (row * 3 + k) / 9 * (f1 - f0) * .92 + (.06 if row * 3 + k == 8 else 0); C = V(0, 0, ZC)
    CZ = lambda t: 7 * (io3(seg(t, b - .3, b + .02)) + io3(seg(t, c - .34, c - .02))) + (ZC + 2.6 - 14) * io3(seg(t, r0, r1)) + 3.3 * smooth(seg(t, r1 - .25, f1 + .1))      # how high the camera is
    for row, (n, col, cards) in enumerate((('plate-ok', '#66e0cb', ('c-0', 'c-6', 'c-8')), ('plate-idea', '#ffc65c', ('c-2', 'c-4', 'c-7')), ('plate-bug', '#ff5d72', ('c-1', 'c-3')))):
        p = card(n, 2.9, .16, .16, edge='#ffffff', glow=.55, parent=root); stand(p); p.location = (-1.55, -.72, row * H + .1); led = Mat('led' + str(row), '#ffffff', .4, emit=0, glow=col); box(WD - .3, .06, .06, .02, 2, led, root, (0, -.3, (row + 1) * H - .17)); on = T(row, 0) - .05; fade(led, 'Emission Strength', S, lambda t, on=on: 7 * smooth(seg(t, on, on + .12)))
        l = area((0, -.1, ZC + (row + 1) * H - .2), (0, 1.2, ZC + row * H), .3, 0, col, size_y=WD * .9, visible=False); l.rotation_euler = (0, 0, PI / 2); anim_light(l, S, lambda t, on=on: 150 * smooth(seg(t, on, on + .12)) + 420 * math.exp(-max(0, t - on) * 7) * (t > on))
        for k, cn in enumerate(cards):
            o = card(cn, 5.7, .13, .24); q = T(row, k); home = V((k - 1) * .16, 1.55 - k * .78, row * H + .86 + (2 - k) * .72); i = row * 3 + k; ph = i * 2.4; go = r0 - .1 + (i * 5 % 8) * .04; far = V(-6 + (i * 5 % 8) * 1.7, 4.2 + i % 3, 12.5 + (i * 3 % 8) * .9)
            def fly(t, q=q, home=home, ph=ph, k=k, go=go, far=far):
                w = seg(t, q - .34, q); e = 1 - (1 - w) ** 2.2; ang = ph + t * 2.1; free = C + V(math.cos(ang) * 3.6, -3.0 + 1.6 * math.sin(ang), 5.0 + 3.6 * math.sin(ph * 1.7 + t * .9)); j = io3(seg(t, go, go + .8)); free = far.lerp(free, j); front = C + V(home.x, -1.9, home.z + .25)      # from the crowd behind the bug up into a whirl, then home
                p = free.lerp(front, min(1, e * 1.4)) if e < .714 else front.lerp(C + home, (e - .714) / .286); r = 1 - e
                return p, UP(.9 * math.sin(ang) * r * j, .5 * math.cos(ang * 1.3) * r * j - .06 - .16 * kick(t, q, 3, 8), .7 * math.sin(ang * .8 + 1) * r * lerp(.3, 1, j)), lerp(.42, lerp(.72, 1, e), j)
            move(o, fly, 0, S.last)
    # the third storey: the bug. Its card leads the way up
    k_ = card('bug', 5.3, .3, .4, edge='#e2394c'); Z = 2 * G - .1; q9 = T(2, 2); small = 4.75 / 5.3; hb = k_['h'] * small / 2; home = C + V(.1, -.02, 2 * H + .38 + hb)
    def three(t):
        k = seg(t, c - .24, c); p = V(0, -9 * (1 - k) ** 2, Z - .3 * kick(t, c, 4, 7)); j = io3(seg(t, r0 - .06, r1 - .1)); lead = V(.15 * math.sin(PI * j), -2.6 - .5 * math.sin(t * 2), CZ(t) + .1 + .9 * math.sin(PI * j)); p = p.lerp(lead, smooth(seg(t, r0 - .06, r0 + .3))); e = io3(seg(t, q9 - .5, q9)); front = home + V(0, -2.6, .15); p = p.lerp(front, min(1, e * 1.5)) if e < .667 else front.lerp(home, (e - .667) * 3)
        sw = math.sin(PI * seg(t, r0 - .06, r1 + .1)); return p, UP(-.35 * sw, -.35 * kick(t, c, 4, 7) - .3 * sw - .12 * kick(t, q9, 3, 8), .22 * (1 - k) + .05 * kick(t, c, 5, 6) + .16 * sw), max(.001, float(k > 0)) * lerp(1, small, e)
    move(k_, three, 0, S.last); bt = bugs.beetle(k_); keep = bt.scale[0]
    def crawl(t): x = lerp(2.3, .5, smooth(seg(t, c + .1, r0 + .1))) - 1.1 * smooth(seg(t, r1, f1 + .3)); go = 1 - seg(t, f1, f1 + .4); return V(x, 1.05 + .12 * math.sin(t * 6) * go, .36), (0, 0, -PI / 2 - .25 + .12 * math.sin(t * 11) * go), keep * 1.05 * pop(t, c + .06, .24, 2)
    move(bt, crawl, 0, S.last)
    # everybody else drifts behind, until there is nothing left unsorted
    src = [card(f'c-{k}', 2.4, .08, glow=.3) for k in range(9)]; [hide(o) for q in src for o in q.children]; rng = np.random.default_rng(2)
    for j in range(66):
        g = empty('slip'); [link(bpy.data.objects.new('s', q.data), g) for q in src[j % 9].children]; p = V(rng.uniform(-7, 7), rng.uniform(4, 8.5), rng.uniform(-8, 33)); r = rng.uniform(-.3, .3, 3); off = f0 + rng.random() * (f1 - f0) * .8
        move(g, lambda t, p=p, r=r, j=j, off=off: (p + V(.15 * math.sin(t + j), 0, .8 * t + 2.5 * in2(seg(t, off, off + .4))), UP(r[0], r[1], r[2] + .08 * math.sin(t * 1.4 + j)), max(.0001, 1 - smooth(seg(t, off, off + .4)))), 0, S.last)
    sp = drawn('spark', .5, .12, 5, Mat('spark', '#ffffff', .12, coat=1., emit=.9, glow='#7ff0dc'), None, 1.5); move(sp, lambda t: (C + V(0, -2.1, lerp(-1.5, 3 * H + 1.5, smooth(seg(t, f0 - .5, f1 + .05)))), (PI / 2, 0, t * 5), .55 * pop(t, r1 - .3, .3, 2) * (1 + .1 * math.sin(t * 14))), 0, S.last); point((0, 0, 0), 260, '#8ff5e2', .5, sp)
    area((-7, -10, 12), (0, 0, 6), 5, 1500, '#fff6ea', visible=False); area((8, -2, 8), (0, 0, 6), 1.6, 900, '#ffffff', size_y=16); area((-8, 1, 4), (0, 0, 6), 1.6, 700, '#c9fff2', size_y=18); area((-7, -10, ZC + 13), (0, 0, ZC + 5), 5, 1500, '#fff6ea', visible=False); area((9, -4, ZC + 6), (0, 0, ZC + 5), 2, 900, '#ffffff', size_y=14)
    def cam(t):
        z = CZ(t); j = io3(seg(t, r0, r1)); k = smooth(seg(t, r1 - .3, f1 + .1)); hits = sum((jitter(t, i, 15) * .15 * math.exp(-(t - q) * 9) for i, q in enumerate((a, b, b + .2, c, q9)) if t > q), V(0, 0, 0)); yaw = lerp(.3 * math.cos(t * 1.25), lerp(-.4, .3, smooth(seg(t, r1 - .2, S.dur))), smooth(seg(t, r0 - .1, r1 + .2))); d = lerp(14.2 - 1.2 * seg(t, c, r0), lerp(16.8, 19.5, k), j) - 1.2 * math.sin(PI * seg(t, r0, r1)) - 5 * in3(seg(t, S.dur - .3, S.dur + .1))
        return dict(at=V(math.sin(yaw) * d, -math.cos(yaw) * d, z - 1.2 * (1 - k)) + hits, to=V(0, 0, z + .75) + hits * .5, lens=43, focus=V(0, lerp(-.3, -1.6, math.sin(PI * seg(t, r0, r1 + .3))), z), f=3.6, roll=.04 * math.sin(t * 2) * (1 - k) - .1 * math.sin(PI * seg(t, r0, r1 + .15)))
    camera(cam, 0, S.last); glare(.35, 1.15)
