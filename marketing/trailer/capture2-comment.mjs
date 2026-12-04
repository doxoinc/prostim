// The player's side of the second cut, filmed after capture2.mjs on the same server: Мира opens «Кадр», goes down
// to the comments, types the bug she found and sends it. The comment seed2.mjs wrote for her goes first (she may
// delete her own), so the one she sends is the only one. The shots go to shots2/, the places of the composer, its
// send button and the new comment are added to shots2/capture.json under rects.comment.
import { readFile, writeFile } from 'node:fs/promises';
import { launch, herePath, sleep } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
const TEXT = 'Нашла баг: экспорт обрезает тень, если она снизу';
const ids = JSON.parse(await readFile(herePath('shots2/seed.json'), 'utf8'));
const passwords = JSON.parse(await readFile(herePath('.accounts.json'), 'utf8'));
const W = 390, H = 797;

const browser = await launch();
const page = await browser.newPage();
await page.setBypassServiceWorker(true);
await page.emulate({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', viewport: { width: W, height: H, deviceScaleFactor: 3, isMobile: true, hasTouch: true } });
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
await page.goto(BASE + '/', { waitUntil: 'networkidle2' });
const login = await page.evaluate(async (who, password) => (await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: who, password }) })).status, 'mira', passwords.mira);
if (login !== 200) throw new Error(`login: ${login}`);
await page.reload({ waitUntil: 'networkidle2' });

const settle = async (ms = 900) => { await page.waitForNetworkIdle({ idleTime: 400, timeout: 8000, concurrency: 2 }).catch(() => {}); await sleep(ms); };
const skipPicker = () => page.evaluate(() => { const skip = [...document.querySelectorAll('#modal[open] button')].find(button => button.textContent.trim() === 'Пропустить'); skip?.click(); return Boolean(skip); });
const style = css => page.evaluate(text => { let tag = document.querySelector('#capture-style'); if (!tag) { tag = document.createElement('style'); tag.id = 'capture-style'; document.head.append(tag); } tag.textContent = text; }, css);
const calm = '#toast, .ptr, .mode-scrim, .skip-link, .boost-glow, .boost-next { display: none !important; } * { caret-color: transparent !important; } #modal .rail { display: none !important; }';
const shot = async name => { await page.screenshot({ path: herePath(`shots2/${name}.png`) }); console.log('shot', name); };
const box = selector => page.evaluate(target => {
  const element = document.querySelector(target);
  const rect = element?.getBoundingClientRect();
  return rect && rect.width ? { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 } : null;
}, selector);

// A new account first meets the interests picker.
if (await skipPicker()) await sleep(800);
await page.goto(`${BASE}/#/feed`, { waitUntil: 'networkidle2' });
await settle(600);
const openPost = async () => { await page.goto(`${BASE}/#/project/${ids.kadr}`, { waitUntil: 'networkidle2' }); await settle(1600); await style(calm); };
await openPost();
await shot('post-top-player');

// Down to the comments, newest first, so the one she sends lands on top.
const toComments = async () => {
  await page.evaluate(() => { const modal = document.querySelector('#modal'); const zone = modal.querySelector('.comments-zone') || modal.querySelector('.comments'); modal.scrollTop += zone.getBoundingClientRect().top - 64; });
  await settle(700);
};
await toComments();
// Her earlier comment with the same words, from the seed or from a run before, goes.
const removed = await page.evaluate(async (text, project) => {
  const ids = [...document.querySelectorAll('#modal .comments .comment')].filter(node => node.textContent.includes(text)).map(node => node.querySelector('[data-action="comment-menu"]')?.dataset.id).filter(Boolean);
  for (const id of ids) { const response = await fetch(`/api/projects/${project}/comments/${id}`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: '{}' }); if (!response.ok) throw new Error(`delete ${id}: ${response.status}`); }
  return ids.length;
}, TEXT, ids.kadr);
if (removed) { await page.reload({ waitUntil: 'networkidle2' }); await settle(1600); await style(calm); await toComments(); }
console.log('removed', removed);
const newest = await page.evaluate(() => { const button = [...document.querySelectorAll('#modal [data-action="comment-sort"]')].find(element => element.textContent.trim() === 'Новые'); button?.click(); return Boolean(button); });
if (!newest) throw new Error('comments: no «Новые» sort');
await settle(700);
await toComments();
await shot('comment-list');
const rects = { composer: await box('#modal #comment-form'), field: await box('#modal #comment-form input[name="text"]'), list: await box('#modal .comments') };

await page.focus('#modal #comment-form input[name="text"]');
await page.keyboard.type(TEXT, { delay: 8 });
await settle(500);
await shot('comment-typed');
rects.typedField = await box('#modal #comment-form input[name="text"]');
// The field's own type, so the cut can type the text over this frame letter by letter.
rects.fieldStyle = await page.evaluate(() => { const style = getComputedStyle(document.querySelector('#modal #comment-form input[name="text"]')); return { color: style.color, fontSize: style.fontSize, fontWeight: style.fontWeight, paddingLeft: style.paddingLeft }; });
rects.send = await page.evaluate(() => {
  const form = document.querySelector('#modal #comment-form');
  const button = form.querySelector('button[type="submit"]') || [...form.querySelectorAll('button')].pop();
  const rect = button.getBoundingClientRect();
  return { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 };
});

await page.evaluate(() => { const form = document.querySelector('#modal #comment-form'); form.requestSubmit(); });
await settle(1400);
await toComments();
await shot('comment-sent');
rects.posted = await page.evaluate(text => {
  const element = [...document.querySelectorAll('#modal .comments .comment, #modal .comments [class*="comment"]')].find(node => node.textContent.includes(text) && node.getBoundingClientRect().height < 260);
  const rect = element?.getBoundingClientRect();
  return rect ? { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 } : null;
}, TEXT);
console.log(rects);

const capture = JSON.parse(await readFile(herePath('shots2/capture.json'), 'utf8'));
capture.rects.comment = rects;
await writeFile(herePath('shots2/capture.json'), JSON.stringify(capture, null, 2));
await browser.close();
