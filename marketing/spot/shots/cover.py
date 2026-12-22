"""A portrait still of the country for the phone's feed (assets/cover-tall.png)."""
from lib import *
from shots import world
from shots.pins import pearl
from shots.land import TRAIL, ground
def build(S):
    world.build(S, True); s = bpy.context.scene; s.render.resolution_x, s.render.resolution_y = 1180, 2580; s.render.use_motion_blur = False; b = pearl(.13); x, y = TRAIL[46]; b.location = (x, y, world.T0 + ground(x, y) + .62)
    camera(lambda t: dict(at=(.35, -6.2, 1.75), to=(.12, -1.0, 1.28), lens=35, f=6, focus=V(x, y, .9)), 0, 1); glare(.25, 1.2)
