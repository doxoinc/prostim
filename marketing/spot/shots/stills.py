"""Six pictures of the little country, 4:3, for the screens of the arcade and the film (assets/shot-*.png)."""
from lib import *
from shots import world
from shots.pins import pearl
from shots.land import TRAIL, ground
def build(S):
    c, root, P, _ = world.build(S, True); s = bpy.context.scene; s.render.resolution_x, s.render.resolution_y = 1000, 750; b = pearl(.13); s.render.use_motion_blur = False; z0 = world.T0
    spots = [(40, .5), (58, .32), (118, .28), (150, .5), (28, .35), (196, .4)]
    def ball_(t): i, h = spots[min(5, int(t * FPS + .5))]; x, y = TRAIL[i]; return V(x, y, z0 + ground(x, y) + .13 + h), None, None
    move(b, ball_, 0, 5); from shots.gear import star
    for k in range(26): i = 14 + k * 8; x, y = TRAIL[i]; st = star(None, .062); st.location = (x, y, z0 + ground(x, y) + .3); st.rotation_euler = (PI / 2, 0, .5 + k)
    cams = [dict(at=(.6, -5.6, 1.9), to=(.2, -1.0, 1.2), lens=30), dict(at=(1.15, -4.6, 1.25), to=(.05, -1.6, .8), lens=34), dict(at=(-1.5, -2.6, 1.3), to=(.3, .3, 1.1), lens=30), dict(at=(-2.6, -.4, 2.3), to=(-.3, 2.3, 1.9), lens=32), dict(at=(-.9, -5.2, 1.0), to=(-.1, -3.2, .85), lens=36), dict(at=(-1.6, 1.4, 3.6), to=(.4, 3.0, 2.95), lens=36)]
    camera(lambda t: {**cams[min(5, int(t * FPS + .5))], 'f': 5.6, 'focus': ball_(t)[0]}, 0, 5); glare(.25, 1.2)
