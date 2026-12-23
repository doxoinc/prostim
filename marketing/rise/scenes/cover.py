"""The post's picture: the country from the water to the lighthouse, the balloon on its way up (1180 × 2580)."""
from scenes.land_day import *
def build(S):
    c = country(S); s = bpy.context.scene; s.render.resolution_x, s.render.resolution_y = 1180, 2580; s.render.use_motion_blur = False; b = c['balloon']; b.location = (-.3, -2.5, 1.62); b.scale = (1.15,) * 3; b.rotation_euler = (.03, .06, .4)
    P = [(-.3 + .62 * math.sin(k * .55), -2.3 + k * .42, 2.2 + k * .16) for k in range(9)]
    for i, st in enumerate(stars(P, .07)): st.rotation_euler = (PI / 2, 0, .4 * i)
    cl = c['clouds']; cl[2].hide_render = True
    camera(lambda t: dict(at=(.35, -6.9, 1.9), to=(.05, -1.0, 1.72), lens=31, f=8, focus=V(-.3, -2.5, 1.6)), 0, 1); glare(.25, 1.2)
