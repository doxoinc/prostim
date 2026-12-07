import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

// src/isolate.js, the classic script at the top of the page: it moves a browser whose Linux runs on several CPUs to
// /app (the same page, cross-origin isolated), and there asks again, the CORS way, for a picture from another site.
const source = await readFile(new URL('../src/isolate.js', import.meta.url), 'utf8');

function page({ path = '/', isolated = false, flag = null, tried = null } = {}) {
  const moved = [];
  const local = new Map(flag ? [['dotop-isolate', flag]] : []);
  const session = new Map(tried ? [['dotop-isolate-at', String(tried)]] : []);
  const listeners = {};
  const context = {
    location: { pathname: path, search: '?ref=x', hash: '#/ai', href: `https://dotop.app${path}?ref=x#/ai`, origin: 'https://dotop.app', replace: url => moved.push(url) },
    localStorage: { getItem: key => local.get(key) ?? null },
    sessionStorage: { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, value) },
    document: { addEventListener: (name, listener, capture) => { listeners[name] = { listener, capture }; } },
    URL,
    crossOriginIsolated: isolated
  };
  context.self = context;
  runInNewContext(source, context);
  return { moved, listeners, context, session };
}

function picture(src) {
  const attributes = new Map();
  return { tagName: 'IMG', crossOrigin: null, currentSrc: src, src, hasAttribute: name => attributes.has(name), setAttribute: (name, value) => attributes.set(name, value) };
}

test('a browser whose Linux runs on several CPUs goes from / to /app, keeping the address, once in a while at most', () => {
  assert.deepEqual(page().moved, [], 'a browser that never ran it stays');
  const going = page({ flag: '1' });
  assert.deepEqual(going.moved, ['/app?ref=x#/ai']);
  assert.equal(going.context.dotopMoving, true, 'the app does not start on the page that leaves');
  assert.ok(Number(going.session.get('dotop-isolate-at')) > 0);
  assert.deepEqual(page({ flag: '1', tried: Date.now() - 2000 }).moved, [], 'an /app that came back here does not loop');
  assert.deepEqual(page({ flag: '1', tried: Date.now() - 60000 }).moved, ['/app?ref=x#/ai']);
  assert.deepEqual(page({ flag: '1', path: '/app' }).moved, [], 'at /app already, even where the browser did not isolate it');
  assert.deepEqual(page({ flag: '1', isolated: true }).moved, []);
  assert.deepEqual(page({ flag: '1', path: '/lab/background.html' }).moved, []);
});

test('an isolated page asks again, the CORS way, for a picture from another site that it refused', () => {
  assert.equal(page().listeners.error, undefined, 'the page at / loads pictures as before');
  const { listeners } = page({ path: '/app', isolated: true });
  assert.equal(listeners.error.capture, true, 'a picture\'s error does not bubble: caught on the way down');
  const steam = picture('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/570/header.jpg');
  listeners.error.listener({ target: steam });
  assert.equal(steam.crossOrigin, 'anonymous', 'asked again with CORS');
  steam.crossOrigin = 'anonymous';
  listeners.error.listener({ target: steam });
  assert.ok(steam.hasAttribute('data-cors'), 'once: a site that does not allow it stays refused');
  const own = picture('https://dotop.app/uploads/a.jpg');
  listeners.error.listener({ target: own });
  assert.equal(own.crossOrigin, null, 'a picture of dotop itself was not refused for that');
  const script = { tagName: 'SCRIPT', crossOrigin: null };
  listeners.error.listener({ target: script });
  assert.equal(script.crossOrigin, null);
});
