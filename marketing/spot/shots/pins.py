"""A field of enamel pins that can take any shape: the logo comes up out of it."""
from lib import *

DOT = V(-.98, 0)
def inside(poly, P):
    hit = np.zeros(len(P), bool); q = np.array(poly); a, b = q, np.roll(q, 1, 0)
    for (x1, y1), (x2, y2) in zip(a, b):
        c = ((y1 > P[:, 1]) != (y2 > P[:, 1])); hit ^= c & (P[:, 0] < (x2 - x1) * (P[:, 1] - y1) / (y2 - y1 + 1e-12) + x1)
    return hit

def field(hit, w=13, h=30, gap=.1, tile=.42, letter=.95, start=0.0, speed=9.0, wave=.55, center=(-.98, 0), cy=0, more=(), rise=None):
    """hit: the second when the ball lands and the wave starts from it."""
    import lib
    if lib.SHAPES is None: lib.SHAPES = json.load(open(os.path.join(HERE, 'assets/shapes.json')))
    nx, ny = int(w / gap), int(h / (gap * .866)); gx, gy = np.meshgrid(np.arange(nx), np.arange(ny)); P = np.stack([(gx + (gy % 2) * .5 - nx / 2) * gap, (gy - ny / 2) * gap * .866 + cy + 3], -1).reshape(-1, 2); n = len(P)
    D = inside(lib.SHAPES['D'][0], P); T = inside(outline(6.4, 6.4, 1.75, 14), P); r = np.hypot(P[:, 0] - center[0], P[:, 1] - center[1]); rng = np.random.default_rng(4); rnd = rng.random(n)
    pin = lathe(rounded([(0, -2.4), (.0405, -2.4), (.0405, -.05), (.0445, -.044), (.0445, -.018), (.036, 0), (.018, .011), (0, .014)], .006, 3), 20, name='pin', sharp=50)
    m = Mat('pin', '#5fcdbc', .26, coat=.5, coatr=.18)
    a = lambda k: m.attr(k, kind='INSTANCER'); d, t, k = a('shown'), a('tile'), a('rnd')
    sea = m.mix(k, '#1c6a5f', '#2f8b7d'); face = m.mix(k, '#4fc4b1', '#74dccb'); col = m.mix(d, m.mix(t, sea, face), '#fbfdfc')
    z = m.xyz(m.coord())[2]; col = m.mix(z.step(-1.1, -.02), m.mix(.75, col, '#06221e'), col)      # deeper down the light runs out
    m.set(**{'Base Color': col, 'Roughness': (k * .12 + .17)}); pin.data.materials.append(m.m)
    me = bpy.data.meshes.new('field'); me.vertices.add(n); me.vertices.foreach_set('co', np.c_[P, np.zeros(n)].astype('f').ravel())
    for key, v in (('letter', D), ('tile', T), ('rnd', rnd), ('far', r)): me.attributes.new(key, 'FLOAT', 'POINT').data.foreach_set('value', v.astype('f'))
    o = link(bpy.data.objects.new('field', me)); g = bpy.data.node_groups.new('field', 'GeometryNodeTree'); g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    gi, go = g.nodes.new('NodeGroupInput'), g.nodes.new('NodeGroupOutput')
    def at(k): x = g.nodes.new('GeometryNodeInputNamedAttribute'); x.data_type = 'FLOAT'; x.inputs[0].default_value = k; return N(g, x.outputs[0])
    time = N(g, g.nodes.new('GeometryNodeInputSceneTime').outputs['Seconds']); far, dd, tt, rr = at('far'), at('letter'), at('tile'), at('rnd')
    x = time - hit - far / speed                                             # how long ago the wave passed this pin
    front = (x * x * -90).exp() * wave * (far * -.12).exp() * far.step(.25, 1.1); ring = (x.max(0) * -4.5).exp() * (x * 17).sin() * x.gt(0) * (wave * .55) * (far * -.16).exp()
    up = (x - .05).step(0, .24); over = ((x - .3) * (x - .3) * -130).exp() * .22
    if rise is not None: y = time - rise - far * .035; up = y.step(0, .22); over = ((y - .27) * (y - .27) * -130).exp() * .24
    idle = (time * 2.2 + rr * 6.28).sin() * .006 + rr * .03
    hgt = front + ring + tt * (up + over) * tile + dd * (up + over) * letter + idle
    if start: hgt = tt * tile + dd * letter + idle + front + ring
    for (t1, x1, y1, amp) in more:
        ps = g.nodes.new('GeometryNodeInputPosition'); sx = g.nodes.new('ShaderNodeSeparateXYZ'); g.links.new(ps.outputs[0], sx.inputs[0]); dx, dy = N(g, sx.outputs[0]) - x1, N(g, sx.outputs[1]) - y1; fr = (dx * dx + dy * dy)._m('SQRT'); q = time - t1 - fr / speed; hgt = hgt + ((q * q * -110).exp() * amp + (q.max(0) * -6).exp() * (q * 19).sin() * q.gt(0) * amp * .6) * (fr * -.42).exp() * fr.step(.1, .9)
    dent = (far * far * -5.5).exp() * x.gt(0) * ((x * -3).exp() * .5); hgt = hgt - dent
    seen = dd if start else dd * x.step(-.02, .12)
    if rise is not None: seen = dd * y.step(-.06, .08)
    comb = g.nodes.new('ShaderNodeCombineXYZ'); g.links.new(hgt.s, comb.inputs[2]); sp = g.nodes.new('GeometryNodeSetPosition'); st = g.nodes.new('GeometryNodeStoreNamedAttribute'); st.data_type = 'FLOAT'; st.domain = 'POINT'; st.inputs['Name'].default_value = 'shown'; g.links.new(gi.outputs[0], st.inputs[0]); g.links.new(seen.s, st.inputs['Value']); g.links.new(st.outputs[0], sp.inputs[0]); g.links.new(comb.outputs[0], sp.inputs['Offset'])
    io = g.nodes.new('GeometryNodeInstanceOnPoints'); oi = g.nodes.new('GeometryNodeObjectInfo'); oi.inputs[0].default_value = proto(pin); oi.inputs[1].default_value = True
    g.links.new(sp.outputs[0], io.inputs['Points']); g.links.new(oi.outputs['Geometry'], io.inputs['Instance']); g.links.new(io.outputs[0], go.inputs[0]); o.modifiers.new('field', 'NODES').node_group = g; return o

def pearl(r=.5, name='pearl'):
    """The hero: a ball of glazed porcelain."""
    m = Mat('pearl', '#fdfefd', .16, coat=1., coatr=.03, sss=.12, sssr=(.6, .9, .8), ssss=.12); smudge(m, .05, 2.2, .16)
    return ball(r, m, seg_=96, name=name)
