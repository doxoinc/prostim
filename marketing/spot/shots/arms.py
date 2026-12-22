"""«ИИ чинит код…» Robots take the broken line out of the board and put the right one in."""
from lib import *
from shots import gear as G
def build(S):
    hit = S.w('ai', 1) + .1; reset(56, look='Khronos PBR Neutral', exposure=.15); world('studio.exr', .42, turn=.9, back='#0a0e10'); backdrop(17, '#66777f', '#0b1013', (0, 5), 13); G.motherboard()
    m = Mat.__new__(Mat); m.m = bpy.data.materials['mobo']; m.t = m.m.node_tree; m.b = next(n for n in m.t.nodes if n.type == 'BSDF_PRINCIPLED'); h = N(m.t, next(n for n in m.t.nodes if n.type == 'TEX_IMAGE' and 'height' in n.image.name).outputs[0]); x, y, _ = m.xyz(m.coord()); d = (x * x + y * y)._m('SQRT'); wv = m.node('ShaderNodeValue'); r = N(m.t, wv.outputs[0]); u = d - r; m.set(**{'Emission Color': '#8ff5df', 'Emission Strength': h.step(.42, .56) * ((u * u * -3.2).exp() * 14 + (d.lt(r)) * .55)})
    for f in range(S.n): wv.outputs[0].default_value = -3 + (f / FPS >= hit) * (3 + 9 * (f / FPS - hit)); wv.outputs[0].keyframe_insert('default_value', frame=f)
    out = [(0, (0, 0, .27)), (.10, (0, 0, .3), in2), (.34, (-.35, -.1, 1.5), smooth), (.62, (-1.5, -.9, 2.1), smooth), (S.dur, (-2.3, -.4, 2.5))]; inn = [(0, (2.2, -1.0, 2.6)), (.38, (.55, -.15, 1.7), smooth), (hit - .1, (0, 0, 1.05), in2), (hit, (0, 0, .2), smooth), (hit + .1, (0, 0, .2), smooth), (hit + .34, (.5, .1, 1.1), smooth), (S.dur + .3, (1.5, .5, 1.75))]
    P1, P2 = (lambda t: V(*path(out, t))), (lambda t: V(*path(inn, t))); bad = G.chip(None, .95, '#c51f33', label='minus', name='bad'); good = G.chip(None, .95, '#17766a', label='plus', mark='check', name='good', emit=0.0)
    turn = lambda t: .5 * smooth(seg(t, .3, .9)); move(bad, lambda t: (P1(t) - V(0, 0, .14), (0, 0, turn(t)), None), 0, S.last); hold = lambda t: (1 - smooth(seg(t, .3, hit - .1))) * -.7
    move(good, lambda t: (P2(t) - V(0, 0, .14) if t < hit else V(0, 0, .06 - .03 * smooth(seg(t, hit, hit + .06))), (0, 0, hold(t)), None), 0, S.last)
    for k in ('good-mark', 'good-text'):
        q = bpy.data.materials[k].node_tree; s_ = next(n for n in q.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength']
        for f in range(S.n): t = f / FPS; s_.default_value = .15 + (t >= hit) * (1.5 + 7 * math.exp(-(t - hit) * 6)); s_.keyframe_insert('default_value', frame=f)
    _, p1 = G.robot(None, (-1.95, 1.55, 0), accent='#8fa3ad'); p1(P1, lambda t: .5, 0, S.last, lambda t: turn(t)); _, p2 = G.robot(None, (1.95, 1.75, 0)); p2(P2, lambda t: .5 + .16 * smooth(seg(t, hit + .06, hit + .14)), 0, S.last, lambda t: hold(t))
    rng = np.random.default_rng(3); n = 240; a = rng.random(n) * 6.28; sp = 1 + rng.random(n) * 5; swarm('sparks', [ball(.011, G.glow_mat('sp', '#c9fff2', 9), sub=1)], np.c_[np.cos(a) * .5, np.sin(a) * .5, np.full(n, .1)], None, .4 + rng.random(n), fly=dict(vel=np.c_[np.cos(a) * sp, np.sin(a) * sp, 1 + rng.random(n) * 4.5], t0=np.full(n, hit) + rng.random(n) * .05, g=12, floor=.02))
    area((-4, -3, 6), (0, 0, .3), 2.2, 620, '#ffffff'); area((5, 0, 3.4), (0, 0, .5), 1.6, 260, '#cfe6f2'); area((0, 6, 3.4), (0, 0, .5), 5, 420, '#ffffff', size_y=.8); l = point((0, 0, .8), 0, '#8ff5df', .3); curves(l.data, 'energy', [42 * math.exp(-max(0, f / FPS - hit) * 5) * (f / FPS >= hit) for f in range(S.n)], 0)
    def cam(t):
        k = smooth(seg(t, 0, S.dur)); q = io3(seg(t, hit - .3, hit + .06)); a = lerp(-.62, .3, k); d = lerp(5.6, 3.9, q); sh = jitter(t, 3, 14) * .06 * math.exp(-max(0, t - hit) * 9) * (t > hit)
        return dict(at=V(math.sin(a) * d, -math.cos(a) * d, lerp(2.0, 2.7, k)) + sh, to=V(0, lerp(.2, .0, q), lerp(1.25, .62, q)) + sh * .4, lens=lerp(33, 38, q), focus=(P1(t) if t < .3 else P2(t)) if t < hit else V(0, 0, .2), f=3.4, roll=lerp(-.08, .05, k))
    camera(cam, 0, S.last); glare(.45, 1.15)
