// Fills a fresh local dotop (TRAILER_URL, by default port 4199) with the fourth cut's demo in one language
// (LANG4=ru|en; the English one is a server of its own, filled in English). Thirty posts for the feed and for the
// quick run down the grid — the second cut's covers (art.html, drawn here into shots4/<lang>/, in English with
// ?lang=en) and their hue-shifted twins; «Кадр» (Framely), the tool the loop is about, with the reviews its players
// left (timeline4.js), the AI sorts on screen; its author Кирилл's iPhone made a computer — Claude Code and Codex in
// its Linux, the folder of «Кадр» on it. Test accounts only, with random passwords (kept in shots4/<lang>/seed.json,
// which git ignores).
//   LANG4=en node seed4.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { launch, here, herePath } from './chrome.mjs';
import { TEXT } from './timeline4.js';

const LANG = process.env.LANG4 === 'en' ? 'en' : 'ru';
const text = TEXT[LANG];
const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4199';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) throw new Error('seed4.mjs only fills a local server');
const dir = `shots4/${LANG}/`;
await mkdir(herePath(dir), { recursive: true });
const en = LANG === 'en';
const L = (ru, english) => (en ? english : ru);

// 1. Covers: the drawings of art.html, some of them twice with their colours turned
const posts = [
  // name, art, hue, author, category, ru title, en title, ru summary, en summary, extra fields
  ['kadr', 'kadr', 0, 'kirill', 'tools', 'Кадр', 'Framely', 'Делает из скриншота картинку для поста: фон, тень и рамка за секунду.', 'Turns a screenshot into a picture for your post: backdrop, shadow and frame in a second.', { description: L('Вставь скриншот — Кадр положит его на красивый фон, добавит тень, рамку и отступы. Экспорт в PNG для соцсетей и презентаций.', 'Paste a screenshot and Framely puts it on a beautiful backdrop with a shadow, a frame and padding. PNG export for social posts and slides.'), tags: L(['Скриншоты', 'Дизайн', 'Web'], ['Screenshots', 'Design', 'Web']), stage: 'release', platforms: ['web', 'mac', 'windows'], pricing: 'free', seeking: ['feedback'], links: ['https://example.com/kadr'], madeWith: ['TypeScript'] }],
  ['f12', 'kadr', 150, 'nika', 'tools', 'Обложки', 'Coverly', 'Обложки для видео по шаблону.', 'Video covers from templates.'],
  ['f1', 'rhythm', 140, 'nika', 'apps', 'Нотки', 'Notely', 'Заметки голосом: говоришь — получается список.', 'Voice notes: speak, get a list.'],
  ['f9', 'drift', 180, 'polaris', 'games', 'Неон-гонщик', 'Neon Racer', 'Гонки на выживание по крышам.', 'Survival racing across rooftops.'],
  ['f2', 'termy', 200, 'kirill', 'tools', 'Сканер', 'Scanly', 'Проверяет сайт на битые ссылки за минуту.', 'Finds broken links on your site in a minute.'],
  ['f10', 'vizitka', 220, 'nika', 'apps', 'Портфолио', 'Folio', 'Портфолио для фотографов за вечер.', 'A photographer’s portfolio in an evening.'],
  ['aurora', 'aurora', 0, 'polaris', 'games', 'Северное сияние', 'Northern Lights', 'Медитативная игра: собери сияние из звёзд над тундрой.', 'A calm game: weave the aurora from stars above the tundra.'],
  ['f4', 'pulse', 90, 'nika', 'tools', 'Тайм-трек', 'Timetrack', 'Считает часы по проектам без таблиц.', 'Tracks project hours, no spreadsheets.'],
  ['f3', 'whale', 300, 'polaris', 'games', 'Лунный сад', 'Moon Garden', 'Сажай светящиеся цветы на Луне.', 'Grow glowing flowers on the Moon.'],
  ['commitly', 'commitly', 0, 'kirill', 'tools', 'Commitly', 'Commitly', 'Расширение VS Code: ИИ читает diff и пишет понятное сообщение коммита.', 'A VS Code extension: AI reads the diff and writes a clear commit message.'],
  ['f5', 'palette', 160, 'nika', 'apps', 'Шрифты', 'Fontbox', 'Подбирает пары шрифтов для сайта.', 'Pairs fonts for your site.'],
  ['f11', 'pixel', 280, 'polaris', 'games', 'Ферма', 'Pixel Farm', 'Уютная ферма в пиксель-арте.', 'A cosy pixel-art farm.'],
  ['flowboard', 'flowboard', 0, 'kirill', 'tools', 'Flowboard', 'Flowboard', 'Конструктор API без кода: запрос, проверка, база и бот — блоками на холсте.', 'A no-code API builder: request, check, database and bot as blocks on a canvas.'],
  ['f6', 'aurora', 60, 'polaris', 'games', 'Звёздный путь', 'Starpath', 'Головоломка из созвездий.', 'A constellation puzzle.'],
  ['f7', 'flowboard', 250, 'kirill', 'tools', 'Квест-бот', 'Questbot', 'Telegram-бот для городских квестов.', 'A Telegram bot for city quests.'],
  ['rhythm', 'rhythm', 0, 'nika', 'apps', 'Ритм', 'Rhythm', 'Трекер привычек, который не ругает: вода, сон и шаги в трёх кольцах.', 'A habit tracker that never nags: water, sleep and steps in three rings.'],
  ['f13', 'rhythm', 260, 'nika', 'apps', 'Сон+', 'Sleep+', 'Мягкий будильник по фазам сна.', 'A gentle alarm by sleep phases.'],
  ['drift', 'drift', 0, 'polaris', 'games', 'Дрифт', 'Drift', 'Аркадные гонки по неоновому городу.', 'Arcade racing through a neon city.'],
  ['f8', 'commitly', 120, 'kirill', 'tools', 'Ревьюер', 'Reviewer', 'ИИ оставляет замечания к пул-реквестам.', 'AI leaves notes on pull requests.'],
  ['palette', 'palette', 0, 'nika', 'apps', 'Палитра', 'Palette', 'Сайт-генератор палитр для дизайнеров: пробел — новая, замок — оставить цвет.', 'A palette generator for designers: space for a new one, a lock keeps a colour.'],
  ['f15', 'whale', 40, 'polaris', 'games', 'Остров', 'Isle', 'Строй остров и торгуй с соседями.', 'Build an island and trade with neighbours.'],
  ['f14', 'termy', 80, 'kirill', 'tools', 'Деплой', 'Shipit', 'Деплой сайта одной командой.', 'Deploy a site with one command.'],
  ['pixel', 'pixel', 0, 'polaris', 'games', 'Пиксельная кузня', 'Pixel Forge', 'Кузнечное ремесло в пиксель-арте.', 'A pixel-art blacksmithing sim.'],
  ['f16', 'pulse', 320, 'nika', 'tools', 'Чек-ап', 'Checkup', 'Следит за скоростью сайта.', 'Watches your site’s speed.'],
  ['f17', 'aurora', 200, 'polaris', 'games', 'Тундра', 'Tundra', 'Выживание в северной тундре.', 'Survival in the northern tundra.'],
  ['f18', 'palette', 300, 'nika', 'apps', 'Градиенты', 'Gradients', 'Генератор CSS-градиентов.', 'A CSS gradient generator.'],
  ['vizitka', 'vizitka', 0, 'nika', 'apps', 'Визитка', 'Linkpage', 'Сайт-визитка за 5 минут: ссылки, портфолио и контакты на одной странице.', 'A personal site in 5 minutes: links, portfolio and contacts on one page.', { tags: L(['Сайт', 'No-code', 'Портфолио'], ['Site', 'No-code', 'Portfolio']), stage: 'release', platforms: ['web'], pricing: 'free', links: ['https://example.com/vizitka'] }],
  ['pulse', 'pulse', 0, 'nika', 'tools', 'Пульс', 'Pulse', 'Следит за сайтом круглые сутки и пишет в Telegram, если он упал.', 'Watches your site around the clock and pings Telegram when it goes down.', { tags: L(['Сайт', 'Мониторинг', 'Telegram'], ['Site', 'Monitoring', 'Telegram']), stage: 'beta', platforms: ['web'], pricing: 'subscription', links: ['https://example.com/pulse'] }],
  ['termy', 'termy', 0, 'kirill', 'tools', 'Termy', 'Termy', 'Терминал, который объясняет ошибки сборки и предлагает команду, которая их чинит.', 'A terminal that explains build errors and suggests the command that fixes them.', { ai: true, tags: ['CLI', 'Node.js', 'Open source'], stage: 'beta', platforms: ['mac', 'linux', 'windows'], pricing: 'open', links: ['https://github.com/dotop-demo/termy'] }],
  ['whale', 'whale', 0, 'polaris', 'games', 'Небесный кит', 'Sky Whale', 'Тихое приключение на спине небесного кита: острова в облаках, ветер и закаты.', 'A quiet adventure on the back of a sky whale: islands in the clouds, wind and sunsets.', { tags: L(['Приключение', 'Атмосфера', 'Инди'], ['Adventure', 'Atmospheric', 'Indie']), stage: 'demo', platforms: ['windows', 'mac'], pricing: 'paid', seeking: ['testers'], links: ['https://store.steampowered.com/app/000000/'], madeWith: ['Godot'] }]
];
const browser = await launch();
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1728 });
const covers = {};
for (const [name, art, hue] of posts) {
  await page.goto(`${here('art.html').href}?art=${art}&lang=${LANG}`);
  await page.waitForSelector('body[data-ready="1"]');
  const missing = await page.evaluate(() => window.untranslated);
  if (missing.length) throw new Error(`art.html ${art}: no English for ${JSON.stringify(missing)}`);
  if (hue) await page.evaluate(degrees => { document.querySelector('#art').style.filter = `hue-rotate(${degrees}deg) saturate(1.1)`; }, hue);
  const file = herePath(`${dir}cover-${name}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
  covers[name] = `data:image/jpeg;base64,${(await readFile(file)).toString('base64')}`;
}
await browser.close();

// 2. Accounts, in the language of the cut
const names = {
  kirill: L('Кирилл Ланцев', 'Ken Lane'), nika: L('Ника Ритм', 'Nika Ray'), polaris: L('Студия Полярис', 'Polaris Studio'),
  lesha: L('Лёша Орлов', 'Alex Orr'), mira: L('Мира Котова', 'Mira Cole'), sasha: L('Саша Белов', 'Sam Bell'),
  gleb: L('Глеб Смирнов', 'Glen Smith'), vera: L('Вера Лис', 'Vera Fox'), timur: L('Тимур Ахметов', 'Tim Ash'), dasha: L('Даша Ким', 'Dana Kim')
};
const people = Object.fromEntries(Object.entries(names).map(([handle, name]) => [handle, { name }]));
async function call(who, method, path, body, headers = {}) {
  const response = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', 'x-dotop-lang': LANG, ...(who?.cookie ? { cookie: who.cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const answer = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${answer.slice(0, 200)}`);
  return { data: answer ? JSON.parse(answer) : {}, cookie: response.headers.get('set-cookie') };
}
const passwords = {};
for (const [handle, person] of Object.entries(people)) {
  person.password = randomBytes(12).toString('base64url');
  const { cookie } = await call(null, 'POST', '/api/auth/register', { handle, name: person.name, password: person.password });
  person.cookie = cookie.split(';')[0];
  passwords[handle] = person.password;
}

// 3. Posts, oldest first: «Кадр» first, so the grid has it far down; the feed opens on the newest
const ids = {};
for (const [name, , , author, category, ru, english, summaryRu, summaryEn, extra = {}] of posts) {
  const fields = { title: L(ru, english), category, images: [covers[name]], summary: L(summaryRu, summaryEn), stage: 'beta', platforms: ['web'], pricing: 'free', seeking: ['feedback'], ...extra };
  ids[name] = (await call(people[author], 'POST', '/api/projects', fields)).data.project.id;
}
const authorOf = Object.fromEntries(posts.map(([name, , , author]) => [name, author]));
const voters = ['lesha', 'mira', 'nika', 'kirill', 'polaris', 'sasha', 'gleb', 'vera'];
for (const [name, id] of Object.entries(ids)) {
  const count = name === 'kadr' ? voters.length : 2 + (name.length % 5);
  for (const who of voters.slice(0, count)) if (who !== authorOf[name]) await call(people[who], 'POST', `/api/projects/${id}/vote`);
}
for (const who of ['lesha', 'mira', 'nika', 'polaris', 'sasha']) await call(people[who], 'POST', `/api/projects/${ids.kadr}/watch`);
await call(people.mira, 'POST', '/api/users/kirill/follow').catch(() => {});
// What players wrote under «Кадр», oldest first (the list in timeline4.js is newest first; Мира's own comes later,
// typed on screen by capture4.mjs).
const handleOf = Object.fromEntries(Object.entries(names).map(([handle, name]) => [name, handle]));
for (const [name, , words] of [...text.reviews.list].slice(1).reverse()) {
  const handle = handleOf[name];
  if (!handle) throw new Error(`no account for ${name}`);
  await call(people[handle], 'POST', `/api/projects/${ids.kadr}/comments`, { text: words });
}

// 4. Кирилл's iPhone, made a computer: Claude Code and Codex in its Linux, the folder of «Кадр» in its browser
const folder = en ? 'framely' : 'kadr';
const { token, deviceId } = (await call(people.kirill, 'POST', '/api/devices/phone', { name: 'iPhone' })).data;
const engines = [
  { id: 'claude', label: 'Claude Code · Linux', version: '2.1.4', ok: true, note: '' },
  { id: 'codex', label: 'Codex · Linux', version: '0.98.0', ok: true, note: '' },
  { id: 'cloud', label: L('Облако dotop · Claude', 'dotop cloud · Claude'), version: '0.24.0', ok: true, note: '' }
];
const hello = await call(null, 'POST', '/api/agent/hello', { name: 'iPhone', allow: 'edit', version: '0.24.0', engines, workspaces: [{ key: folder, name: folder, isGit: true, branch: 'main', dirty: 0 }], running: [], screen: false }, { authorization: `Bearer ${token}` });
const workspace = hello.data.workspaces[folder];
await call(people.kirill, 'POST', `/api/projects/${ids.kadr}/link`, { workspaceId: workspace });

await writeFile(herePath(`${dir}seed.json`), JSON.stringify({ lang: LANG, ids, workspace, folder, deviceId, token, engines, passwords, names }, null, 2));
console.log('seeded', LANG, Object.keys(ids).length, 'posts; workspace', workspace);
