// Fills a fresh local dotop (TRAILER_URL, by default the `prostim-trailer3` server on port 4199) with the third
// cut's demo: the feed of the second cut (its covers, drawn by seed2.mjs into shots2/, are reused) and «Кадр»'s
// author Кирилл, whose project lives on his iPhone: a phone made a computer, with Claude Code and Codex connected
// in its Linux. The phone is the site's own kind of device (POST /api/devices/phone); here it speaks through its
// token the way the page's agent does (phone.js), so the cut can show a task running on it without any model or
// account behind it. Test accounts only, with random passwords (kept in shots3/seed.json, which git ignores).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { herePath } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4199';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) throw new Error('seed3.mjs only fills a local server');
await mkdir(herePath('shots3/'), { recursive: true });
const cover = async art => {
  const file = herePath(`shots2/cover-${art}.jpg`);
  if (!existsSync(file)) throw new Error(`no ${file}: run seed2.mjs once, it draws the covers`);
  return `data:image/jpeg;base64,${(await readFile(file)).toString('base64')}`;
};

const people = {
  kirill: { name: 'Кирилл Ланцев' },
  nika: { name: 'Ника Ритм' },
  polaris: { name: 'Студия Полярис' },
  lesha: { name: 'Лёша Орлов' },
  mira: { name: 'Мира Котова' },
  sasha: { name: 'Саша Белов' },
  gleb: { name: 'Глеб Смирнов' },
  vera: { name: 'Вера Лис' }
};
async function call(who, method, path, body, headers = {}) {
  const response = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(who?.cookie ? { cookie: who.cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 200)}`);
  return { data: text ? JSON.parse(text) : {}, cookie: response.headers.get('set-cookie') };
}
const passwords = {};
for (const [handle, person] of Object.entries(people)) {
  person.password = randomBytes(12).toString('base64url');
  const { cookie } = await call(null, 'POST', '/api/auth/register', { handle, name: person.name, password: person.password });
  person.cookie = cookie.split(';')[0];
  passwords[handle] = person.password;
}

// Posts, oldest first: «Кадр» is the newest.
const post = async (who, fields) => (await call(people[who], 'POST', '/api/projects', fields)).data.project.id;
const ids = {};
ids.pulse = await post('nika', {
  title: 'Пульс', category: 'tools', images: [await cover('pulse')],
  summary: 'Следит за сайтом круглые сутки и пишет в Telegram, если он упал. Страница статуса — в подарок.',
  tags: ['Сайт', 'Мониторинг', 'Telegram'], stage: 'beta', platforms: ['web'], pricing: 'subscription', seeking: ['feedback'],
  links: ['https://example.com/pulse']
});
ids.vizitka = await post('nika', {
  title: 'Визитка', category: 'apps', images: [await cover('vizitka')],
  summary: 'Сайт-визитка за 5 минут: ссылки, портфолио и контакты на одной странице.',
  tags: ['Сайт', 'No-code', 'Портфолио'], stage: 'release', platforms: ['web'], pricing: 'free', seeking: ['feedback'],
  links: ['https://example.com/vizitka']
});
ids.whale = await post('polaris', {
  title: 'Небесный кит', category: 'games', images: [await cover('whale')],
  summary: 'Тихое приключение на спине небесного кита: острова в облаках, ветер и закаты.',
  tags: ['Приключение', 'Атмосфера', 'Инди'], stage: 'demo', platforms: ['windows', 'mac'], pricing: 'paid', seeking: ['testers', 'publisher'],
  links: ['https://store.steampowered.com/app/000000/'], madeWith: ['Godot']
});
ids.termy = await post('kirill', {
  title: 'Termy', category: 'tools', images: [await cover('termy')], ai: true,
  summary: 'Терминал, который объясняет ошибки сборки и предлагает команду, которая их чинит.',
  tags: ['CLI', 'Node.js', 'Open source'], stage: 'beta', platforms: ['mac', 'linux', 'windows'], pricing: 'open', seeking: ['feedback'],
  links: ['https://github.com/dotop-demo/termy']
});
ids.kadr = await post('kirill', {
  title: 'Кадр', category: 'tools', images: [await cover('kadr')],
  summary: 'Делает из скриншота картинку для поста: фон, тень и рамка за секунду.',
  description: 'Вставь скриншот — Кадр положит его на красивый фон, добавит тень, рамку и отступы. Экспорт в PNG для соцсетей и презентаций.',
  tags: ['Скриншоты', 'Дизайн', 'Web'], stage: 'release', platforms: ['web', 'mac', 'windows'], pricing: 'free', seeking: ['feedback'],
  links: ['https://example.com/kadr'], madeWith: ['TypeScript']
});
const authors = { kadr: 'kirill', termy: 'kirill', vizitka: 'nika', pulse: 'nika', whale: 'polaris' };
for (const [name, id] of Object.entries(ids)) {
  for (const who of ['lesha', 'mira', 'nika', 'kirill', 'polaris', 'sasha', 'gleb', 'vera']) if (who !== authors[name]) await call(people[who], 'POST', `/api/projects/${id}/vote`);
}
for (const who of ['lesha', 'mira', 'nika', 'polaris', 'sasha']) await call(people[who], 'POST', `/api/projects/${ids.kadr}/watch`);
await call(people.mira, 'POST', `/api/users/kirill/follow`).catch(() => {});
const comment = (who, id, text) => call(people[who], 'POST', `/api/projects/${id}/comments`, { text });
await comment('lesha', ids.whale, 'Закат над облаками — это сразу в вишлист');
await comment('mira', ids.termy, 'Спас мне вечер: объяснил ошибку вебпака человеческим языком');
// Under «Кадр» before Мира writes hers (capture3.mjs types it on screen).
await comment('lesha', ids.kadr, 'Сделал скрин за 10 секунд — в посте выглядит как с Dribbble');
await comment('nika', ids.kadr, 'Идея: пресеты размеров под Telegram и VK');
await comment('sasha', ids.kadr, 'Пользуюсь каждый день для постов, спасибо!');

// Кирилл's iPhone, made a computer: Claude Code and Codex connected in its Linux, the folder «kadr» in its browser.
const { token, deviceId } = (await call(people.kirill, 'POST', '/api/devices/phone', { name: 'iPhone' })).data;
const engines = [
  { id: 'claude', label: 'Claude Code · Linux', version: '2.1.4', ok: true, note: '' },
  { id: 'codex', label: 'Codex · Linux', version: '0.98.0', ok: true, note: '' },
  { id: 'cloud', label: 'Облако dotop · Claude', version: '0.24.0', ok: true, note: '' }
];
const hello = (running = []) => call(null, 'POST', '/api/agent/hello', { name: 'iPhone', allow: 'edit', version: '0.24.0', engines, workspaces: [{ key: 'kadr', name: 'kadr', isGit: true, branch: 'main', dirty: 0 }], running, screen: false }, { authorization: `Bearer ${token}` });
const workspace = (await hello()).data.workspaces.kadr;
await call(people.kirill, 'POST', `/api/projects/${ids.kadr}/link`, { workspaceId: workspace });

await writeFile(herePath('shots3/seed.json'), JSON.stringify({ ids, workspace, deviceId, token, engines, passwords }, null, 2));
console.log('seeded', ids, 'workspace', workspace, 'device', deviceId);
