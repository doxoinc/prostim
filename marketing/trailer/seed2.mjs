// The second cut's demo on top of seed.mjs (run `SHOTS=shots2 node seed.mjs` first, on the same fresh server):
// more players and the comments «Разбор с ИИ» sorts — bugs, ideas, improvements, a question, praise and noise —
// on «Северное сияние»; update capsules drawn from the aurora art (1232×706, as on Steam); four earlier updates
// of every kind with capsules on two of them, so the post's list folds under fog; and more scripts in the demo
// game folder for the AI to fix. Test accounts only, with random passwords added to .accounts.json.
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { launch, herePath, here } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) throw new Error('seed2.mjs only fills a local server');
const ids = JSON.parse(await readFile(herePath('shots2/seed.json'), 'utf8'));
const passwords = JSON.parse(await readFile(herePath('.accounts.json'), 'utf8'));

async function call(who, method, path, body, headers = {}) {
  const raw = Buffer.isBuffer(body);
  const response = await fetch(BASE + path, { method, headers: { 'content-type': raw ? 'image/jpeg' : 'application/json', ...(who?.cookie ? { cookie: who.cookie } : {}), ...headers }, body: raw ? body : body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 200)}`);
  return { data: text ? JSON.parse(text) : {}, cookie: response.headers.get('set-cookie') };
}
const people = {};
for (const handle of ['polaris', 'nika', 'kirill', 'lesha', 'mira']) {
  const { cookie } = await call(null, 'POST', '/api/auth/login', { handle, password: passwords[handle] });
  people[handle] = { cookie: cookie.split(';')[0] };
}
for (const [handle, name] of [['sasha', 'Саша Белов'], ['gleb', 'Глеб Смирнов'], ['vera', 'Вера Лис'], ['timur', 'Тимур Ахметов'], ['dasha', 'Даша Ким']]) {
  const password = randomBytes(12).toString('base64url');
  const { cookie } = await call(null, 'POST', '/api/auth/register', { handle, name, password });
  people[handle] = { cookie: cookie.split(';')[0] };
  passwords[handle] = password;
}
await writeFile(herePath('.accounts.json'), JSON.stringify(passwords, null, 2));

// 1. What players write under the game: the AI sorts these in the trailer (fake-model.mjs reads them the same way).
const comments = [
  ['gleb', 'Игра вылетает, когда выходишь в меню во время катсцены'],
  ['sasha', '+1, у меня тоже фонарь гаснет после загрузки'],
  ['lesha', 'ахаха фонарщик бегает как пингвин 😂'],
  ['vera', 'На маяке зависает лодка и дальше не уплыть'],
  ['timur', 'На ноутбуке тормозит в метель, fps падает до 20'],
  ['kirill', '🔥🔥🔥'],
  ['dasha', 'Управление лодкой на геймпаде непривычное, хочется инверсию'],
  ['kirill', 'Добавьте фоторежим, такие виды хочется сохранять'],
  ['nika', 'го ещё'],
  ['gleb', 'Было бы круто сделать кооп на двоих'],
  ['vera', 'Звук ветра можно сделать объёмнее в наушниках'],
  ['gleb', 'Подпишись на мой канал, раздаю ключи'],
  ['timur', 'Загадка с зеркалами слишком сложная без подсказок'],
  ['dasha', 'Когда выйдет на телефонах?'],
  ['vera', 'лайк'],
  ['sasha', 'Музыка нереально красивая, особенно на третьем маяке'],
  ['timur', 'Иногда пропадает текст в диалогах'],
  ['dasha', 'мем: фонарщик против темноты 1:0 😂']
];
for (const [who, text] of comments) await call(people[who], 'POST', `/api/projects/${ids.aurora}/comments`, { text });

// 2. Capsules: the aurora art cut to 1232×706 with the update's name on it, like a Steam event capsule.
const capsules = {
  fog: { y: 760, kicker: 'КРУПНОЕ ОБНОВЛЕНИЕ 0.4', title: 'Острова тумана', tint: 'saturate(1.1)', haze: true, color: '#ffd23f' },
  wind: { y: 420, kicker: 'ОБНОВЛЕНИЕ 0.3', title: 'Маяки и музыка ветра', tint: 'hue-rotate(-28deg) saturate(1.2)', color: '#c4f56f' },
  lantern: { y: 1040, kicker: 'ИСПРАВЛЕНИЯ 0.4.1', title: 'Фонарь горит', tint: 'hue-rotate(18deg) brightness(1.08)', color: '#ff8a5b' }
};
const browser = await launch();
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1728, deviceScaleFactor: 1232 / 1080 });
for (const [name, capsule] of Object.entries(capsules)) {
  await page.goto(`${here('art.html').href}?art=aurora`);
  await page.waitForSelector('body[data-ready="1"]');
  await page.evaluate(({ y, kicker, title, tint, haze, color }) => {
    document.querySelector('#art svg').style.filter = tint;
    const box = document.createElement('div');
    box.style.cssText = `position:absolute;left:0;top:${y}px;width:1080px;height:619px;font-family:Inter,system-ui,sans-serif;color:#fff;`;
    box.innerHTML = `${haze ? '<div style="position:absolute;inset:0;background:linear-gradient(0deg,rgba(220,235,255,.42) 0%,rgba(220,235,255,.08) 45%,rgba(0,0,0,0) 70%)"></div>' : ''}<div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(2,6,20,.82) 0%,rgba(2,6,20,.35) 55%,rgba(2,6,20,0) 80%)"></div><div style="position:absolute;left:64px;bottom:66px;right:300px"><div style="font-size:30px;font-weight:800;letter-spacing:.18em;color:${color}">${kicker}</div><div style="margin-top:14px;font-size:96px;font-weight:900;letter-spacing:-.04em;line-height:.95">${title}</div><div style="margin-top:22px;font-size:30px;font-weight:700;color:rgba(255,255,255,.7)">Северное сияние</div></div>`;
    document.body.style.position = 'relative';
    document.body.append(box);
  }, capsule);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: herePath(`shots2/capsule-${name}.jpg`), type: 'jpeg', quality: 90, clip: { x: 0, y: capsule.y, width: 1080, height: 619 } });
}
await browser.close();
const upload = async name => (await call(people.polaris, 'POST', '/api/uploads', await readFile(herePath(`shots2/capsule-${name}.jpg`)))).data.url;

// 3. Earlier updates, oldest first: news, a regular one with a capsule, a small one, a major one with its page.
const update = fields => call(people.polaris, 'POST', `/api/projects/${ids.aurora}/updates`, fields);
await update({ kind: 'news', title: 'Едем на фестиваль инди-игр', text: 'Покажем демо на стенде — приходите поиграть.' });
await update({ kind: 'regular', version: '0.3', title: 'Маяки и музыка ветра', capsule: await upload('wind'), blocks: [
  { type: 'text', text: 'Три новых маяка и музыка, которая меняется вместе с ветром.' },
  { type: 'list', items: ['Маяки на северных островах', 'Ветер слышно в музыке', 'Новые загадки со светом'] }
] });
await update({ kind: 'small', version: '0.3.2', title: 'Подсказки в загадках', text: 'Если долго стоишь у загадки, фонарь подсказывает, куда светить.' });
await update({ kind: 'major', version: '0.4', title: 'Острова тумана', capsule: await upload('fog'), blocks: [
  { type: 'text', text: 'Самое большое обновление: архипелаг в тумане, лодка и ночная рыбалка.' },
  { type: 'heading', text: 'Что нового' },
  { type: 'list', items: ['Пять островов в тумане', 'Лодка и карта течений', 'Ночная рыбалка при свете фонаря', 'Фоторежим — его просили в отзывах'] },
  { type: 'heading', text: 'Спасибо игрокам' },
  { type: 'quote', text: 'Половина идей этого обновления — из ваших комментариев.' }
] });

// 4. More of the game for the AI to fix: the menu, the boat and the dialogues.
const projectDir = join(herePath('.agent/'), 'projects', 'northern-lights');
const more = {
  'scripts/menu.gd': 'extends Control\n\nfunc open_menu():\n\tget_tree().paused = true\n\tCutscene.current.stop()\n\tshow()\n',
  'scripts/boat.gd': 'extends RigidBody3D\n\nfunc _on_dock(lighthouse):\n\tlinear_velocity = Vector3.ZERO\n\tfreeze = true\n',
  'scripts/dialog.gd': 'extends Label\n\nfunc say(line: String):\n\ttext = tr(line)\n\tvisible_characters = 0\n'
};
for (const [name, content] of Object.entries(more)) await writeFile(join(projectDir, name), content);
const git = (...args) => execFileSync('git', args, { cwd: projectDir, stdio: 'ignore' });
git('add', '.'); git('-c', 'user.name=Студия Полярис', '-c', 'user.email=studio@example.com', 'commit', '-q', '-m', 'Лодка, меню и диалоги');
console.log('seed2: comments', comments.length, 'updates 4, capsules', Object.keys(capsules).join(', '));
