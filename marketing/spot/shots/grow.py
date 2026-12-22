"""«Улучшай.» The same country, richer with every moment: the camera winds up to the lighthouse."""
from lib import *
from shots import land, world
from shots.land import TRAIL, ground, TOP
from shots.pins import pearl
def build(S):
    reset(40, look='Khronos PBR Neutral', exposure=.2); globals()['world_'] = world; from lib import world as sky; sky('sunset.exr', .9, turn=.8, back='#f0e6d2'); c = land.country(S, -.45, seed=5, lush=1.0); A, B = 0, S.last
    area((-6, -4, 5), (0, 1, 1), 1.4, 1500, '#ffdca8'); area((5, 2, 6), (0, 2, 1), 4, 300, '#c9fff2')
    for i, (o, d) in enumerate(c['things']): at = o.location.copy(); r = o.rotation_euler.copy(); k0 = o.scale[0]; a = .02 + i * .1; move(o, lambda t, at=at, r=r, k0=k0, a=a: (at, (r[0], r[1], r[2] + 1.4 * (1 - out3(seg(t, a, a + .5)))), k0 * max(.001, back(seg(t, a, a + .36), 2.4))), A, B)
    for i, o in enumerate(c['clouds']):
        if i in (0, 2, 3): o.hide_render = True
        at = o.location.copy(); move(o, lambda t, at=at, i=i: (at + V(.5 * t * (1 if i % 2 else -1), 0, 0), None, None), A, B)
    x, y = TOP; top = V(x, y, ground(x, y)); at_b = c['balloon'].location.copy(); move(c['balloon'], lambda t: (V(-1.35, 1.9, 2.3 + 1.2 * t), (0, 0, t), 1.15), A, B)
    lamp = spot(tuple(top + V(0, 0, 1.12)), (6, -6, 2.4), 900, '#ffe6b0', 26, .7, .04); move(lamp, lambda t: (top + V(0, 0, 1.12), tuple(V(math.sin(1.2 - t * 5), -math.cos(1.2 - t * 5), -.2).to_track_quat('-Z', 'Y').to_euler()), None), A, B)
    b = pearl(.13); K = [(-.1 + k * .24, 150 + k * 21) for k in range(6)]
    def run(t):
        for (a, i), (e, j) in zip(K, K[1:]):
            if t <= e: k = (t - a) / (e - a); p, q = TRAIL[min(239, i)], TRAIL[min(239, j)]; x, y = p * (1 - k) + q * k; return V(x, y, lerp(ground(*p), ground(*q), k) + .13 + 1.3 * k * (1 - k)), None, None
    move(b, run, A, B)
    def cam(t):
        k = smooth(seg(t, 0, S.dur + .1)); a = lerp(-1.25, .25, k); d = lerp(4.6, 3.1, k); return dict(at=V(x * .4 + math.sin(a) * d, y - .6 - math.cos(a) * d, lerp(1.9, 3.9, k)), to=V(x * .7, y - .3, lerp(1.75, 2.95, k)), lens=lerp(30, 33, k), focus=top + V(0, 0, .3), f=2.4, roll=lerp(-.12, .05, k))
    camera(cam, A, B); glare(.35, 1.15)
