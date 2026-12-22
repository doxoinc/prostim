"""«…прямо в телефоне.» Layer after layer the phone comes together, and its screen shows the finished job."""
from lib import *
from shots import phone
def build(S):
    on = S.w('phone', 2) + .1; reset(56, look='Khronos PBR Neutral', exposure=.15); world('studio.exr', .55, turn=.4, back='#0a0e10'); backdrop(20, '#7d9097', '#0c1114', (0, 2), 17)
    scr = phone.picture('screen-ai', '../short/assets/done.png', 1.0); scr.set(**{'Specular IOR Level': .1, 'Roughness': .4}); root = empty('stand'); P = phone.make(scr, root, inside=True, back='#cfdcd9'); scr.anim('Emission Strength', lambda t: 0 if t < on else 1.12 + 2.2 * math.exp(-(t - on) * 9), 0, S.last)
    plan = [('rear', -3.6, .04, .34), ('coil', -2.5, .10, .34), ('battery', -1.4, .16, .32), ('low', .9, .22, .3), ('board', 1.9, .26, .3), ('front', 4.6, .42, .3)]
    for k, z, d, l in plan: move(P[k], lambda t, z=z, d=d, l=l: (V(0, 0, z * (1 - back(seg(t, d - .12, d + l), 1.15))), None, None), 0, S.last)
    for i, o in enumerate(P['screws']): at = o.location.copy(); move(o, lambda t, at=at, i=i: (at + V(0, 0, 3.0 * (1 - smooth(seg(t, .2 + i * .012, .52 + i * .012)))), (0, 0, -22 * (1 - seg(t, .2 + i * .012, .52 + i * .012))), None), 0, S.last)
    yaw = lambda t: lerp(1.02, -.16, io3(seg(t, -.05, on + .3))) + .10 * seg(t, on + .2, S.dur); tilt = lambda t: lerp(-.30, 0, io3(seg(t, 0, on + .1)))
    move(root, lambda t: (V(0, 0, .12 * math.sin(t * 3) * (t > on)), Euler((PI / 2 + tilt(t), 0, 0)).to_matrix().to_euler() if False else tuple((Matrix.Rotation(yaw(t), 3, 'Z') @ Matrix.Rotation(PI / 2 + tilt(t), 3, 'X')).to_euler()), None), 0, S.last)
    rb = Mat('band', '#c3d0d4', .3, .85); u = rb.xyz(rb.coord('UV')); rb.set(**{'Emission Color': '#cfe2ea', 'Emission Strength': (u[1] * PI).sin() ** 3 * .05}); r1 = ribbon([(-16, 9, -7), (-7, 7, -1.5), (0, 6, -3.6), (6, 7, 2.5), (16, 9, 9)], 5.2, rb, up=(0, -.35, 1), twist=.5); r2 = ribbon([(-16, 11, 6), (-6, 9, 5.4), (0, 9, 2.4), (7, 10, -4), (16, 12, -6)], 3.6, rb, up=(0, -.5, 1), twist=-.5)
    for k, r in enumerate((r1, r2)): move(r, lambda t, k=k: (V((t * 2.4) * (1 if k else -1), 0, 0), None, None), 0, S.last)
    area((-8, -9, 9), (0, 0, 0), 4, 1900, '#ffffff', visible=False); area((9, -5, 3), (0, 0, 0), 3, 900, '#d6ebf5', visible=False); area((-7, 6, -2), (0, 0, 0), 4, 380, '#ffffff', size_y=9); area((7, 6, 5), (0, 0, 0), 3, 700, '#c9fff2', size_y=9)
    def cam(t):
        k = io3(seg(t, 0, on + .1)); d = lerp(19.5, 18.4, k) - .6 * out3(seg(t, on, S.dur)); return dict(at=V(lerp(1.6, 0, k), -d, lerp(2.4, .0, k)), to=V(0, 0, lerp(1.0, 1.95, k)), lens=lerp(40, 45, k), focus=d - 1, f=9, roll=lerp(.16, 0, k))
    camera(cam, 0, S.last); glare(.35, 1.2)
