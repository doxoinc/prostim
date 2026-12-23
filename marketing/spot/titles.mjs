// The words on the screen: each one lands the moment the narrator says it. Drawn by Chrome over a clear background.
// node titles.mjs [--at 1.2,3.4] → out/titles/0000.png … (or only the asked seconds into out/titles-test)
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const here = path => fileURLToPath(new URL(path, import.meta.url)), at = process.argv.indexOf('--at');
const clock = JSON.parse(await readFile(here('voice/clock.json'), 'utf8')), { fps: FPS, phrases, shots } = clock;
const w = (id, i) => phrases[id][i].start, from = id => shots[id].from / FPS, to = id => shots[id].to / FPS;
// { on: the shot, until, tone, y, rows: [[ [text, second, class] … ]] }
const T = [
  { on: 'hall', until: w('hook', 4) - 0.02, y: 190, rows: [[['Сделал игру,', w('hook', 0)]], [['а играть', w('hook', 2)]]] },
  { on: 'hall', since: w('hook', 4) - 0.08, y: 176, rows: [[['некому?', w('hook', 4), 'big']]] }, // alone, above the machine's sign
  { on: 'logo', y: 250, rows: [[['Это', w('this', 0)]], [['дотоп', w('this', 1), 'big']]] },
  { on: 'world', until: w('nodown', 0) - 0.06, y: 190, rows: [[['Открыли —', w('open', 0)]], [['и уже', w('open', 1)]], [['играют', w('open', 3), 'big']]] },
  { on: 'world', since: w('nodown', 0) - 0.06, y: 220, rows: [[['Без', w('nodown', 0)]], [['скачиваний', w('nodown', 1), 'big']]] },
  { on: 'bug', tone: 'dark', y: 250, rows: [[['Нашли', w('bug', 0)]], [['баг?', w('bug', 1), 'big']]] },
  { on: 'press', y: 250, rows: [[['Одно', w('press', 0)]], [['нажатие', w('press', 1), 'big']]] },
  { on: 'jar', y: 250, rows: [[['запись', w('record', 1), 'big red']], [['у тебя', w('record', 2)]]] },
  { on: 'arms', y: 250, rows: [[['ИИ чинит', w('ai', 0)]], [['код', w('ai', 2), 'big mint']]] },
  { on: 'phone', y: 218, rows: [[['прямо в', w('phone', 0)]], [['телефоне', w('phone', 2), 'big']]] },
  { on: 'wave', y: 236, rows: [[['Обновление —', w('out', 0)]], [['сразу', w('all', 0), 'big']], [['у всех', w('all', 1), 'big mint']]] },
  { on: 'award', y: 236, rows: [[['Кто помог —', w('helped', 0)]], [['тому', w('reward', 0)]], [['награда', w('reward', 1), 'big gold']]] },
  { on: 'key', y: 300, rows: [[['Публикуй', w('publish', 0), 'big']]] },
  { on: 'grow', y: 300, tone: 'dark', rows: [[['Улучшай', w('improve', 0), 'big']]] },
  { on: 'rocket', y: 300, tone: 'dark', rows: [[['Взлетай!', w('fly', 0), 'big']]] },
  { on: 'end', until: w('dot', 0) - 0.05, tone: 'dark', y: 250, rows: [[['Дотоп', w('name', 0), 'big']]] },
  { on: 'end', since: w('dot', 0) - 0.05, until: w('top', 0) - 0.05, tone: 'dark', y: 250, rows: [[['От', w('dot', 0)]], [['точки', w('dot', 1), 'big']]] },
  { on: 'end', since: w('top', 0) - 0.05, until: w('top', 1) + 1.05, y: 200, rows: [[['до', w('top', 0)], ['топа', w('top', 1), 'big']]] }
].map(l => ({ tone: 'light', y: 250, ...l, from: Math.max(from(l.on), l.since ?? 0), to: Math.min(to(l.on), l.until ?? 1e9), cut: l.until === undefined }));
const hud = { from: w('record', 1), to: to('jar') };
export async function open() {
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--force-color-profile=srgb', '--hide-scrollbars'] }), page = await browser.newPage();
  page.on('pageerror', e => console.error(e)); await page.setViewport({ width: 1080, height: 1920 }); await page.goto(new URL('titles.html', import.meta.url).href, { waitUntil: 'networkidle0' });
  await page.evaluate(async (T, hud) => {
    await Promise.all(['800 84px Inter', '900 150px Unbounded', '700 40px "JetBrains Mono"'].map(f => document.fonts.load(f, 'Аа')));
    const root = document.querySelector('#root'), box = document.querySelector('#hud'), code = box.querySelector('b'), clamp = x => Math.max(0, Math.min(1, x)), back = (k, s = 2.1) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
    const lines = T.map(l => { const e = document.createElement('div'); e.className = `line ${l.tone}`; e.style.top = `${l.y}px`; const words = []; for (const row of l.rows) { const r = document.createElement('div'); r.className = 'row'; r.style.gap = '26px'; for (const [text, at, kind = ''] of row) { const s = document.createElement('span'); s.className = `w ${kind}`; s.textContent = text; r.append(s); words.push({ s, at, big: kind.includes('big') }); } e.append(r); root.append(e); const wide = [...r.children].reduce((n, c) => n + c.offsetWidth, 26 * (r.children.length - 1)); if (wide > 930) for (const c of r.children) c.style.fontSize = `${parseFloat(getComputedStyle(c).fontSize) * 930 / wide}px`; } return { ...l, e, words }; });
    window.draw = t => {
      for (const { e, words, from, to, cut } of lines) {
        const on = t >= from && t < to; e.style.display = on ? '' : 'none'; if (!on) continue; const out = cut ? 0 : clamp((t - to + 0.13) / 0.13); e.style.opacity = 1 - out; e.style.transform = `translateY(${-46 * out * out}px) scale(${1 + 0.022 * (t - from)})`;
        for (const { s, at, big } of words) { const x = t - at + 0.07, k = clamp(x / (big ? 0.24 : 0.2)); s.style.opacity = clamp(x / 0.05); const b = back(k, big ? 2.6 : 1.8); s.style.transform = `translateY(${(1 - b) * (big ? 0 : 54)}px) scale(${big ? 1 + (1 - b) * 0.75 : 1})`; s.style.filter = k < 1 ? `blur(${(1 - k) ** 2 * (big ? 16 : 9)}px)` : ''; }
      }
      const x = t - hud.from, on = x >= -0.02 && t < hud.to; box.style.display = on ? '' : 'none'; if (on) { const k = back(clamp((x + 0.05) / 0.22), 1.8); box.style.transform = `scale(${1.22 - 0.22 * k})`; box.style.opacity = clamp((x + 0.03) / 0.08); box.style.setProperty('--on', Math.sin(x * 14) > -0.3 ? 1 : 0.2); const n = 4.2 + x * 6.4; code.textContent = `00:${String(Math.floor(n)).padStart(2, '0')}.${Math.floor(n * 10 % 10)}`; }
    };
  }, T, hud);
  return { browser, page };
}
const test = at > 0 ? process.argv[at + 1].split(',').map(Number) : null, dir = test ? 'out/titles-test' : 'out/titles'; await mkdir(here(dir), { recursive: true });
const frames = test ? test.map(t => Math.round(t * FPS)) : Array.from({ length: clock.frames }, (_, i) => i).slice(Number(process.env.FROM) || 0, Number(process.env.TO) || undefined), workers = test ? 1 : 3; let next = 0;
await Promise.all(Array.from({ length: workers }, async () => { const { browser, page } = await open(); for (const t of [2.4, 6.3, 11.8]) { await page.evaluate(t => window.draw(t), t); await page.screenshot({ omitBackground: true }); } /* the first pictures of a fresh page come out empty */ while (next < frames.length) { const f = frames[next++]; await page.evaluate(t => window.draw(t), (f + 0.5) / FPS); await page.screenshot({ path: here(`${dir}/${String(f).padStart(4, '0')}.png`), omitBackground: true, optimizeForSpeed: true }); } browser.process()?.kill(); }));
console.log(`${frames.length} titles`); process.exit(0);
