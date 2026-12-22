// The pages read without the app (server/pages.mjs): what a search engine, an AI assistant or a messenger gets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { I18N_EN } from '../src/i18n-en.js';
import { useDictionary } from '../src/i18n.js';
import { createIndexNow } from '../server/indexnow.mjs';
import { guides } from '../server/guides.mjs';
import { SITE_CODES, createPages } from '../server/pages.mjs';

useDictionary(I18N_EN);
const ORIGIN = 'https://dotop.app';
const post = (id, more = {}) => ({ id, ownerId: 'nika', title: 'Лесной свет', summary: 'Тихая игра про лес', description: 'Собирай светлячков.\n\nБез спешки.', category: 'games', images: ['/uploads/i-1.jpg'], tags: ['Инди'], platforms: ['web'], stage: 'demo', pricing: 'free', links: ['https://example.com/les'], demo: 'https://example.com/play', page: [], updates: [], comments: [], createdAt: 1000, ...more });
const site = (projects, hidden = []) => createPages({ D: { projects, users: { nika: { name: 'Ника', handle: 'nika' }, demo: { name: 'Демо', demo: true } } }, isPublic: project => !hidden.includes(project.id) });
const data = html => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(match => JSON.parse(match[1]));

test('a post is a page with its text, picture and data; nobody needs scripts to read it', () => {
  const pages = site([post('p-1', {
    page: [{ type: 'heading', text: 'Что внутри' }, { type: 'list', items: ['**Светлячки**', 'Туман'] }],
    updates: [{ id: 'u', title: 'Новая поляна', version: '0.2', text: 'Стало светлее', createdAt: 5000 }],
    comments: [{ id: 'c', userId: 'x', text: 'Личное мнение игрока', review: { stars: 4 } }]
  }), post('p-2', { title: 'Соседний проект' })]);
  const { status, text } = pages.page('/project/p-1', ORIGIN);
  assert.equal(status, 200);
  for (const part of ['<title>Лесной свет — игра (Web) · dotop</title>', '<link rel="canonical" href="https://dotop.app/project/p-1">', 'og:image" content="https://dotop.app/uploads/i-1.jpg"', '<h1>Лесной свет</h1>', 'Собирай светлячков.', '<li><b>Светлячки</b></li>', 'Новая поляна · 0.2', 'Стало светлее', 'href="/project/p-2"', 'href="/#/project/p-1"', 'Ника (@nika)']) assert.ok(text.includes(part), part);
  const [game, trail] = data(text);
  assert.deepEqual([game['@type'], game.name, game.offers.price, game.aggregateRating.ratingValue, trail['@type']], ['VideoGame', 'Лесной свет', '0', 4, 'BreadcrumbList']);
  // What players write stays in the app: their names and words are not put into search results.
  assert.doesNotMatch(text, /Личное мнение/);
});

test('what an author writes stays text, and only web links become links', () => {
  const { text } = site([post('p-1', { title: '</script><script>alert(1)</script>', summary: '<img src=x onerror=alert(2)>', links: ['javascript:alert(3)', 'https://example.com/a"b'], demo: 'javascript:alert(4)', images: ['https://evil.example/x.png'], page: [{ type: 'button', url: 'javascript:alert(5)', label: 'Жми' }] })]).page('/project/p-1', ORIGIN);
  assert.doesNotMatch(text, /<script>alert|<img src=x|javascript:|evil\.example/);
  assert.equal(data(text)[0].name, '</script><script>alert(1)</script>');
});

test('nothing on the pages is hidden from people or written for machines only', () => {
  const pages = site([post('p-1')]);
  for (const address of ['/about', '/en/about', '/steam', '/en/steam', '/ai', '/en/ai', '/help', '/en/help', '/projects', '/en/projects', '/project/p-1', '/en', '/en/project/p-1', ...Object.keys(guides).flatMap(id => [`/${id}`, `/en/${id}`])]) {
    const { text } = pages.page(address, ORIGIN);
    assert.doesNotMatch(text, /display:\s*none|visibility:\s*hidden|font-size:\s*0|opacity:\s*0[^.]|text-indent:\s*-|ignore (?:all|previous)/i, address);
    assert.match(text, /<h1>/, address);
  }
});

test('the English pages have no Russian left, and each names its pair', () => {
  const pages = site([]);
  for (const id of ['about', 'steam', 'ai', 'help', 'projects', ...Object.keys(guides)]) {
    const { text } = pages.page(`/en/${id}`, ORIGIN);
    assert.deepEqual(text.replace('>Русский<', '><').match(/[^<>]*[А-Яа-яЁё][^<>]*/g), null, id);
    assert.ok(text.includes(`hreflang="ru" href="${ORIGIN}/${id}"`) && pages.page(`/${id}`, ORIGIN).text.includes(`hreflang="en" href="${ORIGIN}/en/${id}"`), id);
  }
});

test('the home page and the posts have an English side, shown to every country without a page of its own', () => {
  const pages = site([post('p-1'), post('p-2', { title: 'Blob Hop', summary: 'Jump over spikes', description: '', tags: [] })]);
  const pair = (ru, en) => [`hreflang="ru" href="${ORIGIN}${ru}"`, `hreflang="en" href="${ORIGIN}${en}"`, `hreflang="x-default" href="${ORIGIN}${en}"`];
  const home = pages.page('/en', ORIGIN).text;
  assert.match(home, /<html lang="en">[\s\S]*<title>dotop — games, apps and tools[\s\S]*og-en\.png/);
  assert.ok(home.includes('href="/en/project/p-2"') && Object.keys(guides).every(id => home.includes(`href="/en/${id}"`)));
  const shell = pages.shell('<!-- pages: head --><!-- pages: body -->', ORIGIN);
  for (const text of [home, shell]) for (const line of pair('/', '/en')) assert.ok(text.includes(line), line);
  const english = pages.page('/en/project/p-2', ORIGIN).text;
  for (const text of [english, pages.page('/project/p-2', ORIGIN).text]) for (const line of pair('/project/p-2', '/en/project/p-2')) assert.ok(text.includes(line), line);
  for (const part of ['<title>Blob Hop — game (Web) · dotop</title>', `<link rel="canonical" href="${ORIGIN}/en/project/p-2">`, 'href="/#/project/p-2">Open in dotop', '<th>Price</th><td>Free</td>']) assert.ok(english.includes(part), part);
  // Everything around the words of an author is in English: only another author's title is not.
  assert.deepEqual(english.replace('>Русский<', '><').match(/[^<>"]*[А-Яа-яЁё][^<>"]*/g)?.filter(text => !/Лесной свет|Тихая игра|Ника/.test(text)) || [], []);
  assert.equal(pages.page('/en/project/none', ORIGIN).status, 404);
  const map = pages.page('/sitemap.xml', ORIGIN).text;
  for (const address of ['/en', '/en/project/p-1', '/find-playtesters', '/en/release-on-steam']) assert.ok(map.includes(`<loc>${ORIGIN}${address}</loc>`), address);
  assert.ok(pages.marks(ORIGIN)['/en/project/p-1'] && pages.marks(ORIGIN)['/en']);
});

test('every guide answers in both languages, and its questions are on the page as well as in its data', () => {
  const pages = site([]);
  for (const id of Object.keys(guides)) for (const [lang, address] of [['ru', `/${id}`], ['en', `/en/${id}`]]) {
    const { text } = pages.page(address, ORIGIN);
    assert.doesNotMatch(text, /undefined|\[object/, address);
    const faq = data(text).find(item => item['@type'] === 'FAQPage');
    assert.ok(faq.mainEntity.length >= 3 && faq.mainEntity.every(item => text.includes(`<h3>${item.name.replace(/'/g, '&#39;')}</h3>`)), address);
    assert.ok(text.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<[^>]+>/g, ' ').split(/\s+/).length > 380, `${address} says too little`);
    assert.equal((text.match(/<h1>/g) || []).length, 1, lang);
  }
});

test('robots.txt opens the site and names the map; the map holds public posts only', () => {
  const pages = site([post('p-1', { updatedAt: 9000 }), post('p-held'), post('p-demo', { ownerId: 'demo' })], ['p-held']);
  const robots = pages.page('/robots.txt', ORIGIN).text;
  assert.match(robots, /User-agent: \*\nAllow: \/\n/);
  assert.match(robots, /Sitemap: https:\/\/dotop\.app\/sitemap\.xml/);
  assert.doesNotMatch(robots, /Disallow: \/(?:api|assets|uploads|project)?\/?\n/);
  const map = pages.page('/sitemap.xml', ORIGIN).text;
  assert.ok(map.includes('<loc>https://dotop.app/project/p-1</loc><lastmod>1970-01-01T00:00:09.000Z</lastmod>') && map.includes('<loc>https://dotop.app/en/about</loc>'));
  assert.doesNotMatch(map + pages.page('/llms.txt', ORIGIN).text + pages.page('/projects', ORIGIN).text, /p-held|p-demo/);
  const gone = pages.page('/project/p-held', ORIGIN);
  assert.equal(gone.status, 404);
  assert.match(gone.text, /name="robots" content="noindex"/);
  assert.equal(pages.page('/feed', ORIGIN), null);
});

test('search engines are told once about a new page, again when it changes and when it is gone', async () => {
  const D = {};
  const asked = [];
  let marks = { '/': 'a', '/project/p-1': '1' };
  let ok = true;
  const now = createIndexNow({ D, save: () => {}, origin: ORIGIN, marks: () => marks, fetchFn: async (url, options) => { asked.push(JSON.parse(options.body)); return { ok, status: ok ? 200 : 429 }; } });
  await now.sync();
  assert.deepEqual(asked[0], { host: 'dotop.app', key: now.key, keyLocation: `${ORIGIN}/${now.key}.txt`, urlList: [`${ORIGIN}/`, `${ORIGIN}/project/p-1`] });
  await now.sync();
  assert.equal(asked.length, 1);
  marks = { '/': 'a', '/project/p-2': '1' };
  ok = false;
  await now.sync();
  ok = true;
  await now.sync();
  assert.deepEqual(asked.slice(1).map(item => item.urlList), Array(2).fill([`${ORIGIN}/project/p-2`, `${ORIGIN}/project/p-1`]));
  assert.deepEqual(D.indexNow.sent, marks);
});

test('the server: text at /, the open pages, a policy that lets the one script run, data kept out of search', async () => {
  const port = 6600 + Math.floor(Math.random() * 50); // apart from every other suite (4600–6599)
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-pages-'));
  const told = [];
  const engine = http.createServer((request, response) => { let body = ''; request.on('data', part => { body += part; }).on('end', () => { told.push(JSON.parse(body)); response.end(); }); });
  await new Promise(resolve => engine.listen(0, '127.0.0.1', resolve));
  const server = spawn(process.execPath, ['server/index.mjs'], { cwd: fileURLToPath(new URL('../', import.meta.url)), stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', PUBLIC_URL: ORIGIN, INDEXNOW_URL: `http://127.0.0.1:${engine.address().port}/`, INDEXNOW_WAIT: '50' } });
  const get = (address, options) => fetch(`http://127.0.0.1:${port}${address}`, { redirect: 'manual', ...options });
  try {
    await new Promise((resolve, reject) => { server.stdout.on('data', part => { if (String(part).includes('dotop: http')) resolve(); }); server.on('exit', reject); });
    const home = await (await get('/')).text();
    assert.match(home, /<div class="plain"><h1>dotop — игры/);
    for (const [name, code] of Object.entries(SITE_CODES)) if (code) assert.ok(home.includes(`<meta name="${name}" content="${code}">`), name);
    assert.ok(home.includes(`<link rel="canonical" href="${ORIGIN}/">`) && home.includes('href="/projects"') && !home.includes('<!-- pages:'));
    const project = await get('/project/forest-light');
    assert.equal(project.status, 200);
    const script = /<script>(.*?)<\/script>/s.exec(await project.text())[1];
    assert.ok(project.headers.get('content-security-policy').includes(`'sha256-${createHash('sha256').update(script).digest('base64')}'`));
    assert.equal((await get('/project/forest-light', { headers: { 'if-none-match': project.headers.get('etag') } })).status, 304);
    assert.equal((await get('/project/none')).status, 404);
    assert.deepEqual([(await get('/en')).status, (await get('/en/')).headers.get('location'), (await get('/og-en.png')).status], [200, '/en', 200]);
    assert.equal((await get('/en/project/forest-light')).status, 200);
    assert.equal((await get('/en/')).headers.get('cache-control'), 'no-cache');
    assert.match((await get('/robots.txt')).headers.get('content-type'), /^text\/plain/);
    assert.match((await get('/sitemap.xml')).headers.get('content-type'), /^application\/xml/);
    assert.equal((await get('/api/ping')).headers.get('x-robots-tag'), 'noindex');
    for (let at = 0; at < 60 && !told.length; at += 1) await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(told[0].urlList.includes(`${ORIGIN}/about`));
    assert.equal(await (await get(new URL(told[0].keyLocation).pathname)).text(), told[0].key);
  } finally {
    server.kill();
    await new Promise(resolve => (server.exitCode === null && server.signalCode === null ? server.once('exit', resolve) : resolve()));
    engine.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});
