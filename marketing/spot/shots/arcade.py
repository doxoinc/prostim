"""A hall of arcade machines: every one can be dark or come alive at its own second."""
from lib import *

def clock_(m):
    v = m.node('ShaderNodeValue'); d = v.outputs[0].driver_add('default_value').driver; d.type = 'SCRIPTED'; d.expression = 'frame / 30'; return N(m.t, v.outputs[0])
def power(m, flick=True):
    """0 while the machine sleeps, 1 when it runs; it stutters for a moment as it starts. `t0` is the copy's own second."""
    x = clock_(m) - m.attr('t0', kind='INSTANCER'); on = x.step(0, .05)
    return on * (((x * 61).sin() * .5 + .5) * x.lt(.16) * -.7 + 1) if flick else on
SIDE = [(.4, 0), (-.33, 0), (-.34, .05), (-.34, .7), (-.47, .79), (-.475, .85), (-.225, .985), (-.105, 1.41), (-.3, 1.455), (-.315, 1.5), (-.315, 1.68), (-.25, 1.76), (.34, 1.76), (.4, 1.7)]
def flat(img, size, center, name, light=None, rough=.3, coat=.4, ax=(0, 1)):
    m = Mat(name, rough=rough, coat=coat); mp = m.node('ShaderNodeCombineXYZ'); c = m.xyz(m.coord()); m.t.links.new(((c[ax[0]] - center[0]) / size[0] + .5).s, mp.inputs[0]); m.t.links.new(((c[ax[1]] - center[1]) / size[1] + .5).s, mp.inputs[1]); im = m.image(img, N(m.t, mp.outputs[0]))
    if light: m.set(**{'Base Color': m.mix(.85, im, '#000000'), 'Emission Color': im, 'Emission Strength': power(m) * light})
    else: m.set(**{'Base Color': im})
    return m
def machine(k=0, sign=0, side=0, screen='assets/screen-0.png', glow='#5fcdbc', bright=2.4):
    P = []; perm = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))); art = Mat(f'art{k}', rough=.32, coat=.6, coatr=.08); c = art.xyz(art.coord()); mp = art.node('ShaderNodeCombineXYZ'); art.t.links.new((c[1] / -.95 + .5).s, mp.inputs[0]); art.t.links.new((c[2] / 1.8).s, mp.inputs[1]); art.set(**{'Base Color': art.image(f'assets/side-{side}.png', N(art.t, mp.outputs[0]), False)}); smudge(art, .1, 6, .3)
    body = Mat(f'body{k}', '#141b1c', .5, coat=.2); body.bump(body.noise(260, 2, .5), .12, .002); trim = Mat(f'trim{k}', glow, .3, coat=.6); trim.set(**{'Emission Color': glow, 'Emission Strength': power(trim) * 1.3}); steel = Mat(f'st{k}', '#c6cecd', .25, 1.); smudge(steel, .12, 9, .24); black = Mat(f'bl{k}', '#060808', .3, coat=.5)
    for s in (-1, 1): o = slab(SIDE, -.018, .018, .006, 2, art); o.data.transform(Matrix.Translation((s * .335, 0, 0)) @ perm); P.append(o); P.append(tube([(s * .335, y, z) for y, z in SIDE], .0125, trim, res=3, smooth_=False, cyclic=True))
    for (y0, z0), (y1, z1), m in ((SIDE[3], SIDE[4], body), (SIDE[7], SIDE[8], black), (SIDE[10], SIDE[11], body), (SIDE[11], SIDE[12], body), (SIDE[12], SIDE[13], body), (SIDE[13], SIDE[0], body), (SIDE[2], SIDE[3], body), (SIDE[1], SIDE[2], black)):
        d = math.hypot(y1 - y0, z1 - z0); P.append(box(.64, d, .02, .003, 1, m, None, (0, (y0 + y1) / 2 + .012, (z0 + z1) / 2), (math.atan2(z1 - z0, y1 - y0), 0, 0)))
    # the coin door
    P.append(box(.34, .02, .42, .012, 3, steel, None, (0, -.345, .34))); P.append(box(.3, .02, .37, .008, 2, body, None, (0, -.352, .34))); lit = Mat(f'coin{k}', '#ffb84d', .3, trans=.4); lit.set(**{'Emission Color': '#ffc46a', 'Emission Strength': power(lit) * 3})
    for s in (-1, 1): P.append(box(.085, .02, .12, .008, 2, steel, None, (s * .07, -.362, .43))); P.append(box(.05, .02, .062, .008, 2, lit, None, (s * .07, -.37, .445))); P.append(box(.007, .02, .042, .002, 1, black, None, (s * .07, -.377, .445))); P.append(box(.05, .012, .016, .004, 1, black, None, (s * .07, -.37, .392)))
    P.append(box(.14, .02, .07, .012, 2, steel, None, (0, -.362, .225))); P.append(box(.11, .02, .045, .008, 2, black, None, (0, -.367, .225))); o = lathe(rounded([(0, .02), (.014, .02), (.016, 0)], .003), 20, steel, axis='Y'); o.data.transform(Matrix.Translation((0, -.375, .33))); P.append(o)
    for x in (-.15, .15):
        for z in (.15, .34, .53): o = lathe(rounded([(0, -.006), (.007, -.005), (.009, 0)], .002), 12, steel, axis='Y'); o.data.transform(Matrix.Translation((x, -.356, z))); P.append(o)
    # the deck: a stick, six buttons, two starts
    a = math.atan2(SIDE[6][1] - SIDE[5][1], SIDE[6][0] - SIDE[5][0]); D = Matrix.Translation((0, -.35, .918)) @ Matrix.Rotation(a, 4, 'X'); pan = flat('assets/panel.png', (.64, .284), (0, 0), f'panel{k}', None, .35); o = box(.64, .284, .016, .004, 2, pan); o.data.transform(D); P.append(o)
    def onto(o, x, y, z=.008): o.data.transform(D @ Matrix.Translation((x, y, z))); P.append(o)
    onto(lathe(rounded([(0, 0), (.034, 0), (.034, .003), (.012, .006), (0, .006)], .002), 32, black), -.17, .0); onto(lathe([(.0065, 0), (.0065, .06), (.009, .066), (.0065, .072)], 16, steel), -.17, 0); kn = Mat(f'knob{k}', glow, .12, coat=1.); onto(ball(.024, kn, None, 32, (0, 0, 0)), -.17, 0, .094)
    for i, (x, y) in enumerate(((.02, -.03), (.09, -.012), (.16, -.018), (.02, .045), (.09, .063), (.16, .057))):
        m = Mat(f'btn{k}{i}', ['#f7fffc', glow, '#f3cf74'][i % 3], .18, coat=.8, trans=.2); m.set(**{'Emission Color': ['#eafffa', glow, '#ffd98a'][i % 3], 'Emission Strength': power(m) * 1.1}); onto(lathe(rounded([(0, 0), (.029, 0), (.029, .007), (.022, .01), (.021, .006), (0, .006)], .002), 28, black), x, y); onto(lathe(rounded([(0, .0), (.0195, 0), (.0195, .014), (.015, .016), (0, .0135)], .003), 28, m), x, y)
    for x in (-.24, -.09): onto(lathe(rounded([(0, 0), (.016, 0), (.016, .009), (0, .011)], .003), 20, Mat(f'go{k}{x}', '#ffffff', .2, coat=.8)), x, .088)
    # the screen: curved glass in a deep hood
    a = math.atan2(SIDE[7][1] - SIDE[6][1], SIDE[7][0] - SIDE[6][0]); Q = Matrix.Translation((0, -.142, 1.198)) @ Matrix.Rotation(a, 4, 'X'); scr = flat(screen, (.53, .4), (0, 0), f'crt{k}', bright, .08, 1.); n = 17; v = [((i / n - .5) * .54, (j / n - .5) * .41, .016 * (1 - (2 * i / n - 1) ** 2) * (1 - (2 * j / n - 1) ** 2)) for j in range(n + 1) for i in range(n + 1)]; f = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]; o = mesh('crt', v, f, scr)
    # its picture is laid out in the glass's own plane, so the material reads the coordinates saved before turning
    keep = np.array(v, 'f'); at = o.data.attributes.new('flat', 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', keep.ravel()); o.data.transform(Q); P.append(o); _reroute(scr, 'flat'); 
    for (w, h, x, y) in ((.64, .028, 0, .215), (.64, .028, 0, -.212), (.055, .45, -.294, 0), (.055, .45, .294, 0)): o = box(w, h, .035, .008, 2, black); o.data.transform(Q @ Matrix.Translation((x, y, .012))); P.append(o)
    pat = o = None
    for s in (-1, 1):
        for i in range(5):
            for j in range(3): o = lathe([(0, 0), (.0075, 0), (.009, .001)], 12, Mat(f'hole{k}', '#000000', .9) if pat is None else pat); pat = o.data.materials[0]; o.data.transform(Matrix.Translation((s * .16 + (i - 2) * .024, -.2 + (j - 1) * .022, 1.423 - (j - 1) * .005)) @ Matrix.Rotation(PI - .22, 4, 'X')); P.append(o)
    sg = flat(f'assets/sign-{sign}.png', (.63, .185), (0, 1.59), f'sign{k}', bright * 1.05, .25, .8, (0, 2)); P.append(box(.632, .02, .19, .006, 2, sg, None, (0, -.305, 1.59)))
    for z in (1.492, 1.69): P.append(box(.65, .035, .012, .004, 2, steel, None, (0, -.308, z)))
    for x in (-.28, .28):
        for y in (-.27, .33): o = lathe(rounded([(0, -.035), (.03, -.035), (.03, -.02), (.01, -.015), (.01, 0)], .004), 20, steel); o.data.transform(Matrix.Translation((x, y, 0))); P.append(o)
    o = join(P, f'machine{k}'); o.data.transform(Matrix.Translation((0, 0, .035))); return o
def _reroute(m, name):
    """Lets a flat() material take its place from a saved attribute instead of the object."""
    tc = next(n for n in m.t.nodes if n.type == 'TEX_COORD'); a = m.node('ShaderNodeAttribute', attribute_name=name); 
    for l in list(m.t.links):
        if l.from_node == tc: to = l.to_socket; m.t.links.remove(l); m.t.links.new(a.outputs['Vector'], to)
def stool():
    st, pad = Mat('chrome', '#dfe5e4', .12, 1.), Mat('pad', '#2f8b7d', .45, coat=.3); pad.bump(pad.voronoi(60), .15, .002); return join([lathe(rounded([(0, 0), (.19, 0), (.19, .012), (.05, .03), (.028, .05), (.024, .3), (.034, .3), (.034, .33), (.024, .34), (.024, .56), (0, .56)], .01), 40, st), lathe(rounded([(0, .555), (.16, .555), (.175, .575), (.172, .61), (.12, .632), (0, .636)], .012), 40, pad), lathe(rounded([(.17, .565), (.18, .565), (.18, .585), (.17, .585)], .003), 40, st, close=True), tube([(math.cos(a) * .12, math.sin(a) * .12, .22) for a in np.linspace(0, 2 * PI, 32, endpoint=False)], .008, st, res=3, smooth_=False, cyclic=True), tube([(-.12, 0, .22), (.12, 0, .22)], .006, st, smooth_=False)], 'stool')
def hall(lit, rows=9, aisle=1.55, first=None, wide=1, gap=.86, full=False, bright=2.4):
    """lit(x, y) → the second when a machine at x, y wakes. The aisle runs along y; machines stand on both sides facing it."""
    fl = Mat('floor', rough=.16, coat=.3); co = fl.coord(); x, y, z = fl.xyz(co); chk = ((x * 1.25).floor() + (y * 1.25).floor()).abs(); chk = (chk * .5).frac().gt(.25); gr = ((x * 1.25).frac() - .5).abs().gt(.492).max(((y * 1.25).frac() - .5).abs().gt(.492)); fl.set(**{'Base Color': fl.mix(gr, fl.mix(chk, '#0d1717', '#2a4642'), '#050808'), 'Roughness': fl.noise(1.3, 6, .65) * .3 + fl.noise(24, 3) * .1 + gr * .4 - .04}); fl.bump(gr * -1 + fl.noise(5, 3) * .1, .3, .006); box(40, 60, .1, 0, 1, fl, None, (0, 10, -.05))
    src = [machine(i, [1, 2, 3, 4, 5, 6, 7, 1][i], i % 4, f'assets/screen-{i % 6}.png' if os.path.exists(os.path.join(HERE, f'assets/screen-{i % 6}.png')) else 'assets/cover.png', ['#5fcdbc', '#b9d9e6', '#8fe3d0', '#e6d3a0'][i % 4], bright) for i in range(6)]; pos, rot, t0, pick = [], [], [], []; rng = np.random.default_rng(6); st, sr, seat = [], [], []
    for w in range(wide):
        for s in (-1, 1):
            for i in range(rows):
                X, Y = s * (aisle + w * 2.6 + rng.normal() * .015), i * gap + rng.normal() * .015; pos.append((X, Y, 0)); rot.append((0, 0, -s * PI / 2 * .86 + rng.normal() * .02)); t0.append(lit(X, Y)); pick.append((i * 5 + (s > 0) * 2 + w) % 6)
                if w: pos.append((s * (aisle + w * 2.6 - 1.05), Y, 0)); rot.append((0, 0, s * PI / 2 * .86)); t0.append(lit(X, Y)); pick.append((i * 3 + w) % 6)
                elif full or rng.random() < .5: st.append((s * (aisle - .8), Y + rng.normal() * (.03 if full else .1), 0)); sr.append((0, 0, rng.random() * 6)); seat.append(lit(X, Y))
    swarm('machines', src, pos, rot, None, pick, dict(t0=np.array(t0))); swarm('stools', [stool()], st, sr)
    cable = Mat('cable', '#0a0d0d', .5)
    for i in range(7): s = rng.choice([-1, 1]); y0 = rng.random() * rows * gap; tube([(s * (aisle + .3), y0, .015), (s * (aisle - .3 - rng.random() * .3), y0 + .3, .015), (s * (aisle - .5), y0 + 1.1, .015), (s * (aisle - .1), y0 + 1.7, .015), (s * (aisle + .4), y0 + 2.1, .015)], .012, cable, res=3)
    # overhead: trusses, a duct, tubes of light
    iron = Mat('iron', '#1b2423', .45, .7)
    for i in range(int(rows * gap / 1.7) + 2):
        yy = i * 1.7 - .5; box(9, .05, .05, .004, 1, iron, None, (0, yy, 2.95)); box(9, .05, .05, .004, 1, iron, None, (0, yy, 2.7))
        for j in range(18): tube([(-4.5 + j * .5, yy, 2.7), (-4.25 + j * .5, yy, 2.95), (-4 + j * .5, yy, 2.7)], .012, iron, res=2, smooth_=False)
    duct = Mat('duct', '#7f8c8a', .35, .9); smudge(duct, .2, 3); o = lathe([(.2, -14 + k * .5 + d) if True else 0 for k in range(56) for d in (0, .46)] and [p for k in range(56) for p in ((.2, -14 + k * .5), (.2, -13.56 + k * .5), (.215, -13.55 + k * .5), (.215, -13.51 + k * .5))], 32, duct, axis='Y'); o.location = (-.9, 6, 3.2)
    hall.seats = (np.array(st), np.array(seat)); return src
