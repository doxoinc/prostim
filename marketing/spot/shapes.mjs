// Letters, the logo and icons as outlines for Blender: drawn in a browser with the site's own typeface, walked round and
// written to assets/shapes.json. node shapes.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
const url = name => new URL(name, import.meta.url), code = (await readFile(url('contours.js'), 'utf8')).replace('export function', 'function');
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage(); page.on('pageerror', e => console.error(e));
await page.setContent('<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800;900&family=JetBrains+Mono:wght@500;700;800&display=block" rel="stylesheet"><p style="font:800 40px Inter">dotop дотоп</p><p style="font:800 40px JetBrains Mono">+-</p>', { waitUntil: 'networkidle0' });
const shapes = await page.evaluate(async source => {
  await document.fonts.ready; await Promise.all(['800 40px Inter', '900 40px Inter', '700 40px Inter', '800 40px "JetBrains Mono"'].map(f => document.fonts.load(f, 'дотоп dotop')));
  const contours = (0, eval)(`(${source.slice(source.indexOf('function contours'))})`), out = {};
  const D = 'M19.2 14.75H36.2A17.25 17.25 0 0 1 36.2 49.25H18.2A4.25 4.25 0 0 1 18.2 40.75H36.2A8.75 8.75 0 0 0 36.2 23.25H19.6C17.7 23.25 16.9 22.55 15.6 21.75C13.7 20.5 11.8 19.5 10.3 18.3C9.6 17.75 9.3 17.3 9.3 16.7C9.3 15.9 9.8 15.45 10.6 15.35C13.3 15 16.3 14.75 19.2 14.75Z';
  out.D = contours(g => { g.scale(25, 25); g.fill(new Path2D(D)); }, 1600, 1600, 250); // 6.4 units wide, as its tile
  // A letter: 1 unit = the size of the type, the baseline at y = 0, x from the word's middle.
  const px = 640; const text = (key, words, { weight = 800, family = 'Inter', spacing = -0.045 } = {}) => {
    const g = document.createElement('canvas').getContext('2d'); g.font = `${weight} ${px}px ${family}`; g.letterSpacing = `${spacing * px}px`; const w = Math.ceil(g.measureText(words).width + px * 0.6), h = Math.ceil(px * 1.7);
    out[key] = contours(c => { c.font = `${weight} ${px}px ${family}`; c.letterSpacing = `${spacing * px}px`; c.textAlign = 'center'; c.fillText(words, w / 2 - spacing * px / 2, h / 2); }, w, h, px);
  };
  text('dotop', 'dotop'); for (const c of 'dtop') text(`_${c}`, c); text('url', 'dotop.app', { weight: 700, spacing: -0.03 }); text('+50', '+50', { weight: 900 }); text('1.1', '1.1', { weight: 900 }); text('REC', 'REC', { weight: 800, spacing: 0.02 }); text('broken', 'СЛОМАЛОСЬ', { weight: 800, spacing: 0.01 }); for (const c of 'QWERTYASDFGHJKLZXCVBNM123456') text(`k${c}`, c, { weight: 600 }); text('ai', 'AI', { weight: 800, spacing: -0.02 });
  text('minus', '− body.drop()', { family: '"JetBrains Mono"', spacing: -0.02 }); text('plus', '+ body.hold()', { family: '"JetBrains Mono"', spacing: -0.02 });
  // Where each letter of the word stands.
  const g = document.createElement('canvas').getContext('2d'); g.font = `800 ${px}px Inter`; g.letterSpacing = `${-0.045 * px}px`; const all = g.measureText('dotop').width; out.places = [...'dotop'].map((c, i) => { const before = g.measureText('dotop'.slice(0, i)).width, own = g.measureText(c).width; return [(before + own / 2 - all / 2) / px, 0]; });
  const pen = (key, draw) => { out[key] = contours(c => { c.scale(20, 20); c.lineWidth = 3; draw(c); }, 640, 640, 320); }; // 2 units wide
  pen('down', c => { c.stroke(new Path2D('M16 5v15M9 14l7 7 7-7M6 27h20')); }); pen('up', c => { c.stroke(new Path2D('M16 27V6M7 14l9-9 9 9')); }); pen('check', c => { c.stroke(new Path2D('M6 17l7 7L26 9')); });
  pen('spark', c => { c.fill(new Path2D('M16 1C17.3 10.2 21.8 14.7 31 16C21.8 17.3 17.3 21.8 16 31C14.7 21.8 10.2 17.3 1 16C10.2 14.7 14.7 10.2 16 1Z')); });
  pen('play', c => { c.lineWidth = 4; const p = new Path2D('M10 6L25 16L10 26Z'); c.fill(p); c.stroke(p); });
  return out;
}, code);
await browser.close(); await mkdir(url('assets/'), { recursive: true }); await writeFile(url('assets/shapes.json'), JSON.stringify(shapes));
console.log(Object.entries(shapes).map(([k, v]) => `${k}:${v.map(l => l.length)}`).join(' '));
