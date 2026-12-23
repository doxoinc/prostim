"""«Его пробуют сразу, прямо в браузере.» A press on «Играть», the game takes the glass, and the camera goes through it.
From the frame `through` on the film shows the game itself (cut.mjs reads out/through.json)."""
from kit import *
GAME = os.path.join(RISE, 'out/frames/game/0000.png')
def build(S):
    studio('#0a201c', '#3d9a8a', 1.0, .5, y=14, r=16, center=(0, 0)); tap = S.w('try', 2) - .12; inn = tap + .3; through = min(S.dur - .8, inn + .62); json.dump(dict(frame=int(math.ceil(through * FPS)), first=round((tap + .08) * FPS)), open(os.path.join(RISE, 'out/through.json'), 'w'))
    n = len([x for x in os.listdir(os.path.dirname(GAME)) if x.endswith('.png')]); first = round((tap + .08) * FPS)
    root, P = one_phone(strip('scr', [SCREEN('feed-game'), GAME], S, lambda t: out3(seg(t, tap + .06, tap + .28)), 1.0, video=(GAME, n, first, 1)))
    def ph(t): k = seg(t, inn - .1, through - .04); q = smooth(k); return V(0, .5 * math.exp(-((t - tap) / .06) ** 2), -.9 * (1 - q)), UP((-.42 + .34 * smooth(seg(t, 0, tap))) * (1 - q), -.06 * (1 - q), .03 * (1 - q)), 1
    move(root, ph, 0, S.last)
    rng = np.random.default_rng(5)                       # the players' cards, just out of the light
    for j in range(7): c = card(('v-night', 'v-winter', 'v-pair', 'v-race', 'v-autumn', 'v-main', 'v-night')[j], 3.4, .12, .24, glow=.12); s = -1 if j % 2 else 1; p = V(s * (5.0 + 1.2 * rng.random()), 3 + 3 * rng.random(), -8 + j * 3.1); move(c, lambda t, p=p, s=s, j=j: (p + V(0, 0, 1.6 * t), UP(-s * .5 + .05 * math.sin(t * 2 + j), 0, s * .08), 1), 0, S.last)
    area((-7, -9, 9), (0, 0, 0), 5, 700, '#ffffff', visible=False); area((8, 1, 0), (0, 0, 0), 1.5, 700, '#ffffff', size_y=13); area((-8, 2, 0), (0, 0, 0), 1.5, 520, '#c9fff2', size_y=13)
    end = 2.36 / (18 * .5625 / 50) + phone.T / 2
    def cam(t):
        k = io3(seg(t, inn - .05, through)); a = 1 - smooth(seg(t, -.1, tap)); return dict(at=V(2.2 * a * (1 - k), lerp(-23.5 + 2.2 * seg(t, 0, tap), -end, k), lerp(.4 - 5 * a * a * .5, 0, k)), to=V(0, 0, lerp(.9 - .6 * a, 0, k)), lens=50, focus=V(0, -.3, 0), f=5, roll=-.06 * a)
    camera(cam, 0, S.last); glare(.25, 1.25)
