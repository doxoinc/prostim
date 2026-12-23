"""«Просто выложи проект.» The phone comes up with the new post on it; one press, and the post takes off."""
from kit import *
def build(S):
    studio('#8fdccd', '#e2fbf4', 1.0, .62, y=12, r=13, center=(0, 0)); press = S.w('post', 1) + .12; go = press + .14; lift = S.w('post', 2) + .14; root, P = one_phone(strip('scr', [SCREEN('publish')], bright=1.05))
    def ph(t): k = seg(t, 0, .5); d = .16 * math.exp(-(t - press) * 12) * math.cos((t - press) * 30) if t > press else 0; return V(0, d * 1.2, lerp(-13, -1.6, back(k, 1.25)) - .3 * (1 - math.exp(-max(0, t - go) * 9)) * (t > go)), UP(-.34 + .3 * smooth(seg(t, .1, S.dur)), -.05 - d * .3, .05 * (1 - k)), 1
    move(root, ph, 0, S.last); b = card('btn', 4.3, .32, .34, '#3fae9d', parent=root, glow=.3); a = S.w('post', 0) + .16
    move(b, lambda t: (V(0, -4.15, .28 + .75 * pop(t, a, .34, 2.4) - .62 * (math.exp(-((t - press) / .055) ** 2))), None, pop(t, a, .3, 2)), 0, S.last)
    c = card('v-main', 4.0, .16, .3, parent=None)
    def post(t):
        k = seg(t, go, go + .2); x = max(0, t - lift); z = .2 + 1.0 * out3(k) + .12 * math.sin((t - go) * 5) - .5 * math.sin(PI * seg(t, lift - .14, lift + .06)) + 62 * x * x; return V(.1, -.9 - 1.7 * out3(k), z), UP(-.12 * (1 - k) + .14 * math.sin((t - go) * 3) * k, -.08 + .25 * min(x, .4), 0), max(.001, back(seg(t, go - .02, go + .22), 1.8))
    move(c, post, 0, S.last)
    rng = np.random.default_rng(3); n = 260; ang = rng.random(n) * 6.28; swarm('conf', [box(.12, .12, .02, .01, 1, Mat(f'cf{i}', c_, .3, coat=.6), None) for i, c_ in enumerate(('#ffffff', '#2f9282', '#efc46a'))], np.c_[np.cos(ang) * 1.2, np.full(n, -1.4), np.sin(ang) * 1.6], rng.random((n, 3)) * 6, .5 + rng.random(n), rng.integers(0, 3, n), fly=dict(vel=np.c_[np.cos(ang) * (2 + rng.random(n) * 6), -rng.random(n) * 5, 3 + np.sin(ang) * 5 + rng.random(n) * 8], spin=rng.normal(size=(n, 3)) * 8, t0=np.full(n, lift), g=9, drag=1.2))
    area((-6, -9, 9), (0, 0, 0), 5, 900, '#fff8ee', visible=False); area((7, 1, 3), (0, 0, 0), 1.4, 520, '#ffffff', size_y=12); area((-7, 2, 0), (0, 0, 0), 1.4, 420, '#d7fff5', size_y=12)
    def cam(t):
        up = 34 * in3(seg(t, lift + .02, S.dur + .1)); sh = jitter(t, 2, 14) * .12 * math.exp(-max(0, t - press) * 10) * (t > press); return dict(at=V(1.4 - 1.2 * smooth(seg(t, 0, S.dur)), -22 + 1.6 * smooth(seg(t, .3, press)), .2 + up) + sh, to=V(0, 0, .45 + up * 1.12) + sh * .5, lens=46, focus=V(0, -.6, 0), f=4, roll=-.05 * (1 - smooth(seg(t, 0, S.dur))))
    camera(cam, 0, S.last); glare(.2, 1.3)
