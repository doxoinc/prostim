"""«Это дотоп!» The ball falls into a field of pins; the wave it makes brings up the logo."""
from lib import *
from shots.pins import field, pearl, DOT
def build(S):
    s = reset(48, look='Khronos PBR Neutral', exposure=.1); world('studio.exr', .55, turn=.6, back='#9fdccf')
    hit = S.w('this', 1) - .22; field(hit); box(20, 34, .02, 0, 1, Mat('under', '#0b2f29', .9), None, (0, 3, -.62))  # or the sky shines between the rows
    b = pearl(.5)
    def fall(t):
        if t < hit: k = t / hit; z = 4.4 * (1 - .35 * k - .65 * k * k) + .52; st = 1 + .22 * k
        else:
            x = t - hit; z = .52 - .34 * math.exp(-x * 9) * math.cos(x * 21) + .62 * smooth(seg(x, .06, .32)) ; st = 1 - .26 * math.exp(-x * 13) * math.cos(x * 30)
        return V(DOT.x, DOT.y, z), None, V(1 / math.sqrt(st), 1 / math.sqrt(st), st)
    move(b, fall, 0, S.last)
    area((-6, 5, 9), (0, 0, 0), 5, 900, '#fff6ec'); area((7, -3, 5), (0, 0, 0), 3, 420, '#d8fff6'); area((0, 9, 3.5), (0, 0, 0), 6, 380, '#ffffff', size_y=1.2)
    def cam(t):
        k = io3(seg(t, hit - .02, hit + .75)); d = seg(t, 0, S.dur); j = jitter(t, 3, 9) * .09 * math.exp(-max(0, t - hit) * 6) * (t > hit)
        at = V(-.98, -4.6 + d * .3, 1.35).lerp(V(.35 - d * .35, -6.6, 15.4 - d * .8), k) + j; to = V(-.98, 0, 1.0 + 1.6 * (1 - seg(t, 0, hit))).lerp(V(0, .55, .4), k) + j * .6
        return dict(at=at, to=to, lens=lerp(30, 45, k), focus=V(DOT.x, 0, .8), f=lerp(1.6, 5, k), roll=lerp(-.12, 0, k))
    camera(cam, 0, S.last); glare(.3, 1.2)
