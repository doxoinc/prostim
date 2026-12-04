// Fills a fresh local dotop (TRAILER_URL, by default the "prostim-trailer" server on port 4197) with the second
// cut's demo. The loop is about a tool, «Кадр» (screenshots dressed for posts): its players' comments for
// «Разбор с ИИ» to sort — bugs, ideas, improvements, a question, praise and noise; four earlier updates of every
// kind, two with capsules, so its list folds under fog; and a real agent (site/agent) paired to its demo folder of
// TypeScript for the AI to fix. Around it the feed is tools and sites — Termy, «Визитка», «Пульс», Flowboard,
// «Палитра», Commitly, «Ритм» — and one game, «Небесный кит», whose cover is drawn as a key-art capsule. Covers
// and update capsules (1232×706) are drawn in art.html. Test accounts only, made here with random passwords (kept
// in .accounts.json); the agent keeps its own config in .agent/, apart from any real one.
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { launch, herePath, here, sleep } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) throw new Error('seed2.mjs only fills a local server');
await mkdir(herePath('shots2/'), { recursive: true });

// 1. Covers and «Кадр»'s update capsules, drawn in Chrome
const arts = ['kadr', 'termy', 'vizitka', 'whale', 'pulse', 'flowboard', 'palette', 'commitly', 'rhythm'];
const capsuleNames = ['fix', 'major', 'frames'];
const browser = await launch();
const page = await browser.newPage();
const covers = {};
await page.setViewport({ width: 1080, height: 1728 });
for (const art of arts) {
  await page.goto(`${here('art.html').href}?art=${art}`);
  await page.waitForSelector('body[data-ready="1"]');
  const file = herePath(`shots2/cover-${art}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
  covers[art] = `data:image/jpeg;base64,${(await readFile(file)).toString('base64')}`;
}
await page.setViewport({ width: 1232, height: 706 });
for (const name of capsuleNames) {
  await page.goto(`${here('art.html').href}?art=capsule&v=${name}`);
  await page.waitForSelector('body[data-ready="1"]');
  await page.screenshot({ path: herePath(`shots2/capsule-${name}.jpg`), type: 'jpeg', quality: 90 });
}
await browser.close();

// 2. Accounts: a session cookie each
const people = {
  kirill: { name: 'Кирилл Ланцев' },
  nika: { name: 'Ника Ритм' },
  polaris: { name: 'Студия Полярис' },
  lesha: { name: 'Лёша Орлов' },
  mira: { name: 'Мира Котова' },
  sasha: { name: 'Саша Белов' },
  gleb: { name: 'Глеб Смирнов' },
  vera: { name: 'Вера Лис' },
  timur: { name: 'Тимур Ахметов' },
  dasha: { name: 'Даша Ким' }
};
async function call(who, method, path, body, headers = {}) {
  const raw = Buffer.isBuffer(body);
  const response = await fetch(BASE + path, { method, headers: { 'content-type': raw ? 'image/jpeg' : 'application/json', ...(who?.cookie ? { cookie: who.cookie } : {}), ...headers }, body: raw ? body : body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 200)}`);
  return { data: text ? JSON.parse(text) : {}, cookie: response.headers.get('set-cookie') };
}
const saved = {};
for (const [handle, person] of Object.entries(people)) {
  person.password = randomBytes(12).toString('base64url');
  const { cookie } = await call(null, 'POST', '/api/auth/register', { handle, name: person.name, password: person.password });
  person.cookie = cookie.split(';')[0];
  saved[handle] = person.password;
}
await writeFile(herePath('.accounts.json'), JSON.stringify(saved, null, 2));

// 3. Posts, oldest first. Links give the cards their buttons («Открыть сайт», «Код на GitHub», «В Steam»…); none
//    of them is ever opened.
const post = async (who, fields) => (await call(people[who], 'POST', '/api/projects', fields)).data.project.id;
const ids = {};
ids.rhythm = await post('nika', {
  title: 'Ритм', category: 'apps', images: [covers.rhythm],
  summary: 'Трекер привычек, который не ругает: вода, сон и шаги в трёх кольцах.',
  tags: ['Здоровье', 'iOS', 'Android'], stage: 'beta', platforms: ['ios', 'android'], pricing: 'free', seeking: ['testers'],
  links: ['https://apps.apple.com/app/id0000000000']
});
ids.commitly = await post('kirill', {
  title: 'Commitly', category: 'tools', images: [covers.commitly], ai: true,
  summary: 'Расширение VS Code: ИИ читает diff и пишет понятное сообщение коммита.',
  tags: ['VS Code', 'Git', 'ИИ'], stage: 'release', platforms: ['windows', 'mac', 'linux'], pricing: 'free', seeking: ['feedback'],
  links: ['https://github.com/dotop-demo/commitly']
});
ids.palette = await post('nika', {
  title: 'Палитра', category: 'apps', images: [covers.palette],
  summary: 'Сайт-генератор палитр для дизайнеров: пробел — новая, замок — оставить цвет.',
  tags: ['Сайт', 'Дизайн', 'Figma'], stage: 'release', platforms: ['web'], pricing: 'free', seeking: ['feedback'],
  links: ['https://example.com/palette']
});
ids.flowboard = await post('kirill', {
  title: 'Flowboard', category: 'tools', images: [covers.flowboard],
  summary: 'Конструктор API без кода: запрос, проверка, база и бот — блоками на холсте.',
  tags: ['No-code', 'API', 'Postgres'], stage: 'beta', platforms: ['web'], pricing: 'subscription', seeking: ['feedback', 'team'],
  links: ['https://example.com/flowboard']
});
ids.pulse = await post('nika', {
  title: 'Пульс', category: 'tools', images: [covers.pulse],
  summary: 'Следит за сайтом круглые сутки и пишет в Telegram, если он упал. Страница статуса — в подарок.',
  tags: ['Сайт', 'Мониторинг', 'Telegram'], stage: 'beta', platforms: ['web'], pricing: 'subscription', seeking: ['feedback'],
  links: ['https://example.com/pulse']
});
ids.whale = await post('polaris', {
  title: 'Небесный кит', category: 'games', images: [covers.whale],
  summary: 'Тихое приключение на спине небесного кита: острова в облаках, ветер и закаты.',
  description: 'Плыви над морем облаков на спине старого кита, собирай упавшие звёзды и находи острова, которых нет на картах.',
  tags: ['Приключение', 'Атмосфера', 'Инди'], stage: 'demo', platforms: ['windows', 'mac'], pricing: 'paid', seeking: ['testers', 'publisher'],
  links: ['https://store.steampowered.com/app/000000/'], madeWith: ['Godot']
});
ids.vizitka = await post('nika', {
  title: 'Визитка', category: 'apps', images: [covers.vizitka],
  summary: 'Сайт-визитка за 5 минут: ссылки, портфолио и контакты на одной странице.',
  tags: ['Сайт', 'No-code', 'Портфолио'], stage: 'release', platforms: ['web'], pricing: 'free', seeking: ['feedback'],
  links: ['https://example.com/vizitka']
});
ids.termy = await post('kirill', {
  title: 'Termy', category: 'tools', images: [covers.termy], ai: true,
  summary: 'Терминал, который объясняет ошибки сборки и предлагает команду, которая их чинит.',
  tags: ['CLI', 'Node.js', 'Open source'], stage: 'beta', platforms: ['mac', 'linux', 'windows'], pricing: 'open', seeking: ['feedback'],
  links: ['https://github.com/dotop-demo/termy']
});
ids.kadr = await post('kirill', {
  title: 'Кадр', category: 'tools', images: [covers.kadr],
  summary: 'Делает из скриншота картинку для поста: фон, тень и рамка за секунду.',
  description: 'Вставь скриншот — Кадр положит его на красивый фон, добавит тень, рамку и отступы. Экспорт в PNG для соцсетей и презентаций.',
  tags: ['Скриншоты', 'Дизайн', 'Web'], stage: 'release', platforms: ['web', 'mac', 'windows'], pricing: 'free', seeking: ['feedback'],
  links: ['https://example.com/kadr'], madeWith: ['TypeScript']
});

// 4. People support, save, follow and comment
const authors = { kadr: 'kirill', termy: 'kirill', flowboard: 'kirill', commitly: 'kirill', vizitka: 'nika', pulse: 'nika', palette: 'nika', rhythm: 'nika', whale: 'polaris' };
for (const [name, id] of Object.entries(ids)) {
  for (const who of ['lesha', 'mira', 'nika', 'kirill', 'polaris', 'sasha', 'gleb']) if (who !== authors[name]) await call(people[who], 'POST', `/api/projects/${id}/vote`);
}
for (const who of ['lesha', 'mira', 'nika', 'polaris', 'sasha']) await call(people[who], 'POST', `/api/projects/${ids.kadr}/watch`);
await call(people.lesha, 'POST', `/api/projects/${ids.kadr}/save`);
await call(people.mira, 'POST', `/api/projects/${ids.whale}/save`);
const comment = (who, id, text) => call(people[who], 'POST', `/api/projects/${id}/comments`, { text });
await comment('lesha', ids.whale, 'Закат над облаками — это сразу в вишлист');
await comment('mira', ids.termy, 'Спас мне вечер: объяснил ошибку вебпака человеческим языком');
// What people write under «Кадр»: «Разбор с ИИ» sorts these in the trailer (fake-model.mjs reads them the same way).
const comments = [
  ['lesha', 'Сделал скрин за 10 секунд — в посте выглядит как с Dribbble'],
  ['mira', 'Нашла баг: экспорт обрезает тень, если она снизу'],
  ['nika', 'Идея: пресеты размеров под Telegram и VK'],
  ['gleb', 'Экспорт в PNG обрезает тень справа, приходится добавлять отступ руками'],
  ['sasha', '+1, у меня тоже тень обрезается при экспорте'],
  ['lesha', 'кадр настолько красивый, что скрин моего бага теперь выглядит как фича 😂'],
  ['vera', 'Вставка из буфера на Windows не работает — только перетаскиванием'],
  ['timur', 'На 4K-скриншотах редактор подтормаживает'],
  ['polaris', '🔥🔥🔥'],
  ['dasha', 'Слайдер отступа слишком чувствительный, хочется вводить числом'],
  ['polaris', 'Добавьте экспорт сразу в GIF'],
  ['nika', 'го ещё'],
  ['gleb', 'Было бы круто сохранять свои пресеты фонов'],
  ['vera', 'Тень можно сделать мягче, как в macOS'],
  ['gleb', 'Подпишись на мой канал, раздаю промокоды'],
  ['timur', 'На ретине скрины выходят размытыми'],
  ['dasha', 'Будет версия для Linux?'],
  ['vera', 'лайк'],
  ['sasha', 'Пользуюсь каждый день для постов, спасибо!'],
  ['timur', 'Подпись пропадает после смены фона'],
  ['dasha', 'мем: дизайнер видит скрин без тени 😱']
];
for (const [who, text] of comments) await comment(who, ids.kadr, text);

// 5. The game's way to Steam: preparing, three items of the checklist done
await call(people.polaris, 'POST', `/api/projects/${ids.whale}/steam`, { status: 'preparing', checklist: { build: true, trailer: true, shots: true } });

// 6. «Кадр»'s earlier updates, oldest first: news, a regular one with a capsule, a small one, a major one with its page
const upload = async name => (await call(people.kirill, 'POST', '/api/uploads', await readFile(herePath(`shots2/capsule-${name}.jpg`)))).data.url;
const update = fields => call(people.kirill, 'POST', `/api/projects/${ids.kadr}/updates`, fields);
await update({ kind: 'news', title: 'Кадр теперь и на Windows', text: 'Скачайте с сайта — всё то же самое, только с Ctrl.' });
await update({ kind: 'regular', version: '1.3', title: 'Рамки устройств', capsule: await upload('frames'), blocks: [
  { type: 'text', text: 'Скриншот можно вставить в рамку iPhone, MacBook или окна браузера.' },
  { type: 'list', items: ['Рамки iPhone и MacBook', 'Окно браузера с адресом', 'Наклон и перспектива'] }
] });
await update({ kind: 'small', version: '1.3.2', title: 'Быстрее экспорт', text: 'Большие скриншоты сохраняются вдвое быстрее.' });
await update({ kind: 'major', version: '2.0', title: 'Живые фоны', capsule: await upload('major'), blocks: [
  { type: 'text', text: 'Самое большое обновление: фоны теперь двигаются, а картинку можно сохранить как GIF или видео.' },
  { type: 'heading', text: 'Что нового' },
  { type: 'list', items: ['Двенадцать живых фонов', 'Экспорт в GIF и MP4', 'Пресеты под соцсети — их просили в отзывах', 'Свои цвета для рамок'] },
  { type: 'heading', text: 'Спасибо' },
  { type: 'quote', text: 'Половина идей этого обновления — из ваших комментариев.' }
] });

// 7. A computer with «Кадр»'s folder: the real agent, paired with a code like a person would do it
const agentDir = herePath('.agent/');
const projectDir = join(agentDir, 'projects', 'kadr');
await rm(agentDir, { recursive: true, force: true });
await mkdir(join(projectDir, 'src'), { recursive: true });
const files = {
  'README.md': '# Кадр\n\nСкриншоты для постов: фон, тень, рамка. TypeScript + Vite.\n',
  'package.json': '{\n  "name": "kadr",\n  "private": true,\n  "scripts": { "dev": "vite", "test": "vitest run" }\n}\n',
  'src/export.ts': "import { render } from './canvas'\n\nexport function exportPng(shot) {\n  const box = shot.bounds()\n  const { blur, y } = shot.shadow\n  const pad = shot.padding\n  return render(box.grow(pad))\n}\n",
  'src/clipboard.ts': "const PNG = 'image/png'\nconst isImage = (type) => type.startsWith('image/')\n\nexport function pick(items) {\n  // Windows кладёт image/bmp\n  return items.find(i => i.type == PNG)\n}\n",
  'src/canvas.ts': "export function setup(canvas, w, h) {\n  const ctx = canvas.getContext('2d')\n  canvas.width = w\n  canvas.height = h\n  return ctx\n}\n",
  'src/caption.ts': 'export class Scene {\n  setBackground(bg) {\n    this.layers = [bg]\n    this.redraw()\n  }\n}\n'
};
for (const [name, content] of Object.entries(files)) await writeFile(join(projectDir, name), content);
const git = (...args) => execFileSync('git', args, { cwd: projectDir, stdio: 'ignore' });
git('init', '-q'); git('add', '.'); git('-c', 'user.name=Кирилл Ланцев', '-c', 'user.email=kirill@example.com', 'commit', '-q', '-m', 'Экспорт, буфер обмена и подписи');
const { code } = (await call(people.kirill, 'POST', '/api/devices/pair-code')).data;
const agentEnv = { ...process.env, HOME: join(agentDir, 'home'), PROSTIM_AGENT_CONFIG: join(agentDir, 'agent.json') };
await mkdir(agentEnv.HOME, { recursive: true });
const agent = spawn(process.execPath, [herePath('../../site/agent/prostim-agent.mjs'), '--server', BASE, '--code', code, '--dir', projectDir, '--allow', 'edit', '--name', 'MacBook Pro'], { env: agentEnv, stdio: 'ignore' });
let workspace = null;
for (let attempt = 0; attempt < 80 && !workspace; attempt += 1) {
  await sleep(250);
  workspace = (await call(people.kirill, 'GET', '/api/workspaces')).data.workspaces?.find(item => item.device?.online && item.name === 'kadr');
}
agent.kill();
if (!workspace) throw new Error('the agent did not come online');
await call(people.kirill, 'POST', `/api/projects/${ids.kadr}/link`, { workspaceId: workspace.id });

await writeFile(herePath('shots2/seed.json'), JSON.stringify({ ...ids, workspace: workspace.id }, null, 2));
console.log('seeded', ids, 'workspace', workspace.id, 'comments', comments.length);
