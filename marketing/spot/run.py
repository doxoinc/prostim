"""Blender's side of the spot: blender -b --factory-startup -P run.py -- <shot> [--frames 0,12,40|all|10-20] [--scale 50] [--samples 64] [--out dir] [--save]"""
import sys, os, json, time, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import bpy, lib
A = sys.argv[sys.argv.index('--') + 1:]; opt = lambda k, d=None: A[A.index('--' + k) + 1] if '--' + k in A else d
name = A[0]; clock = json.load(open(os.path.join(lib.HERE, 'voice/clock.json')))

class Shot:
    """What a shot knows about time: its length and when the narrator says each word, in its own seconds."""
    def __init__(self, id):
        s = clock['shots'][id]; self.id, self.start, self.n = id, s['from'] / lib.FPS, s['to'] - s['from']; self.last = self.n - 1; self.dur = self.n / lib.FPS
    def w(self, phrase, i=0): return clock['phrases'][phrase][i]['start'] - self.start
    def e(self, phrase, i=-1): return clock['phrases'][phrase][i]['end'] - self.start
S = Shot(name if name in clock["shots"] else "world"); S.late = '--late' in A  # grown things stand still: far quicker to draw
t0 = time.time()
importlib.import_module('shots.' + dict(phone='phonelab').get(name, name)).build(S)
sc = bpy.context.scene; sc.frame_start, sc.frame_end = 0, S.last
if opt('samples'): sc.cycles.samples = int(opt('samples'))
sc.render.resolution_percentage = int(opt('scale', 100))
out = opt('out', os.path.join(lib.HERE, 'out/frames', name)); os.makedirs(out, exist_ok=True)
if '--save' in A: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, name + '.blend'))
fr = opt('frames', 'all'); frames = range(S.n) if fr == 'all' else range(int(fr.split('-')[0]), int(fr.split('-')[1]) + 1) if '-' in fr else [int(x) for x in fr.split(',')]
print(f'BUILT {name} {time.time() - t0:.1f}s, {S.n} frames', flush=True)
for f in frames:
    p = os.path.join(out, f'{f:04d}.png')
    if ('-' in fr or fr == 'all') and '--again' not in A and os.path.exists(p) and os.path.getsize(p) > 1000: continue
    t = time.time(); sc.frame_set(f); sc.render.filepath = p; bpy.ops.render.render(write_still=True); print(f'FRAME {name} {f} {time.time() - t:.1f}s', flush=True)
