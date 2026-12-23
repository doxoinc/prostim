"""«Оценивают. Спорят. Находят баги.» Three storeys, one word each, and the camera goes up them."""
from kit import *
from shots import bugs
def build(S):
    studio('#0b2c27', '#3fa292', 1.0, .6, y=11, r=17, center=(0, 5)); a, b, c = S.w('rate') + .06, S.w('argue') + .06, S.w('bugs', 1) + .02; gold_ = Mat('star-gold', '#ffc23d', .24, .75, coat=.6, coatr=.05, emit=.28, glow='#ffb52e'); G = 7.0
    r = card('rate', 5.0, .3, .36)
    def one(t): k = seg(t, a - .22, a); return V(0, -5 * (1 - k) ** 2, -.9 - .35 * kick(t, a, 4, 8)), UP(.5 * (1 - k) ** 2, -.5 * (1 - k) - .1 * kick(t, a, 4, 8), 0), max(.001, float(k > 0))
    move(r, one, 0, S.last)
    for i in range(5): s = star5(.5, .26, gold_); q = a + .08 + i * .055; move(s, lambda t, i=i, q=q: (V((i - 2) * 1.02, -.55, 1.05 + .22 * math.cos((i - 2) * .5) + 1.4 * (1 - out3(seg(t, q, q + .22)))), UP(5 * (1 - out3(seg(t, q, q + .5))) + .16 * math.sin(t * 3 + i)), pop(t, q, .3, 2.8)), 0, S.last)
    for i, (n, x, z, s) in enumerate((('talk-0', -.35, G + .35, -1), ('talk-1', .35, G - 1.75, 1))):       # two opinions run into each other
        o = card(n, 5.2, .26, .4, edge='#f3f8f6' if i else '#f0c266'); q = b + i * .2
        move(o, lambda t, x=x, z=z, s=s, q=q, i=i: (V(x + s * 9 * (1 - seg(t, q - .2, q)) ** 2 - s * .55 * kick(t, q, 3.4, 6) + (s * .5 * kick(t, b + .2, 3.4, 6) if i == 0 else 0), -.4 * i, z + .1 * math.sin(t * 7 + i * 3)), UP(s * .1, 0, s * (.05 + .1 * kick(t, q, 3, 6)) + .025 * math.sin(t * 9 + i * 2)), 1), 0, S.last)
    k_ = card('bug', 5.3, .3, .4, edge='#e2394c'); Z = 2 * G - .1
    def three(t): k = seg(t, c - .24, c); return V(0, -9 * (1 - k) ** 2, Z - .3 * kick(t, c, 4, 7)), UP(0, -.35 * kick(t, c, 4, 7), .22 * (1 - k) + .05 * kick(t, c, 5, 6)), max(.001, float(k > 0))
    move(k_, three, 0, S.last); bt = bugs.beetle(); keep = bt.scale[0]
    def crawl(t): q = seg(t, c + .1, S.dur + .1); x = lerp(2.3, .5, smooth(q)); return V(x, -.36, Z + 1.05 + .12 * math.sin(t * 6)), tuple((Matrix.Rotation(PI / 2, 3, 'X') @ Matrix.Rotation(-PI / 2 - .25 + .12 * math.sin(t * 11), 3, 'Z')).to_euler()), keep * 1.05 * pop(t, c + .06, .24, 2)
    move(bt, crawl, 0, S.last)
    src = [card(f'c-{k}', 2.4, .08, glow=.3) for k in range(9)]; [hide(o) for q in src for o in q.children]; rng = np.random.default_rng(2)       # everybody else, behind
    for j in range(44):
        g = empty('slip'); [link(bpy.data.objects.new('s', q.data), g) for q in src[j % 9].children]; p = V(rng.uniform(-7, 7), rng.uniform(4, 8.5), rng.uniform(-8, 23)); r = rng.uniform(-.3, .3, 3); move(g, lambda t, p=p, r=r, j=j: (p + V(.15 * math.sin(t + j), 0, .8 * t), UP(r[0], r[1], r[2] + .08 * math.sin(t * 1.4 + j)), 1), 0, S.last)
    area((-7, -10, 12), (0, 0, 6), 5, 1500, '#fff6ea', visible=False); area((8, -2, 8), (0, 0, 6), 1.6, 900, '#ffffff', size_y=16); area((-8, 1, 4), (0, 0, 6), 1.6, 700, '#c9fff2', size_y=18)
    def cam(t):
        z = 7 * (io3(seg(t, b - .3, b + .02)) + io3(seg(t, c - .34, c - .02))); hits = sum((jitter(t, i, 15) * .15 * math.exp(-(t - q) * 9) for i, q in enumerate((a, b, b + .2, c)) if t > q), V(0, 0, 0)); yaw = .3 * math.cos(t * 1.25)
        return dict(at=V(math.sin(yaw) * 14.2, -math.cos(yaw) * 14.2 + 1.2 * seg(t, c, S.dur), z - 1.2) + hits, to=V(0, 0, z + .75) + hits * .5, lens=43, focus=V(0, -.3, z), f=3.4, roll=.04 * math.sin(t * 2))
    camera(cam, 0, S.last); glare(.35, 1.15)
