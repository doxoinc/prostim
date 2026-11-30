// Fills a fresh local про.стим (TRAILER_URL, by default the "prostim-trailer" server on port 4197) with the
// demo posts the trailer films: drawn covers (art.html), an author, a second author and two players who
// support, comment and watch. Test accounts only, made here with random passwords (kept in .accounts.json).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { launch, here, herePath } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) throw new Error('seed.mjs only fills a local server');

await mkdir(here('shots/'), { recursive: true });

// 1. Covers, drawn in Chrome
const browser = await launch();
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1728 });
const covers = {};
for (const art of ['aurora', 'drift', 'rhythm']) {
  await page.goto(`${here('art.html').href}?art=${art}`);
  await page.waitForSelector('body[data-ready="1"]');
  const file = herePath(`shots/cover-${art}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
  covers[art] = `data:image/jpeg;base64,${(await readFile(file)).toString('base64')}`;
}
await browser.close();

// 2. Accounts: a session cookie each
const people = {
  polaris: { name: 'Студия Полярис' },
  nika: { name: 'Ника Ритм' },
  lesha: { name: 'Лёша Орлов' },
  mira: { name: 'Мира Котова' }
};
async function call(who, method, path, body) {
  const response = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(who?.cookie ? { cookie: who.cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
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
await writeFile(here('.accounts.json'), JSON.stringify(saved, null, 2));

// 3. Posts
const post = async (who, fields) => (await call(who, 'POST', '/api/projects', fields)).data.project;
const aurora = await post(people.polaris, {
  title: 'Северное сияние', category: 'games', images: [covers.aurora],
  summary: 'Тихое приключение под полярным небом: свет, музыка и древние руины.',
  description: 'Путешествие одинокого фонарщика по северным островам. Без врагов и спешки — только свет, звуки ветра и загадки старых маяков.',
  tags: ['Приключение', 'Атмосфера', 'Инди'], stage: 'demo', platforms: ['windows', 'mac'], pricing: 'paid', seeking: ['testers', 'publisher']
});
const drift = await post(people.polaris, {
  title: 'Неон-дрифт', category: 'games', images: [covers.drift],
  summary: 'Аркадные гонки в неоновой ночи: дрифт под синтвейв.',
  tags: ['Гонки', 'Аркада', 'Синтвейв'], stage: 'prototype', platforms: ['windows', 'web'], pricing: 'free', seeking: ['feedback']
});
const rhythm = await post(people.nika, {
  title: 'Ритм', category: 'apps', images: [covers.rhythm],
  summary: 'Трекер привычек, который не ругает: вода, сон и шаги в трёх кольцах.',
  tags: ['Здоровье', 'iOS', 'Android'], stage: 'beta', platforms: ['ios', 'android'], pricing: 'free', seeking: ['testers']
});

// 4. Players support, comment and wait for updates
for (const who of [people.lesha, people.mira, people.nika]) {
  for (const project of [aurora, drift]) await call(who, 'POST', `/api/projects/${project.id}/vote`);
  await call(who, 'POST', `/api/projects/${aurora.id}/watch`);
}
for (const who of [people.lesha, people.mira]) await call(who, 'POST', `/api/projects/${rhythm.id}/vote`);
await call(people.lesha, 'POST', `/api/projects/${aurora.id}/save`);
const comment = async (who, project, text, extra = {}) => (await call(who, 'POST', `/api/projects/${project.id}/comments`, { text, ...extra })).data;
await comment(people.lesha, aurora, 'Прошёл пролог за вечер. Свет и музыка — просто вау, жду полную версию');
const bug = await comment(people.mira, aurora, 'Нашла баг: на втором острове фонарь гаснет после сохранения');
await comment(people.nika, aurora, 'Идея: дайте фонарщику собаку, которая находит тропинки');
const bugId = bug.comment?.id || bug.comments?.at?.(-1)?.id;
if (bugId) await comment(people.polaris, aurora, 'Спасибо! Починим в обновлении 0.3', { replyTo: bugId }).catch(() => {});
await comment(people.lesha, drift, 'Дрифт ощущается отлично, добавьте ночной город');

// 5. The way to Steam: preparing, three items of the checklist done
await call(people.polaris, 'POST', `/api/projects/${aurora.id}/steam`, { status: 'preparing', checklist: { build: true, trailer: true, shots: true } });

await writeFile(here('shots/seed.json'), JSON.stringify({ aurora: aurora.id, drift: drift.id, rhythm: rhythm.id }, null, 2));
console.log('seeded', { aurora: aurora.id, drift: drift.id, rhythm: rhythm.id });
