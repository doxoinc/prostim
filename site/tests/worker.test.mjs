// The way a page of dotop comes to the screen: the service worker (src/sw.js) never leaves it blank while the network
// is slow or the server is starting again, and the script in the head holds nothing up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const read = name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8');
const [worker, start, isolate] = await Promise.all([read('sw.js'), read('start.js'), read('isolate.js')]);
const answer = (text, status = 200) => ({ text, status, ok: status < 400, type: 'basic', clone() { return this; } });

// A browser with what it kept (`kept`: cache name → address → answer) and a network that does what `network` says.
function browser({ kept = {}, network }) {
  const stores = new Map(Object.entries(kept).map(([name, files]) => [name, new Map(Object.entries(files))]));
  const asked = [];
  const listeners = {};
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const files = stores.get(name);
    const key = request => (typeof request === 'string' ? request : new URL(request.url).pathname);
    return { match: async request => files.get(key(request)), put: async (request, response) => { files.set(key(request), response); }, delete: async request => files.delete(key(request)), keys: async () => [] };
  };
  const context = {
    URL, Response, Promise, console,
    setTimeout: work => setTimeout(work, 30), // PAGE_WAIT, made short
    caches: { open, keys: async () => [...stores.keys()], delete: async name => stores.delete(name) },
    fetch: request => { const url = typeof request === 'string' ? request : new URL(request.url).pathname; asked.push(url); return network(url); },
    location: { origin: 'https://dotop.app' },
    addEventListener: (name, listener) => { listeners[name] = listener; }
  };
  context.self = context;
  vm.runInNewContext(worker, context);
  const visit = path => new Promise((resolve, reject) => {
    let given = false;
    const waits = [];
    listeners.fetch({
      request: { url: `https://dotop.app${path}`, method: 'GET', mode: 'navigate', headers: new Headers() },
      respondWith: value => { given = true; Promise.resolve(value).then(async response => { resolve({ response, later: () => Promise.all(waits) }); }, reject); },
      waitUntil: value => waits.push(value)
    });
    if (!given) reject(new Error(`${path} is left to the network`));
  });
  return { visit, asked, stores };
}
const shell = worker.match(/SHELL_CACHE = '([^']+)'/)[1];
const slow = (value, time = 120) => new Promise(resolve => setTimeout(() => resolve(value), time));

test('a page comes from the network, and is kept for the next visit', async () => {
  const { visit, stores } = browser({ kept: { [shell]: { '/': answer('old') } }, network: async () => answer('new') });
  const { response, later } = await visit('/');
  await later();
  assert.equal(response.text, 'new');
  assert.equal(stores.get(shell).get('/').text, 'new');
});

test('a slow network, a restarting server and no network at all show the kept page, not a blank one', async () => {
  const late = browser({ kept: { [shell]: { '/': answer('old') } }, network: () => slow(answer('new')) });
  const first = await late.visit('/');
  assert.equal(first.response.text, 'old');
  await first.later();
  assert.equal(late.stores.get(shell).get('/').text, 'new', 'the new version waits for the next visit');

  const down = browser({ kept: { [shell]: { '/': answer('old') } }, network: async () => answer('bad gateway', 502) });
  assert.equal((await down.visit('/')).response.text, 'old');
  assert.equal(down.stores.get(shell).get('/').text, 'old', 'an error is not kept');

  const offline = browser({ kept: { [shell]: { '/': answer('old') } }, network: async () => { throw new TypeError('offline'); } });
  assert.equal((await offline.visit('/')).response.text, 'old');
});

test('a first visit has nothing kept: it waits for the network, whatever it says', async () => {
  assert.equal((await browser({ network: () => slow(answer('new')) }).visit('/')).response.text, 'new');
  assert.equal((await browser({ network: async () => answer('bad gateway', 502) }).visit('/')).response.status, 502);
  await assert.rejects(browser({ network: async () => { throw new TypeError('offline'); } }).visit('/'), /offline/);
});

test('a browser whose Linux runs on several CPUs gets the isolated page at / at once', async () => {
  const marked = browser({ kept: { [shell]: {}, 'dotop-flags': { '/isolate-pages': answer('1') } }, network: async url => answer(url) });
  const { response, later } = await marked.visit('/');
  await later();
  assert.equal(response.text, '/app');
  assert.deepEqual(marked.asked, ['/app'], 'one page, not one after another');
  assert.ok(marked.stores.get(shell).has('/app') && !marked.stores.get(shell).has('/'));
  assert.equal((await browser({ network: async url => answer(url) }).visit('/')).response.text, '/');
});

test('the wish for an isolated page is left for the service worker, and taken back', async () => {
  for (const flag of ['1', null]) {
    const calls = [];
    const flags = { put: async key => { calls.push(['put', key]); }, delete: async key => { calls.push(['delete', key]); } };
    const context = { location: { pathname: '/app', search: '', hash: '', href: 'https://dotop.app/app' }, localStorage: { getItem: () => flag }, sessionStorage: { getItem: () => null, setItem() {} }, document: { addEventListener() {} }, caches: { open: async name => { assert.equal(name, 'dotop-flags'); return flags; } }, isSecureContext: true, Response, URL };
    context.self = context;
    vm.runInNewContext(isolate, context);
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.deepEqual(calls, [[flag ? 'put' : 'delete', '/isolate-pages']]);
  }
});

test('the web font does not hold the first screen up, and nothing slides into place on it', () => {
  const marks = new Map();
  const added = [];
  const element = () => ({ setAttribute() {}, style: {}, appendChild() {} });
  const context = {
    location: { hash: '#/feed', search: '', pathname: '/' }, localStorage: { getItem: () => null }, navigator: { language: 'ru', languages: ['ru'] },
    matchMedia: () => ({ matches: false }), addEventListener() {}, setTimeout,
    document: { documentElement: { setAttribute: (name, value) => marks.set(name, value), classList: { add() {} }, style: { setProperty() {} } }, createElement: element, head: { appendChild: node => added.push(node) }, querySelector: () => null, getElementById: () => null, addEventListener() {} }
  };
  context.window = context.self = context;
  vm.runInNewContext(start, context);
  const font = added.find(node => /fonts\.googleapis/.test(node.href || ''));
  assert.equal(font.media, 'print', 'Safari shows nothing until a stylesheet for the screen has come');
  font.onload();
  assert.equal(font.media, 'all');
  assert.equal(marks.get('data-booting'), '');
});
