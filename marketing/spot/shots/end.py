"""«Дотоп. От точки — до топа!» The ball falls out of the clouds as the dot, and the logo stands up round it."""
from lib import *
from shots.pins import field, pearl, DOT
from shots import land
TOP = 27
def build(S):
    s = reset(48, look='Khronos PBR Neutral', exposure=.1); world('studio.exr', .55, turn=.6, back='#9fdccf'); hit = S.w('dot', 1) + .08; rise = S.w('top', 1) - .05; word = rise + .42; url = word + .5
    field(hit, w=30, h=44, rise=rise, wave=.5, more=[(word, 0, -5.0, .34)]); b = pearl(.5); box(34, 48, .02, 0, 1, Mat('under', '#0b2f29', .9), None, (0, 3, -.62))
    def fall(t):
        if t < hit: k = t / hit; z = .52 + TOP * (1 - .55 * k - .45 * k * k); st = 1 + .1 * k + .12 * k ** 4
        else:
            x = t - hit; z = .52 - .3 * math.exp(-x * 8) * math.cos(x * 20) + 1.1 * abs(math.sin(min(x, .66) * PI / .33)) * math.exp(-x * 3.4) * (x < .66); st = 1 - .26 * math.exp(-x * 13) * math.cos(x * 30); y = t - rise; z += .62 * smooth(seg(y, 0, .24)) + (.9 * math.sin(clamp(y / .5) * PI) if y > 0 else 0)
            if y > .5: st -= .16 * math.exp(-(y - .5) * 12) * math.cos((y - .5) * 28)
        return V(DOT.x, DOT.y, z), None, V(1 / math.sqrt(st), 1 / math.sqrt(st), st)
    cm = Mat('cumulus', '#fbfffe', 1, emit=.03)  # near ones rush by on both sides, far ones slide behind
    for i, (x, y, z, k) in enumerate(((-3.0, 4.2, 24.5, 3.4), (3.3, 5.0, 21.6, 3.8), (-2.1, 1.7, 20.6, 1.7), (2.3, 2.2, 17.4, 2.0), (-3.6, 5.2, 16.2, 4.2), (1.7, -.7, 14.4, 1.0), (-1.9, 1.2, 12.2, 1.6), (3.0, 4.4, 10.6, 3.6), (-2.7, 3.6, 7.6, 2.4), (2.4, 1.4, 6.6, 1.3))): c = land.cumulus(i % 5, k, cm); c.location = (DOT.x + x, y, z); c.rotation_euler[2] = (i * 2.4) % 6.28 if i % 2 else 0; curves(c, 'hide_render', [float(f / FPS > hit) for f in range(S.n)], 0)  # gone by the time the camera looks down
    day = bpy.data.lights.new('day', 'SUN'); day.angle = .06; day.color = (1, .93, .84); link(bpy.data.objects.new('day', day)).rotation_euler = (.42, -.6, 0); curves(day, 'energy', [2.3 * (1 - smooth(seg(f / FPS, hit - .3, hit))) for f in range(S.n)], 0)
    move(b, fall, 0, S.last); wh = Mat('letters', '#fdfefd', .16, coat=1., coatr=.03, sss=.08, ssss=.1); import lib; P = lib.SHAPES['places']; k = 2.35
    for i, (c, (x, y)) in enumerate(zip('dotop', P)):
        o = drawn('_' + c, .16, .035, 6, wh, None, k); a = word + i * .055; move(o, lambda t, x=x, a=a: (V(x * k, -5.55, lerp(-1.2, .42, back(seg(t, a, a + .34), 2.2))), (-.9 * (1 - out3(seg(t, a, a + .34))), 0, 0), max(.001, seg(t, a - .02, a + .05))), 0, S.last)
    u = drawn('url', .07, .015, 4, Mat('url', '#ffffff', .2, coat=1., emit=.12), None, .62); move(u, lambda t: (V(0, -6.75, lerp(-.8, .3, back(seg(t, url, url + .32), 1.8))), None, max(.001, seg(t, url - .02, url + .05))), 0, S.last)
    area((-6, 5, 11), (0, -1, 0), 5, 1150, '#fff6ec'); area((8, -4, 6), (0, -1, 0), 3, 520, '#d8fff6'); area((0, 9, 3.5), (0, 0, 0), 6, 380, '#ffffff', size_y=1.2)
    sweep = area((-9, -2, 5), (0, -2, 0), .7, 0, '#ffffff', size_y=12); curves(sweep, 'location', [(-9 + 18 * smooth(seg(f / FPS, url + .35, url + 1.35)), -2, 5) for f in range(S.n)], 0); curves(sweep.data, 'energy', [900 * math.sin(PI * seg(f / FPS, url + .35, url + 1.35)) for f in range(S.n)], 0); sweep.rotation_euler = (0, 0, 0)
    def cam(t):
        z = fall(t)[0].z if t < hit else .9; f = io3(seg(t, hit - .3, hit + .02)); c = io3(seg(t, rise - .12, rise + .72)); d = seg(t, rise + .7, S.dur); sh = jitter(t, 3, 12) * .1 * math.exp(-max(0, t - hit) * 7) * (t > hit); a = -.5 + .55 * seg(t, 0, hit); r = lerp(3.4, 5.4, f)
        near = V(DOT.x + math.sin(a) * r, -math.cos(a) * r, lerp(z + 1.0, 2.3, f)); tn = V(DOT.x, 0, lerp(z + .28, 1.3, f)); return dict(at=near.lerp(V(0, -10.6 + .35 * d, 18.4 - .7 * d), c) + sh, to=tn.lerp(V(0, -1.75, .2), c) + sh * .5, lens=lerp(33, 45, c), focus=(fall(t)[0] if c < .5 else V(0, -1.2, .8)), f=lerp(lerp(3.2, 2.0, f), 6, c), roll=lerp(lerp(.14, -.04, seg(t, 0, hit)), 0, c))
    camera(cam, 0, S.last); glare(.3, 1.2, haze=('#9fdccf', 8, 12, .97)); ms = bpy.context.scene.world; curves(ms, 'mist_settings.start', [lerp(9, 60, smooth(seg(f / FPS, rise - .12, rise + .45))) for f in range(S.n)], 0)
