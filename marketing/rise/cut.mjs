// Joins the frames Blender drew, the titles and the sound. node cut.mjs [--frames dir] [--fast] → out/dotop-rise.mp4 and out/dotop-rise-post.mp4
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const here = path => fileURLToPath(new URL(path, import.meta.url)), arg = k => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; }, fast = process.argv.includes('--fast');
const { fps, frames, shots } = JSON.parse(await readFile(here('voice/clock.json'), 'utf8')), dir = arg('frames') || here('out/frames'), run = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: ['ignore', 'inherit', 'inherit'] });
await mkdir(here('out/'), { recursive: true });
const { frame: through, first } = JSON.parse(await readFile(here('out/through.json'), 'utf8')), [W, H] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', `${dir}/play/0000.png`], { encoding: 'utf8' }).trim().split(',').map(Number), game = i => { const n = i - first + 1, d = here('out/frames/game/'), p = here(`out/play/${W}-${String(n).padStart(4, '0')}.png`); if (!existsSync(p)) run(['-i', `${d}${String(n).padStart(4, '0')}.png`, '-vf', `scale=${W}:-2:flags=lanczos,crop=${W}:${H}`, p]); return p; }; // past the glass the film is the game itself
await mkdir(here('out/play/'), { recursive: true }); const list = [], miss = []; for (const [id, { from, to }] of Object.entries(shots)) for (let i = 0; i < to - from; i += 1) { const f = id === 'play' && i >= through ? game(i) : `${dir}/${id}/${String(i).padStart(4, '0')}.png`; if (!existsSync(f) || statSync(f).size < 500) miss.push(`${id} ${i}`); else list.push(`file '${f}'\nduration ${1 / fps}`); }
if (miss.length) { console.error(`missing ${miss.length}: ${miss.slice(0, 12).join(', ')}`); if (!fast) process.exit(1); }
await writeFile(here('out/list.txt'), list.join('\n'));
// Sharpened a touch after the upscale, a breath of grain and a barely darker rim (more turns light skies grey): it takes the plastic edge off the renders.
const look = 'scale=1080:1920:flags=lanczos,setsar=1,format=gbrp,vignette=a=0.13,unsharp=5:5:0.45:3:3:0', colour = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'], file = here(fast ? 'out/draft.mp4' : 'out/dotop-rise.mp4');
const graph = `[0:v]fps=${fps},${look}[a];[1:v]format=gbrap[t];[a][t]overlay=format=gbrp:shortest=1${fast ? '' : ',noise=alls=5:allf=t'},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]`;
run(['-f', 'concat', '-safe', '0', '-i', here('out/list.txt'), '-framerate', String(fps), '-i', `${here('out/titles/')}%04d.png`, '-i', here('out/mix.wav'), '-filter_complex', graph, '-map', '[v]', '-map', '2:a', '-frames:v', String(frames), '-c:v', 'libx264', '-preset', fast ? 'veryfast' : 'slow', '-crf', fast ? '22' : '14', ...colour, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', file]);
if (!fast) { const light = ['-c:v', 'libx264', '-preset', 'slow', '-b:v', '5800k', '-maxrate', '16M', '-bufsize', '24M', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-g', '60', ...colour, '-passlogfile', here('out/two-pass')]; run(['-i', file, ...light, '-pass', '1', '-an', '-f', 'null', '-']); run(['-i', file, ...light, '-pass', '2', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', here('out/dotop-rise-post.mp4')]); }
console.log(file, `${(statSync(file).size / 1048576).toFixed(1)} MB`);
