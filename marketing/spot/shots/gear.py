"""Machines and prizes: the report button, the glass capsule, the board with its robots, gold, the keyboard, the rocket."""
from lib import *
from shots.phone import board_material

def metal(name='alu', color='#cfd6d5', rough=.26, stretch=(1, 1, 90), amount=.2):
    m = Mat(name, color, rough, 1.); m.set(Roughness=m.noise(4, 3, .55, stretch=stretch) * amount + rough - amount / 2); return m
def spun(name='spun', color='#c9d1d0', rough=.24):
    """Turned on a lathe: fine rings that catch the light in a fan."""
    m = Mat(name, color, rough, 1., aniso=.75); x, y, z = m.xyz(m.coord()); r = (x * x + y * y)._m('SQRT'); m.bump((r * 420).sin() + m.noise(3, 2) * .5, .05, .002); t = m.node('ShaderNodeTangent', direction_type='RADIAL', axis='Z'); m.t.links.new(t.outputs[0], m.b.inputs['Tangent']); m.set(Roughness=(r * 160).sin() * .03 + m.noise(7, 4) * .1 + rough - .05); return m
def gear(n, r0, r1, z0, z1, mat, parent=None, duty=.5):
    pts = []
    for i in range(n):
        for k, r in ((0, r0), (duty * .7, r1), (duty, r1), (duty + (1 - duty) * .3, r0)): a = 2 * PI * (i + k) / n; pts.append((r * math.cos(a), r * math.sin(a)))
    return slab(pts, z0, z1, (r1 - r0) * .25, 2, mat, parent, 'gear')
def screw(r, mat, parent, loc, hexa=True, rot=0):
    o = lathe(rounded([(r * .55, r * .12), (r * .6, r * .42), (r * .95, r * .38), (r, 0)], r * .1, 3), 28, mat, parent); o.location = loc; h = slab([(r * .56 * math.cos(a), r * .56 * math.sin(a)) for a in np.linspace(0, 2 * PI, 7)[:-1]], r * .02, r * .1, r * .01, 1, Mat('socket', '#0a0c0c', .5, .5), parent); h.location = loc; h.rotation_euler.z = rot; return o
def glow_mat(name, color, k=4.0): return Mat(name, color, .35, emit=k, glow=color)

def console(parent=None):
    """The report button set in a studio desk. Returns the moving cap and the ring of light."""
    g = empty('console', parent=parent); base = Mat('desk', '#1b2524', .5, .2, coat=.15); base.bump(base.noise(140, 2, .5), .28, .004); alu, sp, st, blk = metal('rail-alu', '#aebab8', .3, (90, 1, 1)), spun(), metal('fix', '#dfe5e4', .22), Mat('rubber', '#0b0f0f', .6)
    pl = slab(outline(9, 9, .3, 8), -.3, 0, .05, 4, base, g, 'desk'); pr = Mat('print', '#000000', .4); 
    disc = lathe(rounded([(0, -.05), (2.0, -.05), (2.0, .06), (1.92, .1), (1.42, .1), (1.38, .02), (1.32, .02), (1.32, -.02), (0, -.02)], .03, 5), 160, sp, g, 'disc'); mp = sp.node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / 4.05, 1 / 4.05, 1); mp.inputs['Location'].default_value = (.5, .5, 0); sp.t.links.new(sp.coord().s, mp.inputs[0]); lb = drawn('broken', .03, .008, 3, Mat('label', '#f3fbf9', .35), g, .35); lb.location = (.22, -2.8, .01)
    gear(150, 2.02, 2.09, -.1, .05, metal('knurl', '#8d9a98', .3), g); lathe(rounded([(2.1, -.02), (2.22, -.02), (2.22, .03), (2.1, .03)], .02), 128, blk, g, close=True)
    for i in range(8): a = i * PI / 4 + PI / 8; screw(.075, st, g, (1.68 * math.cos(a), 1.68 * math.sin(a), .1), rot=i)
    ring = Mat('ring', '#ff4757', .3); ring.set(**{'Emission Color': '#ff3b4e'}); lathe(rounded([(1.2, .0), (1.31, .0), (1.31, .07), (1.2, .07)], .025), 128, ring, g, close=True)
    cap = empty('cap', parent=g); red = Mat('cap-red', '#d81f33', .16, coat=1., coatr=.03); smudge(red, .06, 3, .15); lathe(rounded([(0, .52), (.35, .52), (.7, .49), (1.0, .4), (1.12, .26), (1.15, .1), (1.15, -.15), (0, -.15)], .12, 8), 160, red, cap); wh = Mat('inlay', '#ffffff', .2, coat=1.); lathe(rounded([(.44, .505), (.56, .5), (.56, .512), (.44, .52)], .004), 96, wh, cap, close=True); o = lathe(rounded([(0, .53), (.22, .53), (.24, .505)], .01), 64, wh, cap); lathe(rounded([(1.155, -.1), (1.185, -.1), (1.185, .1), (1.155, .1)], .01), 128, blk, cap, close=True)
    # the rest of the desk: knobs, faders, a meter, lamps, a grille
    for i, x in enumerate((-3.2, -2.3 + .1, 2.3 - .1, 3.2)):
        kn = empty('knob', (x, 3.0, 0), g); lathe(rounded([(0, 0), (.32, 0), (.32, .05), (.26, .08), (.24, .4), (.2, .44), (0, .44)], .02), 64, blk, kn); gear(48, .25, .272, .08, .36, blk, kn); lathe(rounded([(0, .44), (.19, .44), (.19, .455), (0, .46)], .006), 64, sp if False else alu, kn); box(.03, .16, .012, .004, 1, glow_mat(f'mark{i}', '#7ff0d8', 2.5), kn, (.0, .12, .46)); kn.rotation_euler.z = [.7, -.4, 1.4, -1.9][i]
        for j in range(11): a = -2.3 + j * .46 + PI / 2; box(.012, .06, .004, 0, 1, Mat('tick', '#dff3ee', .5), g, (x + .42 * math.cos(a), 3.0 + .42 * math.sin(a), .003), (0, 0, a - PI / 2))
    for i in range(6):
        x = -3.6 + i * .42; box(.05, 1.5, .02, .008, 2, Mat('slot', '#020303', .8), g, (x, -3.05, .002)); y = -3.5 + (i * 37 % 10) * .09; box(.22, .36, .14, .05, 4, blk, g, (x, y, .09)); box(.18, .018, .15, .004, 1, glow_mat(f'fader{i}', '#ffffff', .8), g, (x, y, .092))
    for i in range(14): box(.1, .2, .03, .012, 2, glow_mat(f'led{i}', '#5fe0c6' if i < 9 else '#f3cf74' if i < 12 else '#ff5a68', 3.2 if i < 10 else .15), g, (1.5 + i * .14, -3.7, .012))
    for i in range(12):
        for j in range(6): lathe([(0, .001), (.035, .001), (.045, .006), (.05, 0)], 14, Mat('hole', '#000000', .9), g).location = (1.6 + i * .15, -3.3 + j * .13, .002)
    for x in (-4.2, 4.2):
        for y in (-4.2, 4.2): screw(.13, st, g, (x, y, 0), rot=.4)
    cab = Mat('cord', '#5fcdbc', .5); cab.bump((cab.xyz(cab.coord('UV'))[0] * 900).sin(), .4, .004); tube([(-3.9, 1.8, .25), (-3.2, 1.4, .5), (-2.6, .9, .2), (-3.1, .1, .12), (-4.3, -.6, .15)], .055, cab, g, 6); lathe(rounded([(0, 0), (.13, 0), (.13, .3), (.08, .34), (.07, .5), (0, .5)], .02), 32, alu, g).location = (-3.95, 1.85, 0)
    return g, cap, ring

def capsule(parent=None):
    """A glass capsule with steel caps. Returns lid, base and the lamp material."""
    g = empty('capsule', parent=parent); st, sp, blk, mint = metal('cap-steel', '#d5dcdb', .22), spun('cap-spun', '#d5dcdb', .2), Mat('seal', '#0c1111', .55), Mat('cap-mint', '#5fcdbc', .22, coat=1., coatr=.03); lamp = Mat('lamp', '#ff4757', .3, glow='#ff3b4e'); glass = Mat('glass', '#f4fffc', .015, trans=1., ior=1.12, coat=.4); clear(glass)
    lid, base = empty('lid', parent=g), empty('base', parent=g)
    lathe([(.86, .03), (.86, 1.62), (.835, 1.62), (.835, .03)], 128, glass, base, close=True)
    def cap(p, s):
        lathe(rounded([(0, 0), (1.0, 0), (1.02, -.02 * 1), (1.02, -.2), (.96, -.26), (.9, -.28), (.9, -.36), (.82, -.42), (0, -.42)], .03, 5), 128, mint, p).scale = (1, 1, s); lathe(rounded([(.8, 0), (.98, 0), (.98, .05), (.9, .07), (.8, .07)], .015), 128, st, p, close=True).scale = (1, 1, s); lathe(rounded([(1.02, -.17), (1.05, -.17), (1.05, -.06), (1.02, -.06)], .012), 128, blk, p, close=True).scale = (1, 1, s); k = gear(110, .905, .935, -.35, -.29, st, p); k.scale = (1, 1, s); lathe(rounded([(1.021, -.225), (1.03, -.225), (1.03, -.19), (1.021, -.19)], .004), 128, lamp, p, close=True).scale = (1, 1, s); lathe([(0, .001), (.84, .001)], 96, sp, p).scale = (1, 1, s)
        for i in range(12): a = i * PI / 6; o = screw(.035, st, p, (.93 * math.cos(a), .93 * math.sin(a), .065 * s), rot=i); o.scale = (1, 1, s)
        for i in range(3): a = i * 2 * PI / 3 + .4; e = empty('latch', (1.04 * math.cos(a), 1.04 * math.sin(a), 0), p); e.rotation_euler.z = a; box(.07, .2, .34, .02, 3, st, e, (.02, 0, -.02 * s)); box(.05, .12, .14, .015, 3, blk, e, (.06, 0, .06 * s)); screw(.03, sp if False else st, e, (.055, 0, -.12 * s)).rotation_euler.y = PI / 2
    cap(base, 1); cap(lid, -1); lid.location.z = 1.65; t = drawn('REC', .03, .008, 3, Mat('rec', '#ffffff', .25, coat=1.), lid, .34); t.location = (.08, 0, .43); ball(.07, lamp, lid, 24, (-.42, .11, .425)).scale = (1, 1, .4)
    return g, lid, base, lamp
def film(points, width=.62, parent=None, n=260, names=('film-0', 'film-1', 'film-2', 'film-3'), up=(0, 0, 1)):
    """A strip of film along a line: perforated edges and pictures that glow a little."""
    from shots.bugs import _sp
    P = np.array(_sp([tuple(p) for p in points], n)); d = np.gradient(P, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; u = np.tile(np.array(up, float), (len(P), 1)); u -= d * np.sum(u * d, 1)[:, None]; u /= np.linalg.norm(u, axis=1)[:, None]; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    v = np.concatenate([P - u * width / 2, P + u * width / 2]); m = len(P); f = [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)]; uv = np.concatenate([np.c_[s / width, np.zeros(m)], np.c_[s / width, np.ones(m)]]); mt = Mat('film', '#0b1110', .14, coat=1., coatr=.03); c = mt.xyz(mt.coord('UV')); a, b = c[0] + mt.anim_ if False else c[0], c[1]; sh = mt.node('ShaderNodeValue'); sh.name = 'run'; a = a + N(mt.t, sh.outputs[0]); per = ((a * 7).frac() - .5).abs().lt(.22) * (((b - .5).abs() - .435).abs().lt(.026)); fr = (a * .92).frac(); inn = (fr - .5).abs().lt(.46) * (b - .5).abs().lt(.36); mp = mt.node('ShaderNodeCombineXYZ'); mt.t.links.new(((fr - .5) / .92 + .5).s, mp.inputs[0]); mt.t.links.new(((b - .5) / .72 + .5).s, mp.inputs[1]); ims = [mt.image(f'assets/{k}.png', N(mt.t, mp.outputs[0])) for k in names if os.path.exists(os.path.join(HERE, f'assets/{k}.png'))]; w = ((a * .92).floor() / 4).frac(); col = ims[0] if ims else mt.mix(val(mt, 0), '#5fcdbc', '#5fcdbc')
    for i, im in enumerate(ims[1:]): col = mt.mix(w.gt(.12 + i * .25), col, im)
    mt.set(**{'Base Color': mt.mix(inn, '#0b1110', col), 'Emission Color': col, 'Emission Strength': inn * .9, 'Alpha': per * -1 + 1}); o = mesh('film', v, f, mt, True, parent, uv=uv); modify(o, 'SOLIDIFY', thickness=.006); o['run'] = 0; return o, mt, sh

def robot(parent, loc, yaw=0.0, tone='#dfe5e4', reach=(1.5, 1.35), accent='#5fcdbc', wide=.5):
    """A six-axis arm. pose(target) bends it so that the fingers stand over the target, pointing down."""
    g = empty('robot', loc, parent); bodym = Mat(f'robot{loc[0]:.1f}', tone, .3, .35, coat=.8, coatr=.06); smudge(bodym, .1, 3, .3); st, dk, ac = metal('axis', '#aab4b3', .24), Mat('joint', '#141a1b', .4, .3, coat=.4), Mat(f'accent{loc[0]:.1f}', accent, .3, coat=.8)
    lathe(rounded([(0, 0), (.52, 0), (.52, .07), (.44, .11), (.4, .3), (0, .3)], .025), 72, dk, g)
    for i in range(10): a = i * PI / 5; screw(.035, st, g, (.47 * math.cos(a), .47 * math.sin(a), .08), rot=i)
    t = empty('turret', (0, 0, .3), g); lathe(rounded([(0, 0), (.37, 0), (.38, .05), (.36, .28), (.26, .36), (0, .36)], .04), 72, bodym, t); lathe(rounded([(.372, .02), (.39, .02), (.39, .06), (.372, .06)], .008), 72, ac, t, close=True)
    for s in (-1, 1): box(.12, .5, .62, .1, 5, bodym, t, (s * .24, 0, .46))
    A, B = reach; sh = empty('shoulder', (0, 0, .62), t)
    def hub(p, r, w, z=0, x=0): o = lathe(rounded([(0, -w / 2), (r, -w / 2), (r, w / 2), (0, w / 2)], .025), 48, dk, p, axis='X'); o.location = (x, 0, z); e = [lathe(rounded([(0, 0), (r * .72, 0), (r * .7, .02), (0, .025)], .006), 48, st, p, axis='X') for _ in range(2)]; e[0].location = (x + w / 2, 0, z); e[1].location = (x - w / 2, 0, z); e[1].scale = (-1, 1, 1); [setattr(screw(.018, st, p, (x + sd * (w / 2 + .012), r * .5 * math.cos(q), z + r * .5 * math.sin(q))), 'rotation_euler', (0, sd * PI / 2, 0)) for sd in (-1, 1) for q in np.linspace(0, 2 * PI, 7)[:-1]]
    def link_(p, L_, w0, w1, th): pts = [(w0 * math.cos(q), w0 * math.sin(q)) for q in np.linspace(PI, 2 * PI, 14)] + [(w1 * math.cos(q), L_ + w1 * math.sin(q)) for q in np.linspace(0, PI, 14)]; o = slab(pts, -th / 2, th / 2, .035, 5, bodym, p); o.data.transform(Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))); c = slab([(w0 * .42 * math.cos(q), w0 * .42 * math.sin(q) + L_ * .27) for q in np.linspace(PI, 2 * PI, 10)] + [(w1 * .42 * math.cos(q), L_ * .74 + w1 * .42 * math.sin(q)) for q in np.linspace(0, PI, 10)], -th / 2 - .006, th / 2 + .006, .012, 2, dk, p); c.data.transform(Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))); return o
    link_(sh, A, .2, .15, .26); hub(sh, .2, .42); el = empty('elbow', (0, 0, A), sh); hub(el, .165, .36); link_(el, B, .15, .1, .2); wr = empty('wrist', (0, 0, B), el); hub(wr, .11, .27)
    hd = empty('hand', (0, 0, 0), wr); lathe(rounded([(0, -.08), (.1, -.08), (.1, -.24), (.135, -.26), (.135, -.33), (0, -.33)], .012), 40, bodym, hd); lathe(rounded([(.1, -.2), (.112, -.2), (.112, -.17), (.1, -.17)], .004), 40, ac, hd, close=True); box(wide * 2 + .1, .13, .07, .02, 3, dk, hd, (0, 0, -.36)); box(wide * 2 - .1, .05, .02, .006, 2, st, hd, (0, -.07, -.36)); fg = []
    for s in (-1, 1): f = empty('finger', (s * .1, 0, -.39), hd); box(.045, .1, .2, .014, 3, st, f, (0, 0, -.09)); box(.03, .09, .07, .01, 2, dk, f, (-s * .012, 0, -.2)); fg.append(f)
    hose = Mat('hose', '#0d1213', .45); hose.bump((hose.xyz(hose.coord('UV'))[0] * 500).sin(), .8, .01)
    for s in (-.16, .16): tube([(s, .16, .1), (s * 1.1, .3, .5), (s, .22, A * .6), (s, .18, A * .95)], .024, hose, sh, 5); tube([(s * .8, .18, -.05), (s * .9, .28, B * .3), (s * .7, .14, B * .7), (s * .6, .1, B * .95)], .018, hose, el, 5)
    def angles(p):
        d = Vector(p) - Vector(loc) - V(0, 0, .92); yawv = math.atan2(d.y, d.x) - PI / 2; r, z = d.xy.length, d.z + .62; D = min(math.hypot(r, z), A + B - .01); a = math.atan2(r, z); q1 = math.acos(clamp((A * A + D * D - B * B) / (2 * A * D), -1, 1)); q2 = math.acos(clamp((A * A + B * B - D * D) / (2 * A * B), -1, 1)); s, e = a - q1, PI - q2; return yawv, -s, -e, s + e
    def pose(fn, grip, a, b, spin=lambda t: 0):
        """fn(t) → the point between the fingertips, grip(t) → half the gap."""
        q = lambda t: angles(fn(t)); move(t_, lambda t: (V(0, 0, .3), (0, 0, q(t)[0]), None), a, b); move(sh, lambda t: (V(0, 0, .62), (q(t)[1], 0, 0), None), a, b); move(el, lambda t: (V(0, 0, A), (q(t)[2], 0, 0), None), a, b); move(wr, lambda t: (V(0, 0, B), (q(t)[3], 0, 0), None), a, b); move(hd, lambda t: (V(0, 0, 0), (0, 0, spin(t)), None), a, b)
        for s, f in zip((-1, 1), fg): move(f, lambda t, s=s: (V(s * grip(t), 0, -.39), None, None), a, b)
    t_ = t; return g, pose
def chip(parent, size=.9, top='#12201f', legs=11, label=None, label_color='#ffffff', mark=None, emit=0., name='chip', gold=True):
    g = empty(name, parent=parent); body = Mat(name + '-top', top, .34, coat=.35); body.bump(body.noise(120, 2), .12, .003); slab(outline(size, size, .03, 3), .05, .19, .02, 3, body, g); pin = Mat('pin-gold', '#e0bd7a' if gold else '#d5dcdb', .22, 1.); P = []
    for s in range(4):
        for i in range(legs): u = (i - (legs - 1) / 2) * size * .84 / (legs - 1); r = Matrix.Rotation(s * PI / 2, 4, 'Z'); o = mesh('p', *_leg(size * .035), pin); o.data.transform(r @ Matrix.Translation((size / 2 - .01, u, 0))); P.append(o)
    join(P, 'pins', g); o = lathe(rounded([(0, .192), (.03, .192), (.034, .188)], .002), 20, Mat('dimple', '#0a0f0f', .3), g); o.location = (-size * .4, size * .4, 0)
    if mark: k = drawn(mark, .014, .004, 2, Mat(name + '-mark', label_color, .25, emit=emit, glow=label_color), g, size * .3); k.location = (0, size * .1 if label else 0, .196)
    if label: k = drawn(label, .01, .003, 2, Mat(name + '-text', label_color, .3, emit=emit * .7, glow=label_color), g, size * .098); k.location = (0, -size * .3 if mark else -.03, .195)
    return g
def _leg(w):
    prof = [(0, .12), (.05, .12), (.075, .1), (.085, .03), (.11, .005), (.17, .005)]; v = [(x, s * w / 2, z + d) for x, z in prof for s in (-1, 1) for d in (0, .016)]; f = []
    for i in range(len(prof) - 1): a, b = i * 4, i * 4 + 4; f += [(a, a + 2, b + 2, b), (a + 1, b + 1, b + 3, a + 3), (a, b, b + 1, a + 1), (a + 2, a + 3, b + 3, b + 2)]
    return v, f + [(0, 1, 3, 2), (len(v) - 4, len(v) - 2, len(v) - 1, len(v) - 3)]
def motherboard(parent=None, size=12, hole=.8, seed=5):
    """The board seen from close by, full of parts, the middle left free."""
    g = empty('board', parent=parent); slab(outline(size, size, .2, 5), -.12, 0, .02, 2, board_material(size, 'mobo', 2.2), g, 'pcb'); rng = np.random.default_rng(seed); alu, blk, cop = metal('can', '#dbe1e0', .2), Mat('epoxy', '#111616', .4, coat=.3), Mat('cu', '#c98a58', .3, 1.); blue = Mat('sleeve', '#17403b', .3, coat=.5)
    cap = join([lathe(rounded([(0, .02), (.13, .02), (.13, .3), (.115, .32), (0, .318)], .012), 40, alu), lathe(rounded([(.131, .05), (.133, .05), (.133, .29), (.131, .29)], .001), 40, blue, close=True), slab(outline(.3, .3, .04, 3), 0, .04, .008, 2, blk)] + [box(.004, .16, .004, 0, 1, blk, None, (0, 0, .3185), (0, 0, a)) for a in (0, PI / 3, 2 * PI / 3)], 'cap')
    res = join([box(.12, .07, .035, .006, 1, blk, None, (0, 0, .02)), box(.028, .074, .04, .006, 1, alu, None, (-.055, 0, .02)), box(.028, .074, .04, .006, 1, alu, None, (.055, 0, .02))], 'res'); mlc = join([box(.12, .07, .065, .01, 2, Mat('mlcc', '#b08d64', .45), None, (0, 0, .034)), box(.026, .074, .07, .01, 1, alu, None, (-.055, 0, .034)), box(.026, .074, .07, .01, 1, alu, None, (.055, 0, .034))], 'mlcc')
    ind = join([slab(outline(.4, .4, .06, 4), 0, .2, .025, 3, blk), lathe(rounded([(0, .2), (.13, .2), (.13, .212), (0, .215)], .004), 32, Mat('ferrite', '#5b6664', .5, .4))], 'ind'); so = []
    for i in range(4):
        for s in (-1, 1): o = mesh('p', *_leg(.045), Mat('tin', '#d5dcdb', .25, 1.)); o.data.transform(Matrix.Rotation(0 if s > 0 else PI, 4, 'Z') @ Matrix.Translation((.13, (i - 1.5) * .11, 0))); so.append(o)
    soic = join([box(.28, .46, .12, .015, 2, blk, None, (0, 0, .1))] + so, 'soic'); xt = join([slab(outline(.42, .18, .089, 8, 2), 0, .12, .03, 4, alu)], 'xtal')
    pos, rot, pick, used = [], [], [], []
    for k, n, r in ((0, 34, .22), (3, 16, .3), (4, 26, .32), (5, 9, .28), (1, 420, .085), (2, 380, .085)):
        for _ in range(n * 6):
            if n <= 0: break
            p = rng.uniform(-size / 2 + .4, size / 2 - .4, 2)
            if max(abs(p[0]), abs(p[1])) < hole + r or any((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < (r + q[2]) ** 2 for q in used): continue
            used.append((*p, r)); pos.append((*p, 0)); rot.append((0, 0, rng.integers(0, 4) * PI / 2)); pick.append(k); n -= 1
    swarm('parts', [cap, res, mlc, ind, soic, xt], pos, rot, None, np.array(pick), parent=g)
    hs = empty('sink', (2.6, 3.1, 0), g); slab(outline(1.7, 1.7, .05, 3), .02, .2, .02, 2, metal('fins', '#7fa39c', .3), hs)
    for i in range(12): box(.05, 1.66, .75, .012, 2, bpy.data.materials['fins'], hs, (-.78 + i * .142, 0, .5))
    return g, used

GOLD = None
def gold(name='gold', rough=.17, color='#f1bf55'):
    m = Mat(name, color, rough, 1.); m.set(**{'Base Color': m.mix(m.ao(.12), '#a86a17', color), 'Roughness': m.noise(5, 6, .65) * .16 + rough - .07}); m.bump(m.noise(90, 3, .6), .04, .003); return m
def star(parent=None, size=1.0):
    """The spark as a medal: a cut four-pointed star on a rim of beads."""
    g = empty('star', parent=parent); G, G2 = gold(), gold('gold-deep', .3, '#d99a35'); N_ = 4
    for s in (-1, 1):
        v = [(0, 0, s * .34)]; ring = []
        for i in range(8): a = i * PI / 4 + PI / 2; r = 1.42 if i % 2 == 0 else .4; ring.append((r * math.cos(a), r * math.sin(a), s * .05))
        # the sides between the points curve in, as on the site's icon
        out = []
        for i in range(4):
            a, b, c = np.array(ring[i * 2]), np.array(ring[i * 2 + 1]), np.array(ring[(i * 2 + 2) % 8])
            for t in np.linspace(0, 1, 13)[:-1]: out.append((1 - t) ** 2 * a + 2 * t * (1 - t) * b * .72 + t * t * c)
        n = len(out); v += [tuple(p * [.5, .5, 1] + [0, 0, s * .16]) for p in out] + [tuple(p) for p in out] + [tuple(p * [1, 1, 0]) for p in out]; f = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
        for r in (0, 1): f += [(1 + r * n + i, 1 + (r + 1) * n + i, 1 + (r + 1) * n + (i + 1) % n, 1 + r * n + (i + 1) % n) for i in range(n)]
        if s < 0: f = [tuple(reversed(q)) for q in f]
        o = mesh('cut', v, f, G, True, g, sharp=12); rim = drawn('spark', .1, .04, 5, G2, g, 1.56); rim.location.z = s * .012; q = [np.array(p) * [.76, .76, 1] + [0, 0, s * .1] for p in out]
        for p in q[::1]: ball(.017, G2, g, 12, tuple(p))
        for sc in (.6, .68): tube([tuple(np.array(p) * [sc, sc, 1] + [0, 0, s * (.31 - sc * .27)]) for p in out], .008, G2, g, 3, smooth_=False, cyclic=True); modify(o, 'BEVEL', width=.018, segments=3, limit_method='ANGLE', angle_limit=math.radians(14), harden_normals=False)
    g.scale = (size,) * 3; return g
def coin(mat=None, rim=None, r=.3):
    G, D = mat or gold('coin', .2), rim or gold('coin-field', .34, '#e0a53f'); P = [lathe(rounded([(0, -.03), (r * .82, -.03), (r * .84, -.045), (r * .97, -.045), (r, -.035), (r, .035), (r * .97, .045), (r * .84, .045), (r * .82, .03), (0, .03)], .006), 64, G)]; P.append(gear(72, r * .985, r * 1.012, -.034, .034, G))
    for s in (-1, 1): o = drawn('spark', .028, .009, 3, G, None, r * .58); o.location.z = s * .036; P.append(o); P += [ball(r * .028, G, None, 10, (r * .73 * math.cos(a), r * .73 * math.sin(a), s * .031)) for a in np.linspace(0, 2 * PI, 28, endpoint=False)]
    return join(P, 'coin')

def keycap(w=1.0, mat=None, h=.42, name='key'):
    """A sculpted cap: tapering sides, a dished top."""
    rows = [(1.0, 0, .1), (.985, .06, .1), (.86, h - .06, .15), (.83, h - .015, .16), (.78, h, .17)]; v, f = [], []; n = 0
    for k, z, r in rows: o = outline(w - (1 - k), 1 - (1 - k), r, 8, 2.2); n = len(o); v += [(x, y + .02 * z, z) for x, y in o]
    f = [(a * n + i, a * n + (i + 1) % n, (a + 1) * n + (i + 1) % n, (a + 1) * n + i) for a in range(len(rows) - 1) for i in range(n)]; base = (len(rows) - 1) * n; top = outline(w - .22, .78, .17, 8, 2.2)
    for q in range(1, 9): s = 1 - q / 9; v += [(x * s, y * s + .02 * h, h - .055 * (1 - s * s)) for x, y in top]; f += [(base + i, base + (i + 1) % n, base + n + (i + 1) % n, base + n + i) for i in range(n)]; base += n
    f.append(tuple(base + i for i in range(n))); return mesh(name, v, f, mat, True, sharp=50)
def switch(parent=None):
    clear, stem, st = Mat('sw-clear', '#eafffa', .15, trans=.8, ior=1.4), Mat('stem', '#5fcdbc', .35), metal('spring', '#dbe1e0', .2); P = [box(.62, .62, .2, .04, 3, Mat('sw-base', '#1a2121', .4), None, (0, 0, -.32)), box(.56, .56, .16, .05, 3, clear, None, (0, 0, -.15)), box(.2, .08, .24, .01, 1, stem, None, (0, 0, -.02)), box(.08, .2, .24, .01, 1, stem, None, (0, 0, -.02))]; P.append(tube([(.12 * math.cos(a), .12 * math.sin(a), -.24 + a * .0042) for a in np.linspace(0, 12 * PI, 160)], .012, st, res=2, smooth_=False)); return join(P, 'switch')

def rocket(parent=None):
    g = empty('rocket', parent=parent); wh = Mat('r-white', '#f7faf8', .24, coat=1., coatr=.04); x, y, z = wh.xyz(wh.coord()); line = ((z - .52).abs().lt(.006)).max((z - 1.18).abs().lt(.006)).max((z - 1.92).abs().lt(.006)); wh.set(**{'Base Color': wh.mix(line, wh.mix(wh.noise(3, 5, .6).step(.5, .8) * .16, '#f7faf8', '#b9cac6'), '#3c4c4a')}); wh.bump(line * -1, .6, .01); mt, dk, st, gd = Mat('r-mint', '#3fb9a5', .22, coat=1., coatr=.04), Mat('r-dark', '#17201f', .35, .5), metal('r-steel', '#c3cccb', .25), gold('r-gold', .22)
    pr = [(.3, .0), (.37, .12), (.44, .4), (.48, .8), (.485, 1.2), (.46, 1.6), (.4, 1.95)]; from shots.bugs import _sp
    body = [(max(0, a[0]), a[1]) for a in _sp(pr, 40)]; lathe([(0, 0)] + body, 128, wh, g); nose = [(max(0, a[0]), a[1]) for a in _sp([(.4, 1.95), (.33, 2.2), (.2, 2.45), (.07, 2.6), (.0, 2.63)], 30)]; lathe(nose, 128, mt, g); lathe(rounded([(.395, 1.925), (.42, 1.93), (.415, 1.97), (.39, 1.97)], .006), 128, st, g, close=True); lathe(rounded([(0, 2.6), (.03, 2.6), (.022, 2.68), (.006, 2.72), (.005, 2.95), (0, 2.95)], .004), 24, st, g); ball(.018, gd, g, 16, (0, 0, 2.96))
    lathe(rounded([(.445, .42), (.475, .43), (.478, .47), (.45, .48)], .006), 128, mt, g, close=True); lathe(rounded([(.472, .7), (.492, .7), (.494, .78), (.474, .78)], .006), 128, mt, g, close=True)
    w = empty('window', (0, -.462, 1.42), g); w.rotation_euler = (PI / 2 + .05, 0, 0); lathe(rounded([(.17, -.05), (.235, -.05), (.235, .03), (.21, .05), (.185, .05), (.17, .02)], .012), 64, gd, w, close=True); lathe([(0, -.02), (.175, -.02)], 48, Mat('cabin', '#0d2f2b', .5, emit=.35, glow='#2d8f80'), w); o = ball(.175, clear(Mat('pane', '#e9fffa', .02, trans=1., ior=1.1, coat=1.)), w, 48); o.scale = (1, 1, .28)
    for i in range(12): a = i * PI / 6; ball(.0105, st, w, 12, (.212 * math.cos(a), .212 * math.sin(a), .05))
    ball(.115, Mat('pilot', '#ffffff', .15, coat=1.), w, 48, (0, -.005, .03)).scale = (1, 1, .7)
    for s in range(4):
        a = s * PI / 2 + PI / 4; e = empty('fin', parent=g); e.rotation_euler.z = a; pts = [(.36, .74), (.44, .78), (.62, .5), (.8, .12), (.84, -.24), (.76, -.27), (.62, -.05), (.32, .12)]; q = _sp(pts + [pts[0]], 60)[:-1]; o = slab([(p[0], p[1]) for p in q], -.035, .035, .025, 4, mt, e); o.data.transform(Matrix.Rotation(PI / 2, 4, 'X')); o = slab([((p[0] - .58) * .5 + .6, (p[1] - .28) * .5 + .24) for p in q], -.042, .042, .006, 2, wh, e); o.data.transform(Matrix.Rotation(PI / 2, 4, 'X')); lathe(rounded([(0, -.05), (.05, -.05), (.05, .02), (0, .03)], .01), 24, st, e).location = (.8, 0, -.26)
    lathe(rounded([(.12, .02), (.3, .02), (.31, -.03), (.2, -.07), (.12, -.07)], .01), 64, dk, g, close=True); lathe([(.1, -.05), (.13, -.12), (.19, -.22), (.255, -.32), (.27, -.33), (.262, -.335), (.18, -.22), (.115, -.12), (.085, -.05)], 72, st, g, close=True)
    for i in range(9): z = -.11 - i * .022; r = .125 + (i * .022) * .62; tube([(r * math.cos(a), r * math.sin(a), z) for a in np.linspace(0, 2 * PI, 48, endpoint=False)], .005, gd, g, 2, smooth_=False, cyclic=True)
    for k in range(3): z = (.54, 1.2, 1.9)[k]; r = np.interp(z, [b[1] for b in body], [b[0] for b in body]); swarm(f'rivets{k}', [ball(.0062, st, sub=2)], [(r * math.cos(a), r * math.sin(a), z + .02) for a in np.linspace(0, 2 * PI, 60, endpoint=False)], parent=g)
    lg = drawn('D', .02, .006, 3, mt, g, .055); lg.location = (0, -.5, .98); lg.rotation_euler = (PI / 2, 0, 0); ball(.029, mt, g, 24, (-.054, -.502, .98)); hatch = slab(outline(.2, .28, .05, 6), 0, .012, .004, 2, wh, g); hatch.rotation_euler = (PI / 2, 0, PI / 2); hatch.location = (.478, 0, 1.0); return g
