"""«Нашли баг?» A macro of a ladybird that walks along a wet leaf."""
from lib import *
from shots import bugs, land
def leaf(mat, L=11, W_=5.4, nx=160, ny=260):
    x, y = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(0, 1, ny)); w = W_ / 2 * np.sin(np.clip(y * .94 + .06, 0, 1) ** .72 * PI) ** .7; X = x * w; Y = -L * .32 + y * L; Z = -.045 * X * X + .07 * np.abs(x) ** .5 * w * .25 - .10 + .05 * np.sin(Y * 1.3) * np.abs(x) - .02 * np.maximum(0, Y - 2) ** 2; i = np.arange(nx * ny).reshape(ny, nx)
    return quads('leaf', np.stack([X, Y, Z], -1).reshape(-1, 3), np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4), mat, None, True), lambda a, b: -.045 * a * a + .07 * (abs(a) / (W_ / 2)) ** .5 * W_ / 2 * .25 - .10 + .05 * math.sin(b * 1.3) * abs(a) / (W_ / 2) - .02 * max(0, b - 2) ** 2
def build(S):
    reset(64, look='Khronos PBR Neutral', exposure=.2, bounces=8); world('forest.exr', .75, turn=1.0, back='#a9dfcf'); stop = S.w('bug', 1)
    m = Mat('leaf', rough=.34, coat=.35, coatr=.18); x, y, z = m.xyz(m.coord()); ax = x.abs(); v = ((y + ax * .9) * 1.55 + m.noise(1.4, 2) * .22).frac(); vein = ((v - .5).abs() * -1 + .5).step(.07, .0).max(ax.step(.075, .02)); net = m.voronoi(9, 'DISTANCE_TO_EDGE').step(.05, 0); col = m.mix(m.noise(1.1, 5, .6), '#1c7f63', '#3fae8c'); col = m.mix(net * .3, col, '#7ed6b4'); col = m.mix(vein * .8, col, '#a5ebcf'); m.set(**{'Base Color': col, 'Roughness': m.noise(7, 4) * .2 + .22}); m.bump(vein * .7 + net * -.35 + m.voronoi(26) * .25, .55, .035); thin(m, .34, m.mix(.5, col, '#c9ffe2')); o, top = leaf(m)
    w = Mat('dew', '#ffffff', .0, trans=1., ior=1.33, spec=.6); clear(w); rng = np.random.default_rng(12); d = ball(1, w, seg_=40); d.data.transform(Matrix.Diagonal((1, 1, .72, 1))); P, sc = [], []
    while len(P) < 130:
        r = .03 + rng.random() ** 3 * .17; a, b = rng.uniform(-2.2, 2.2), rng.uniform(-3.2, 4.5)
        if (abs(a) < .62 + r and b > -1.75) or (b < -1.5 and abs(a) < .12) or any((a - p[0]) ** 2 + (b - p[1]) ** 2 < (r + s) ** 2 * 1.2 for p, s in zip(P, sc)): continue
        P.append((a, b, top(a, b) + r * .5)); sc.append(r)
    swarm('dew', [d], P, None, sc)
    g = bugs.beetle(None, lambda t: 26 * min(t, stop) + 5 * max(0, t - stop), 0, S.last); g.location.z = .0
    move(g, lambda t: (V(.05 * math.sin(t * 5), lerp(2.1, -.35, out3(seg(t, -.35, stop + .12)) if t < 9 else 1), .015 * abs(math.sin(t * 26)) * (t < stop)), (-.09 * spring(t - stop, 3, 6) if t > stop else 0, 0, .1 * math.sin(t * 4 + .5)), None), 0, S.last)
    # what is behind: more leaves and stalks, far out of focus, and a low sun
    rng = np.random.default_rng(5); bm = [Mat(f'far{i}', c, .4) for i, c in enumerate(('#2f9a7c', '#74cdb0', '#1a6d57', '#d6f3df'))]
    for i in range(70):
        a = rng.uniform(-9, 9); b = rng.uniform(5, 15); h = rng.uniform(3, 9); lean = rng.normal() * .32; w0 = rng.uniform(.18, .55); q = [(a + lean * h * k * k, b, -4 + h * k * 1.25) for k in np.linspace(0, 1, 5)]; ribbon(q, w0, bm[i % 4], n=16, up=(1, .3, 0), thick=.01)
    glow = Mat('bokeh', '#ffffff', .5, emit=5., glow='#eafff4')
    for i in range(26): ball(.05 + rng.random() * .06, glow, None, 12, (rng.uniform(-6, 6), rng.uniform(7, 12), rng.uniform(0, 7)))
    area((-3.5, 2.5, 4.5), (0, -.3, .2), 1.4, 420, '#fff1d6'); area((3.5, -3, 2.4), (0, -.4, .2), 1.8, 120, '#d3fff2'); area((0, 5, 2.5), (0, 0, .3), 3, 260, '#eafff2', size_y=1)
    def cam(t):
        k = out3(seg(t, 0, S.dur)); z = spring(t - stop, 2.6, 7) if t > stop else 0
        return dict(at=V(lerp(-1.6, -.62, k), lerp(-3.7, -3.15, k) + .35 * z, lerp(.38, .62, k)) + jitter(t, 4, 5) * .02, to=V(lerp(.3, .02, k), lerp(.2, -.4, k), .5 + .12 * k), lens=lerp(38, 46, k) + 6 * z, focus=(g_y(t)), f=.62, roll=lerp(.12, -.03, k))
    g_y = lambda t: V(0, lerp(2.1, -.35, out3(seg(t, -.35, stop + .12))) - .62, .15)
    camera(cam, 0, S.last); glare(.35, 1.2)
