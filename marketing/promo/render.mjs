// Renders the dotop promo (promo.html) frame by frame in headless Chrome and pipes the frames straight into ffmpeg,
// with the narrator (voice/vo-paced.wav from voice.mjs: the take with pauses between sentences) and the sound design (out/sfx.wav from sfx.mjs) under it.
//   node render.mjs                       16:9, 1920×1080 → out/dotop-promo.mp4
//   FORMAT=tall node render.mjs           9:16, 1080×1920 → out/dotop-promo-vertical.mp4
//   node render.mjs --at 3.2,14           single stills → out/still-wide-3.2.jpg …
//   node render.mjs --from 10 --to 16     only that stretch, without sound → out/dotop-promo-part.mp4
// WebGL runs on the Mac's GPU through ANGLE Metal, so the 3D scenes render as fast as the interface ones.
import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { FPS, DURATION } from './timeline.js';

const here = path => fileURLToPath(new URL(path, import.meta.url));
const FORMAT = process.env.FORMAT === 'tall' ? 'tall' : 'wide';
const [W, H] = FORMAT === 'tall' ? [1080, 1920] : [1920, 1080];
const args = process.argv.slice(2);
const option = name => { const at = args.indexOf(`--${name}`); return at >= 0 ? args[at + 1] : null; };
const stills = option('at')?.split(',').map(Number);
const from = Number(option('from') || 0), to = Math.min(DURATION, Number(option('to') || DURATION));
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find(existsSync);

await mkdir(here('out/'), { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--hide-scrollbars', '--force-color-profile=srgb', '--allow-file-access-from-files', '--font-render-hinting=none', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
page.on('pageerror', error => { console.error('page error:', error.message); process.exit(1); });
page.on('console', message => { if (['error', 'warn'].includes(message.type())) console.error('console:', message.text()); });
await page.goto(`file://${here('promo.html')}?format=${FORMAT}`);
await page.waitForSelector('body[data-ready="1"]', { timeout: 120000 });
const shoot = async time => {
  await page.evaluate(t => window.renderAt(t), time);
  return page.screenshot({ type: 'jpeg', quality: 95, optimizeForSpeed: false });
};

if (stills) {
  for (const t of stills) {
    const path = here(`out/still-${FORMAT}-${t.toFixed(2)}.jpg`);
    await page.evaluate(time => window.renderAt(time), t);
    await page.screenshot({ path, type: 'jpeg', quality: 92 });
    console.log('still', path);
  }
  await browser.close();
  process.exit(0);
}

const whole = !from && to === DURATION;
const name = FORMAT === 'tall' ? 'dotop-promo-vertical' : 'dotop-promo';
const output = here(whole ? `out/${name}.mp4` : `out/${name}-part.mp4`);
const voice = here('voice/vo-paced.wav'), sfx = here('out/sfx.wav');
const inputs = ['-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-'];
let audio = [];
if (whole && existsSync(voice)) {
  inputs.push('-i', voice);
  if (existsSync(sfx)) {
    inputs.push('-i', sfx);
    // The narrator on top; the sound design well under him (about 15 LU), already ducked by sfx.mjs.
    // Loudness for social: about −14 LUFS, true peak under −1 dBTP (limiter ceiling −2 dBFS).
    audio = ['-filter_complex', '[1:a]aresample=48000,pan=stereo|c0=c0|c1=c0,volume=1.0[v];[2:a]aresample=48000,volume=1.5[s];[v][s]amix=inputs=2:normalize=0,volume=4.7dB,alimiter=limit=0.79:attack=2:release=60:level=0[a]', '-map', '0:v', '-map', '[a]'];
  } else audio = ['-map', '0:v', '-map', '1:a', '-af', 'aresample=48000,pan=stereo|c0=c0|c1=c0'];
  audio.push('-c:a', 'aac', '-b:a', '256k', '-t', String(DURATION));
}
const ffmpeg = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...inputs, ...audio,
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-tune', 'film',
  '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart', output], { stdio: ['pipe', 'inherit', 'inherit'] });
const done = new Promise((resolve, reject) => ffmpeg.on('close', code => (code ? reject(new Error(`ffmpeg ${code}`)) : resolve())));

const first = Math.round(from * FPS), last = Math.round(to * FPS);
const started = Date.now();
for (let frame = first; frame < last; frame += 1) {
  const jpeg = await shoot(frame / FPS);
  if (!ffmpeg.stdin.write(jpeg)) await new Promise(resolve => ffmpeg.stdin.once('drain', resolve));
  if (frame % 150 === 0) console.log(`${FORMAT} frame ${frame}/${last} · ${((Date.now() - started) / 1000).toFixed(0)} s`);
}
ffmpeg.stdin.end();
await done;
await browser.close();
console.log('video:', output, `· ${((Date.now() - started) / 1000).toFixed(0)} s`);
