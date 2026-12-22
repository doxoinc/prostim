"""«Открыли — и уже играют. Без скачиваний!» A tap on the feed, and a country grows out of the glass."""
from lib import *
from shots import land, phone
from shots.pins import pearl
from shots.land import TRAIL, ground
T0 = phone.T / 2
def pane(size=1.0, thick=.05, seeds=64, seed=7):
    """A sheet of glass with a download mark, already cut into the pieces it will break into. Lies in XZ, faces −y."""
    rng = np.random.default_rng(seed); h = size / 2; p = rng.normal(size=(seeds, 2)) * np.array([.22, .22]) * size; p[seeds // 2:] = rng.uniform(-h, h, (seeds - seeds // 2, 2)); p = np.clip(p, -h * .97, h * .97)
    g = Mat('pane', '#e6fff8', .12, trans=1., ior=1.18, coat=.6); clear(g); im = g.image('assets/pane.png', None, True, True); a = g.node('ShaderNodeAttribute', attribute_name='flat'); mp = g.node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / size,) * 3; mp.inputs['Location'].default_value = (.5, .5, 0); g.t.links.new(a.outputs['Vector'], mp.inputs[0]); g.t.links.new(mp.outputs[0], im.s.node.inputs[0]); g.set(**{'Transmission Weight': im * -1 + 1, 'Emission Color': '#ffffff', 'Emission Strength': im * 1.5, 'Roughness': im * .3 + .1}); out = []
    for i in range(seeds):
        poly = [np.array(q) for q in ((-h, -h), (h, -h), (h, h), (-h, h))]
        for j in range(seeds):
            if j == i or not poly: continue
            n = p[j] - p[i]; c = n.dot((p[i] + p[j]) / 2); new = []
            for a_, b_ in zip(poly, poly[1:] + poly[:1]):
                da, db = n.dot(a_) - c, n.dot(b_) - c
                if da <= 0: new.append(a_)
                if da * db < 0: new.append(a_ + (b_ - a_) * da / (da - db))
            poly = new
        if len(poly) < 3: continue
        q = np.array(poly); m = q.mean(0); o = slab([tuple(x) for x in (q - m) * .994], -thick / 2, thick / 2, .004, 1, g, None, 'shard'); v = np.zeros(len(o.data.vertices) * 3, 'f'); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3) + [m[0], m[1], 0]; o.data.attributes.new('flat', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', v.astype('f').ravel()); o.data.transform(Matrix.Rotation(PI / 2, 4, 'X')); out.append((o, V(m[0], 0, m[1])))
    return out
def build(S, still=False):
    s = reset(40, look='Khronos PBR Neutral', exposure=.25); world('sunrise.exr', .85, turn=2.2, back='#c4ece4'); tap = S.w('open', 0) + .02; born = tap + .05
    root = empty('table'); P = phone.make(phone.picture('feed', 'assets/feed-a.png', 1.0) if os.path.exists(os.path.join(HERE, 'assets/feed-a.png')) else None, root); c = land.country(S, None if still or S.late else born, parent=root); c['root'].location.z = T0 + .004
    area((-6, -5, 8), (0, 0, 0), 1.6, 1500, '#fff0d6'); area((6, 3, 5), (0, 0, 0), 4, 300, '#d2fff4')
    if still: return c, root, P, born
    A, B = 0, S.last; up = lambda t: .004 + .996 * back(seg(t, born, born + .5), 1.3) if t < born + .5 else 1.0
    move(c['root'], lambda t: (V(0, 0, T0 + .004 - .25 * (t < born)), None, V(1, 1, max(.004, up(t))) * (.02 if t < born else 1)), A, B)
    for o, d in c['things']: at = o.location.copy(); r = o.rotation_euler.copy(); k0 = o.scale[0]; move(o, lambda t, at=at, r=r, k0=k0, d=d: (at, r, k0 * max(.001, back(seg(t, born + d, born + d + .4), 2.4))), A, B)
    for i, o in enumerate(c['clouds']): at = o.location.copy(); k0 = o.scale[0]; move(o, lambda t, at=at, i=i, k0=k0: (at + V(.09 * (t - 2) * (1 if i % 2 else -1), 0, .03 * math.sin(t * 1.4 + i)), None, k0 * max(.001, back(seg(t, born + .35 + i * .06, born + .85 + i * .06), 2)) * (.72 if i == 3 else 1)), A, B)
    at_b = c['balloon'].location.copy(); kb = c['balloon'].scale[0]; move(c['balloon'], lambda t: (at_b + V(.1 * math.sin(t * .9), 0, -1.6 * (1 - out3(seg(t, born + .3, born + 1.5))) + .06 * math.sin(t * 1.7)), (0, .05 * math.sin(t * 1.3), t * .3), kb * max(.001, out3(seg(t, born + .3, born + .8)))), A, B)
    # the ball's way: (second, place on the trail, height of the hop that starts there)
    Y = lambda y: int(np.argmin(np.abs(TRAIL[:, 1] - y) + (np.arange(len(TRAIL)) > 150) * 9)); hit = S.w('nodown', 1) + .03; pi = Y(.62); K = [(born + .62, Y(-3.7), .34), (born + .92, Y(-2.95), .42), (born + 1.22, Y(-2.2), .92), (born + 1.86, Y(-.3), .3), (hit - .24, Y(.18), .62), (hit + .26, Y(1.12), .4), (hit + .6, Y(1.7), .35), (hit + .95, Y(2.3), .3), (hit + 1.4, Y(2.9), .2)]
    def trail(i, side=0.0): i = clamp(i, 1, len(TRAIL) - 2); a = int(i); f = i - a; x, y = TRAIL[a] * (1 - f) + TRAIL[a + 1] * f; d = TRAIL[a + 1] - TRAIL[a - 1]; d = d / np.linalg.norm(d); return x + d[1] * side, y - d[0] * side
    def run(t, K=K, r=.14, side=0.0):
        if t < K[0][0]: return None
        for (a, i, h), (b, j, _) in zip(K, K[1:]):
            if t <= b: k = (t - a) / (b - a); x, y = trail(lerp(i, j, k), side); z0, z1 = [ground(*trail(q, side)) for q in (i, j)]; sq = .22 * math.exp(-min(k, 1 - k) * 16); st = 1 - sq + .1 * abs(1 - 2 * k) * (1 - math.exp(-min(k, 1 - k) * 16)); return V(x, y, T0 + max(lerp(z0, z1, k), ground(x, y) if k in (0, 1) else -9) + r * (1 - sq) + 4 * h * k * (1 - k)), None, V(1 / math.sqrt(st), 1 / math.sqrt(st), st)
        return V(*trail(K[-1][1], side), T0 + ground(*trail(K[-1][1], side)) + r), None, V(1, 1, 1)
    x0, y0 = trail(K[0][1]); z0 = ground(x0, y0)
    def hero(t):
        if t < tap: k = seg(t, -.1, tap); return V(x0, y0, T0 + .3 + 6.2 * (1 - k * k)), None, V(.95, .95, 1.1) * 1.0
        if t < K[0][0]: k = seg(t, tap, K[0][0]); sq = .35 * math.exp(-(t - tap) * 16); return V(x0, y0, T0 + .14 + (z0 + .0) * k + .16 * (1 - k) + 4 * 1.05 * k * (1 - k)), None, V(1 + sq * .5, 1 + sq * .5, 1 - sq) * lerp(2.1, 1, smooth(seg(t, tap, K[0][0])))
        return run(t)
    def hero2(t): p, r, k = hero(t); return p, r, k * (2.1 if t < tap else 1)
    b = pearl(.14); move(b, hero2, A, B)
    for i, (col, lead, side, r) in enumerate((('#5fcdbc', 26, .07, .085), ('#efd08a', 44, -.08, .078), ('#9db9c4', 60, .06, .08), ('#2f8f80', 82, -.05, .085), ('#ffffff', 104, .03, .075), ('#5fcdbc', 128, .06, .08))):
        t0 = S.w('open', 1) - .05 + i * .1; step = .3 + .02 * i; Q = [(t0 + k * step, clamp(K[1][1] + lead + k * 9.5, 1, 232), .24 + .06 * ((i + k) % 3)) for k in range(16)]; q = ball(r, Mat(f'pal{i}', col, .16, coat=1., coatr=.03), seg_=48)
        def go(t, Q=Q, r=r, side=side): u = run(t, Q, r, side); return (u[0], None, u[2] * back(seg(t, Q[0][0], Q[0][0] + .22), 2.2)) if u and t > Q[0][0] + .01 else (V(*trail(Q[0][1], side), T0 + ground(*trail(Q[0][1], side))), None, V(.001, .001, .001))
        move(q, go, A, B)
    # the glass that asks to download first
    px, py = trail(pi); pz = T0 + ground(px, py); d = TRAIL[pi + 1] - TRAIL[pi - 1]; yaw = math.atan2(d[1], d[0]) - PI / 2; rot = Matrix.Rotation(yaw, 3, 'Z'); size = .98; rng = np.random.default_rng(9); hp = run(hit)[0]; show = S.w('nodown', 0) - .55
    for o, m in pane(size):
        home = V(px, py, pz + size / 2 + .03) + rot @ m; away = (home - hp); far = away.length; vel = away.normalized() * (2.0 / (.35 + far * 3.2)) + rot @ V(rng.normal() * .35, 2.7 / (1 + far * 2.2) + rng.random() * .6, .9 + rng.random() * 1.1); w = V(*rng.normal(size=3)) * 7; late = hit + far * .035
        def fly(t, home=home, m=m, vel=vel, w=w, late=late):
            if t < late: k = back(seg(t, show, show + .32), 1.9); return V(px, py, pz) + (home - V(px, py, pz)) * max(.001, k), (0, 0, yaw), max(.001, k)
            x = t - late; p = home + vel * x + V(0, 0, -3.6 * x * x); g_ = T0 + ground(clamp(p.x, -2.2, 2.2), clamp(p.y, -5, 5)) + .02; p.z = max(p.z, g_); return p, tuple(w * min(x, .55)[0] if False else V(0, 0, yaw) + w * min(x, .55)), lerp(1, .0, smooth(seg(x, .45, .85))) + .001
        move(o, fly, A, B)
    ring = Mat('ripple', '#ffffff', .4, emit=2.4, glow='#d6fff5'); q = lathe([(.8, .004), (.9, .02), (1.0, .004), (1.0, .0), (.8, .0)], 96, ring, close=True); move(q, lambda t: (V(x0, y0, T0 + .006), None, max(.001, 3.4 * out3(seg(t, tap, tap + .3))) * (tap <= t < tap + .22)), A, B)
    def follow(t):
        x = clamp(t, K[0][0], K[-1][0]); lag = [run(clamp(x - q, K[0][0], 99))[0] for q in np.linspace(0, .3, 7)]; return sum(lag, V(0, 0, 0)) / 7
    def cam(t):
        a, b_ = io3(seg(t, tap - .02, K[1][0] + .1)), io3(seg(t, hit + .06, S.dur + .08)); f = follow(t); i = float(path([(x, [y]) for x, y, _ in K], t, lambda k: k)[0]); cx, cy = trail(i - 26); near = V(cx * .75 + .06, cy - .15, max(f.z * .45 + .62, T0 + ground(cx, cy) + .5)); wide = V(2.6, -13.4, 8.6); at = V(1.0 - t * .5, -9.4, 7.6).lerp(near, a).lerp(wide, b_); to = V(x0 * .5 - .3, y0 + 1.25, .4).lerp(V(f.x, f.y + .35, f.z * .55 + .42), a).lerp(V(0, -.2, .7), b_); sh = (jitter(t, 5, 12) * .1 * math.exp(-max(0, t - hit) * 8) * (t > hit)) + jitter(t, 2, 12) * .12 * math.exp(-max(0, t - tap) * 9) * (t > tap)
        return dict(at=at + sh, to=to + sh * .5, lens=lerp(lerp(38, 25, a), 40, b_), focus=hero(t)[0] if b_ < .5 else V(0, -.5, .8), f=lerp(lerp(2.4, 2.2, a), 3.2, b_), roll=lerp(.1, 0, a) + .06 * math.sin(t * 2.2) * a * (1 - b_))
    camera(cam, A, B); glare(.3, 1.2); return c, root, P, born
