// The page put together for the live server: files named by their contents, a page that needs one round trip, a
// policy that allows exactly the script inside it, and the files of an older version still at their address.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { brotliDecompressSync } from 'node:zlib';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const src = path.join(root, 'src');
const port = 6550 + Math.floor(Math.random() * 50); // apart from every other suite (4600–6549)
let server;
let dataDir;

// http.get, not fetch: the bytes on the wire are checked as they are.
const get = (url, headers = {}) => new Promise((resolve, reject) => {
  http.get(`http://127.0.0.1:${port}${url}`, { headers }, response => {
    const parts = [];
    response.on('data', part => parts.push(part)).on('end', () => resolve({ status: response.statusCode, headers: response.headers, bytes: Buffer.concat(parts), text: Buffer.concat(parts).toString() }));
  }).on('error', reject);
});

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-assets-'));
  await mkdir(path.join(dataDir, 'assets'));
  await writeFile(path.join(dataDir, 'assets', 'linux-ABCDEFGH.js'), 'export const old = 1;');
  server = spawn(process.execPath, ['server/index.mjs'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', ASSETS: '1' } });
  await new Promise((resolve, reject) => {
    let text = '';
    server.stdout.on('data', part => { text += part; if (text.includes('Страница собрана')) resolve(); if (text.includes('из исходников')) reject(new Error(text)); });
    server.on('exit', () => reject(new Error(text)));
  });
});
test.after(async () => { server.kill(); await new Promise(resolve => (server.exitCode === null && server.signalCode === null ? server.once('exit', resolve) : resolve())); await rm(dataDir, { recursive: true, force: true }); });

test('the page names its files by their contents, and they are kept for a year', async () => {
  const page = await get('/');
  const urls = [...page.text.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map(match => match[1]);
  assert.ok(urls.some(url => /\/app-[A-Z0-9]{8}\.js$/.test(url)) && urls.some(url => /\/styles-[A-Z0-9]{8}\.css$/.test(url)));
  assert.doesNotMatch(page.text, /src="\/app\.js"|href="\/styles\.css"|href="\/start\.css"|src="\/start\.js"|src="\/isolate\.js"/);
  assert.equal(page.headers['cache-control'], 'no-cache');
  for (const url of new Set(urls)) {
    const file = await get(url, { 'accept-encoding': 'br' });
    assert.equal(file.status, 200, url);
    assert.match(file.headers['cache-control'], /max-age=31536000, immutable/);
    assert.ok(brotliDecompressSync(file.bytes).length > file.bytes.length * 2, url);
  }
  // Every part the code loads later is there too.
  const code = (await Promise.all(urls.filter(url => url.endsWith('.js')).map(url => get(url)))).map(file => file.text).join('\n');
  const later = [...code.matchAll(/import\("(?:\.|\/assets)\/([\w-]+\.js)"\)/g)].map(match => match[1]);
  assert.ok(later.some(name => name.startsWith('i18n-en-')) && later.some(name => name.startsWith('linux-')), later.join());
  for (const name of later) assert.equal((await get(`/assets/${name}`)).status, 200, name);
});

test('the policy allows the script inside the page and no other', async () => {
  for (const url of ['/', '/app']) {
    const page = await get(url);
    const scripts = [...page.text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
    assert.equal(scripts.length, 1);
    const policy = page.headers['content-security-policy'];
    assert.ok(policy.includes(`'sha256-${createHash('sha256').update(scripts[0]).digest('base64')}'`));
    assert.doesNotMatch(/script-src[^;]*/.exec(policy)[0], /unsafe-inline/);
    assert.equal(page.headers['cross-origin-opener-policy'], url === '/app' ? 'same-origin' : undefined);
    assert.equal((await get(url, { 'if-none-match': page.headers.etag })).status, 304);
  }
  assert.notEqual((await get('/')).headers.etag, (await get('/app')).headers.etag);
});

test('a page opened before a deploy still finds its files; made-up names and paths do not work', async () => {
  assert.equal((await get('/assets/linux-ABCDEFGH.js')).text, 'export const old = 1;');
  assert.equal((await get('/assets/linux-ZZZZZZZZ.js')).status, 404);
  assert.equal((await get('/assets/..%2Fdb.json')).status, 404);
});

test('the service worker keeps the files of this version', async () => {
  const worker = (await get('/sw.js')).text;
  const assets = JSON.parse(/^const ASSETS = (.*);$/m.exec(worker)[1]);
  const first = JSON.parse(/^const ASSETS_FIRST = (.*);$/m.exec(worker)[1]);
  assert.ok(assets.length > first.length && first.every(url => assets.includes(url)));
  for (const url of assets) assert.equal((await get(url)).status, 200, url);
  new vm.Script(worker);
});

/* src/start.js: what it does before the app is here */
async function start({ hash = '', stored = {}, languages = ['ru-RU'], moving = false } = {}) {
  const asked = [];
  const root = {};
  const added = [];
  const context = {
    location: { hash, protocol: 'https:' }, navigator: { languages }, localStorage: { getItem: key => stored[key] ?? null }, dotopMoving: moving, dotopEnglish: '/assets/en.js',
    document: { documentElement: { setAttribute: (name, value) => { root[name] = value; } }, head: { appendChild: link => added.push(link) }, createElement: () => ({}) },
    fetch: (url, options) => { asked.push([url, options.headers['X-Dotop-Lang']]); return Promise.resolve({}); }, Date, decodeURIComponent, encodeURIComponent
  };
  context.self = context;
  vm.runInNewContext(await readFile(path.join(src, 'start.js'), 'utf8'), context);
  return { asked, root, added, first: context.dotopFirst };
}

test('the first request is asked for at once: the same one the app would send', async () => {
  const feed = await start();
  assert.deepEqual(feed.asked, [['/api/bootstrap?view=feed&inbox=preview', 'ru']]);
  assert.deepEqual([feed.root['data-start'], feed.root['data-theme']], ['feed', 'auto']);
  assert.equal(feed.first.url, feed.asked[0][0]);
  const chat = await start({ hash: '#/inbox/anna%20k', stored: { 'dotop-lang': 'en', 'prostim-theme': 'light' } });
  assert.deepEqual(chat.asked, [['/api/bootstrap?inbox=preview&chat=anna%20k', 'en']]);
  assert.deepEqual([chat.root['data-start'], chat.root['data-theme']], ['page', 'light']);
  assert.ok(chat.added.some(link => link.rel === 'modulepreload' && link.href === '/assets/en.js'));
  assert.deepEqual((await start({ hash: '#/project/p-1', languages: ['de-DE'] })).asked, [['/api/bootstrap?inbox=preview', 'en']]);
  assert.deepEqual((await start({ moving: true })).asked, [], 'a page that moves to /app asks for nothing');
});
