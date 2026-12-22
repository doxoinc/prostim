// dotop service worker: shows push notifications, opens the right page when one is tapped, and keeps
// the app shell and pictures in a cache, so the site opens fast and survives a bad connection.
// Pages always come from the network first, so a deploy is picked up on the next visit; the code of a page is
// named by its contents (/assets/…, server/assets.mjs), so what is kept is never out of date.

const SHELL_CACHE = 'prostim-shell-v13';
const ASSET_CACHE = 'dotop-assets';
const MEDIA_CACHE = 'prostim-media';
const MEDIA_LIMIT = 240;
const SHELL = ['/', '/isolate.js', '/start.js', '/start.css', '/styles.css', '/app.js', '/data.js', '/icons.js', '/state.js', '/page.js', '/chat.js', '/ads.js', '/looks.js', '/social.js', '/ecosystem.js', '/trust.js', '/timeline.js', '/recommend.js', '/compress.js', '/help.js', '/i18n.js', '/morph.js', '/hud.js', '/touch.js', '/bars.js', '/publisher.js', '/lock.js', '/clock.js', '/mini.js', '/phone-files.js', '/phone.js', '/manifest.webmanifest', '/icon-192.png', '/badge-96.png'];

// Filled in by the server: every file of this version, and the ones a page cannot start without.
const ASSETS = [];
const ASSETS_FIRST = [];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL)).catch(() => {}));
  event.waitUntil(caches.open(ASSET_CACHE).then(async cache => {
    for (const url of ASSETS_FIRST) if (!(await cache.match(url))) await cache.add(url);
  }).catch(() => {}));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('prostim-shell') && key !== SHELL_CACHE) await caches.delete(key);
    // The files of the versions before: the server still has them for a page that is open since then.
    if (ASSETS.length) {
      const cache = await caches.open(ASSET_CACHE);
      for (const request of await cache.keys()) if (!ASSETS.includes(new URL(request.url).pathname)) await cache.delete(request);
    }
    await self.clients.claim();
  })());
});

/* A page of dotop: from the network, so a new version is there on the next visit, but never a blank screen while
   waiting for it. A connection that does not answer within PAGE_WAIT, and a server that is starting again (502, 503,
   504 from the network in front of it), get the page kept from the last visit: the app inside asks for the data
   itself, and goes on asking.

   The page is kept as / or /app: the same page, but /app comes with the headers of a cross-origin isolated page
   (src/isolate.js), and a page offline keeps the ones it was opened with. A browser whose Linux runs on several
   CPUs (src/linux.js leaves ISOLATE_MARK here) gets those headers at / at once, instead of opening / only to be
   sent on to /app: two pages, one after another, with a white moment before each. */
const PAGE_WAIT = 1500;
const FLAG_CACHE = 'dotop-flags';
const ISOLATE_MARK = '/isolate-pages';

async function pageFirst(event) {
  const { request } = event;
  const { pathname } = new URL(request.url);
  const cache = await caches.open(SHELL_CACHE);
  const isolated = pathname === '/app' || (pathname === '/' && Boolean(await caches.open(FLAG_CACHE).then(flags => flags.match(ISOLATE_MARK)).catch(() => null)));
  const page = isolated ? '/app' : '/';
  const kept = async () => (await cache.match(page, { ignoreSearch: true })) || (isolated ? await cache.match('/', { ignoreSearch: true }) : undefined);
  const fresh = (isolated && pathname === '/' ? fetch('/app', { credentials: 'same-origin' }) : fetch(request)).then(response => {
    if (response.ok && response.type === 'basic') cache.put(page, response.clone()).catch(() => {});
    return response;
  });
  // Also when the kept page has answered: the new one is for the next visit.
  event.waitUntil(fresh.catch(() => {}));
  const late = new Promise(resolve => setTimeout(resolve, PAGE_WAIT));
  try {
    const first = await Promise.race([fresh, late]);
    if (first && first.status < 500) return first;
    return (await kept()) || first || await fresh;
  } catch (error) {
    const cached = await kept();
    if (cached) return cached;
    throw error;
  }
}

async function networkFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

async function assetFirst(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request.url);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request.url, response.clone()).catch(() => {});
  return response;
}

// Uploaded pictures never change under the same name, so the cache answers first.
async function cacheFirst(request) {
  const cache = await caches.open(MEDIA_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone()).catch(() => {});
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - MEDIA_LIMIT))) await cache.delete(key);
  }
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  // A preview of a person's project (/preview/…) is never cached: it is their computer answering, live. The Linux
  // of a phone's page (/vendor/unkernel/…, src/linux.js) is large and versioned: the browser's own cache keeps it.
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/preview/') || url.pathname.startsWith('/vendor/unkernel/') || url.pathname === '/sw.js' || url.pathname === '/agent.mjs' || url.pathname === '/runner.html' || url.pathname === '/runner-isolated.html') return;
  if (url.pathname.startsWith('/uploads/')) {
    if (/\.(jpe?g|png|webp|gif)$/i.test(url.pathname)) event.respondWith(cacheFirst(request));
    return;
  }
  if (url.pathname.startsWith('/assets/')) return event.respondWith(assetFirst(request));
  if (request.mode === 'navigate' && ['/', '/app', '/index.html'].includes(url.pathname)) return event.respondWith(pageFirst(event));
  event.respondWith(networkFirst(request));
});

/* Push */

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil((async () => {
    if (Number.isFinite(data.badge) && self.navigator.setAppBadge) await self.navigator.setAppBadge(data.badge).catch(() => {});
    await self.registration.showNotification(data.title || 'dotop', {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      lang: 'ru',
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: data.url || '/#/activity' }
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (open) {
      await open.focus();
      open.postMessage({ type: 'open', url: target });
      return;
    }
    await self.clients.openWindow(target);
  })());
});

// The browser rotated the subscription: hand the new one to the server under the same account.
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    const key = event.oldSubscription?.options?.applicationServerKey;
    const subscription = event.newSubscription || (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
    if (!subscription) return;
    await fetch('/api/push/subscribe', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...subscription.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
  })());
});
