"""«Публикуй.» One key on the keyboard is the one that matters."""
from lib import *
from shots import gear as G
from shots.pins import pearl
ROWS = ['1234561', 'QWERTYQ', 'ASDFGHJ', 'ZXCVBNM', '6543216']
def build(S):
    hit = S.w('publish', 0) + .2; reset(56, look='Khronos PBR Neutral', exposure=0.); world('studio.exr', .42, turn=.2, back='#0b1f1b'); backdrop(18, '#2d7d6e', '#081714', (0, 3), 11)
    cap, mint, leg = Mat('pbt', '#e7eeec', .42, coat=.1), Mat('go', '#58cbb8', .2, coat=.8, coatr=.06), Mat('legend', '#23423d', .5); cap.bump(cap.noise(170, 2), .14, .002); mint.bump(mint.noise(170, 2), .05, .002); dk = Mat('deep', '#1d3f3a', .42, coat=.1); dk.bump(dk.noise(170, 2), .14, .002); mint.set(**{'Emission Color': '#5fe8d0'}); mint.anim('Emission Strength', lambda t: .12 + 2.4 * math.exp(-max(0, t - hit) * 4.5) * (t >= hit), 0, S.last)
    case = slab(outline(9.0, 7.0, .3, 8), -1.0, -.36, .1, 5, G.metal('case', '#9fb3b0', .3, (60, 1, 1)), None); plate = slab(outline(8.6, 6.6, .2, 6), -.44, -.34, .02, 2, Mat('plate', '#0e1817', .4, .6)); under = area((0, 0, -.32), (0, 0, 3), 8, 30, '#6ff0d8', size_y=6); curves(under.data, 'energy', [60 + 900 * math.exp(-max(0, f / FPS - hit) * 5) * (f / FPS >= hit) for f in range(S.n)], 0); sw = G.switch(); proto(sw)
    for j, row in enumerate(ROWS):
        for i, c in enumerate(row):
            x, y = (i - 3) * 1.06 + j * .22 - .44, (2 - j) * 1.06; go = (i, j) == (3, 2); ed = i in (0, 6) and j in (0, 1, 3, 4); e = empty('k', (x, y, 0)); G.keycap(1, mint if go else dk if ed else cap).parent = e; z = .42 - .052
            if go: l = drawn('up', .02, .006, 3, Mat('arrow', '#ffffff', .25, emit=1.2), e, .27); l.location = (0, .02, z); X = V(x, y)
            else: l = drawn('k' + c, .034, .006, 2, Mat('legend-w', '#dff5ef', .4) if ed else leg, e, .52); l.location = (-.16, .04, z + .008)
            s_ = link(bpy.data.objects.new('sw', sw.data)); s_.location = (x, y, 0); r = math.hypot(x - ((3 - 3) * 1.06 + 2 * .22 - .44), y); at = e.location.copy()
            if go: press = lambda t: -.24 * (smooth(seg(t, hit, hit + .04)) - spring(t - hit - .13, 4, 8) * (t > hit + .13)); move(e, lambda t, at=at: (at + V(0, 0, press(t)), None, None), 0, S.last)
            else: move(e, lambda t, at=at, r=r: (at + V(0, 0, (-.17 * math.exp(-((t - hit - r * .055) / .045) ** 2) + .05 * math.exp(-((t - hit - r * .055 - .1) / .05) ** 2)) * math.exp(-r * .22)), (.0, 0, 0), None), 0, S.last)
    R = .46; b = pearl(R)
    def fall(t):
        if t < hit: k = seg(t, -.1, hit); z = 3.4 * (1 - .4 * k - .6 * k * k) + .4 + R; st = 1 + .18 * k
        else: q = t - hit; z = .4 + R + press(t) + (max(0, q - .1) * 6.6 - 8.5 * max(0, q - .1) ** 2); st = 1 - .28 * math.exp(-q * 13) * math.cos(q * 26)
        return V(X.x, X.y, z), None, V(1 / math.sqrt(st), 1 / math.sqrt(st), st)
    move(b, fall, 0, S.last); area((-5, 3, 6), (0, 0, 0), 2.0, 480, '#fff4e4'); area((6, -2, 3.5), (0, 0, 0), 2.2, 300, '#d3fff4'); area((0, 7, 2.2), (0, 0, .2), 6, 420, size_y=.7)
    def cam(t):
        e = seg(t, 0, S.dur); q = max(0, t - hit); sh = jitter(t, 6, 13) * .15 * math.exp(-q * 8) * (t > hit); return dict(at=V(lerp(-2.4, -1.0, e), lerp(-3.4, -5.0, smooth(e)), lerp(1.35, 3.3, smooth(e))) + sh, to=V(X.x, X.y + .2, lerp(.95, .75, e)) + sh * .4, lens=lerp(33, 36, e), focus=V(X.x, X.y - .4, .4), f=2.6, roll=lerp(.16, -.03, e))
    camera(cam, 0, S.last); glare(.4, 1.15)
