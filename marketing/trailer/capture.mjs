// Films the app for the trailer: screenshots of a phone-sized про.стим (390×797 points at 3×, the screen
// under an iPhone status bar), logged in as the demo author from seed.mjs. Feed cards are taken without the
// top bar and the tab bar, and the bars on their own with a clear background, so the trailer can swipe the
// cards under bars that stay put, as on a phone.
import { readFile, writeFile } from 'node:fs/promises';
import { launch, herePath, sleep } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
const ids = JSON.parse(await readFile(herePath('shots/seed.json'), 'utf8'));
const passwords = JSON.parse(await readFile(herePath('.accounts.json'), 'utf8'));
const W = 390, H = 797;

const browser = await launch();
const page = await browser.newPage();
await page.emulate({
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  viewport: { width: W, height: H, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
});
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
await page.goto(BASE + '/', { waitUntil: 'networkidle2' });
await page.evaluate(async password => {
  const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: 'polaris', password }) });
  if (!response.ok) throw new Error('login failed');
}, passwords.polaris);
await page.reload({ waitUntil: 'networkidle2' });
if (await page.evaluate(() => document.querySelector('#dock')?.textContent.includes('Войти'))) throw new Error('not signed in');

const settle = async (ms = 900) => { await page.waitForNetworkIdle({ idleTime: 400, timeout: 8000, concurrency: 2 }).catch(() => {}); await sleep(ms); };
const shot = async (name, options = {}) => { await page.screenshot({ path: herePath(`shots/${name}.png`), ...options }); console.log('shot', name); };
const style = css => page.evaluate(text => { let tag = document.querySelector('#capture-style'); if (!tag) { tag = document.createElement('style'); tag.id = 'capture-style'; document.head.append(tag); } tag.textContent = text; }, css);
// Where things are on a shot, in points, so the trailer can tap, highlight and zoom at the right spot.
const rects = {};
const measure = async (name, selectors) => {
  rects[name] = await page.evaluate(list => Object.fromEntries(Object.entries(list).map(([key, selector]) => {
    const element = typeof selector === 'string' ? document.querySelector(selector) : null;
    const box = element?.getBoundingClientRect();
    return [key, box ? { x: Math.round(box.x * 10) / 10, y: Math.round(box.y * 10) / 10, w: Math.round(box.width * 10) / 10, h: Math.round(box.height * 10) / 10 } : null];
  })), selectors);
};
// Nothing that comes and goes: toasts, pull-to-refresh, the «next is an ad» hint, the caret.
const calm = '#toast, .ptr, .mode-scrim, .skip-link, .boost-glow, .boost-next { display: none !important; } * { caret-color: transparent !important; }';

await page.goto(BASE + '/#/feed', { waitUntil: 'networkidle2' });
await settle(1500);
await style(calm);

// Feed cards, one by one, without the bars
async function feedTo(id) {
  await page.evaluate(target => {
    const feed = document.querySelector('#feed');
    const item = [...feed.querySelectorAll('.feed-item')].find(element => element.dataset.project === target && !element.dataset.boost);
    feed.style.scrollSnapType = 'none';
    feed.scrollTop = item.offsetTop;
  }, id);
  await settle(1200);
}
for (const [name, id] of [['aurora', ids.aurora], ['drift', ids.drift], ['rhythm', ids.rhythm], ['forest', 'forest-light'], ['shores', 'between-shores']]) {
  await feedTo(id);
  if (name === 'rhythm' && await page.evaluate(() => document.querySelector('#feed .feed-item.in-view [data-action="vote"]')?.getAttribute('aria-pressed') === 'true')) {
    await page.evaluate(() => document.querySelector('#feed .feed-item.in-view [data-action="vote"]').click());
    await sleep(1200);
  }
  await style(`${calm} #topbar, #dock { visibility: hidden !important; } video { visibility: hidden; }`);
  await shot(`card-${name}`);
  if (name === 'aurora') { await style(calm); await shot('feed-aurora'); await measure('feed', { feed: '#feed', topbar: '#topbar', dock: '#dock' }); }
  if (name === 'rhythm') {
    // A second shot after «Поддержать»: the trailer taps there and cuts to the supported state.
    await measure('rhythm', { vote: '#feed .feed-item.in-view [data-action="vote"]', media: '#feed .feed-item.in-view .card-media' });
    await page.evaluate(() => document.querySelector('#feed .feed-item.in-view [data-action="vote"]').click());
    await sleep(1400);
    await shot('card-rhythm-voted');
  }
}

// The bars alone, on a clear background
await feedTo(ids.aurora);
await style(`${calm} #feed { visibility: hidden !important; } html, body { background: transparent !important; }`);
await shot('chrome-feed', { omitBackground: true });
await style(calm);

// The feed as a grid: the corner button, then a two-finger pinch for three columns
await feedTo('forest-light');
await page.evaluate(() => document.querySelector('[aria-label="Лента сеткой"]').click());
await settle(1600);
await shot('grid2');
await measure('grid2', { forest: '#feed-grid .grid-tile[data-id="forest-light"]', aurora: `#feed-grid .grid-tile[data-id="${ids.aurora}"]` });
const cdp = await page.createCDPSession();
const pinch = async (from, to, steps = 14) => {
  const at = gap => [{ x: W / 2 - gap / 2, y: 420, id: 1 }, { x: W / 2 + gap / 2, y: 420, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
  for (let step = 1; step <= steps; step += 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + (to - from) * step / steps) }); await sleep(24); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
await pinch(240, 110);
await settle(1600);
await shot('grid3');
await measure('grid3', { forest: '#feed-grid .grid-tile[data-id="forest-light"]', aurora: `#feed-grid .grid-tile[data-id="${ids.aurora}"]` });
await pinch(110, 240);
await settle(1200);
await pinch(110, 260);
await settle(1600);

// The post: its top, the comments, the author's Steam tab
await page.goto(`${BASE}/#/project/${ids.aurora}`, { waitUntil: 'networkidle2' });
await settle(1600);
await style(calm);
await shot('post-top');
const scrollModalTo = async selector => { await page.evaluate(target => { const modal = document.querySelector('#modal'); const element = modal.querySelector(target); modal.scrollTop += element.getBoundingClientRect().top - 70; }, selector); await settle(800); };
await page.evaluate(() => document.querySelector('#modal .hub [data-tab="steam"]')?.click());
await settle(800);
await scrollModalTo('.hub');
await shot('post-hub');
await measure('hub', { text: '#modal .hub [data-item="text"]', ring: '#modal .hub .ready-ring', check: '#modal .hub .ready-group h4' });
await page.evaluate(() => document.querySelector('#modal .hub [data-item="text"]').click());
await sleep(1200);
await shot('post-hub-after');
await page.evaluate(() => document.querySelector('#modal .hub [data-item="text"]').click());
await sleep(800);
await page.evaluate(() => document.querySelector('#modal .hub [data-tab="feed"]')?.click());
await settle(600);
await scrollModalTo('.comments-zone');
await shot('post-comments');
await measure('comments', { first: '#modal .comment:nth-of-type(1)', second: '#modal .comment:nth-of-type(2)', third: '#modal .comment:nth-of-type(3)', zone: '#modal .comments-zone' });
rects.comments.rows = await page.evaluate(() => [...document.querySelectorAll('#modal .comment')].slice(0, 4).map(row => { const box = row.getBoundingClientRect(); return { x: box.x, y: box.y, w: box.width, h: box.height, text: row.textContent.slice(0, 40) }; }));

// ИИ-мир and Steam
await page.goto(`${BASE}/#/ai`, { waitUntil: 'networkidle2' });
await settle(1500);
await style(calm);
await shot('ai');
await page.goto(`${BASE}/#/steam`, { waitUntil: 'networkidle2' });
await settle(1500);
await style(calm);
await shot('steam');

await writeFile(herePath('shots/capture.json'), JSON.stringify({ width: W, height: H, scale: 3, at: new Date().toISOString(), rects }, null, 2));
await browser.close();
