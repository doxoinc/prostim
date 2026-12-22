"""The bug: a ladybird built part by part, with jointed legs."""
from lib import *
def beetle(parent=None, walk=None, first=0, last=1, spots=True):
    """Faces −y, about one unit long, feet at z = 0. walk(t) → phase of the gait."""
    g = empty('beetle', parent=parent); shell = Mat('shell', '#c9162a', .14, coat=1., coatr=.02, film=0.); co = shell.coord(); x, y, z = shell.xyz(co); mask = val(shell, 0)
    for sx, sy, r in ((0, -.33, .085), (.2, -.17, .085), (-.2, -.17, .085), (.29, .1, .08), (-.29, .1, .08), (.13, .13, .075), (-.13, .13, .075), (.17, .36, .06), (-.17, .36, .06)): dx, dy = x - sx, y - sy; mask = mask.max((dx * dx + dy * dy)._m('SQRT').step(r + .006, r - .006))
    n = shell.noise(4, 4, .6); shell.set(**{'Base Color': shell.mix(mask, shell.mix(n, '#a50d20', '#e2283a'), '#0a0708'), 'Roughness': shell.noise(8, 4) * .12 + .1}); shell.bump(shell.voronoi(46) * -1, .16, .006); shell.bump(shell.noise(160, 2), .04, .002)
    dark = Mat('chitin', '#0c0a0b', .2, coat=.9, coatr=.05); dark.bump(dark.noise(60, 4, .6), .18, .004); belly = Mat('belly', '#1b1213', .4, coat=.4)
    for s in (-1, 1):                                          # wing cases: two shells with a rolled edge
        v, f = [], []; A, B = 40, 26; R = np.array([.44, .55, .4])
        for lay in (1.0, .955):
            for i in range(A + 1):
                u = PI * i / A                                   # from the head to the tail
                for j in range(B + 1): w = PI / 2 * (j / B); q = np.array([math.sin(u) * math.sin(w + .02 * (lay < 1)), -math.cos(u), math.sin(u) * math.cos(w)]) * R * lay; q[0] = s * (max(q[0], 0) + .004); q[1] += .03 * math.cos(w); v.append(q + np.array([0, .02, .1]))
        K = (A + 1) * (B + 1); idx = lambda l, i, j: l * K + i * (B + 1) + j
        for i in range(A):
            for j in range(B): f += [(idx(0, i, j), idx(0, i + 1, j), idx(0, i + 1, j + 1), idx(0, i, j + 1)), (idx(1, i, j), idx(1, i, j + 1), idx(1, i + 1, j + 1), idx(1, i + 1, j))]
            f += [(idx(0, i, B), idx(0, i + 1, B), idx(1, i + 1, B), idx(1, i, B)), (idx(0, i, 0), idx(1, i, 0), idx(1, i + 1, 0), idx(0, i + 1, 0))]
        if s < 0: f = [tuple(reversed(q)) for q in f]
        o = mesh('case', v, f, shell, True, g); tube([tuple(np.array(v[idx(0, i, B)]) + [s * .004, 0, -.004]) for i in range(1, A)], .011, shell, g, 3)
    b = ball(1, belly, g, 40, (0, .03, .1)); b.scale = (.4, .5, .13)
    for i in range(5): o = tube([(math.cos(a) * (.41 - i * .035) * (1 if i < 3 else .85), .1 + i * .09 + math.sin(a) * .03, .06 - .1 * math.sin(a)) for a in np.linspace(0, PI, 14)], .012, belly, g, 2)
    pn = Mat('pronotum', '#0c0a0b', .16, coat=1., coatr=.03); px, py, pz = pn.xyz(pn.coord()); pa = (((px.abs() - .66) * 1.0) ** 2 + ((py + .25) * 1.2) ** 2)._m('SQRT').step(.36, .32); pn.set(**{'Base Color': pn.mix(pa, '#0c0a0b', '#f3ead6')}); pn.bump(pn.voronoi(22) * -1, .1, .01)
    p = ball(1, pn, g, 56, (0, -.48, .15)); p.scale = (.31, .16, .19); hd = empty('head', (0, -.6, .1), g); h = ball(1, dark, hd, 40); h.scale = (.17, .13, .12)
    eye = Mat('eye', '#120c0c', .08, coat=1., film=380.); eye.bump(eye.voronoi(17, rnd=.2) * -1, .5, .03); patch = Mat('cream', '#f3ead6', .3, coat=.6)
    for s in (-1, 1):
        e = ball(1, eye, hd, 40, (s * .135, -.035, .035)); e.scale = (.055, .06, .06); c = ball(1, patch, hd, 24, (s * .07, -.095, .055)); c.scale = (.03, .016, .024)
        an = [(s * .09, -.1, .03), (s * .15, -.19, .1), (s * .24, -.24, .12), (s * .31, -.24, .08)]; q = spline_(an, 12)
        for i, (a_, b_) in enumerate(zip(q, q[1:])): tube([a_, b_], .0095 if i < 8 else .013 + (i - 8) * .003, dark, hd, 3, smooth_=False); ball(.0112 if i < 8 else .015 + (i - 8) * .003, dark, hd, 12, b_)
        md = tube([(s * .05, -.12, -.03), (s * .075, -.17, -.045), (s * .05, -.205, -.05), (s * .01, -.21, -.05)], .016, dark, hd, 4, radii=[1.4, 1.1, .7, .2]); pl = tube([(s * .08, -.1, -.05), (s * .13, -.16, -.08), (s * .12, -.2, -.1)], .009, dark, hd, 3); ball(.014, dark, hd, 12, (s * .12, -.2, -.1))
    legs = []; hair = Mat('hair', '#3a2c26', .6); rng = np.random.default_rng(3)
    for s in (-1, 1):
        for i, (y0, out, fwd) in enumerate(((-.32, .34, -.3), (-.04, .42, .04), (.22, .36, .34))):
            l = empty('leg', (s * .26, y0, .06), g); knee = V(s * out * .62, fwd * .55, .17); ankle = V(s * out * 1.12, fwd * 1.02, -.02); toe = V(s * out * 1.42, fwd * 1.3, -.055); ball(.045, dark, l, 20)
            tube([(0, 0, 0), tuple(knee * .5 + V(0, 0, .03)), tuple(knee)], .034, dark, l, 5, radii=[.9, 1.15, .75]); ball(.03, dark, l, 20, knee); tube([tuple(knee), tuple(knee.lerp(ankle, .5) + V(s * .01, 0, .01)), tuple(ankle)], .024, dark, l, 5, radii=[1, .85, .6]); q = [ankle.lerp(toe, k / 3) for k in range(4)]
            for a_, b_ in zip(q, q[1:]): tube([tuple(a_), tuple(b_)], .0125, dark, l, 3, smooth_=False); ball(.0145, dark, l, 12, b_)
            for d in (-.5, .5): tube([tuple(toe), tuple(toe + V(s * .035, d * .035, .004)), tuple(toe + V(s * .055, d * .04, -.018))], .006, dark, l, 2, radii=[1, .8, .2])
            for k in range(16): t = rng.random(); a_ = knee.lerp(ankle, t); d = Vector(rng.normal(size=3)).normalized(); tube([tuple(a_ + d * .015), tuple(a_ + d * .045 + V(0, 0, -.012))], .0016, hair, l, 1, radii=[1, .1], smooth_=False)
            legs.append((l, s, i))
    if walk:
        for l, s, i in legs: ph = (0 if (i + (s > 0)) % 2 == 0 else PI); move(l, lambda t, ph=ph, s=s: (l_loc(s, i_=l), (0, -s * .16 * max(0, math.sin(walk(t) + ph)), s * .24 * math.cos(walk(t) + ph)), None), first, last) if False else _gait(l, s, ph, walk, first, last)
        move(hd, lambda t: (V(0, -.6, .1), (.06 * math.sin(walk(t) * .7), 0, .16 * math.sin(walk(t) * .33)), None), first, last)
    return g
def _gait(l, s, ph, walk, a, b):
    at = l.location.copy(); move(l, lambda t: (at, (0, -s * .2 * max(0, math.sin(walk(t) + ph)), s * .26 * math.cos(walk(t) + ph)), None), a, b)
def spline_(P, n):
    from shots.land import spline
    return [tuple(q) for q in np.asarray(_sp(P, n))]
def _sp(P, n):
    P = np.array([P[0]] + P + [P[-1]], float); m = len(P) - 3; out = []
    for k in range(n + 1): u = min(k / n * m, m - 1e-6); i = int(u); t = u - i; a, b, c, d = P[i:i + 4]; out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out
