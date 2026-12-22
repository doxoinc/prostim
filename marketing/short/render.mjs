// The whole short: the frames are shared between a few Chromes, each writes its own stretch, ffmpeg joins them with the
// sound. node render.mjs [--passes 20] [--workers 2] → out/dotop-short.mp4 (1080 × 1920, 60 fps) and a lighter
// out/dotop-short-post.mp4. With --from 15 --to 18
// only those seconds are drawn again (whole stretches of 1.5 s) and put into the film that is already there.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serve, open } from './still.mjs';
const here = path => fileURLToPath(new URL(path, import.meta.url)), option = (name, value) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : value; };
const passes = option('passes', 20), workers = option('workers', 2); await mkdir(here('out/parts/'), { recursive: true });
const { server, base } = await serve(), stages = await Promise.all(Array.from({ length: workers }, () => open(base, `passes=${passes}`)));
const [DURATION, FPS] = await stages[0].page.evaluate(() => [window.DURATION, window.FPS]);
const CHUNK = 90, total = Math.round(DURATION * FPS), first = Math.floor(option('from', 0) * FPS / CHUNK) * CHUNK, last = Math.min(total, Math.ceil(option('to', DURATION) * FPS / CHUNK) * CHUNK);
const chunks = []; for (let a = first; a < last; a += CHUNK) chunks.push([a, Math.min(last, a + CHUNK), a / CHUNK]);
const name = i => here(`out/parts/${String(i).padStart(3, '0')}.mp4`), began = Date.now(); let next = 0, made = 0;
await Promise.all(stages.map(async ({ page }) => {
  while (next < chunks.length) {
    const [a, b, n] = chunks[next]; next += 1;
    const ffmpeg = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', name(n)], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((ok, no) => ffmpeg.on('close', code => (code ? no(new Error(`ffmpeg ${code}`)) : ok())));
    for (let f = a; f < b; f += 1) { await page.evaluate(t => window.renderAt(t), f / FPS); if (!ffmpeg.stdin.write(await page.screenshot({ type: 'jpeg', quality: 96, optimizeForSpeed: true }))) await new Promise(ok => ffmpeg.stdin.once('drain', ok)); made += 1; }
    ffmpeg.stdin.end(); await done; if (n % 6 === 0) console.log(`${made}/${last - first} frames · ${((Date.now() - began) / 1000).toFixed(0)} s`);
  }
}));
stages.forEach(s => s.browser.process()?.kill()); server.close();
await writeFile(here('out/parts/list.txt'), Array.from({ length: Math.ceil(total / CHUNK) }, (_, i) => `file '${String(i).padStart(3, '0')}.mp4'`).join('\n'));
const file = here('out/dotop-short.mp4'), sound = existsSync(here('out/mix.wav')) ? ['-i', here('out/mix.wav')] : [];
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', here('out/parts/list.txt'), ...sound, '-c:v', 'copy', '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1', ...(sound.length ? ['-c:a', 'aac', '-b:a', '256k', '-shortest'] : []), '-movflags', '+faststart', file]);
// The master is far bigger than TikTok takes from a phone: a copy to post, under 30 MB, made in two passes.
const light = ['-c:v', 'libx264', '-preset', 'slow', '-b:v', '4400k', '-maxrate', '10M', '-bufsize', '20M', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-g', '120', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-passlogfile', here('out/two-pass')];
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, ...light, '-pass', '1', '-an', '-f', 'null', '-']);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, ...light, '-pass', '2', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', here('out/dotop-short-post.mp4')]);
console.log(`${file} · ${((Date.now() - began) / 1000).toFixed(0)} s`); process.exit(0);
