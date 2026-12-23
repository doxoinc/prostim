"""The little country from the first spot, without the phone and the ball: its hero is the balloon."""
from lib import *
from shots import land
from shots.land import TRAIL, ground, TOP
def country(S, sky=('sunrise.exr', .85, 2.2, '#c4ece4'), exposure=.25, lamps=True, lush=1.0):
    reset(24, look='Khronos PBR Neutral', exposure=exposure); world(sky[0], sky[1], turn=sky[2], back=sky[3]); c = land.country(S, None, lush=lush)
    if lamps: area((-6, -5, 8), (0, 0, 0), 1.6, 1500, '#fff0d6'); area((6, 3, 5), (0, 0, 0), 4, 300, '#d2fff4')
    burner(c['balloon']); return c
def burner(b):
    """The flame under the envelope, its ring, and little flags on the ropes."""
    st = Mat('burner', '#cfd6d5', .25, 1.); lathe([(.012, -.345), (.02, -.345), (.02, -.325), (.012, -.325)], 24, st, b, close=True)
    for s in (-1, 1): tube([(s * .036, 0, -.345), (0, 0, -.335)], .003, st, b, 1, smooth_=False)
    fl = lathe(rounded([(0, 0), (.012, .012), (.014, .03), (.006, .07), (0, .085)], .004), 24, Mat('flame', '#ffb04a', .5, emit=16, glow='#ffc36b'), b); fl.location.z = -.33; b['flame'] = fl.name
    ring = lathe(rounded([(.246, .03), (.268, .03), (.268, .06), (.246, .06)], .006), 96, Mat('belt', '#f1bf55', .25, .9), b, close=True); return b
def stars(points, r=.062, first=0.0):
    from shots.gear import star
    out = []
    for k, p in enumerate(points): st = star(None, r); st.location = p; out.append(st)
    return out
