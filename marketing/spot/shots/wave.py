"""«Обновление — сразу у всех!» The same hall: the light runs from machine to machine and every seat is taken."""
from lib import *
from shots import hall as H, arcade as A
from shots.pins import pearl
def build(S):
    go = S.w('all', 0) - .22; reset(56, look='Khronos PBR Neutral', exposure=.3, bounces=7); world('night.exr', .12, back='#0c2a26'); lit = lambda x, y: go + (H.END - y) * .062; H.room(lit, 'assets/screen-0.png', -1, True, False)
    pos, t0 = A.hall.seats; n = len(pos); rng = np.random.default_rng(4); cols = ['#fdfefd', '#5fcdbc', '#c5d5da', '#efd08a', '#2f8f80']; src = []
    for i, c in enumerate(cols):
        m = Mat(f'player{i}', c, .16, coat=1., coatr=.03); src.append(join([ball(.165, m, seg_=48)] + [ball(.021, Mat('look', '#0a1514', .15, coat=1), None, 20, (s * .052, .15, .045)) for s in (-1, 1)]))
    side = np.sign(pos[:, 0]); swarm('players', src, pos + [0, 0, .79], np.c_[np.zeros((n, 2)), -side * PI / 2 * .86], None, rng.integers(0, 5, n), born=t0 + .1, grow=.36)
    hero = pearl(.2); hop = S.w('out', 0)
    move(hero, lambda t: (V(0, H.END - .95, .835 + .22 * abs(math.sin((t - hop) * PI / .42)) * math.exp(-max(0, t - 1.0) * 2)), None, None), 0, S.last)
    for y in np.arange(.3, 9, 1.75): area((0, y, 2.66), (0, y, 0), .16, 5, '#e6fffa', size_y=1.2)
    area((0, H.END - .6, 2.5), (0, H.END - .6, 1), 1.0, 14, '#d9fff6')
    for i in range(10):                                            # each pair of machines throws its light on the floor as it wakes
        y = i * .88; l = area((0, y, 1.7), (0, y, 0), 2.2, 0, '#bdf5e8', size_y=.7); T = lit(0, y); curves(l.data, 'energy', [26 * seg(f / FPS, T, T + .08) + 60 * math.exp(-((f / FPS - T - .06) / .07) ** 2) for f in range(S.n)], 0)
    def cam(t):
        a = seg(t, 0, go); k = io3(seg(t, go - .22, S.dur + .25)); y = lerp(H.END - .78 - .86 * out3(a), -3.4, k)
        return dict(at=V(.16 * (1 - a) - .1 + .55 * math.sin(k * PI) * .5, y, lerp(lerp(1.2, 1.52, out3(a)), 2.3, k)) + jitter(t, 2, 6) * .02 * k, to=V(0, H.END - .3, lerp(lerp(1.13, 1.4, out3(a)), .55, k)), lens=lerp(36, 29, smooth(k)), focus=V(0, H.END - .2, 1.2) if k < .02 else lerp(1.45, 5.5, smooth(seg(k, .02, 1))), f=lerp(4, 5, k), roll=.05 * math.sin(k * PI) - .07 * (1 - out3(a)))
    camera(cam, 0, S.last); glare(.6, 1.15, .7, haze=('#17302f', 5, 16, .28))
