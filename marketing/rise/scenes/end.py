"""«С низов — до топа! Дотоп — для тех, кто создаёт!» One climb: from the water, past the balloon and the lighthouse, into the sky, where the name is."""
from kit import *
from scenes.land_day import *
Z, DEEP = 11.0, .085
def build(S):
    c = country(S, exposure=.2); s = bpy.context.scene; top = S.w('top', 1); name = S.w('name') - .06; X, Y = TOP; zt = ground(X, Y) + 1.05; b = c['balloon']
    up = [(0, (-1.75, -1.62, .30), (.1, -1.0, .36)), (S.w('bottom') + .16, (-1.55, -1.72, .40), (.1, -.7, .62)), (S.w('top') - .02, (-1.0, -2.5, 1.35), (.35, .9, 1.75)), (top + .22, (X - .5, Y - 2.7, zt + .75), (X, Y, zt + .5)), (name + .02, (.0, -6.4, Z - .35), (0, 0, Z + .28)), (S.dur, (0, -6.1, Z - .25), (0, 0, Z + .28))]
    def lane(t, j):
        T = [k[0] for k in up]; P = [np.array(k[j]) for k in up]; i = max(0, min(len(T) - 2, sum(t >= x for x in T) - 1)); h = T[i + 1] - T[i]; k = clamp((t - T[i]) / h); d = lambda n: np.zeros(3) if n in (0, len(T) - 1) else (P[n + 1] - P[n - 1]) / (T[n + 1] - T[n - 1]) * (.25 if n == len(T) - 2 else 1); return V(*((2 * k ** 3 - 3 * k * k + 1) * P[i] + (k ** 3 - 2 * k * k + k) * h * d(i) + (-2 * k ** 3 + 3 * k * k) * P[i + 1] + (k ** 3 - k * k) * h * d(i + 1)))
    move(b, lambda t: (V(*path([(0, (.55, -2.5, 1.0)), (S.w('top'), (.75, -.6, 2.3)), (top + .3, (1.35, 1.6, zt + .9)), (name, (1.7, 1.4, Z - 1.2), io3), (S.dur, (1.42, 1.2, Z + 2.05))], t, lambda k: k)), (.05 * math.sin(t * 2), .06 * math.cos(t * 2.3), t * .5), lerp(.85, 1.3, smooth(seg(t, top, name)))), 0, S.last)
    wall = backdrop(34, '#effcf8', '#86d2c3', (0, Z + 1), 24, 1.0, 1); sky = lathe([(34, -30), (34, 90)], 96, None); sky.data.materials.append(wall.data.materials[0]); sky.visible_shadow = sky.visible_diffuse = sky.visible_glossy = False; hide(wall)
    cm = Mat('cumulus', '#fbfffe', 1, emit=.05)
    for i, (x, y, z, k) in enumerate(((-2.4, .4, 5.6, 1.5), (2.3, -.6, 6.6, 1.3), (-1.7, -2.4, 7.7, .8), (2.8, 2.4, 8.4, 2.2), (-3.4, 3.4, 9.2, 2.6), (3.6, 4.6, 11.4, 2.4), (-3.1, 4.2, 13.0, 2.0), (.8, 2.6, 8.6, 2.4), (-1.0, 1.9, 8.7, 2.0), (2.0, 1.5, 9.0, 1.4), (-2.3, 1.2, 9.1, 1.5))): q = land.cumulus(i % 5, k, cm); p = V(x, y, z); q.rotation_euler[2] = (i * 2.4) % 6.28; move(q, lambda t, p=p, i=i: (p + V(.12 * (t - 2) * (1 if i % 2 else -1), 0, 0), None, None), 0, S.last)
    # the sign itself: the tile with its raised letter, and the name under it
    tm = Mat('tile', '#5fcdbc', .24, coat=.8, coatr=.05); tx, ty, _ = tm.xyz(tm.coord()); tm.set(**{'Base Color': tm.mix((ty * .55 + .5), '#36a593', '#6fd6c6')}); wh = Mat('letter', '#ffffff', .32, coat=.5, coatr=.1, emit=.16); tile = empty('tile'); k = 1.7 / 6.4
    # the letter is let into the tile, as in the logo: a white floor at the bottom of a cut, the tile's edges shade it
    body = slab(outline(1.7, 1.7, .5, 16), -.24, 0, .06, 6, tm, tile, 'tile'); cut = drawn('D', .5, 0, 0, tm, None, k); hole = lathe([(0, -.25), (.13, -.25), (.13, .25), (0, .25)], 72, tm); hole.location = (-.98 * k, 0, 0); cut.location = (0, 0, .25 - DEEP - .02); hole.location[2] = .25 - DEEP - .02
    for n, o in (('D', cut), ('dot', hole)): m = body.modifiers.new(n, 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; m.object = o
    me = bpy.data.meshes.new_from_object(body.evaluated_get(bpy.context.evaluated_depsgraph_get())); body.modifiers.clear(); body.data = me; me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(35)); [setattr(q, 'use_smooth', False) for q in me.polygons if q.normal.z > .995]; [bpy.data.objects.remove(o) for o in (cut, hole)]
    slab(outline(1.45, 1.45, .4, 8), -DEEP - .04, -DEEP, .004, 1, wh, tile, 'floor')
    def sign(t): q = t - name; return V(0, 0, Z + .95 - 2.6 * (1 - back(seg(t, name - .22, name + .22), 1.5))), UP(-1.3 * (1 - out3(seg(t, name - .22, name + .5))) + .1 * math.sin(q * 1.6) * math.exp(-max(0, q) * .5), -.05 * kick(t, name + .1, 2, 4), 0), max(.001, back(seg(t, name - .22, name + .14), 1.6))
    move(tile, sign, 0, S.last); import lib; P = lib.SHAPES['places']; dk = Mat('word', '#0a332c', .38, coat=.25, coatr=.12); K = .84
    for i, (ch, (x, y)) in enumerate(zip('dotop', P)): o = drawn('_' + ch, .16, .035, 6, dk, None, K); a = name + .06 + i * .05; move(o, lambda t, x=x, y=y, a=a: (V(x * K, -.1, Z - .62 - 1.2 * (1 - back(seg(t, a, a + .34), 2.0))), UP(0, .9 * (1 - out3(seg(t, a, a + .34))), 0), max(.001, seg(t, a - .02, a + .06))), 0, S.last)
    area((-4, -6, Z + 5), (0, 0, Z), 3, 300, '#fff4e4'); area((5, -4, Z), (0, 0, Z), 2, 200, '#ffffff'); sw = area((-6, -3, Z + 1), (0, 0, Z), .5, 0, '#ffffff', size_y=5); curves(sw, 'location', [(-5 + 10 * smooth(seg(f / FPS, name + .6, name + 1.6)), -3, Z + 1) for f in range(S.n)], 0); anim_ = [260 * math.sin(PI * seg(f / FPS, name + .6, name + 1.6)) for f in range(S.n)]; curves(sw.data, 'energy', anim_, 0)
    def cam(t): a, q = lane(t, 1), lane(t, 2); return dict(at=a + jitter(t, 4, .7) * .02, to=q, lens=lerp(28, 38, smooth(seg(t, top, name))), focus=(b.location if False else q), f=lerp(3.2, 7, smooth(seg(t, S.w('top'), name))), roll=.05 * math.sin(t * 1.3) * (1 - smooth(seg(t, top, name))))
    camera(cam, 0, S.last); glare(.3, 1.2)
