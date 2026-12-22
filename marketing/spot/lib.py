"""The spot's workshop for Blender: renderer, materials, modelling, scattering, baked motion, camera and light."""
import bpy, bmesh, math, os, json
import numpy as np
from mathutils import Vector, Matrix, Euler, Quaternion, noise as mnoise

HERE = os.path.dirname(os.path.abspath(__file__))
FPS = 30
PI = math.pi
DATA = bpy.utils.system_resource('DATAFILES')

# ---------------------------------------------------------------- numbers
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def lerp(a, b, k): return a + (b - a) * k
def seg(t, a, b): return clamp((t - a) / (b - a)) if b != a else float(t >= a)
def smooth(k): return k * k * (3 - 2 * k)
def io5(k): return 16 * k ** 5 if k < .5 else 1 - (-2 * k + 2) ** 5 / 2
def io3(k): return 4 * k ** 3 if k < .5 else 1 - (-2 * k + 2) ** 3 / 2
def outX(k): return 1 - 2 ** (-10 * k) if k < 1 else 1.0
def out3(k): return 1 - (1 - k) ** 3
def in3(k): return k ** 3
def in2(k): return k * k
def back(k, s=1.7): return 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2
def spring(x, f=3.2, d=5.0): return 1 - math.exp(-d * x) * math.cos(2 * PI * f * x) if x > 0 else 0.0
def V(*a): return Vector(a)
def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1.0,)

# ---------------------------------------------------------------- scene
def reset(samples=64, motion=True, exposure=0.0, look='AgX', contrast=None, bounces=6, size=(1080, 1920)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    p = bpy.context.preferences.addons.get('cycles') or bpy.context.preferences.addons.new()
    if not p.module: p.module = 'cycles'
    p.preferences.compute_device_type = 'METAL'; p.preferences.get_devices()
    for d in p.preferences.devices: d.use = d.type == 'METAL'
    s.render.engine = 'CYCLES'; c = s.cycles; c.device = 'GPU'
    c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.02; c.adaptive_min_samples = 16
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_use_gpu = True
    c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; c.denoising_prefilter = 'FAST'
    c.max_bounces = bounces; c.diffuse_bounces = 3; c.glossy_bounces = 4; c.transmission_bounces = 8; c.transparent_max_bounces = 12
    c.caustics_reflective = False; c.caustics_refractive = False; c.sample_clamp_indirect = 6; c.blur_glossy = 0.6
    c.use_light_tree = True; c.seed = 1
    s.render.use_persistent_data = True; s.render.use_motion_blur = motion; s.render.motion_blur_shutter = 0.3
    s.render.resolution_x, s.render.resolution_y = size; s.render.fps = FPS
    s.view_settings.view_transform = look; s.view_settings.exposure = exposure
    if contrast: s.view_settings.look = contrast
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_depth = '8'; s.render.image_settings.compression = 15
    return s

def world(hdri='studio.exr', strength=0.6, turn=0.0, tilt=0.0, color=None, back=None, tint=None):
    """Light from a room picture; the camera may see a plain colour instead (`back`)."""
    w = bpy.data.worlds.new('W'); bpy.context.scene.world = w; w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links; n.clear()
    out = n.new('ShaderNodeOutputWorld'); bg = n.new('ShaderNodeBackground'); bg.inputs[1].default_value = strength
    if hdri:
        tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (tilt, 0, turn)
        e = n.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(os.path.join(DATA, 'studiolights/world', hdri))
        l.new(tc.outputs['Generated'], mp.inputs[0]); l.new(mp.outputs[0], e.inputs[0])
        src = e.outputs[0]
        if tint:
            m = n.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = 'MULTIPLY'; m.inputs[0].default_value = 1; l.new(src, m.inputs[6]); m.inputs[7].default_value = srgb(tint); src = m.outputs[2]
        l.new(src, bg.inputs[0])
    else: bg.inputs[0].default_value = srgb(color or '#ffffff')
    if back is not None:
        b2 = n.new('ShaderNodeBackground')
        if isinstance(back, tuple) and isinstance(back[0], str):      # (near, far): a soft light in the middle of the frame, wherever the camera looks
            wn = n.new('ShaderNodeTexCoord'); x, y = (lambda q: (l.new(wn.outputs['Window'], q.inputs[0]), [N(w.node_tree, o_) for o_ in q.outputs])[1][:2])(n.new('ShaderNodeSeparateXYZ')); r = ((x - .5) ** 2 + ((y - .6) * 1.35) ** 2)._m('SQRT').step(.02, .75); mc = n.new('ShaderNodeMix'); mc.data_type = 'RGBA'; l.new(r.s, mc.inputs[0]); mc.inputs[6].default_value = srgb(back[0]); mc.inputs[7].default_value = srgb(back[1]); l.new(mc.outputs[2], b2.inputs[0])
        else: b2.inputs[0].default_value = srgb(back) if isinstance(back, str) else back
        lp = n.new('ShaderNodeLightPath'); mx = n.new('ShaderNodeMixShader')
        l.new(N(w.node_tree, lp.outputs['Is Camera Ray']).max(N(w.node_tree, lp.outputs['Is Transmission Ray'])).s, mx.inputs[0]); l.new(bg.outputs[0], mx.inputs[1]); l.new(b2.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs[0])
    else: l.new(bg.outputs[0], out.inputs[0])
    return w

# ---------------------------------------------------------------- node arithmetic
class N:
    """A value in a node tree: + − × ÷ and functions build nodes. Works in shaders and in geometry nodes."""
    def __init__(self, tree, sock): self.t, self.s = tree, sock
    def _m(self, op, *a):
        n = self.t.nodes.new('ShaderNodeMath'); n.operation = op
        for i, x in enumerate((self,) + a):
            if isinstance(x, N): self.t.links.new(x.s, n.inputs[i])
            else: n.inputs[i].default_value = x
        return N(self.t, n.outputs[0])
    def __add__(self, o): return self._m('ADD', o)
    __radd__ = __add__
    def __sub__(self, o): return self._m('SUBTRACT', o)
    def __rsub__(self, o): return (self * -1) + o
    def __mul__(self, o): return self._m('MULTIPLY', o)
    __rmul__ = __mul__
    def __truediv__(self, o): return self._m('DIVIDE', o)
    def __pow__(self, o): return self._m('POWER', o)
    def sin(self): return self._m('SINE')
    def cos(self): return self._m('COSINE')
    def exp(self): return self._m('EXPONENT')
    def abs(self): return self._m('ABSOLUTE')
    def frac(self): return self._m('FRACT')
    def floor(self): return self._m('FLOOR')
    def min(self, o): return self._m('MINIMUM', o)
    def max(self, o): return self._m('MAXIMUM', o)
    def gt(self, o): return self._m('GREATER_THAN', o)
    def lt(self, o): return self._m('LESS_THAN', o)
    def step(self, a, b):
        n = self.t.nodes.new('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'; self.t.links.new(self.s, n.inputs[0]); n.inputs[1].default_value = a; n.inputs[2].default_value = b
        return N(self.t, n.outputs[0])
    def ramp(self, *stops):
        n = self.t.nodes.new('ShaderNodeValToRGB'); e = n.color_ramp.elements
        while len(e) > 1: e.remove(e[-1])
        for i, (p, c) in enumerate(stops):
            x = e[0] if i == 0 else e.new(p); x.position = p; x.color = srgb(c) if isinstance(c, str) else (c, c, c, 1)
        self.t.links.new(self.s, n.inputs[0]); return N(self.t, n.outputs[0])

class Mat:
    """A material: Principled plus helpers for procedural detail."""
    def __init__(self, name, color='#ffffff', rough=.4, metal=0., **k):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True; self.t = self.m.node_tree
        self.b = next(n for n in self.t.nodes if n.type == 'BSDF_PRINCIPLED'); self.out = next(n for n in self.t.nodes if n.type == 'OUTPUT_MATERIAL')
        self.set(**{'Base Color': color, 'Roughness': rough, 'Metallic': metal}); self._k(k)
    NAMES = dict(coat='Coat Weight', coatr='Coat Roughness', sheen='Sheen Weight', sheenr='Sheen Roughness', sss='Subsurface Weight', sssr='Subsurface Radius', ssss='Subsurface Scale', trans='Transmission Weight', ior='IOR', emit='Emission Strength', glow='Emission Color', aniso='Anisotropic', spec='Specular IOR Level', film='Thin Film Thickness', alpha='Alpha', coatt='Coat Tint')
    def _k(self, k): self.set(**{self.NAMES[a]: v for a, v in k.items()})
    def set(self, **k):
        for a, v in k.items():
            i = self.b.inputs[a]
            if isinstance(v, N): self.t.links.new(v.s, i)
            elif isinstance(v, str): i.default_value = srgb(v)
            else: i.default_value = v
        return self
    def node(self, kind, **props):
        n = self.t.nodes.new(kind)
        for a, v in props.items(): setattr(n, a, v)
        return n
    def coord(self, kind='Object'):
        n = self.node('ShaderNodeTexCoord'); return N(self.t, n.outputs[kind])
    def geo(self, kind): return N(self.t, self.node('ShaderNodeNewGeometry').outputs[kind])
    def xyz(self, v):
        n = self.node('ShaderNodeSeparateXYZ'); self.t.links.new(v.s, n.inputs[0]); return [N(self.t, o) for o in n.outputs]
    def attr(self, name, out='Fac', kind='GEOMETRY'):
        n = self.node('ShaderNodeAttribute', attribute_name=name, attribute_type=kind); return N(self.t, n.outputs[out])
    def rand(self): return N(self.t, self.node('ShaderNodeObjectInfo').outputs['Random'])
    def noise(self, scale=5, detail=4, rough=.55, at=None, stretch=None, distort=0, color=False):
        n = self.node('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = distort
        c = at or self.coord()
        if stretch: mp = self.node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; self.t.links.new(c.s, mp.inputs[0]); c = N(self.t, mp.outputs[0])
        self.t.links.new(c.s, n.inputs['Vector']); return N(self.t, n.outputs['Color' if color else 0])
    def voronoi(self, scale=5, feature='F1', at=None, out='Distance', rnd=1):
        n = self.node('ShaderNodeTexVoronoi', feature=feature); n.inputs['Scale'].default_value = scale; n.inputs['Randomness'].default_value = rnd; self.t.links.new((at or self.coord()).s, n.inputs['Vector']); return N(self.t, n.outputs[out])
    def mix(self, k, a, b, blend='MIX'):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        for i, x in ((0, k), (6, a), (7, b)):
            if isinstance(x, N): self.t.links.new(x.s, n.inputs[i])
            else: n.inputs[i].default_value = srgb(x) if isinstance(x, str) else x
        return N(self.t, n.outputs[2])
    def bump(self, h, strength=.3, dist=.02):
        n = self.node('ShaderNodeBump'); n.inputs['Strength'].default_value = strength; n.inputs['Distance'].default_value = dist; self.t.links.new(h.s, n.inputs['Height'])
        prev = self.b.inputs['Normal']
        if prev.is_linked: self.t.links.new(prev.links[0].from_socket, n.inputs['Normal'])
        self.t.links.new(n.outputs[0], prev); return self
    def ao(self, dist=.2):
        n = self.node('ShaderNodeAmbientOcclusion', samples=4); n.inputs['Distance'].default_value = dist; return N(self.t, n.outputs['AO'])
    def bevel(self, r=.01, samples=4):
        n = self.node('ShaderNodeBevel', samples=samples); n.inputs[0].default_value = r; self.t.links.new(n.outputs[0], self.b.inputs['Normal']); return self
    def image(self, path, at=None, clip=True, linear=False):
        n = self.node('ShaderNodeTexImage'); n.image = bpy.data.images.load(path if os.path.isabs(path) else os.path.join(HERE, path), check_existing=True)
        if clip: n.extension = 'CLIP'
        if linear: n.image.colorspace_settings.name = 'Non-Color'
        if at: self.t.links.new(at.s, n.inputs[0])
        return N(self.t, n.outputs[0])
    def anim(self, inp, fn, a, b, node=None):
        s = (node or self.b).inputs[inp]
        for f in range(a, b + 1): s.default_value = fn((f) / FPS); s.keyframe_insert('default_value', frame=f)
        return self

def thin(m, weight, color):
    """Leaves and petals: part of the light comes through from the back."""
    tr, mx = m.node('ShaderNodeBsdfTranslucent'), m.node('ShaderNodeMixShader'); mx.inputs[0].default_value = weight
    if isinstance(color, N): m.t.links.new(color.s, tr.inputs[0])
    else: tr.inputs[0].default_value = srgb(color)
    m.t.links.new(m.b.outputs[0], mx.inputs[1]); m.t.links.new(tr.outputs[0], mx.inputs[2]); m.t.links.new(mx.outputs[0], m.out.inputs[0]); return m

def clear(m, tint='#eafff8'):
    """Glass that lets lamps shine through it instead of throwing a solid shadow."""
    lp, tr, mx = m.node('ShaderNodeLightPath'), m.node('ShaderNodeBsdfTransparent'), m.node('ShaderNodeMixShader'); tr.inputs[0].default_value = srgb(tint); m.t.links.new(lp.outputs['Is Shadow Ray'], mx.inputs[0]); m.t.links.new(m.b.outputs[0], mx.inputs[1]); m.t.links.new(tr.outputs[0], mx.inputs[2]); m.t.links.new(mx.outputs[0], m.out.inputs[0]); return m

def smudge(m, amount=.12, scale=3.0, base=None):
    """Fingerprints and wear: roughness that is never perfectly even."""
    r = base if base is not None else m.b.inputs['Roughness'].default_value
    m.set(Roughness=(m.noise(scale, 6, .62) - .5) * amount * 2 + (m.noise(scale * 9, 3, .6, stretch=(1, .15, 1)) - .5) * amount + r); return m

def val(m, x): n = m.t.nodes.new('ShaderNodeValue'); n.outputs[0].default_value = x; return N(m.t, n.outputs[0])

# ---------------------------------------------------------------- objects
def link(o, parent=None, col=None):
    (col or bpy.context.scene.collection).objects.link(o)
    if parent: o.parent = parent
    return o
def mat_of(m): return m.m if isinstance(m, Mat) else m
def empty(name='E', loc=(0, 0, 0), parent=None): o = bpy.data.objects.new(name, None); o.location = loc; return link(o, parent)
def mesh(name, v, f, mat=None, smooth=True, parent=None, sharp=None, uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(x) for x in v], [], [tuple(x) for x in f]); me.update()
    if uv is not None:
        L = me.uv_layers.new(); idx = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', idx); L.data.foreach_set('uv', np.asarray(uv, 'f')[idx].ravel())
    o = bpy.data.objects.new(name, me); link(o, parent)
    if mat: me.materials.append(mat_of(mat))
    if smooth: me.shade_smooth()
    if sharp: me.set_sharp_from_angle(angle=math.radians(sharp))
    return o
def quads(name, V_, F_, mat=None, parent=None, smooth=False, attrs=None):
    """A big mesh straight from numpy: V (n,3), F (m,4) or (m,3)."""
    V_, F_ = np.asarray(V_, 'f'), np.asarray(F_, 'i'); me = bpy.data.meshes.new(name); k = F_.shape[1]
    me.vertices.add(len(V_)); me.vertices.foreach_set('co', V_.ravel()); me.loops.add(F_.size); me.loops.foreach_set('vertex_index', F_.ravel())
    me.polygons.add(len(F_)); me.polygons.foreach_set('loop_start', np.arange(0, F_.size, k, dtype='i'))
    for a, d in (attrs or {}).items():
        d = np.asarray(d, 'f')
        if d.ndim == 1: me.attributes.new(a, 'FLOAT', 'POINT').data.foreach_set('value', d)
        else: me.attributes.new(a, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', d.ravel())
    me.update(calc_edges=True)
    if smooth: me.shade_smooth()
    o = bpy.data.objects.new(name, me); link(o, parent)
    if mat: me.materials.append(mat_of(mat))
    return o
def bm_obj(name, bm, mat=None, parent=None, smooth=True, sharp=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); link(o, parent)
    if mat: me.materials.append(mat_of(mat))
    if smooth: me.shade_smooth()
    if sharp: me.set_sharp_from_angle(angle=math.radians(sharp))
    return o
def put(o, loc=None, rot=None, scale=None, parent=None):
    if loc is not None: o.location = loc
    if rot is not None: o.rotation_euler = rot
    if scale is not None: o.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    if parent is not None: o.parent = parent
    return o
def box(x, y, z, r=.03, seg_=3, mat=None, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), name='box'):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(x, y, z), verts=bm.verts)
    if r > 0: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(r, x * .49, y * .49, z * .49), segments=seg_, profile=.6, affect='EDGES')
    o = bm_obj(name, bm, mat, parent, sharp=40); return put(o, loc, rot)
def outline(w, h, r, n=10, power=2.35):
    """A rounded rectangle whose corners flow into its sides, as on phones and app icons."""
    pts = []; x, y = w / 2 - r, h / 2 - r
    for cx, cy, a in ((x, y, 0), (-x, y, PI / 2), (-x, -y, PI), (x, -y, 3 * PI / 2)):
        for i in range(n + 1):
            t = a + PI / 2 * i / n; c, s = math.cos(t), math.sin(t)
            pts.append((cx + math.copysign(abs(c) ** (2 / power), c) * r, cy + math.copysign(abs(s) ** (2 / power), s) * r))
    return pts
def slab(pts, z0, z1, bevel=.02, steps=4, mat=None, parent=None, name='slab', holes=(), taper=0, mat_top=None):
    """An outline pushed up into a plate with rounded edges."""
    P = np.array(pts, float); n = len(P)
    nxt, prv = np.roll(P, -1, 0), np.roll(P, 1, 0); tan = nxt - prv; tan /= np.linalg.norm(tan, axis=1)[:, None] + 1e-9; nor = np.stack([tan[:, 1], -tan[:, 0]], 1)
    area = np.sum(P[:, 0] * nxt[:, 1] - nxt[:, 0] * P[:, 1]); nor *= np.sign(area)
    rings = []
    for i in range(steps + 1): a = PI / 2 * i / steps; rings.append((bevel * (1 - math.sin(a)), z0 + bevel * (1 - math.cos(a))))
    for i in range(steps + 1): a = PI / 2 * i / steps; rings.append((bevel * (1 - math.cos(a)) + taper, z1 - bevel * (1 - math.sin(a))))
    v = [(*(P[j] - nor[j] * d), z) for d, z in rings for j in range(n)]; R = len(rings)
    f = [(r * n + j, r * n + (j + 1) % n, (r + 1) * n + (j + 1) % n, (r + 1) * n + j) for r in range(R - 1) for j in range(n)]
    f += [tuple(range((R - 1) * n, R * n)), tuple(reversed(range(n)))]
    if area < 0: f = [tuple(reversed(q)) for q in f]
    o = mesh(name, v, f, mat, parent=parent, sharp=45)
    if mat_top is not None: o.data.materials.append(mat_of(mat_top)); o.data.polygons[len(f) - 2].material_index = 1
    return o
def lathe(profile, n=64, mat=None, parent=None, name='lathe', sharp=35, axis='Z', close=False):
    """A profile [(r, z)…] turned round."""
    v, f = [], []; m = len(profile)
    for r, z in profile:
        for i in range(n): a = 2 * PI * i / n; v.append((r * math.cos(a), r * math.sin(a), z))
    for k in range(m - 1 + close):
        for i in range(n): a, b = k * n, ((k + 1) % m) * n; f.append((a + i, a + (i + 1) % n, b + (i + 1) % n, b + i))
    bm = bmesh.new(); vs = [bm.verts.new(x) for x in v]
    for q in f: bm.faces.new([vs[i] for i in q])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = bm_obj(name, bm, mat, parent, sharp=sharp)
    if axis == 'X': o.data.transform(Matrix.Rotation(PI / 2, 4, 'Y'))
    if axis == 'Y': o.data.transform(Matrix.Rotation(-PI / 2, 4, 'X'))
    return o
def rounded(profile, r=.02, n=4):
    """Rounds the corners of a lathe profile."""
    out = [profile[0]]
    for a, b, c in zip(profile, profile[1:], profile[2:]):
        A, B, C = map(np.array, (a, b, c)); u, w = A - B, C - B; lu, lw = np.linalg.norm(u), np.linalg.norm(w); d = min(r, lu * .45, lw * .45)
        p, q = B + u / (lu + 1e-9) * d, B + w / (lw + 1e-9) * d
        for i in range(n + 1): t = i / n; out.append(tuple((1 - t) ** 2 * p + 2 * t * (1 - t) * B + t * t * q))
    return out + [profile[-1]]
def ball(r=1, mat=None, parent=None, seg_=64, loc=(0, 0, 0), name='ball', sub=None):
    bm = bmesh.new()
    if sub: bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    else: bmesh.ops.create_uvsphere(bm, u_segments=seg_, v_segments=seg_ // 2, radius=r)
    return put(bm_obj(name, bm, mat, parent), loc)
def tube(points, r=.05, mat=None, parent=None, res=6, name='tube', smooth_=True, cyclic=False, radii=None, caps=True):
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = res; c.use_fill_caps = caps; c.resolution_u = 10
    if smooth_:
        s = c.splines.new('NURBS'); s.points.add(len(points) - 1)
        for i, (p, q) in enumerate(zip(s.points, points)): p.co = (*q, 1); p.radius = radii[i] if radii else 1
        s.order_u = 4; s.use_endpoint_u = True
    else:
        s = c.splines.new('POLY'); s.points.add(len(points) - 1)
        for i, (p, q) in enumerate(zip(s.points, points)): p.co = (*q, 1); p.radius = radii[i] if radii else 1
    s.use_cyclic_u = cyclic
    if mat: c.materials.append(mat_of(mat))
    return link(bpy.data.objects.new(name, c), parent)
def modify(o, kind, **k):
    m = o.modifiers.new(kind, kind)
    for a, v in k.items(): setattr(m, a, v)
    return m
def bake_mesh(o):
    """Turns modifiers into geometry, so that nothing is computed twice."""
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); old = o.data; o.data = me; return o
def join(objs, name='joined', parent=None):
    """Several objects as one, with their materials."""
    dg = bpy.context.evaluated_depsgraph_get(); bm = bmesh.new(); mats = []
    for o in objs:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world if o.parent is None else world_matrix(o)); remap = []
        for m in me.materials:
            if m not in mats: mats.append(m)
            remap.append(mats.index(m))
        if remap: idx = np.zeros(len(me.polygons), 'i'); me.polygons.foreach_get('material_index', idx); me.polygons.foreach_set('material_index', np.array(remap, 'i')[idx])
        bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    for o in objs: bpy.data.objects.remove(o)
    return link(bpy.data.objects.new(name, me), parent)
def world_matrix(o):
    m = o.matrix_basis.copy()
    return world_matrix(o.parent) @ o.matrix_parent_inverse @ m if o.parent else m
def hide(o): o.hide_render = True; o.hide_viewport = True; return o
def proto(o):
    """Keeps a model as a stamp for swarm() and out of the picture."""
    for c in list(o.users_collection): c.objects.unlink(o)
    return o

def swarm(name, sources, pos, rot=None, scale=None, pick=None, attrs=None, parent=None, born=None, grow=.42, fly=None):
    """Thousands of copies of a few models. pos (n,3), rot euler (n,3), scale (n,) or (n,3), pick (n,) index of the model."""
    pos = np.asarray(pos, 'f'); n = len(pos); me = bpy.data.meshes.new(name); me.vertices.add(n); me.vertices.foreach_set('co', pos.ravel())
    def put_(a, d, kind='FLOAT_VECTOR'):
        at = me.attributes.new(a, kind, 'POINT'); at.data.foreach_set('vector' if kind == 'FLOAT_VECTOR' else 'value', np.asarray(d, 'i' if kind == 'INT' else 'f').ravel())
    put_('rot', rot if rot is not None else np.zeros((n, 3)))
    sc = np.ones((n, 3)) if scale is None else np.asarray(scale, 'f'); put_('sca', np.repeat(sc[:, None], 3, 1) if sc.ndim == 1 else sc)
    put_('pick', pick if pick is not None else np.zeros(n), 'INT')
    for a, d in (attrs or {}).items(): put_(a, d, 'FLOAT_VECTOR' if np.asarray(d).ndim == 2 else 'FLOAT')
    o = link(bpy.data.objects.new(name, me), parent); col = bpy.data.collections.new(name + '-src')
    sources = [s if s.users_collection and not any(c.name.endswith('-src') for c in s.users_collection) else bpy.data.objects.new(s.name, s.data) for s in sources]
    for i, s in enumerate(sources):
        for c in list(s.users_collection): c.objects.unlink(s)
        s.name = f'{i:03d}-{s.name}'; col.objects.link(s)
    t = bpy.data.node_groups.new(name, 'GeometryNodeTree'); t.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); t.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    gi, go = t.nodes.new('NodeGroupInput'), t.nodes.new('NodeGroupOutput'); ci = t.nodes.new('GeometryNodeCollectionInfo'); ci.inputs[0].default_value = col; ci.inputs[1].default_value = True; ci.inputs[2].default_value = True
    io = t.nodes.new('GeometryNodeInstanceOnPoints'); io.inputs['Pick Instance'].default_value = True
    def named(a, kind): x = t.nodes.new('GeometryNodeInputNamedAttribute'); x.data_type = kind; x.inputs[0].default_value = a; return x.outputs[0]
    e2r = t.nodes.new('FunctionNodeEulerToRotation'); t.links.new(named('rot', 'FLOAT_VECTOR'), e2r.inputs[0])
    t.links.new(ci.outputs[0], io.inputs['Instance']); t.links.new(named('pick', 'INT'), io.inputs['Instance Index']); t.links.new(e2r.outputs[0], io.inputs['Rotation']); size = named('sca', 'FLOAT_VECTOR')
    if born is not None:                                             # every copy pops up at its own second, a little past its size and back
        put_('born', born, 'FLOAT'); k = ((N(t, t.nodes.new('GeometryNodeInputSceneTime').outputs['Seconds']) - N(t, named('born', 'FLOAT'))) / grow).max(0).min(1); j = k - 1; k = (j * j * j * 2.9 + j * j * 1.9 + 1).max(0.0001)
        vm = t.nodes.new('ShaderNodeVectorMath'); vm.operation = 'SCALE'; t.links.new(size, vm.inputs[0]); t.links.new(k.s, vm.inputs['Scale']); size = vm.outputs[0]
    if fly:                                                         # thrown at their own second: velocity, turning, weight, drag, and puffs that swell
        put_('v', fly['vel']); put_('w', fly.get('spin', np.zeros((n, 3)))); put_('born2', fly['t0'], 'FLOAT'); tau = (N(t, t.nodes.new('GeometryNodeInputSceneTime').outputs['Seconds']) - N(t, named('born2', 'FLOAT'))); x = tau.max(0); drag = fly.get('drag', 0)
        def vec(op, a, b, sc=False): q = t.nodes.new('ShaderNodeVectorMath'); q.operation = op; t.links.new(a, q.inputs[0]); t.links.new(b, q.inputs['Scale' if sc else 1]); return q.outputs[0]
        k = ((x * -drag).exp() * -1 + 1) / drag if drag else x; off = vec('SCALE', named('v', 'FLOAT_VECTOR'), k.s, True); cb = t.nodes.new('ShaderNodeCombineXYZ'); t.links.new((x * x * (-.5 * fly.get('g', 9.8))).s, cb.inputs[2]); off = vec('ADD', off, cb.outputs[0]); sp = t.nodes.new('GeometryNodeSetPosition'); t.links.new(gi.outputs[0], sp.inputs[0]); t.links.new(off, sp.inputs['Offset']); src_ = sp.outputs[0]
        if fly.get('floor') is not None:
            ps = t.nodes.new('GeometryNodeInputPosition'); sx = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(ps.outputs[0], sx.inputs[0]); cz = N(t, sx.outputs[2]).max(fly['floor']); c2 = t.nodes.new('ShaderNodeCombineXYZ'); t.links.new(sx.outputs[0], c2.inputs[0]); t.links.new(sx.outputs[1], c2.inputs[1]); t.links.new(cz.s, c2.inputs[2]); s2 = t.nodes.new('GeometryNodeSetPosition'); t.links.new(src_, s2.inputs[0]); t.links.new(c2.outputs[0], s2.inputs['Position']); src_ = s2.outputs[0]
        t.links.new(vec('ADD', named('rot', 'FLOAT_VECTOR'), vec('SCALE', named('w', 'FLOAT_VECTOR'), x.s, True)), e2r.inputs[0]); grown = tau.gt(0) * ((x * -fly['swell']).exp() * -1 + 1.02 if fly.get('swell') else (x * 30).min(1)); size = vec('SCALE', size, grown.max(.0001).s, True)
        if fly.get('fade'): pass
    t.links.new(size, io.inputs['Scale']); t.links.new(src_ if fly else gi.outputs[0], io.inputs['Points']); t.links.new(io.outputs[0], go.inputs[0])
    o.modifiers.new('swarm', 'NODES').node_group = t; return o

# ---------------------------------------------------------------- motion
def curves(owner, path, data, f0):
    """Writes one value per frame: data (frames, channels)."""
    data = np.asarray(data, float); data = data[:, None] if data.ndim == 1 else data
    ad = owner.animation_data or owner.animation_data_create()
    if not ad.action: ad.action = bpy.data.actions.new(owner.name)
    n = len(data); fr = np.arange(f0, f0 + n)
    for c in range(data.shape[1]):
        fc = ad.action.fcurve_ensure_for_datablock(owner, path, index=c if data.shape[1] > 1 else 0)
        fc.keyframe_points.clear(); fc.keyframe_points.add(n); fc.keyframe_points.foreach_set('co', np.stack([fr, data[:, c]], 1).ravel()); fc.keyframe_points.foreach_set('interpolation', np.ones(n, 'i')); fc.update()
def move(o, fn, a, b):
    """fn(t) → (loc, rot, scale), any may be None. Baked for frames a … b of the shot, t in seconds."""
    L, R, S = [], [], []
    for f in range(a, b + 1):
        r = fn(f / FPS); r = (tuple(r) + (None, None))[:3] if isinstance(r, tuple) and len(r) < 4 else r
        L.append(r[0]); R.append(r[1]); S.append((r[2],) * 3 if isinstance(r[2], (int, float)) else r[2])
    if L[0] is not None: curves(o, 'location', np.array([tuple(x) for x in L]), a)
    if R[0] is not None: curves(o, 'rotation_euler', np.array([tuple(x) for x in R]), a)
    if S[0] is not None: curves(o, 'scale', np.array([tuple(x) for x in S]), a)
    return o
def shown(o, a, b, first, last):
    """Visible only from a to b seconds."""
    for f in range(first, last + 1):
        on = a <= f / FPS < b
        if f == first or on != prev: o.hide_render = not on; o.keyframe_insert('hide_render', frame=f)
        prev = on
    return o
def jitter(t, seed=0, f=1.0): return Vector([mnoise.noise(Vector((t * f + seed * 7.1, k * 13.7 + seed, 0.5))) for k in range(3)])

# ---------------------------------------------------------------- light and camera
def area(loc, at=(0, 0, 0), size=2.0, power=100, color='#ffffff', size_y=None, spread=None, name='area', visible=True):
    d = bpy.data.lights.new(name, 'AREA'); d.energy = power; d.color = srgb(color)[:3]; d.size = size
    if size_y: d.shape = 'RECTANGLE'; d.size_y = size_y
    if spread: d.spread = math.radians(spread)
    o = link(bpy.data.objects.new(name, d)); o.location = loc; o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; o.visible_glossy = visible; return o
def spot(loc, at=(0, 0, 0), power=500, color='#ffffff', angle=40, blend=.5, r=.1):
    d = bpy.data.lights.new('spot', 'SPOT'); d.energy = power; d.color = srgb(color)[:3]; d.spot_size = math.radians(angle); d.spot_blend = blend; d.shadow_soft_size = r
    o = link(bpy.data.objects.new('spot', d)); o.location = loc; o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
def point(loc, power=50, color='#ffffff', r=.1, parent=None):
    d = bpy.data.lights.new('point', 'POINT'); d.energy = power; d.color = srgb(color)[:3]; d.shadow_soft_size = r; o = link(bpy.data.objects.new('point', d), parent); o.location = loc; o.visible_camera = o.visible_transmission = o.visible_glossy = False; return o
def backdrop(y, near, far, center=(0, 0), r=9.0, power=1.0, size=70):
    """A wall behind the set with a soft round light on it."""
    m = Mat('backdrop', '#000000', 1., spec=0.); x, _, z = m.xyz(m.coord()); d = (((x - center[0]) * 1.25) ** 2 + (z - center[1]) ** 2)._m('SQRT') + (m.noise(.12, 3) - .5) * r * .35; m.set(**{'Emission Color': m.mix(d.step(r * .05, r), near, far), 'Emission Strength': power}); o = box(size, .1, size, 0, 1, m, None, (0, y, 0)); o.visible_shadow = False; return o
def ribbon(points, width, mat=None, parent=None, n=200, up=(0, 0, 1), thick=.02, twist=0.0):
    """A broad band along a line, wide enough to run off the frame. UV: along, across."""
    P = np.array([points[0]] + list(points) + [points[-1]], float); m = len(P) - 3; Q = []
    for k in range(n + 1): u = min(k / n * m, m - 1e-6); i = int(u); t = u - i; a, b, c, d = P[i:i + 4]; Q.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    P = np.array(Q); d = np.gradient(P, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; u = np.tile(np.array(up, float), (len(P), 1)); u -= d * np.sum(u * d, 1)[:, None]; u /= np.linalg.norm(u, axis=1)[:, None]; w = np.cross(d, u); a = np.linspace(0, twist, len(P))[:, None]; u = u * np.cos(a) + w * np.sin(a); m = len(P); C = 7; v = np.concatenate([P + u * width * (j / (C - 1) - .5) + np.cross(d, u) * width * .06 * (1 - (2 * j / (C - 1) - 1) ** 2) for j in range(C)]); uv = np.concatenate([np.c_[np.linspace(0, 1, m), np.full(m, j / (C - 1))] for j in range(C)])
    o = mesh('ribbon', v, [(j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i) for j in range(C - 1) for i in range(m - 1)], mat, True, parent, uv=uv); modify(o, 'SOLIDIFY', thickness=thick); return o
def camera(fn, a, b, fstop=2.8, blades=0):
    """fn(t) → dict(at=, to=, lens=, focus=point or distance, roll=, f=)."""
    c = bpy.data.cameras.new('cam'); o = link(bpy.data.objects.new('cam', c)); bpy.context.scene.camera = o; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36; c.dof.use_dof = True; c.dof.aperture_blades = blades; c.clip_start = .01; c.clip_end = 500
    L, R, Z, D, F = [], [], [], [], []; prev = None
    for f in range(a, b + 1):
        k = fn(f / FPS); at, to = Vector(k['at']), Vector(k['to']); q = (to - at).to_track_quat('-Z', 'Y') @ Quaternion((0, 0, 1), k.get('roll', 0)); e = q.to_euler('XYZ', prev) if prev else q.to_euler(); prev = e
        foc = k.get('focus', to); L.append(tuple(at)); R.append(tuple(e)); Z.append(k.get('lens', 50)); F.append(k.get('f', fstop)); D.append(foc if isinstance(foc, (int, float)) else max(.02, (Vector(foc) - at).dot((q @ Vector((0, 0, -1))))))
    curves(o, 'location', L, a); curves(o, 'rotation_euler', R, a); curves(c, 'lens', Z, a); curves(c, 'dof.focus_distance', D, a); curves(c, 'dof.aperture_fstop', F, a); return o
def path(keys, t, ease_=smooth):
    """keys [(time, value or tuple)…] eased between."""
    if t <= keys[0][0]: return np.array(keys[0][1], float)
    for (a, x, *e), (b, y, *_) in zip(keys, keys[1:]):
        if t <= b: k = (e[0] if e else ease_)(seg(t, a, b)); return np.array(x, float) * (1 - k) + np.array(y, float) * k
    return np.array(keys[-1][1], float)

def glare(strength=.35, threshold=1.0, size=.6, haze=None):
    """A soft bloom round what is brighter than white; haze=(colour, from, over, most) lets the distance fade."""
    s = bpy.context.scene; t = bpy.data.node_groups.new('comp', 'CompositorNodeTree'); s.compositing_node_group = t; t.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    rl, g, o = t.nodes.new('CompositorNodeRLayers'), t.nodes.new('CompositorNodeGlare'), t.nodes.new('NodeGroupOutput')
    for a, v in (('Type', 'Bloom'), ('Quality', 'Medium'), ('Threshold', threshold), ('Strength', strength), ('Size', size)):
        if a in g.inputs: g.inputs[a].default_value = v
    src = rl.outputs[0]
    if haze:
        c, near, over, most = haze; vl = s.view_layers[0]; vl.use_pass_mist = True; s.world.mist_settings.start = near; s.world.mist_settings.depth = over; s.world.mist_settings.falloff = 'LINEAR'
        m = t.nodes.new('ShaderNodeMix'); m.data_type = 'RGBA'; k = N(t, rl.outputs['Mist']) * most; t.links.new(k.s, m.inputs[0]); t.links.new(src, m.inputs[6]); m.inputs[7].default_value = srgb(c) if isinstance(c, str) else c; src = m.outputs[2]
    t.links.new(src, g.inputs[0]); t.links.new(g.outputs[0], o.inputs[0]); s.render.compositor_device = 'GPU'; return g

# ---------------------------------------------------------------- shapes drawn in the browser (letters, the logo)
SHAPES = None
def drawn(key, depth=.2, bevel=.03, steps=5, mat=None, parent=None, scale=1.0, name=None):
    """A drawing from assets/shapes.json as a solid with rounded edges; faces +Y up in its own XY plane, front at +Z."""
    global SHAPES
    if SHAPES is None: SHAPES = json.load(open(os.path.join(HERE, 'assets/shapes.json')))
    c = bpy.data.curves.new(name or key, 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'; c.extrude = max(0, depth / 2 - bevel); c.bevel_depth = bevel; c.bevel_resolution = steps; c.offset = -bevel
    for loop in SHAPES[key]:
        s = c.splines.new('POLY'); s.points.add(len(loop) - 1); s.use_cyclic_u = True
        for p, (x, y) in zip(s.points, loop): p.co = (x * scale, y * scale, 0, 1)
    o = link(bpy.data.objects.new(name or key, c), parent); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o)
    me.materials.clear()
    if mat: me.materials.append(mat_of(mat))
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(38)); return link(bpy.data.objects.new(name or key, me), parent)
