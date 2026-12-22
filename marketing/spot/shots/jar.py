"""«…и запись у тебя!» A capsule snaps shut over the bug; its film runs off the frame."""
from lib import *
from shots import gear as G, bugs
from shots.press import desk
def build(S):
    shut = S.w('record', 1); reset(56, look='Khronos PBR Neutral', exposure=.12, bounces=8); world('studio.exr', .5, turn=2.2, back=('#1f6a5e', '#061411')); g, lid, base, lamp = G.capsule(); far = empty('far', (-2.6, 6.2, -.02)); desk(S, -9, far)
    move(lid, lambda t: (V(0, 0, 1.65 + 5.0 * (1 - in2(seg(t, -.08, shut))) if t < shut else 1.65 + .10 * abs(math.sin((t - shut) * 22)) * math.exp(-(t - shut) * 14)), (0, 0, lerp(-1.5, 0, seg(t, 0, shut))), None), 0, S.last)
    lamp.anim('Emission Strength', lambda t: 1. if t < shut else 3.2 + 7 * math.exp(-(t - shut) * 8) + 2.5 * math.sin(t * 9), 0, S.last)
    b = bugs.beetle(g, lambda t: 34 * t, 0, S.last); b.scale = (.98,) * 3; b.location.z = .06; move(b, lambda t: (V(.05 * math.sin(t * 6), .1 + .09 * math.cos(t * 5), .062), (-.05 * abs(math.sin(t * 20)), 0, -.5 + 1.3 * smooth(seg(t, shut - .1, S.dur)) + .16 * math.sin(t * 17)), None), 0, S.last)
    o, m, run = G.film([(-7, 3.4, 2.5), (-3.2, 2.5, 1.7), (0, 1.75, 1.0), (1.9, .7, .3), (1.5, -1.2, -.3), (-.35, -1.8, -.62), (-2.4, -1.5, -.3), (-7, -3.2, .9)], .74); 
    for f in range(S.n): run.outputs[0].default_value = lerp(0, 5.2, out3(seg(f / FPS, shut - .12, S.dur + .5))); run.outputs[0].keyframe_insert('default_value', frame=f)
    move(o, lambda t: (V(0, 0, -3.2 * (1 - out3(seg(t, shut - .3, shut + .12)))), None, None), 0, S.last)
    area((-2.6, -3.4, 2.4), (0, 0, .4), 1.2, 170, '#fff4e6'); area((-5, -4, 7), (0, 0, .8), 2.4, 700, '#fff4e6'); area((6, 1, 4), (0, 0, .8), 2.4, 460, '#c9fff2'); area((0, 7, 3.5), (0, 0, .8), 6, 420, size_y=.9); r = point((0, 0, 1.5), 0, '#ff5264', .3); curves(r.data, 'energy', [22 * (f / FPS >= shut) for f in range(S.n)], 0)
    def cam(t):
        e = out3(seg(t, 0, S.dur + .2)); q = max(0, t - shut); a = lerp(-1.15, .32, e); d = lerp(4.6, 5.6, smooth(seg(t, 0, .6))); sh = jitter(t, 8, 13) * .16 * math.exp(-q * 8) * (t > shut)
        return dict(at=V(math.sin(a) * d, -math.cos(a) * d, lerp(.9, 2.2, e)) + sh, to=V(0, 0, 1.0) + sh * .5, lens=39, focus=V(math.sin(a) * .5, -math.cos(a) * .5, .5), f=4.5, roll=lerp(.12, -.03, e))
    camera(cam, 0, S.last); glare(.4, 1.15)
