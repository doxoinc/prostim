"""A look at a model on its own: run.py view (what is set in VIEW)."""
from lib import *
def build(S):
    what = os.environ.get('VIEW', 'world')
    if what == 'world':
        from shots import world as w; w.build(S, True)
        cams = [dict(at=(1.2, -10, 5.2), to=(0, .2, .9), lens=38, focus=V(0, -1, .5), f=6), dict(at=(-.3, -5.9, 1.05), to=(.25, 0, 1.1), lens=26, focus=V(.2, -2.6, .7), f=2.2), dict(at=(2.4, -2.6, 1.25), to=(-.3, .2, .75), lens=30, focus=V(.3, -1.3, .6), f=2.0), dict(at=(-1.9, 1.2, 3.1), to=(.7, 2.9, 2.7), lens=38, focus=V(.6, 2.75, 3), f=2.2)]
    if what == 'phone':
        reset(48, look='Khronos PBR Neutral'); world('studio.exr', .8, back='#0c1413'); from shots import phone; P = phone.make(inside=True); area((-6, -6, 9), size=4, power=900); area((7, 2, 6), size=3, power=500, color='#c9fff2'); area((0, 8, -6), size=5, power=500)
        for k, z in (('rear', -3.2), ('coil', -2.2), ('battery', -1.0), ('board', 1.0), ('low', .4), ('front', 3.6)): P[k].location.z = z
        for i, o in enumerate(P['screws']): o.location.z = 2.2
        cams = [dict(at=(10, -14, 9), to=(0, 0, 0), lens=48, f=12), dict(at=(4, -3, 4.5), to=(.8, 1.2, 1), lens=50, f=4, focus=V(.7, 1.4, 1.1)), dict(at=(-6, 9, -9), to=(0, 1.5, -2.5), lens=55, f=8)]
    if what == 'arcade':
        reset(64, look='Khronos PBR Neutral'); world('night.exr', .06, back='#04100f'); from shots import arcade as A; A.hall(lambda x, y: 0 if y < 3 else 99); area((0, 3, 2.6), (0, 3, 0), 3, 40, '#bfeee4')
        cams = [dict(at=(.2, -2.4, 1.35), to=(0, 4, .95), lens=28, f=4), dict(at=(.1, 1.0, 1.35), to=(1.55, 1.75, 1.15), lens=34, f=4), dict(at=(.75, 1.5, 1.25), to=(1.4, 1.75, .98), lens=45, f=3)]
    if what == 'beetle':
        reset(48, look='Khronos PBR Neutral'); world('studio.exr', .9, back='#bfe9e1'); from shots import bugs; bugs.beetle(); ball(30, Mat('g', '#9fdccf', .6), loc=(0, 0, -30)); area((-3, -3, 4), size=2, power=160); area((3, 1, 3), size=2, power=90, color='#cffff2')
        cams = [dict(at=(.9, -2.3, 1.0), to=(0, -.1, .15), lens=50, f=5.6), dict(at=(-.3, -1.5, .3), to=(0, -.5, .15), lens=60, f=5.6), dict(at=(1.6, .5, 1.6), to=(0, 0, .15), lens=50, f=8)]
    if what == 'gear':
        reset(48, look='Khronos PBR Neutral'); world('studio.exr', .8, back='#0e2723'); from shots import gear as G, bugs; root = {k: empty(k, (i * 40, 0, 0)) for i, k in enumerate(('console', 'capsule', 'robots', 'gold', 'keys', 'rocket'))}
        for i in range(6): area((i * 40 - 5, -5, 8), (i * 40, 0, 0), 3, 900, '#fff4e4'); area((i * 40 + 6, 2, 5), (i * 40, 0, 0), 3, 500, '#c9fff2'); area((i * 40, 7, 3), (i * 40, 0, 1), 5, 300, size_y=1)
        _, cap, ring = G.console(root['console']); ring.set(**{'Emission Strength': 5.})
        _, lid, base, lamp = G.capsule(root['capsule']); lamp.set(**{'Emission Strength': 4.}); b = bugs.beetle(root['capsule']); b.scale = (.85,) * 3; b.location.z = .06; G.film([(-6, 2, 1.2), (-2.4, .9, 1.3), (0, 1.5, .9), (1.9, .3, .7), (.6, -1.6, .55), (-1.6, -1.0, .8), (-6, -2.5, 1.3)], .62, root['capsule'])
        G.motherboard(root['robots']); ck = G.chip(root['robots'], .95, '#5fcdbc', label='plus', mark='check', label_color='#ffffff'); a, pose = G.robot(root['robots'], (-1.9, 1.5, 0)); pose(lambda t: V(0, 0, .55), lambda t: .2, 0, 2); a, pose = G.robot(root['robots'], (1.9, 1.7, 0), accent='#e2283a'); pose(lambda t: V(.9, .1, 1.3), lambda t: .2, 0, 2)
        s = G.star(root['gold']); s.rotation_euler = (PI / 2 - .2, 0, .4); s.location.z = 1.6; c = G.coin(); rng = np.random.default_rng(2); G_ = swarm('coins', [c], np.c_[rng.uniform(-2.5, 2.5, 160), rng.uniform(-2, 2.5, 160), rng.uniform(-.6, .2, 160)], rng.random((160, 3)) * 6, parent=root['gold'])
        km, mk = Mat('pbt', '#e9efed', .5), Mat('go', '#5fcdbc', .3, coat=.5, emit=.5, glow='#5fcdbc'); km.bump(km.noise(180, 2), .1, .002)
        for i in range(5):
            for j in range(4): k = G.keycap(1, mk if (i, j) == (2, 2) else km); k.parent = root['keys']; k.location = ((i - 2) * 1.06, (j - 2) * 1.06, 0); s_ = G.switch(); s_.parent = root['keys']; s_.location = k.location
        r = G.rocket(root['rocket'])
        X = lambda i, a, b, l, f=8: dict(at=(i * 40 + a[0], a[1], a[2]), to=(i * 40 + b[0], b[1], b[2]), lens=l, f=f); cams = [X(0, (1.2, -7.5, 5.2), (0, -.2, 0), 40), X(1, (2.2, -6.5, 3.2), (0, 0, .9), 42), X(2, (1.0, -5.4, 3.6), (0, .3, .7), 34), X(3, (.6, -6, 2.6), (0, 0, 1), 42), X(4, (-2.4, -4.6, 3.4), (0, 0, 0), 42), X(5, (1.2, -5.2, 1.0), (0, 0, 1.25), 42)]
    bpy.context.scene.render.use_motion_blur = False
    camera(lambda t: cams[min(len(cams) - 1, int(t * FPS + .5))], 0, S.last, 4); glare(.25, 1.2)
