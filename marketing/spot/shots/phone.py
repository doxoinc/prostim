"""The phone, inside and out: every layer is a separate part, so it can stand whole or come apart."""
from lib import *
W, H, R, T = 5.0, 10.6, .86, .56
def picture(name, path_, bright=1.15, w=4.72, h=10.32):
    m = Mat(name, '#000000', .12, spec=.5); co = m.coord('Object'); mp = m.node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / w, 1 / h, 1); mp.inputs['Location'].default_value = (.5, .5, 0); m.t.links.new(co.s, mp.inputs[0]); img = m.image(path_, N(m.t, mp.outputs[0])); m.set(**{'Emission Color': img, 'Emission Strength': bright}); m.img = img; return m
def titanium(name='titanium', color='#b9c4c2'):
    m = Mat(name, color, .3, 1., aniso=.4); n = m.noise(3, 3, .5, stretch=(1, 1, 160)); m.set(Roughness=n * .22 + .2); m.bump(n, .06, .003); return m
def make(screen=None, parent=None, inside=False, back='#dcebe7'):
    """Returns the parts by name; the glass is at z = T/2."""
    g = empty('phone', parent=parent); P = dict(root=g); ti = titanium(); dark = Mat('ink', '#050707', .25, coat=1, coatr=.02); steel = Mat('steel', '#c9d0cf', .25, 1.); band = Mat('band', '#8f9b99', .45); black = Mat('hole', '#020303', .7)
    fr = empty('frame', parent=g); P['frame'] = fr
    outer, inner = outline(W, H, R, 16), outline(W - .3, H - .3, R - .15, 16); n = len(outer); prof = [(0, -.5), (.03, -.36), (.035, 0), (.03, .36), (0, .5)]; v, f = [], []
    nrm = []
    for i in range(n): a, b = np.array(outer[i - 1]), np.array(outer[(i + 1) % n]); d = b - a; d /= np.linalg.norm(d); nrm.append((d[1], -d[0]))
    ring = [(-.045, -T / 2), (-.015, -T / 2 + .012), (0, -T / 2 + .05), (.006, 0), (0, T / 2 - .05), (-.015, T / 2 - .012), (-.045, T / 2)]
    for d, z in ring: v += [(outer[i][0] + nrm[i][0] * d, outer[i][1] + nrm[i][1] * d, z) for i in range(n)]
    v += [(*q, T / 2 - .02) for q in inner] + [(*q, -T / 2 + .02) for q in inner]; m = len(ring) + 2
    f = [(k * n + i, k * n + (i + 1) % n, ((k + 1) % m) * n + (i + 1) % n, ((k + 1) % m) * n + i) for k in range(m) for i in range(n)]; mesh('rail', v, f, ti, parent=fr, sharp=40)
    for y in (3.9, -3.9):
        for s in (-1, 1): box(.03, .075, T * .93, .004, 1, band, fr, (s * (W / 2 - .008), y, 0))
    for x, y, l in ((W / 2 + .02, 1.7, 1.2), (-W / 2 - .02, 2.85, .4), (-W / 2 - .02, 2.05, .76), (-W / 2 - .02, 1.1, .76)): box(.075, l, .2, .035, 4, ti, fr, (x, y, 0))
    box(.62, .05, .2, .09, 5, black, fr, (0, -H / 2 - .003, 0)); box(.4, .055, .05, .02, 2, steel, fr, (0, -H / 2 - .006, 0))
    for s in (-1, 1):
        for i in range(6): lathe([(0, 0), (.05, 0), (.05, .02)], 20, black, fr, axis='Y').location = (s * (.72 + i * .17), -H / 2 - .008, 0)
        o = lathe(rounded([(0, .01), (.055, .01), (.06, 0)], .004), 20, steel, fr, axis='Y'); o.location = (s * .5, -H / 2 - .012, 0)
    # the front: glass, picture, the island with its lens
    front = empty('front', parent=g); P['front'] = front; slab(outline(W - .07, H - .07, R - .03, 16), T / 2 - .05, T / 2 - .004, .012, 3, dark, front, 'glass'); face = mesh('screen', [(*q, 0) for q in outline(4.72, 10.32, .72, 16)], [tuple(range(68))], screen or dark, False, front); face.location.z = T / 2 - .002; P['screen'] = face
    isl = slab(outline(1.34, .4, .199, 12, 2), 0, .003, .001, 1, Mat('island', '#000000', .15, coat=1), front, 'island'); isl.location = (0, 4.72, T / 2 - .002); ln = lathe([(0, .004), (.07, .004), (.08, .002)], 24, Mat('selfie', '#0a1a2a', .05, coat=1), front); ln.location = (.43, 4.72, T / 2)
    # the back: frosted glass, camera plateau with three real lenses
    rear = empty('rear', parent=g); P['rear'] = rear; bm_ = Mat('frost', back, .38, coat=.25, coatr=.2); slab(outline(W - .07, H - .07, R - .03, 16), -T / 2 + .004, -T / 2 + .05, .012, 3, bm_, rear, 'backglass'); lg = drawn('D', .012, .004, 2, Mat('logo-inlay', '#ffffff', .12, .6), rear, .2); lg.rotation_euler = (0, PI, 0); lg.location = (0, .2, -T / 2); ball(.1, Mat('dot-inlay', '#ffffff', .12, .6), rear, 32, (.196, .2, -T / 2), sub=None).scale = (1, 1, .08)
    cam = empty('cams', (0, 0, 0), rear); P['cams'] = cam; slab(outline(2.3, 2.3, .66, 14), -T / 2 - .17, -T / 2 + .02, .05, 5, bm_, cam, 'plateau').location = (1.2, 3.95, 0); coat_ = Mat('lens-glass', '#0a1220', .02, coat=1, film=420.); iris = Mat('iris', '#101418', .3, .6)
    for x, y in ((.68, 4.47), (.68, 3.43), (1.72, 3.95)):
        c = empty('lens', (x, y, -T / 2 - .15), cam); c.rotation_euler = (PI, 0, 0); lathe(rounded([(.33, 0), (.45, 0), (.45, .11), (.4, .135), (.355, .135), (.34, .1), (.33, .04)], .015), 64, ti, c, close=True)
        for r, z in ((.33, .1), (.27, .08), (.21, .06), (.15, .04)): lathe(rounded([(r, z), (r - .015, z + .008), (r - .05, z - .012), (r - .055, z - .03)], .006), 48, iris, c)
        o = ball(.33, coat_, c, 48); o.scale = (1, 1, .13); o.location.z = .1; ball(.09, Mat('pupil', '#000000', .05), c, 24, (0, 0, .02))
    fl = lathe(rounded([(0, 0), (.13, 0), (.13, .02), (0, .03)], .01), 32, Mat('flash', '#fff6dd', .2, emit=.4, glow='#ffe9bd'), cam); fl.location = (1.72, 4.68, -T / 2 - .2); lathe([(0, 0), (.04, 0), (.04, .02)], 16, black, cam).location = (1.72, 3.2, -T / 2 - .19)
    if not inside: return P
    # what is between them
    pcbm = board_material(3.0); mid = empty('mid', parent=g); P['mid'] = mid; shell = Mat('shield', '#aab5b4', .32, 1.); shell.bump(shell.noise(60, 2), .05, .002); cop = Mat('copper', '#d99a6c', .3, 1.); foil = Mat('foil', '#101615', .42, coat=.5); flex = Mat('flex', '#c98b3d', .35, coat=.6)
    bat = empty('battery', parent=g); P['battery'] = bat; slab(outline(2.05, 6.0, .16, 6), -.13, .13, .05, 4, foil, bat).location = (-.95, -1.1, 0); slab(outline(1.7, 1.6, .05, 4), .13, .135, .002, 1, Mat('sticker', '#5fcdbc', .5), bat).location = (-.95, -.4, 0); b2 = drawn('D', .004, .001, 1, Mat('sticker-w', '#ffffff', .5), bat, .17); b2.location = (-.95, -.4, .139); ball(.085, Mat('sticker-dot', '#ffffff', .5), bat, 32, (-.95 - .98 * .17, -.4, .139), sub=None).scale = (1, 1, .08); box(1.9, .1, .1, .02, 2, cop, bat, (-.95, 1.95, 0))
    brd = empty('board', parent=g); P['board'] = brd; pts = [(-.5, -.2), (2.05, -.2), (2.05, 4.7), (-.35, 4.7), (-.35, 2.3), (-.5, 2.2)]; slab([(x, y) for x, y in _chamfer(pts, .12)], -.05, .02, .008, 2, pcbm, brd, 'pcb'); rng = np.random.default_rng(8)
    for (x, y, w, h) in ((.9, 3.4, 1.6, 1.5), (.75, 1.4, 1.35, 1.35), (1.75, .5, .4, .8), (.1, .35, .7, .7), (1.75, 1.8, .42, .9)): slab(outline(w, h, .07, 4), .02, .11, .02, 3, shell if h > .8 else dark, brd).location = (x, y, 0)
    chip = slab(outline(1.0, 1.0, .06, 4), .11, .15, .012, 2, Mat('core', '#12201f', .3, coat=.6), brd); chip.location = (.75, 1.4, 0); sp = drawn('spark', .012, .003, 2, Mat('core-mark', '#ffffff', .2, emit=2.2, glow='#8ff0dc'), brd, .3); sp.location = (.75, 1.4, .155); P['mark'] = sp
    r_ = [box(*s, .006, 1, m_) for s, m_ in (((.07, .035, .035), Mat('smd-a', '#1a1d1d', .4)), ((.06, .06, .05), Mat('smd-b', '#a8865e', .5)), ((.09, .05, .03), Mat('smd-c', '#cfd6d5', .3, .9)))]; pos = np.c_[rng.uniform(-.25, 1.95, 420), rng.uniform(-.1, 4.6, 420), np.full(420, .035)]; swarm('smd', r_, pos, np.c_[np.zeros((420, 2)), rng.integers(0, 2, 420) * PI / 2], None, rng.integers(0, 3, 420), parent=brd)
    low = empty('low', parent=g); P['low'] = low; slab(outline(3.0, .9, .1, 5), -.13, .1, .03, 3, shell, low).location = (.55, -4.55, 0); slab(outline(.95, .55, .06, 4), .1, .13, .01, 2, dark, low).location = (1.3, -4.55, 0); slab(outline(1.7, 3.4, .1, 5), -.06, -.02, .01, 2, dark, low).location = (1.25, -2.3, 0)
    coil = [tuple(((.32 + .035 * k) * math.cos(a), (.32 + .035 * k) * math.sin(a) - 1.6, -.17)) for k in range(14) for a in np.linspace(0, 2 * PI, 40, endpoint=False)]; co = empty('coil', parent=g); P['coil'] = co; tube(coil, .014, cop, co, 2, smooth_=False); lathe(rounded([(1.0, -.2), (1.12, -.2), (1.12, -.14), (1.0, -.14)], .01), 72, shell, co, close=True).location = (0, -1.6, 0)
    for k, y in enumerate((-.6, 1.0, 2.6)): tube([(-1.8, y, .02), (-1.2, y + .3, .16), (0, y + .2, .15), (.5, y + .1, .04)], .05, flex, low if k < 1 else brd, 1).scale = (1, 1, 1)
    scr = lathe(rounded([(0, 0), (.055, 0), (.06, -.02), (.06, -.045), (.028, -.05), (.026, -.2), (0, -.21)], .004), 24, steel); proto(scr); P['screws'] = []
    for x, y in ((-2.05, 4.75), (2.05, 4.8), (-2.05, -4.7), (2.05, -4.7), (-.2, 4.5), (1.95, -.1), (-.45, 0), (1.95, 2.5), (-2.05, 2.3), (-2.05, -2.3)): o = link(bpy.data.objects.new('screw', scr.data), g); o.location = (x, y, .16); P['screws'].append(o)
    return P
def _chamfer(p, c):
    out = []
    for i, q in enumerate(p): a, b = np.array(p[i - 1], float), np.array(p[(i + 1) % len(p)], float); q = np.array(q, float); out += [tuple(q + (a - q) / np.linalg.norm(a - q) * c), tuple(q + (b - q) / np.linalg.norm(b - q) * c)]
    return out
def board_material(size, name='pcb', deep=1.0):
    m = Mat(name, rough=.45, coat=.5, coatr=.12); mp = m.node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / size, 1 / size, 1); mp.inputs['Location'].default_value = (.5, .5, 0); m.t.links.new(m.coord('Object').s, mp.inputs[0]); at = N(m.t, mp.outputs[0]); c, h, me = m.image('assets/pcb.png', at, False), m.image('assets/pcb-height.png', at, False, True), m.image('assets/pcb-metal.png', at, False, True); m.set(**{'Base Color': c, 'Metallic': me, 'Roughness': me * -.2 + .45, 'Coat Weight': me * -.5 + .5}); m.bump(h, .6 * deep, .012 * size / 6); return m
