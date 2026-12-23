"""«…и починит код. Прямо в телефоне.» The bad line turns over into a good one; then we see it all sat in a phone."""
from kit import *
def build(S):
    studio('#0b0e11', '#5a6672', 1.0, .5, y=11, r=13, center=(0, .5), turn=1.2); flip = S.w('fix', 1) + .12; inn = S.w('phone') - .06; done = S.w('phone', 2) - .02; ST = '#c9d3de'
    root, P = one_phone(strip('scr', [SCREEN('task'), SCREEN('done')], S, lambda t: float(t >= done), 1.0)); W = 5.5
    move(root, lambda t: (V(0, 1.6 * (1 - io3(seg(t, inn, inn + .45))), lerp(-1.6, -1.1, seg(t, 0, S.dur)) + .22 * kick(t, done, 3, 7)), UP(lerp(-.3, .22, smooth(seg(t, 0, S.dur))), -.04 + .05 * kick(t, done, 3, 7), 0), 1), 0, S.last)
    rows = [('code-a', 1.75), ('code-b', .97), (None, 0), ('code-c', -.97), ('code-d', -1.75)]
    for i, (n, z) in enumerate(rows):
        g = empty('row'); th = .2
        if n: card(n, W, th, .16, edge='#39434d', parent=g, glow=.75)
        else:
            card('code-bad', W + .5, th, .2, edge='#e2394c', parent=g, glow=.85); q = card('code-good', W + .5, th, .2, edge='#5fe0c8', parent=g, glow=.95); q.rotation_euler = (PI, 0, 0); q.location.z = -th - .01
        def mv(t, i=i, z=z, n=n):
            k = back(seg(t, -.25 + i * .05, .16 + i * .05), 1.3); h = io3(seg(t, inn + i * .025, inn + .42 + i * .025)); push = 0 if not n else (.26 * (1 if z > 0 else -1)) * (math.sin(PI * seg(t, flip - .08, flip + .34))); f = back(seg(t, flip, flip + .3), 1.6) if not n else 0; shake = .06 * math.sin(t * 60) * seg(t, flip - .28, flip) * (t < flip) if not n else 0
            y = -2.4 - (.0 if n else .5 + .9 * math.sin(PI * seg(t, flip - .1, flip + .4))); far = V((1 if i % 2 else -1) * 9 * (1 - k) + .28, y, z - .3); near = V(-.05, -.32 + 1.6 * (1 - io3(seg(t, inn, inn + .45))), -.55 + z * .36); p = far.lerp(near, h) + V(shake, 0, 0); return p, UP(lerp(.1 * math.sin(t * 1.3), .06, h), f * PI, shake * .3), lerp(1, .74, h) * (1 - seg(t, inn + .42 + i * .02, inn + .52 + i * .02)) + .0001
        move(g, mv, 0, S.last)
    c = drawn('check', .5, .12, 5, Mat('ok', '#5fe0c8', .15, coat=1., coatr=.04, emit=.35, glow='#5fe0c8'), None, 1.0); cb = max(c.dimensions.x, c.dimensions.y); base = 3.1 / cb
    move(c, lambda t: (V(0, -1.5 - .3 * math.sin(t * 2), -1.0 + .25 * kick(t, done, 3, 6)), UP(1.6 * (1 - out3(seg(t, done, done + .45))) + .12 * math.sin(t * 3), 0, 0), base * pop(t, done, .34, 2.6)), 0, S.last)
    l = point((0, -1.8, 0), 0, '#5fe0c8', .6); anim_light(l, S, lambda t: 1500 * math.exp(-max(0, t - flip - .12) * 6) * (t > flip + .12) + 2200 * math.exp(-max(0, t - done) * 5) * (t > done)); r = point((0, -2.0, -.4), 0, '#ff4a5e', .6); anim_light(r, S, lambda t: 420 * smooth(seg(t, 0, .2)) * (1 - seg(t, flip, flip + .1)) * (.8 + .2 * math.sin(t * 40)))
    area((-6, -9, 8), (0, 0, 0), 4, 640, '#e8f0ff', visible=False); area((7, 1, 1), (0, 0, 0), 1.3, 760, '#ffffff', size_y=13); area((-7, 1.5, 0), (0, 0, 0), 1.3, 620, '#cfdcf0', size_y=13)
    def cam(t):
        k = io3(seg(t, inn - .05, inn + .5)); y = lerp(.3, -.2, smooth(seg(t, 0, S.dur))); d = lerp(17.2 - .8 * seg(t, 0, inn), 19.4 - 1.2 * seg(t, inn, S.dur), k); sh = sum((jitter(t, i, 14) * .16 * math.exp(-(t - q) * 9) for i, q in enumerate((flip + .2, done)) if t > q), V(0, 0, 0)); up = 9 * in3(seg(t, S.dur - .26, S.dur + .08))
        return dict(at=V(math.sin(y) * d, -math.cos(y) * d, lerp(-1.6, .2, k) + up) + sh, to=V(0, 0, lerp(1.1, .75, k) + up * 1.15) + sh * .5, lens=45, focus=V(0, lerp(-3, -.4, k), 0), f=3.6, roll=lerp(-.07, .02, k))
    camera(cam, 0, S.last); glare(.4, 1.1)
