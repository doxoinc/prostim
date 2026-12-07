// Steps through trailer.html in headless Chrome and saves every frame as JPEG, then encodes the MP4 with
// encode.swift (AVFoundation, no ffmpeg needed) together with out/music.wav from music.mjs.
//   node render.mjs                 the whole trailer → out/dotop-trailer.mp4 (16 Mbit/s) and -light.mp4 (6 Mbit/s)
//   node render.mjs --at 4.3,9.8    single stills → out/still-4.3.jpg …
//   node render.mjs --from 10 --to 14   only that stretch of frames (for a quick look)
import { mkdir, rm, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, here, herePath } from './chrome.mjs';
// CUT=2 renders the second cut: trailer2.html on timeline2.js → out/dotop-trailer-v2.mp4 with out/music-v2.wav;
// CUT=3 the third: trailer3.html on timeline3.js → out/dotop-trailer-v3.mp4 with out/music-v3.wav;
// CUT=4 the fourth, in the language LANG4 (ru or en): trailer4.html?lang= on timeline4.js → out/dotop-trailer-v4-ru.mp4
// with out/music-v4-ru.wav (the narrator and the interface's sounds, from voice4.mjs and music.mjs).
const LANG4 = process.env.LANG4 === 'en' ? 'en' : 'ru';
const CUTS = {
  1: { timeline: './timeline.js', page: 'trailer.html', name: 'dotop-trailer', audio: 'out/music.wav', still: '' },
  2: { timeline: './timeline2.js', page: 'trailer2.html', name: 'dotop-trailer-v2', audio: 'out/music-v2.wav', still: 'v2-' },
  3: { timeline: './timeline3.js', page: 'trailer3.html', name: 'dotop-trailer-v3', audio: 'out/music-v3.wav', still: 'v3-' },
  4: { timeline: './timeline4.js', page: 'trailer4.html', query: `lang=${LANG4}&`, name: `dotop-trailer-v4-${LANG4}`, audio: `out/music-v4-${LANG4}.wav`, still: `v4-${LANG4}-`, phone: true }
};
const cut = CUTS[process.env.CUT || '1'] || CUTS[1];
const { FPS, DURATION } = await import(cut.timeline);
const name = cut.name;

const args = process.argv.slice(2);
const option = name => { const at = args.indexOf(`--${name}`); return at >= 0 ? args[at + 1] : null; };
const stills = option('at')?.split(',').map(Number);
const from = Number(option('from') || 0), to = Number(option('to') || DURATION);
const framesDir = process.env.FRAMES_DIR || join(tmpdir(), `${name}-frames`);

await mkdir(herePath('out/'), { recursive: true });
const browser = await launch({ args: ['--hide-scrollbars', '--force-color-profile=srgb', '--allow-file-access-from-files', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
page.on('pageerror', error => console.error('page error:', error.message));
page.on('console', message => { if (message.type() === 'error') console.error('console:', message.text()); });
await page.goto(`${here(cut.page).href}?${cut.query || ''}t=0`);
await page.waitForSelector('body[data-ready="1"]', { timeout: 60000 });
const stage = await page.$('#stage');

if (stills) {
  for (const t of stills) {
    await page.evaluate(time => window.renderAt(time), t);
    await stage.screenshot({ path: herePath(`out/${cut.still}still-${t}.jpg`), type: 'jpeg', quality: 90 });
    console.log('still', t);
  }
  await browser.close();
  process.exit(0);
}

await rm(framesDir, { recursive: true, force: true });
await mkdir(framesDir, { recursive: true });
const first = Math.round(from * FPS), last = Math.round(to * FPS);
const started = Date.now();
for (let frame = first; frame < last; frame += 1) {
  await page.evaluate(time => window.renderAt(time), frame / FPS);
  await stage.screenshot({ path: join(framesDir, `f${String(frame - first).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 94 });
  if (frame % 60 === 0) console.log(`frame ${frame}/${last} · ${((Date.now() - started) / 1000).toFixed(0)} s`);
}
await browser.close();
console.log('frames:', (await readdir(framesDir)).length, 'in', framesDir);

// Encode: compile the Swift encoder once, then run it.
const binary = join(tmpdir(), 'dotop-trailer-encode');
if (!existsSync(binary) || statSync(binary).mtimeMs < statSync(herePath('encode.swift')).mtimeMs) execFileSync('swiftc', ['-O', herePath('encode.swift'), '-o', binary], { stdio: 'inherit' });
const audio = herePath(cut.audio);
const output = herePath(from || to !== DURATION ? `out/${name}-part.mp4` : `out/${name}.mp4`);
execFileSync(binary, [framesDir, String(FPS), existsSync(audio) && !from ? audio : '-', output], { stdio: 'inherit' });
console.log('video:', output);
// A lighter copy for messengers and phones: 6 Mbit/s, about a third of the size.
if (!from && to === DURATION) {
  execFileSync(binary, [framesDir, String(FPS), existsSync(audio) ? audio : '-', herePath(`out/${name}-light.mp4`), '6'], { stdio: 'inherit' });
  console.log('light copy:', herePath(`out/${name}-light.mp4`));
  // And one small enough to send to a phone: about 28 MB whatever the length (3.1 Mbit/s for 67 s), at most 4.5.
  if (cut.phone) {
    const rate = Math.min(4.5, 28 * 8 / DURATION - 0.2).toFixed(2);
    execFileSync(binary, [framesDir, String(FPS), existsSync(audio) ? audio : '-', herePath(`out/${name}-phone.mp4`), rate], { stdio: 'inherit' });
    console.log('phone copy:', herePath(`out/${name}-phone.mp4`));
  }
}
