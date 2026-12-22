"""«Одно нажатие —» The ball slams the big button on the desk."""
from lib import *
from shots import gear as G
from shots.pins import pearl
def desk(S, hit, parent=None):
    g, cap, ring = G.console(parent); push = lambda t: -.3 * (smooth(seg(t, hit, hit + .05)) - .82 * spring(t - hit - .16, 4, 9) * (t > hit + .16)); move(cap, lambda t: (V(0, 0, push(t)), None, None), 0, S.last); ring.anim('Emission Strength', lambda t: 1.6 + 13 * math.exp(-max(0, t - hit) * 5) * (t >= hit), 0, S.last); return g, cap, ring, push
def build(S):
    hit = S.w('press', 1) + .06; reset(56, look='Khronos PBR Neutral', exposure=.1); world('studio.exr', .42, turn=.5, back='#0b211e'); backdrop(16, '#1f6a5e', '#071512', (0, 4), 10); g, cap, ring, push = desk(S, hit); R = .78; b = pearl(R)
    def fall(t):
        if t < hit: k = seg(t, -.12, hit); z = 5.4 * (1 - .4 * k - .6 * k * k) + .52 + R; st = 1 + .2 * k
        else: x = t - hit; z = .52 + R + push(t) - .1 * math.exp(-x * 12) + (max(0, x - .14) * 6.4 - 9.6 * max(0, x - .14) ** 2); st = 1 - .3 * math.exp(-x * 13) * math.cos(x * 24)
        return V(0, 0, z), None, V(1 / math.sqrt(st), 1 / math.sqrt(st), st)
    move(b, fall, 0, S.last); rng = np.random.default_rng(3); n = 150; a = rng.random(n) * 6.28; sp = 2.5 + rng.random(n) * 6; swarm('sparks', [ball(.022, G.glow_mat('spk', '#ffd9d2', 6), sub=2)], np.c_[np.cos(a) * 1.22, np.sin(a) * 1.22, np.full(n, .12)], None, .4 + rng.random(n) * .9, fly=dict(vel=np.c_[np.cos(a) * sp, np.sin(a) * sp, 2 + rng.random(n) * 5], t0=np.full(n, hit) + rng.random(n) * .03, g=14, floor=.02))
    area((-5, 4, 7), (0, 0, 0), 2.6, 900, '#fff4e6'); area((6, -1, 4), (0, 0, 0), 2.2, 380, '#c9fff2'); area((0, 8, 2.4), (0, 0, .3), 6, 420, size_y=.7); red = point((0, 0, 1.0), 0, '#ff5264', .5); curves(red.data, 'energy', [240 * math.exp(-max(0, f / FPS - hit) * 6) * (f / FPS >= hit) for f in range(S.n)], 0)
    def cam(t):
        k = io3(seg(t, 0, hit)); q = max(0, t - hit); sh = jitter(t, 6, 13) * .34 * math.exp(-q * 7) * (t > hit); e = seg(t, 0, S.dur)
        return dict(at=V(lerp(1.9, .9, e), lerp(-5.2, -7.0, k) + .5 * out3(seg(t, hit, S.dur)), lerp(1.6, 3.7, k)) + sh, to=V(0, lerp(.0, -.35, k), lerp(2.7, .95, k)) + sh * .5, lens=lerp(30, 35, k), focus=V(0, -.7, .6), f=4, roll=lerp(-.14, .04, e))
    camera(cam, 0, S.last); glare(.4, 1.15)
