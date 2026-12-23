"""«Сделал игру, а играть некому?» A dark hall; far in it one machine is lit, and nobody is in front of it."""
from lib import *
from shots import arcade as A
END = 9.6
def room(lit, screen, own=0.0, full=False, dark=True):
    """The hall with the hero's machine at its end, facing the camera."""
    A.hall(lit, rows=10, gap=.88, full=full); m = A.machine(9, 0, 0, screen, '#5fcdbc', 2.6); swarm('hero', [m], [(0, END, 0)], attrs=dict(t0=np.array([own])))
    wall = Mat('wall', '#0f1c1b', .55, .1); x, y, z = wall.xyz(wall.coord()); g = ((x * 1.1).frac() - .5).abs().gt(.485).max(((z * 1.1).frac() - .5).abs().gt(.485)); wall.bump(g * -1 + wall.noise(30, 3) * .06, .5, .01); smudge(wall, .15, 2, .5); box(14, .2, 4.4, 0, 1, wall, None, (0, END + .7, 2.1)); box(14, .2, 4.4, 0, 1, wall, None, (0, -6, 2.1))
    rib = Mat('neon', '#0a1514', .3); rib.set(**{'Emission Color': '#6fe6d0', 'Emission Strength': 1.1 if dark else 5.})
    from shots.bugs import _sp
    for k in range(2): tube(_sp([(-6, END + .52, .7 + k * .16), (-2.4, END + .52, 2.5 + k * .14), (0, END + .52, 2.18 + k * .16), (2.2, END + .52, 2.75 + k * .12), (6, END + .52, 1.4 + k * .2)], 480), .018, rib, res=8, smooth_=False)
    st = A.stool(); st.location = (0, END - .95, 0); return st
def build(S):
    reset(56, look='Khronos PBR Neutral', exposure=.35, bounces=7); world('night.exr', .05, back='#061312'); room(lambda x, y: 99, 'assets/screen-lonely.png', -1.0)
    area((0, END - .75, 1.25), (0, END - 4, .2), .5, 26, '#a9f2e2', size_y=.4); area((0, END - .6, 2.5), (0, END - .4, 1), 1.2, 16, '#d9fff6')
    for y in (.5, 4.2, 7.4): area((-1.0, y, 2.62), (-1.2, y, 0), .1, 12, '#9fd8ff', size_y=1.4); area((1.0, y + 1.6, 2.62), (1.2, y + 1.6, 0), .1, 12, '#aef0e2', size_y=1.4)
    rng = np.random.default_rng(2); n = 420; swarm('dust', [ball(.0028, Mat('mote', '#ffffff', .6, emit=.25, glow='#d8fff6'), sub=1)], np.c_[rng.uniform(-1.4, 1.4, n), rng.uniform(-1, END - .8, n), rng.uniform(.2, 2.4, n)], scale=.5 + rng.random(n) * 1.2)
    def cam(t):
        k = io3(seg(t, -.5, 1.7)) * .9 + .1 * smooth(seg(t, 1.2, S.dur)); y = lerp(-2.3, END - 1.42, k); d = 1 - k
        at = V(.52 * math.sin(t * 2.1 + .6) * d, y, lerp(.42, 1.36, smooth(k))) + jitter(t, 1, 2.2) * .03 * d; to = V(0, END - .1, lerp(1.0, 1.36, k))
        return dict(at=at, to=to, lens=lerp(24, 37, k), focus=V(0, END - .15, 1.25), f=lerp(2.2, 4.5, k), roll=-.16 * d * d)
    camera(cam, 0, S.last); glare(.55, 1.1, .7, haze=('#122325', 3, 13, .32))
