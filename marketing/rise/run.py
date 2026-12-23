"""Blender's side: blender -b --factory-startup -P run.py -- <shot> [--frames 0,12,40|all|10-20] [--scale 50] [--samples 16] [--out dir] [--again]
The workshop and the older models come from ../spot (lib.py and shots/)."""
import sys, os, json, time, importlib
RISE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [RISE, os.path.join(RISE, '../spot')]; sys.dont_write_bytecode = True
import bpy, lib
A = sys.argv[sys.argv.index('--') + 1:]; opt = lambda k, d=None: A[A.index('--' + k) + 1] if '--' + k in A else d
name = A[0]; clock = json.load(open(os.path.join(RISE, 'voice/clock.json')))
class Shot:
    """What a shot knows about time: its length and when the narrator says each word, in its own seconds."""
    def __init__(self, id):
        s = clock['shots'][id]; self.id, self.start, self.n = id, s['from'] / lib.FPS, s['to'] - s['from']; self.last = self.n - 1; self.dur = self.n / lib.FPS
    def w(self, phrase, i=0): return clock['phrases'][phrase][i]['start'] - self.start
    def e(self, phrase, i=-1): return clock['phrases'][phrase][i]['end'] - self.start
S = Shot(name if name in clock['shots'] else dict(game='play').get(name, 'end')); S.late = True; t0 = time.time(); off, own, module = 0, None, name
if name in ('rate', 'shelf'):  # two halves of one take
    a, b = Shot('rate'), Shot('shelf'); off, own, module = (0 if name == 'rate' else a.n), S.n, 'storeys'; S = a; S.late = True; S.n = a.n + b.n; S.last = S.n - 1; S.dur = S.n / lib.FPS
if name == 'game': S.n, S.last, S.dur = 104, 103, 104 / lib.FPS  # the game does not wait for the narrator
importlib.import_module('scenes.' + module).build(S)
sc = bpy.context.scene; sc.frame_start, sc.frame_end = 0, S.last
if opt('samples'): sc.cycles.samples = int(opt('samples'))
sc.render.resolution_percentage = int(opt('scale', 100))
out = opt('out', os.path.join(RISE, 'out/frames', name)); os.makedirs(out, exist_ok=True)
fr = opt('frames', 'all'); own = own or S.n; frames = range(own) if fr == 'all' else range(int(fr.split('-')[0]), int(fr.split('-')[1]) + 1) if '-' in fr else [int(x) for x in fr.split(',')]
print(f'BUILT {name} {time.time() - t0:.1f}s, {own} frames', flush=True)
for f in frames:
    p = os.path.join(out, f'{f:04d}.png')
    if ('-' in fr or fr == 'all') and '--again' not in A and os.path.exists(p) and os.path.getsize(p) > 1000: continue
    t = time.time(); sc.frame_set(f + off); sc.render.filepath = p; bpy.ops.render.render(write_still=True); print(f'FRAME {name} {f} {time.time() - t:.1f}s', flush=True)
