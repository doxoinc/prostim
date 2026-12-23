// The words on the screen: each one lands the moment the narrator says it. Drawn by Chrome over a clear background; the stars of the game are counted here too.
// node titles.mjs [--at 1.2,3.4] → out/titles/0000.png … (or only the asked seconds into out/titles-test)
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const here = path => fileURLToPath(new URL(path, import.meta.url)), at = process.argv.indexOf('--at');
const clock = JSON.parse(await readFile(here('voice/clock.json'), 'utf8')), { fps: FPS, phrases, shots } = clock;
const w = (id, i) => phrases[id][i].start, from = id => shots[id].from / FPS, to = id => shots[id].to / FPS;
// { on: the shot, until, tone, y, rows: [[ [text, second, class] … ]] }
const T = [
  ...[['find', [['Найди', 0]], [['отзывы', 1, 'word']]], ['read', [['Прочитай', 0, 'word']]], ['copy', [['Скопируй', 0, 'word']]], ['send', [['Перешли', 0, 'word']]], ['explain', [['Объясни', 0, 'word']]]].map(([id, ...rows], i, all) => ({ on: 'mess', since: w(id, 0) - 0.06, until: w(all[i + 1]?.[0] ?? 'stop', 0) - 0.06, hard: true, shade: 'soft', y: rows.length > 1 ? 170 : 216, rows: rows.map(r => r.map(([t, n, k]) => [t, w(id, n), k || ''])) })),
  { on: 'mess', since: w('stop', 0) - 0.06, y: 236, rows: [[['Хватит!', w('stop', 0), 'big']]] },
  { on: 'post', tone: 'dark', y: 200, rows: [[['Просто', w('post', 0)], ['выложи', w('post', 1)]], [['проект', w('post', 2), 'big']]] },
  { on: 'feed', shade: true, y: 180, until: w('feed', 3) - 0.05, rows: [[['Лента', w('feed', 0)], ['сама', w('feed', 1)]], [['найдёт,', w('feed', 2), 'big']]] },
  { on: 'feed', shade: true, y: 180, since: w('feed', 3) - 0.05, rows: [[['кому', w('feed', 3)], ['он', w('feed', 4)]], [['нужен', w('feed', 5), 'big mint']]] },
  { on: 'play', y: 180, until: w('web', 0) - 0.05, rows: [[['Его', w('try', 0)], ['пробуют', w('try', 1)]], [['сразу', w('try', 2), 'big']]] },
  { on: 'play', y: 180, since: w('web', 0) - 0.05, rows: [[['прямо', w('web', 0)], ['в', w('web', 1)]], [['браузере', w('web', 2), 'big']]] },
  { on: 'rate', y: 236, until: w('argue', 0) - 0.06, rows: [[['Оценивают', w('rate', 0), 'word']]] },
  { on: 'rate', y: 236, since: w('argue', 0) - 0.06, until: w('bugs', 0) - 0.06, rows: [[['Спорят', w('argue', 0), 'big']]] },
  { on: 'rate', y: 190, since: w('bugs', 0) - 0.06, until: to('rate'), rows: [[['Находят', w('bugs', 0)]], [['баги', w('bugs', 1), 'big red']]] },
  { on: 'shelf', shade: true, y: 150, rows: [[['Нейросеть', w('sort', 0)]], [['разложит', w('sort', 1)], ['всё', w('sort', 2)]], [['по полочкам', w('sort', 3), 'big mint']]] },
  { on: 'fix', y: 180, until: w('phone', 0) - 0.05, rows: [[['и', w('fix', 0)], ['починит', w('fix', 1)]], [['код', w('fix', 2), 'big mint']]] },
  { on: 'fix', y: 180, since: w('phone', 0) - 0.05, rows: [[['прямо', w('phone', 0)], ['в', w('phone', 1)]], [['телефоне', w('phone', 2), 'big']]] },
  { on: 'wave', shade: true, y: 170, rows: [[['Обновление —', w('out', 0)]], [['сразу', w('all', 0), 'big']], [['у всех!', w('all', 1), 'big mint']]] },
  { on: 'reward', y: 190, until: w('reward', 0) - 0.05, rows: [[['Кто помог —', w('helped', 0), 'word']]] },
  { on: 'reward', shade: 'soft', y: 150, since: w('reward', 0) - 0.05, rows: [[['получит', w('reward', 0)]], [['искры', w('reward', 1), 'big gold']], [['и', w('reward', 2)], ['рейтинг', w('reward', 3), 'word']]] },
  { on: 'tree', tone: 'dark', y: 220, until: w('branch', 0) - 0.05, rows: [[['Код', w('open', 0)]], [['открыт?', w('open', 1), 'big']]] },
  { on: 'tree', tone: 'dark', y: 180, since: w('branch', 0) - 0.05, until: w('together', 0) - 0.05, rows: [[['Сделай', w('branch', 0)], ['свою', w('branch', 1)]], [['ветку', w('branch', 2), 'big']]] },
  { on: 'tree', tone: 'dark', y: 150, since: w('together', 0) - 0.05, rows: [[['и', w('together', 0)], ['развивай', w('together', 1)]], [['вместе', w('together', 2), 'big']]] },
  { on: 'spiral', y: 200, until: w('faster', 0) - 0.05, rows: [[['Круг', w('round', 0)]], [['за', w('round', 1)], ['кругом', w('round', 2)]]] },
  { on: 'spiral', y: 220, since: w('faster', 0) - 0.05, until: w('better', 0) - 0.05, hard: true, rows: [[['быстрее', w('faster', 0), 'big']]] },
  { on: 'spiral', y: 220, since: w('better', 0) - 0.05, until: w('higher', 0) - 0.05, hard: true, rows: [[['лучше', w('better', 0), 'big']]] },
  { on: 'spiral', y: 220, since: w('higher', 0) - 0.05, rows: [[['выше!', w('higher', 0), 'big']]] },
  { on: 'end', tone: 'dark', y: 220, until: w('top', 0) - 0.05, rows: [[['С', w('bottom', 0), 'big'], ['низов —', w('bottom', 1), 'big']]] },
  { on: 'end', tone: 'dark', y: 220, since: w('top', 0) - 0.05, until: w('name', 0) - 0.2, rows: [[['до', w('top', 0)], ['топа!', w('top', 1), 'big']]] },
  { on: 'end', tone: 'dark', y: 1352, since: w('makers', 0) - 0.06, rows: [[['для', w('makers', 0), 'motto'], ['тех,', w('makers', 1), 'motto'], ['кто', w('makers', 2), 'motto'], ['создаёт', w('makers', 3), 'motto']]] },
  { on: 'end', tone: 'dark', y: 1462, since: w('makers', 3) + 0.3, rows: [[['dotop.app', w('makers', 3) + 0.62, 'url']]] }
].map(l => ({ tone: 'light', y: 250, ...l, from: Math.max(from(l.on), l.since ?? 0), to: Math.min(to(l.on), l.until ?? 1e9), cut: l.hard || l.until === undefined }));
const { frame: through, first } = JSON.parse(await readFile(here('out/through.json'), 'utf8')), game = from('play') + (first - 1) / FPS, stretch = 104 / FPS / 2.9;
const hud = { from: from('play') + (through + 3) / FPS, to: to('play'), hits: Array.from({ length: 13 }, (_, k) => game + (0.45 + 0.2 * k) * stretch) };
export async function open() {
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--force-color-profile=srgb', '--hide-scrollbars'] }), page = await browser.newPage();
  page.on('pageerror', e => console.error(e)); await page.setViewport({ width: 1080, height: 1920 }); await page.goto(new URL('titles.html', import.meta.url).href, { waitUntil: 'networkidle0' });
  await page.evaluate(async (T, hud) => {
    await Promise.all(['800 84px Inter', '900 150px Unbounded', '900 118px Unbounded'].map(f => document.fonts.load(f, 'Аа')));
    const root = document.querySelector('#root'), box = document.querySelector('#hud'), code = box.querySelector('b'), clamp = x => Math.max(0, Math.min(1, x)), back = (k, s = 2.1) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
    const lines = T.map(l => { const e = document.createElement('div'); if (l.shade) { const sh = document.createElement('div'); sh.className = `shade ${l.shade}`; root.append(sh); l.sh = sh; } e.className = `line ${l.tone}`; e.style.top = `${l.y}px`; const words = []; for (const row of l.rows) { const r = document.createElement('div'); r.className = 'row'; r.style.gap = '26px'; for (const [text, at, kind = ''] of row) { const s = document.createElement('span'); s.className = `w ${kind}`; s.textContent = text; r.append(s); words.push({ s, at, big: kind.includes('big') }); } e.append(r); root.append(e); const wide = [...r.children].reduce((n, c) => n + c.offsetWidth, 26 * (r.children.length - 1)); if (wide > 930) for (const c of r.children) c.style.fontSize = `${parseFloat(getComputedStyle(c).fontSize) * 930 / wide}px`; } return { ...l, e, words, sh: l.sh }; });
    window.draw = t => {
      for (const { e, words, from, to, cut, sh } of lines) {
        const on = t >= from && t < to; if (sh) sh.style.display = on ? '' : 'none'; e.style.display = on ? '' : 'none'; if (!on) continue; const out = cut ? 0 : clamp((t - to + 0.13) / 0.13); e.style.opacity = 1 - out; e.style.transform = `translateY(${-46 * out * out}px) scale(${1 + 0.022 * (t - from)})`;
        for (const { s, at, big } of words) { const x = t - at + 0.07, k = clamp(x / (big ? 0.24 : 0.2)); s.style.opacity = clamp(x / 0.05); const b = back(k, big ? 2.6 : 1.8); s.style.transform = `translateY(${(1 - b) * (big ? 0 : 54)}px) scale(${big ? 1 + (1 - b) * 0.75 : 1})`; s.style.filter = k < 1 ? `blur(${(1 - k) ** 2 * (big ? 16 : 9)}px)` : ''; }
      }
      const on = t >= hud.from && t < hud.to; box.style.display = on ? '' : 'none'; if (on) { const n = hud.hits.filter(h => t >= h).length, last = n ? t - hud.hits[n - 1] : 9, k = back(clamp((t - hud.from) / 0.25), 1.8); code.textContent = n; box.style.transform = `translateY(${(1 - k) * 240}px) scale(${1 + 0.13 * Math.exp(-last * 14)})`; }
    };
  }, T, hud);
  return { browser, page };
}
const test = at > 0 ? process.argv[at + 1].split(',').map(Number) : null, dir = test ? 'out/titles-test' : 'out/titles'; await mkdir(here(dir), { recursive: true });
const frames = test ? test.map(t => Math.round(t * FPS)) : Array.from({ length: clock.frames }, (_, i) => i).slice(Number(process.env.FROM) || 0, Number(process.env.TO) || undefined), workers = test ? 1 : 3; let next = 0;
await Promise.all(Array.from({ length: workers }, async () => { const { browser, page } = await open(); for (const t of [1.4, 7.3, 12.2]) { await page.evaluate(t => window.draw(t), t); await page.screenshot({ omitBackground: true }); } /* the first pictures of a fresh page come out empty */ while (next < frames.length) { const f = frames[next++]; await page.evaluate(t => window.draw(t), (f + 0.5) / FPS); await page.screenshot({ path: here(`${dir}/${String(f).padStart(4, '0')}.png`), omitBackground: true, optimizeForSpeed: true }); } browser.process()?.kill(); }));
console.log(`${frames.length} titles`); process.exit(0);
