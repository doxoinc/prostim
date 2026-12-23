"""«Кто помог — получит искры и рейтинг.» The helper's card lands, gold bursts out, and the pillar under it outgrows the others."""
from kit import *
from shots import gear as G
def build(S):
    studio('#1b2f2a', '#8fd4c5', 1.0, .6, y=13, r=17, center=(0, 7)); land_ = S.w('helped', 1) - .02; coins = S.w('reward', 1) - .02; up = S.w('reward', 2) - .02; por = Mat('pillar', '#f6faf8', .2, coat=1., coatr=.05); gd = G.gold('band', .2)
    def pillar(x, y, r): o = lathe(rounded([(0, -14), (r, -14), (r, -.12), (r - .12, 0), (0, 0)], .05, 5), 128, por); o.location = (x, y, 0); b = lathe(rounded([(r - .01, -.5), (r + .05, -.5), (r + .05, -.36), (r - .01, -.36)], .015), 128, gd, o, close=True); return o
    zs = lambda t: .25 * math.sin(t * 2.2) * 0 + 7.6 * back(seg(t, up, up + .55), 1.15) - .22 * math.exp(-max(0, t - land_) * 10) * math.cos((t - land_) * 26) * (t > land_)
    for x, y, z, n, yaw in ((-3.5, 2.4, 3.2, 'helper-b', .22), (3.5, 2.9, 5.0, 'helper-c', -.22)):
        p = pillar(x, y, 1.75); q = card(n, 3.0, .18, .34, glow=.4); move(p, lambda t, x=x, y=y, z=z: (V(x, y, z - .5 * smooth(seg(t, up, up + .5))), None, 1), 0, S.last); move(q, lambda t, x=x, y=y, z=z, yaw=yaw: (V(x, y - .2, z + 1.92 - .5 * smooth(seg(t, up, up + .5))), UP(yaw + .03 * math.sin(t * 2 + x), 0, 0), 1), 0, S.last)
    p = pillar(0, 0, 2.15); move(p, lambda t: (V(0, 0, zs(t)), None, 1), 0, S.last); h = card('helper', 3.9, .24, .44, glow=.5, edge='#5fcdbc'); hh = h['h'] / 2
    def hero(t): k = seg(t, land_ - .3, land_); return V(0, -.3, zs(t) + hh + .04 + 9 * (1 - in2(k)) + .5 * math.sin(PI * seg(t, coins, coins + .3))), UP(1.2 * (1 - k) + 2 * PI * io3(seg(t, up - .02, up + .6)) + .06 * math.sin(t * 2.4), -.1 * kick(t, land_, 3, 7), 0), 1
    move(h, hero, 0, S.last); gm = Mat('st', '#ffc23d', .22, .75, coat=.6, emit=.3, glow='#ffb52e')
    for i in range(5):
        s = star5(.52, .28, gm); q = up + .34 + i * .06; a = (i - 2) * .42; move(s, lambda t, q=q, a=a, i=i: (V(math.sin(a) * 3.0, -.7, zs(t) + hh + 1.05 + math.cos(a) * 2.35 + .06 * math.sin(t * 5 + i)), UP(4 * (1 - out3(seg(t, q, q + .5))), 0, -a * .5), pop(t, q, .3, 2.8)), 0, S.last)
    rng = np.random.default_rng(6); n = 150; a = rng.uniform(-.3, PI + .3, n); sp = 1.6 + rng.random(n) * 3.4; t0 = coins + rng.random(n) ** 1.6 * .5; spk = drawn('spark', .12, .04, 3, G.gold('spk', .16, '#f6c964'), None, .55); vel = np.c_[np.cos(a) * sp * 1.7, 1 - rng.random(n) * 4.2, 7 + rng.random(n) * 6.5]
    swarm('coins', [G.coin(), spk], np.c_[np.cos(a) * 1.2, np.full(n, .7), np.full(n, 2.6)], rng.random((n, 3)) * 6.28, .7 + rng.random(n) * .6, rng.integers(0, 2, n), fly=dict(vel=vel, spin=rng.normal(size=(n, 3)) * 5, t0=t0, g=11))
    l = point((0, -2, 3), 0, '#ffd98a', .8); anim_light(l, S, lambda t: 1500 * math.exp(-max(0, t - coins) * 4) * (t >= coins))
    area((-6, -9, 12), (0, 0, 5), 4, 1500, '#fff3df', visible=False); area((8, -2, 8), (0, 0, 5), 1.8, 1100, '#ffffff', size_y=16); area((-8, 1, 6), (0, 0, 5), 1.8, 800, '#c9fff2', size_y=18)
    def cam(t):
        k = io3(seg(t, up - .04, up + .56)); y = lerp(-.36, .3, smooth(seg(t, 0, S.dur))); d = lerp(15.5, 18.5, k); z = lerp(2.5, 9.6, k); sh = sum((jitter(t, i, 14) * .2 * math.exp(-(t - q) * 8) for i, q in enumerate((land_, coins)) if t > q), V(0, 0, 0)); return dict(at=V(math.sin(y) * d, -math.cos(y) * d, z + lerp(-.6, 1.2, k)) + sh, to=V(0, 0, z + .95) + sh * .5, lens=43, focus=V(0, -.4, z), f=3.6, roll=lerp(-.05, .03, k))
    camera(cam, 0, S.last); glare(.35, 1.15)
