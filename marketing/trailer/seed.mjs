// Fills a fresh local dotop (TRAILER_URL, by default the "prostim-trailer" server on port 4197) with the demo
// the trailer films: games, apps and developer tools with drawn covers (art.html) and buttons on their cards,
// three authors and two players who support, comment and follow, and a real agent (site/agent) paired to a
// demo game folder that the post «Северное сияние» is linked to. Test accounts only, made here with random
// passwords (kept in .accounts.json); the agent keeps its own config in .agent/, apart from any real one.
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { launch, herePath, here, sleep } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
const SHOTS = process.env.SHOTS || 'shots'; // shots2 for the second cut (seed2.mjs, capture2.mjs)
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) throw new Error('seed.mjs only fills a local server');
await mkdir(herePath(`${SHOTS}/`), { recursive: true });

// 1. Covers, drawn in Chrome
const arts = ['aurora', 'drift', 'rhythm', 'pixel', 'termy', 'flowboard', 'palette', 'commitly'];
const browser = await launch();
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1728 });
const covers = {};
for (const art of arts) {
  await page.goto(`${here('art.html').href}?art=${art}`);
  await page.waitForSelector('body[data-ready="1"]');
  const file = herePath(`${SHOTS}/cover-${art}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
  covers[art] = `data:image/jpeg;base64,${(await readFile(file)).toString('base64')}`;
}
await browser.close();

// 2. Accounts: a session cookie each
const people = {
  polaris: { name: 'Студия Полярис' },
  nika: { name: 'Ника Ритм' },
  kirill: { name: 'Кирилл Ланцев' },
  lesha: { name: 'Лёша Орлов' },
  mira: { name: 'Мира Котова' }
};
async function call(who, method, path, body, headers = {}) {
  const response = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(who?.cookie ? { cookie: who.cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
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

// 3. Posts: games, apps and tools. Links give the cards their buttons («В Steam», «Код на GitHub»…), a demo
//    gives «Играть». Demos point at example.com, links are never opened.
const post = async (who, fields) => (await call(who, 'POST', '/api/projects', fields)).data.project;
const ids = {};
ids.aurora = (await post(people.polaris, {
  title: 'Северное сияние', category: 'games', images: [covers.aurora],
  summary: 'Тихое приключение под полярным небом: свет, музыка и древние руины.',
  description: 'Путешествие одинокого фонарщика по северным островам. Без врагов и спешки — только свет, звуки ветра и загадки старых маяков.',
  tags: ['Приключение', 'Атмосфера', 'Инди'], stage: 'demo', platforms: ['windows', 'mac'], pricing: 'paid', seeking: ['testers', 'publisher'],
  links: ['https://store.steampowered.com/app/000000/'], madeWith: ['Godot']
})).id;
ids.termy = (await post(people.kirill, {
  title: 'Termy', category: 'tools', images: [covers.termy], ai: true,
  summary: 'Терминал, который объясняет ошибки сборки и предлагает команду, которая их чинит.',
  tags: ['CLI', 'Node.js', 'Open source'], stage: 'beta', platforms: ['mac', 'linux', 'windows'], pricing: 'open', seeking: ['feedback'],
  links: ['https://github.com/dotop-demo/termy']
})).id;
ids.rhythm = (await post(people.nika, {
  title: 'Ритм', category: 'apps', images: [covers.rhythm],
  summary: 'Трекер привычек, который не ругает: вода, сон и шаги в трёх кольцах.',
  tags: ['Здоровье', 'iOS', 'Android'], stage: 'beta', platforms: ['ios', 'android'], pricing: 'free', seeking: ['testers'],
  links: ['https://apps.apple.com/app/id0000000000']
})).id;
ids.pixel = (await post(people.polaris, {
  title: 'Пиксельная кузня', category: 'games', images: [covers.pixel],
  summary: 'Рогалик-кузница: куй оружие из того, что нашёл в подземелье, и спускайся глубже.',
  tags: ['Рогалик', 'Пиксель-арт', 'Крафт'], stage: 'prototype', platforms: ['web', 'windows'], pricing: 'free', seeking: ['testers', 'artist'],
  demo: 'https://example.com/pixel-forge/', links: ['https://dotop-demo.itch.io/pixel-forge']
})).id;
ids.flowboard = (await post(people.kirill, {
  title: 'Flowboard', category: 'tools', images: [covers.flowboard],
  summary: 'Конструктор API без кода: запрос, проверка, база и бот — блоками на холсте.',
  tags: ['No-code', 'API', 'Postgres'], stage: 'beta', platforms: ['web'], pricing: 'subscription', seeking: ['feedback', 'team'],
  links: ['https://example.com/flowboard']
})).id;
ids.drift = (await post(people.polaris, {
  title: 'Неон-дрифт', category: 'games', images: [covers.drift],
  summary: 'Аркадные гонки в неоновой ночи: дрифт под синтвейв.',
  tags: ['Гонки', 'Аркада', 'Синтвейв'], stage: 'prototype', platforms: ['windows', 'web'], pricing: 'free', seeking: ['feedback'],
  demo: 'https://example.com/neon-drift/'
})).id;
ids.palette = (await post(people.nika, {
  title: 'Палитра', category: 'apps', images: [covers.palette],
  summary: 'Генератор цветовых палитр для дизайнеров: пробел — новая, замок — оставить цвет.',
  tags: ['Дизайн', 'Web', 'Figma'], stage: 'release', platforms: ['web'], pricing: 'free', seeking: ['feedback'],
  links: ['https://example.com/palette']
})).id;
ids.commitly = (await post(people.kirill, {
  title: 'Commitly', category: 'tools', images: [covers.commitly], ai: true,
  summary: 'Расширение VS Code: ИИ читает diff и пишет понятное сообщение коммита.',
  tags: ['VS Code', 'Git', 'ИИ'], stage: 'release', platforms: ['windows', 'mac', 'linux'], pricing: 'free', seeking: ['feedback'],
  links: ['https://github.com/dotop-demo/commitly']
})).id;

// 4. Players support, save, follow and comment
const fans = [people.lesha, people.mira, people.nika, people.kirill, people.polaris];
for (const [name, id] of Object.entries(ids)) {
  for (const who of fans) if (who !== people[{ aurora: 'polaris', drift: 'polaris', pixel: 'polaris', rhythm: 'nika', palette: 'nika', termy: 'kirill', flowboard: 'kirill', commitly: 'kirill' }[name]]) await call(who, 'POST', `/api/projects/${id}/vote`);
}
for (const who of [people.lesha, people.mira, people.nika, people.kirill]) await call(who, 'POST', `/api/projects/${ids.aurora}/watch`);
await call(people.lesha, 'POST', `/api/projects/${ids.aurora}/save`);
await call(people.mira, 'POST', `/api/projects/${ids.termy}/save`);
const comment = async (who, id, text) => (await call(who, 'POST', `/api/projects/${id}/comments`, { text })).data;
await comment(people.lesha, ids.aurora, 'Прошёл пролог за вечер. Свет и музыка — просто вау, жду полную версию');
await comment(people.mira, ids.aurora, 'Нашла баг: на втором острове фонарь гаснет после сохранения');
await comment(people.nika, ids.aurora, 'Идея: дайте фонарщику собаку, которая находит тропинки');
await comment(people.lesha, ids.termy, 'Спас мне вечер: объяснил ошибку вебпака человеческим языком');
await comment(people.mira, ids.pixel, 'Ковать меч из костей скелета — гениально');

// 5. The way to Steam: preparing, three items of the checklist done
await call(people.polaris, 'POST', `/api/projects/${ids.aurora}/steam`, { status: 'preparing', checklist: { build: true, trailer: true, shots: true } });

// 6. A computer with the game's folder: the real agent, paired with a code like a person would do it
const agentDir = herePath('.agent/');
const projectDir = join(agentDir, 'projects', 'northern-lights');
await rm(agentDir, { recursive: true, force: true });
await mkdir(join(projectDir, 'scripts'), { recursive: true });
const files = {
  'README.md': '# Северное сияние\n\nТихое приключение фонарщика. Godot 4.3.\n',
  'project.godot': '[application]\nconfig/name="Northern Lights"\nrun/main_scene="res://scenes/island.tscn"\n',
  'scripts/lantern.gd': 'extends Node3D\n\nvar light := 1.0\n\nfunc _ready():\n\tvar save := SaveGame.load_slot()\n\tlight = save.get("light")\n\t$Lamp.energy = light\n\temit_signal("lit")\n',
  'scripts/save_game.gd': 'class_name SaveGame\n\nstatic func load_slot() -> Dictionary:\n\treturn {}\n'
};
for (const [name, content] of Object.entries(files)) await writeFile(join(projectDir, name), content);
const git = (...args) => execFileSync('git', args, { cwd: projectDir, stdio: 'ignore' });
git('init', '-q'); git('add', '.'); git('-c', 'user.name=Студия Полярис', '-c', 'user.email=studio@example.com', 'commit', '-q', '-m', 'Острова, фонарь и сохранения');
const { code } = (await call(people.polaris, 'POST', '/api/devices/pair-code')).data;
const agentEnv = { ...process.env, HOME: join(agentDir, 'home'), PROSTIM_AGENT_CONFIG: join(agentDir, 'agent.json') };
await mkdir(agentEnv.HOME, { recursive: true });
const agent = spawn(process.execPath, [herePath('../../site/agent/prostim-agent.mjs'), '--server', BASE, '--code', code, '--dir', projectDir, '--allow', 'edit', '--name', 'MacBook Pro'], { env: agentEnv, stdio: 'ignore' });
let workspace = null;
for (let attempt = 0; attempt < 80 && !workspace; attempt += 1) {
  await sleep(250);
  workspace = (await call(people.polaris, 'GET', '/api/workspaces')).data.workspaces?.find(item => item.device?.online && item.name === 'northern-lights');
}
agent.kill();
if (!workspace) throw new Error('the agent did not come online');
await call(people.polaris, 'POST', `/api/projects/${ids.aurora}/link`, { workspaceId: workspace.id });

await writeFile(herePath(`${SHOTS}/seed.json`), JSON.stringify({ ...ids, workspace: workspace.id }, null, 2));
console.log('seeded', ids, 'workspace', workspace.id);
