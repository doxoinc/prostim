"""«Найди отзывы. Прочитай. Скопируй. Перешли. Объясни. Хватит!» Every order throws one more window on the heap; then it bursts."""
from kit import *
def build(S):
    bd = studio('#0c1214', '#4d5d63', 1.0, .5, samples=16, y=9, r=11, center=(0, 1)); W = [('mess-0', 'find', 3.7, (-.75, .0, .55), -.06, .1), ('mess-1', 'read', 3.6, (1.05, -.55, -1.5), .08, -.12), ('mess-2', 'copy', 4.7, (-.55, -1.1, -2.6), -.05, .14), ('mess-3', 'send', 4.0, (.85, -1.65, .35), .09, -.1), ('mess-4', 'explain', 4.0, (-.1, -2.2, -1.25), -.03, .03)]
    T = [S.w(p) + .03 for _, p, *_ in W]; T[0] = .07; stop = S.w('stop') + .06; rng = np.random.default_rng(4)
    for i, (name, _, w, at, roll, yaw) in enumerate(W):
        o = card(name, w, .14, .16, glow=.55); at = V(*at); side = -1 if i % 2 else 1; start = V(side * 7.5, at.y - 3, at.z - 6); v = V(at.x * 5 + side * 3, -7.5 - i * 1.4, (at.z + .6) * 6 + 3.5); sp = rng.normal(size=3) * 4
        def fly(t, i=i, at=at, roll=roll, yaw=yaw, start=start, v=v, sp=sp, side=side):
            k = seg(t, T[i] - .2, T[i]); e = in2(k) if k < 1 else 1; p = start.lerp(at, 1 - (1 - k) ** 2.4); q = t - T[i]
            shove = sum(math.exp(-(t - a) * 9) * math.sin((t - a) * 34) * .14 for a in T[i + 1:] if t > a); back_ = V(0, sum(.22 * (1 - math.exp(-(t - a) * 12)) for a in T[i + 1:] if t > a), 0)
            r = roll + (1 - e) * side * 1.1 + kick(t, T[i], 5, 9) * .1 + shove * .5; p = p + back_ + V(shove * .6, 0, -shove * .4) + V(0, .5 * kick(t, T[i], 4, 10), 0) + V(.03 * math.sin(t * 1.7 + i), 0, .05 * math.sin(t * 1.3 + i * 2))
            y_ = yaw + (1 - e) * side * .9
            if t > stop: x = t - stop; u = (1 - math.exp(-x * 3.2)) / 3.2 * 3.0; p = p + v * u; r += sp[0] * u * .5; y_ += sp[1] * u * .5; return p, UP(y_, sp[2] * u * .35, r), 1
            return p, UP(y_, -.05, r), max(.001, float(k > 0))
        move(o, fly, 0, S.last)
    src = [card(f'c-{k}', 1.5, .05, glow=.15) for k in range(6)]; pos = np.c_[rng.uniform(-4.5, 4.5, 70), rng.uniform(3.0, 7.5, 70), rng.uniform(-8, 8, 70)]     # what is still unread drifts in the dark behind
    for c in src: [hide(o) for o in c.children]
    for j in range(46):
        s = src[j % 6]; g = empty('slip'); [link(bpy.data.objects.new('s', c.data), g) for c in s.children]; p = V(*pos[j]); r = rng.random(3) * 6.28; born = rng.random() * 2.2 - .7
        move(g, lambda t, p=p, r=r, born=born, j=j: (p + V(.2 * math.sin(t * .8 + j), 0, .55 * t) + (V(p.x * 2.4, 3, p.z * 1.6 + 2) * (1 - math.exp(-(t - stop) * 3)) if t > stop else V(0, 0, 0)), (PI / 2 + .3 * math.sin(r[0] + t * .7), .4 * math.sin(r[1] + t * .5), .7 * math.sin(r[2] + t * .4)), pop(t, born, .4, 1.4)), 0, S.last)
    m = Mat.__new__(Mat); m.m = bpy.data.materials['backdrop']; m.t = m.m.node_tree; m.b = next(n for n in m.t.nodes if n.type == 'BSDF_PRINCIPLED'); mixer = N(m.t, m.b.inputs['Emission Color'].links[0].from_socket); w_ = m.node('ShaderNodeValue'); m.set(**{'Emission Color': m.mix(N(m.t, w_.outputs[0]), mixer, '#a9e9dc')})
    for f in range(S.n): w_.outputs[0].default_value = smooth(seg(f / FPS, stop, stop + .3)); w_.outputs[0].keyframe_insert('default_value', frame=f)
    area((-7, -9, 9), (0, 0, 0), 4, 780, '#ffffff', visible=False); area((8, -4, 2), (0, 0, -1), 2, 420, '#cfe6f2', size_y=8); area((-8, 3, -2), (0, -1, 0), 2, 500, '#ffffff', size_y=9); l = area((0, 6, 0), (0, -6, 0), 8, 0, '#d9fff6'); anim_light(l, S, lambda t: 2600 * smooth(seg(t, stop, stop + .2)))
    def cam(t):
        z = lerp(-1.9, .2, smooth(seg(t, 0, stop))); hit = sum((jitter(t, 3 + i, 15) * .16 * math.exp(-(t - a) * 9) for i, a in enumerate(T + [stop]) if t > a), V(0, 0, 0)); d = lerp(12.2, 15.4, smooth(seg(t, 0, stop))) - 3.0 * in2(seg(t, stop + .1, S.dur + .2)); rise = 7 * in3(seg(t, S.dur - .4, S.dur + .1))
        return dict(at=V(.7 * math.sin(t * .7 - .6), -d, z + rise) + hit, to=V(0, 0, z + 1.25 - .5 * smooth(seg(t, 0, stop)) + rise * 1.1) + hit * .6, lens=40, focus=V(0, -min(2.2, .55 * sum(t > a for a in T)), 0), f=3.2, roll=.05 * math.sin(t * 1.2) + sum(.035 * (-1) ** i * math.exp(-(t - a) * 6) for i, a in enumerate(T) if t > a))
    camera(cam, 0, S.last); glare(.3, 1.2)
