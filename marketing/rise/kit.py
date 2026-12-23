"""What every scene of this film shares: cards, phones that show the real site, five-point stars, a moment that eases."""
from lib import *
from shots import phone
RISE = os.path.dirname(os.path.abspath(__file__)); SIZES = json.load(open(os.path.join(RISE, 'assets/cards/sizes.json')))
A = lambda p: os.path.join(RISE, 'assets', p)
SCREEN = lambda n: A(f'screens/{n}.png')
def pop(t, a, d=.36, s=2.2): return max(.0001, back(seg(t, a, a + d), s)) if t >= a else .0001
def kick(t, a, f=9.0, d=7.0): return math.exp(-(t - a) * d) * math.sin((t - a) * f * 2 * PI) if t > a else 0.0
_faces = {}
def face_mat(path, glow=.5):
    k = (path, glow)
    if k not in _faces:
        m = Mat('face-' + os.path.basename(path)[:-4], '#ffffff', .55, spec=.18); im = m.image(path); m.set(**{'Base Color': m.mix(1.0, im, '#8c8c8c', 'MULTIPLY'), 'Emission Color': im, 'Emission Strength': glow}); _faces[k] = m
    return _faces[k]
def fresh(): _faces.clear()
def card(name, w, thick=.09, r=None, edge='#f3f8f6', parent=None, glow=.5, path=None, aspect=None):
    """A picture on a thick rounded tile; it lies in XY and looks at +Z. .children[0] is its face."""
    pw, ph = SIZES.get(name, (aspect or 1, 1)); h = w * ph / pw; r = r if r is not None else min(w, h) * .16; em = bpy.data.materials.get('edge' + edge); e = Mat.__new__(Mat)
    if em: e.m = em
    else: e = Mat('edge' + edge, edge, .3, coat=.6, coatr=.1)
    g = empty('card-' + name, parent=parent); slab(outline(w, h, r, 10), -thick, 0, min(.03, thick * .3), 3, e, g, 'tile'); q = outline(w - .012, h - .012, r, 10)
    f = mesh('face', [(x, y, .0025) for x, y in q], [tuple(range(len(q)))], face_mat(path or A(f'cards/{name}.png'), glow), False, g, uv=None); uv = f.data.uv_layers.new(name='uv')
    for lp in f.data.loops: x, y, _ = f.data.vertices[lp.vertex_index].co; uv.data[lp.index].uv = (x / w + .5, y / h + .5)
    g['w'], g['h'] = w, h; return g
def stand(o, yaw=0.0, tilt=0.0): o.rotation_euler = (PI / 2 + tilt, 0, yaw); return o
UP = lambda yaw=0.0, tilt=0.0, roll=0.0: tuple((Matrix.Rotation(yaw, 3, 'Z') @ Matrix.Rotation(PI / 2 + tilt, 3, 'X') @ Matrix.Rotation(roll, 3, 'Z')).to_euler())
def strip(name, pictures, S=None, k=None, bright=1.0, chrome=None, video=None):
    """A phone's screen that shows pictures one under another; k(t) says how far it has been scrolled, in screens."""
    m = Mat(name, '#000000', .2, spec=.06); x, y, _ = m.xyz(m.coord('Object')); u, v = x * (1 / 4.72) + .5, y * (1 / 10.32) + .5; val_ = m.node('ShaderNodeValue'); val_.outputs[0].default_value = 0; q = N(m.t, val_.outputs[0]); out = None
    for i, p in enumerate(pictures):
        c = m.node('ShaderNodeCombineXYZ'); m.t.links.new(u.s, c.inputs[0]); m.t.links.new((v - q + i).s, c.inputs[1]); im = m.image(p, N(m.t, c.outputs[0]))
        if video and p == video[0]:
            nd = im.s.node; nd.image = nd.image.copy(); nd.image.source = 'SEQUENCE'; nd.image_user.frame_duration = video[1]; nd.image_user.frame_start = video[2]; nd.image_user.frame_offset = video[3] - 1; nd.image_user.use_auto_refresh = True; nd.image_user.use_cyclic = False
        out = im if out is None else m.mix(1.0, out, im, 'ADD')
    if chrome: im = m.image(chrome, N(m.t, (lambda c: (m.t.links.new(u.s, c.inputs[0]), m.t.links.new(v.s, c.inputs[1]), c.outputs[0])[2])(m.node('ShaderNodeCombineXYZ')))); out = m.mix(N(m.t, im.s.node.outputs['Alpha']), out, im)
    m.set(**{'Emission Color': out, 'Emission Strength': bright})
    if k and S:
        for f in range(S.n): val_.outputs[0].default_value = k(f / FPS); val_.outputs[0].keyframe_insert('default_value', frame=f)
    return m
class Phones:
    """Many phones for the price of one: they share the body and differ by their screens."""
    def __init__(self):
        P = phone.make(); parts = []
        def walk(o): [walk(c) for c in o.children]; parts.append(o) if o.type == 'MESH' and o != P['screen'] else None
        walk(P['root']); self.glass = P['screen'].data; self.z = P['screen'].location.z; self.body = join(parts, 'body'); proto(self.body); P['screen'].hide_render = True
    def add(self, mat, name='ph'):
        g = empty(name); link(bpy.data.objects.new('body', self.body.data), g); me = self.glass.copy(); me.materials.clear(); me.materials.append(mat_of(mat)); s = link(bpy.data.objects.new('screen', me), g); s.location.z = self.z; g['screen'] = s.name; return g
def one_phone(mat, inside=False): P = phone.make(mat, inside=inside); return P['root'], P
def star5(r=.5, depth=.16, mat=None, parent=None):
    pts = []; k = .5
    for i in range(10): a = PI / 2 + i * PI / 5; q = r if i % 2 == 0 else r * k; pts.append((q * math.cos(a), q * math.sin(a)))
    soft = []
    for i, p in enumerate(pts):
        a, b = np.array(pts[i - 1]), np.array(pts[(i + 1) % 10]); p = np.array(p); c = .2 if i % 2 == 0 else .1
        for u in np.linspace(0, 1, 6): soft.append(tuple((1 - u) ** 2 * (p + (a - p) * c) + 2 * u * (1 - u) * p + u * u * (p + (b - p) * c)))
    return slab(soft, -depth / 2, depth / 2, depth * .34, 5, mat, parent, 'star5')
def studio(back, near=None, power=1.0, hdri=.55, exposure=0.0, samples=16, turn=.6, y=16, r=13, center=(0, 5)):
    """A clean room: a wall with a soft light on it, and a studio reflected in everything that shines."""
    fresh(); s = reset(samples, look='Khronos PBR Neutral', exposure=exposure, bounces=5); s.cycles.adaptive_min_samples = 0; world('studio.exr', hdri, turn=turn, back=back)
    return backdrop(y, near or back, back, center, r, power, 260) if near else None
def fade(mat, inp, S, fn):
    s = mat.b.inputs[inp]
    for f in range(S.n): s.default_value = fn(f / FPS); s.keyframe_insert('default_value', frame=f)
def anim_light(l, S, fn): curves(l.data, 'energy', [fn(f / FPS) for f in range(S.n)], 0)
