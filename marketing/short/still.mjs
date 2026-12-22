// Stills of the short: node still.mjs 1.2,3.4 [passes] → out/still-<t>.jpg and out/stills.jpg, all of them side by side.
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path => fileURLToPath(new URL(path, import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
// The page is served from marketing/, so that it can take the promo's covers and three.js.
export async function serve() {
  const root = here('../'); const server = createServer(async (request, response) => {
    const path = join(root, normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)));
    try { if (!path.startsWith(root)) throw new Error('out'); const body = await readFile(path); response.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' }); response.end(body); } catch { response.writeHead(404); response.end(); }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok)); return { server, base: `http://127.0.0.1:${server.address().port}/short/` };
}
export async function open(base, query = '') {
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 300000, args: ['--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage(); await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('page error:', e.message)); page.on('console', m => { if (['error', 'warn'].includes(m.type()) && !/404/.test(m.text())) console.error(m.type(), m.text().slice(0, 900)); });
  await page.goto(`${base}short.html?${query}`); await page.waitForSelector('body[data-ready]', { timeout: 120000 });
  return { browser, page };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const times = process.argv[2].split(',').map(Number), passes = process.argv[3] || 8; await mkdir(here('out/'), { recursive: true });
  const { server, base } = await serve(), { browser, page } = await open(base, `passes=${passes}`); const files = [], began = Date.now();
  for (const t of times) { const path = here(`out/still-${t.toFixed(2)}.jpg`); await page.evaluate(x => window.renderAt(x), t); await page.screenshot({ path, type: 'jpeg', quality: 90 }); files.push(path); }
  console.log(`${times.length} stills · ${Date.now() - began} ms · film ${await page.evaluate(() => window.DURATION)} s`);
  browser.process()?.kill(); server.close();
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', `${files.map((_, i) => `[${i}]scale=${files.length > 4 ? 400 : 540}:-1[s${i}]`).join(';')};${files.map((_, i) => `[s${i}]`).join('')}${files.length > 1 ? `xstack=inputs=${files.length}:layout=${files.map((_, i) => { const c = files.length > 4 ? 5 : 4, x = i % c, y = Math.floor(i / c); const pos = (n, d) => (n ? Array(n).fill(d).join('+') : '0'); return `${pos(x, 'w0')}_${pos(y, 'h0')}`; }).join('|')}:fill=black` : 'copy'}`, '-q:v', '3', here('out/stills.jpg')]);
  process.exit(0);
}
