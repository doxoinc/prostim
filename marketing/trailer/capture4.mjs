// Films the fourth cut (trailer4.html) into shots4/<lang>/ (LANG4=ru|en): a phone-sized dotop (390×797 points at 3×)
// on the local server seed4.mjs filled, in the cut's language (the site's own English version for en). Runs once on
// a fresh seed: the comment, the sorting, the task and the update happen for real.
//   1. Мира: feed cards without the bars and the bars apart; the grid in two and three columns, and the whole grid
//      down to «Кадр» as one tall picture for the quick run; the post from its top down to its comments as one tall
//      picture; her comment typed and sent.
//   2. Кирилл: ИИ-мир's «Отзывы» of «Кадр» before the sorting (the cut draws the list over it), the real sorting by
//      the server's cheap model (fake-model.mjs, on AI_COMPAT_URL), the bugs as one task to the folder on his iPhone.
//      The phone speaks through its token as the page's agent does (phone.js), so the task's steps arrive as Claude
//      Code in its Linux would send them — no model, no account. The task with its diffs, then done.
//   4. The Linux layer of «ИИ-мир → Подключить → Этот телефон»: its cards; the later states of Claude Code's card are
//      the layer's own markup set on the page (nothing boots, downloads or signs in here).
//   3. «Опубликовать как обновление»: the form, Исправления 2.0.1 with a capsule; published; Мира's card carries it.
// Where things are goes to shots4/<lang>/capture.json.
//   LANG4=en node capture4.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { launch, here, herePath, sleep } from './chrome.mjs';
import { TEXT } from './timeline4.js';

const LANG = process.env.LANG4 === 'en' ? 'en' : 'ru';
const en = LANG === 'en';
const L = (ru, english) => (en ? english : ru);
const DIR = `shots4/${LANG}/`;
const text = TEXT[LANG];
const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4199';
const seed = JSON.parse(await readFile(herePath(`${DIR}seed.json`), 'utf8'));
const { ids, passwords } = seed;
const W = 390, H = 797;
const phone = {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  viewport: { width: W, height: H, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
};

const browser = await launch();
async function withoutSamples(tab) {
  await tab.setBypassServiceWorker(true);
  await tab.setRequestInterception(true);
  tab.on('request', async request => {
    if (new URL(request.url()).pathname !== '/data.js') { request.continue(); return; }
    const source = await (await fetch(request.url())).text();
    const body = source.replace(/export const demoProjects = \[[\s\S]*?\n\];\n/, 'export const demoProjects = [];\n');
    if (body === source) throw new Error('data.js: no demoProjects to empty');
    request.respond({ status: 200, contentType: 'text/javascript; charset=utf-8', body });
  });
}
async function signedIn(handle) {
  const context = await browser.createBrowserContext();
  const tab = await context.newPage();
  await withoutSamples(tab);
  tab.on('pageerror', error => console.error(`${handle} page error:`, error.message));
  await tab.evaluateOnNewDocument(lang => { try { localStorage.setItem('dotop-lang', lang); } catch {} }, LANG);
  await tab.emulate(phone);
  await tab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await tab.goto(BASE + '/', { waitUntil: 'networkidle2' });
  const status = await tab.evaluate(async (who, password) => (await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: who, password }) })).status, handle, passwords[handle]);
  if (status !== 200) throw new Error(`login ${handle}: ${status}`);
  await tab.evaluate(() => fetch('/api/me/onboarding', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ skip: true }) }));
  await tab.reload({ waitUntil: 'networkidle2' });
  return tab;
}

const settle = async (tab, ms = 900) => { await tab.waitForNetworkIdle({ idleTime: 400, timeout: 8000, concurrency: 2 }).catch(() => {}); await sleep(ms); };
const skipPicker = tab => tab.evaluate(() => { const skip = [...document.querySelectorAll('#modal[open] button')].find(button => ['Пропустить', 'Skip'].includes(button.textContent.trim())); skip?.click(); return Boolean(skip); });
const shot = async (tab, name, options = {}) => { if (await skipPicker(tab)) await sleep(700); await tab.screenshot({ path: herePath(`${DIR}${name}.png`), ...options }); console.log('shot', name); };
const style = (tab, css) => tab.evaluate(value => { let tag = document.querySelector('#capture-style'); if (!tag) { tag = document.createElement('style'); tag.id = 'capture-style'; document.head.append(tag); } tag.textContent = value; }, css);
const calm = '#toast, .ptr, .cta-float, .mode-scrim, .skip-link, .boost-glow, .boost-next, #agent-orb { display: none !important; } * { caret-color: transparent !important; } #modal .rail { display: none !important; } .ws-reviews .hub-group:has(.helpers), #modal .hub-group:has(.helpers) { display: none !important; }';
const noBars = `${calm} #topbar, #dock { visibility: hidden !important; } video { visibility: hidden; }`;

const rects = {};
const round = rect => ({ x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 });
const box = (tab, selector) => tab.evaluate(target => { const rect = document.querySelector(target)?.getBoundingClientRect(); return rect && rect.width ? { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 } : null; }, selector);
const boxes = (tab, selector, limit = 12) => tab.evaluate((target, count) => [...document.querySelectorAll(target)].slice(0, count).map(element => { const r = element.getBoundingClientRect(); return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, text: element.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) }; }), selector, limit);
const keep = () => writeFile(herePath(`${DIR}capture.json`), JSON.stringify({ lang: LANG, width: W, height: H, scale: 3, at: new Date().toISOString(), rects }, null, 2));
const measure = async (tab, name, selectors) => { rects[name] ||= {}; for (const [key, selector] of Object.entries(selectors)) rects[name][key] = await box(tab, selector); await keep(); };
const go = async (tab, hash, ms = 1400) => { await tab.evaluate(value => { location.hash = value; }, hash); await settle(tab, ms); };
// A tall picture of the same page at 2×, for a scroll the cut plays itself.
const tall = async (tab, height, name, before = async () => {}) => {
  await tab.setViewport({ width: W, height: Math.round(height), deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await settle(tab, 1400);
  await before();
  await settle(tab, 1600);
  await shot(tab, name);
};
const phoneSize = tab => tab.setViewport(phone.viewport);
// The Russian of the site's markup set on the page is translated by the site itself (watchTranslation); no shot may
// keep a Russian word in the English cut.
const cyrillic = tab => tab.evaluate(() => { const out = []; const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (walker.nextNode()) { const node = walker.currentNode; const t = node.textContent.trim(); const el = node.parentElement; if (/[А-Яа-яЁё]/.test(t) && el && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden') out.push(t.slice(0, 60)); } return out.slice(0, 12); });
const checkEnglish = async (tab, name) => { if (!en) return; const left = await cyrillic(tab); if (left.length) console.warn(`  ${name}: Russian left on the page:`, JSON.stringify(left)); };

/* The iPhone's agent: its channel stays open, so the phone is online; it reports its folder and the task it runs. */
const agentHeaders = { authorization: `Bearer ${seed.token}`, 'content-type': 'application/json' };
const agentCall = async (path, body) => {
  const response = await fetch(BASE + path, { method: 'POST', headers: agentHeaders, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${(await response.text()).slice(0, 200)}`);
  return response.json();
};
const running = new Set();
const hello = () => agentCall('/api/agent/hello', { name: 'iPhone', allow: 'edit', version: '0.24.0', engines: seed.engines, workspaces: [{ key: seed.folder, name: seed.folder, isGit: true, branch: 'main', dirty: 0 }], running: [...running], screen: false });
const channel = new AbortController();
fetch(BASE + '/api/agent/stream', { headers: agentHeaders, signal: channel.signal }).then(async response => { for await (const chunk of response.body) void chunk; }).catch(() => {});
await sleep(400);
await hello();
const beat = setInterval(() => hello().catch(() => {}), 8000);

try {
  /* 1. Мира */
  const mira = await signedIn('mira');
  await mira.goto(BASE + '/#/feed', { waitUntil: 'networkidle2' });
  await settle(mira, 1500);
  await style(mira, calm);
  async function feedTo(tab, id) {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await tab.evaluate(target => {
        const feed = document.querySelector('#feed');
        const item = [...feed.querySelectorAll('.feed-item')].find(element => element.dataset.project === target && !element.dataset.boost);
        feed.style.scrollSnapType = 'none';
        feed.scrollTop = item.offsetTop;
        feed.dispatchEvent(new Event('scroll'));
      }, id);
      await settle(tab, 1200);
      if (await tab.evaluate(target => document.querySelector('#feed .feed-item.in-view')?.dataset.project === target, id)) return;
    }
    throw new Error(`feed: ${id} never came into view`);
  }
  for (const name of ['whale', 'termy', 'pulse', 'kadr']) {
    await feedTo(mira, ids[name]);
    await style(mira, noBars);
    await shot(mira, `card-${name}`);
    if (name === 'whale') await measure(mira, 'feed', { feed: '#feed', topbar: '#topbar', dock: '#dock' });
    await checkEnglish(mira, `card-${name}`);
    await style(mira, calm);
  }
  await style(mira, `${calm} #feed { visibility: hidden !important; } html, body, #app, main { background: transparent !important; }`);
  await shot(mira, 'chrome-feed', { omitBackground: true });
  await style(mira, calm);

  // The grid: the corner button gives two columns, a pinch three.
  await feedTo(mira, ids.pulse);
  await mira.evaluate(() => document.querySelector('[data-action="feed-layout"]').click());
  await settle(mira, 1600);
  const tile = id => `#feed-grid [data-id="${id}"]`;
  await shot(mira, 'grid2');
  await measure(mira, 'grid2', { pulse: tile(ids.pulse), kadr: tile(ids.kadr), grid: '#feed-grid' });
  const cdp = await mira.createCDPSession();
  const pinch = async (from, to, steps = 14) => {
    const at = gap => [{ x: W / 2 - gap / 2, y: 420, id: 1 }, { x: W / 2 + gap / 2, y: 420, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
    for (let step = 1; step <= steps; step += 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + (to - from) * step / steps) }); await sleep(24); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await pinch(240, 110);
  await settle(mira, 1600);
  await shot(mira, 'grid3');
  await measure(mira, 'grid3', { pulse: tile(ids.pulse), kadr: tile(ids.kadr), grid: '#feed-grid' });
  rects.grid3.scroll = await mira.evaluate(() => document.querySelector('#feed-grid').scrollTop);
  // The quick run: from where the pinch left the grid down past a pile of posts to a «Кадр» far below (the feed
  // goes on in rounds, so the post comes again further down). The whole stretch is one tall picture whose top is
  // the screen at the pinch, so the cut slides it up by (kadrTop - start - landing) points and lands on the tile.
  const start = rects.grid3.scroll;
  const landing = 290;
  const findKadr = () => mira.evaluate((selector, min, below) => { const grid = document.querySelector('#feed-grid'); const g = grid.getBoundingClientRect(); return [...grid.querySelectorAll(selector)].map(element => element.getBoundingClientRect().top - g.top + grid.scrollTop).filter(top => top >= min && top + below <= grid.scrollHeight).sort((x, y) => x - y)[0] ?? null; }, tile(ids.kadr), start + 2600, H - landing + 60);
  let kadrTop = await findKadr();
  for (let round = 0; round < 12 && kadrTop === null; round += 1) {
    await mira.evaluate(() => { const grid = document.querySelector('#feed-grid'); grid.scrollTop = grid.scrollHeight; grid.dispatchEvent(new Event('scroll')); });
    await settle(mira, 1300);
    kadrTop = await findKadr();
  }
  if (kadrTop === null) throw new Error('grid: no «Кадр» far enough below');
  const tallHeight = Math.round(kadrTop - start - landing + H + 40);
  rects.gridRun = { start, kadrTop, landing, height: tallHeight };
  await style(mira, noBars);
  await tall(mira, tallHeight, 'grid-tall', () => mira.evaluate(scroll => { document.querySelector('#feed-grid').scrollTop = scroll; }, start));
  rects.gridRun.scrollAfter = await mira.evaluate(() => document.querySelector('#feed-grid').scrollTop);
  rects.gridRun.kadr = await mira.evaluate((selector, top) => { const grid = document.querySelector('#feed-grid'); const g = grid.getBoundingClientRect(); const element = [...grid.querySelectorAll(selector)].find(node => Math.abs(node.getBoundingClientRect().top - g.top + grid.scrollTop - top) < 3); const r = element?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; }, tile(ids.kadr), kadrTop);
  rects.gridRun.pulse = await box(mira, tile(ids.pulse));
  if (Math.abs(rects.gridRun.scrollAfter - start) > 2) console.warn('grid-tall: the grid scrolled to', rects.gridRun.scrollAfter, 'not', start);
  await keep();
  await phoneSize(mira);
  await settle(mira, 1200);
  await mira.evaluate(scroll => { document.querySelector('#feed-grid').scrollTop = scroll; }, rects.grid3.scroll);
  await settle(mira, 800);
  await style(mira, `${calm} #feed-grid, #feed { visibility: hidden !important; } html, body, #app, main { background: transparent !important; }`);
  await shot(mira, 'chrome-grid', { omitBackground: true });
  await style(mira, calm);
  await checkEnglish(mira, 'grid');
  // Back to the feed, for the card that carries the update at the end.
  await mira.evaluate(() => document.querySelector('[data-action="feed-layout"]').click());
  await settle(mira, 1200);

  // The post, from its top down to its comments; then her comment.
  await mira.goto(`${BASE}/#/project/${ids.kadr}`, { waitUntil: 'networkidle2' });
  await settle(mira, 1600);
  await style(mira, calm);
  await shot(mira, 'post-top');
  await measure(mira, 'post', { gallery: '#modal .store-gallery', title: '#modal .store-title' });
  await checkEnglish(mira, 'post-top');
  const toComments = async () => {
    await mira.evaluate(() => { const modal = document.querySelector('#modal'); const zone = modal.querySelector('.comments-zone') || modal.querySelector('.comments'); modal.scrollTop += zone.getBoundingClientRect().top - 64; });
    await settle(mira, 700);
  };
  await toComments();
  await mira.evaluate(() => document.querySelector('[data-action="comment-sort"][data-sort="new"]')?.click());
  await settle(mira, 700);
  await toComments();
  await shot(mira, 'comment-list');
  rects.comment = { composer: await box(mira, '#modal #comment-form'), field: await box(mira, '#modal #comment-form input[name="text"]') };
  rects.postScroll = await mira.evaluate(() => document.querySelector('#modal').scrollTop);
  // What stays put while the post scrolls: the element under the top and the bottom edge, if it is fixed or sticky.
  rects.pinned = await mira.evaluate(() => {
    const pinnedAt = (x, y) => { let node = document.elementFromPoint(x, y); while (node && node !== document.body) { const position = getComputedStyle(node).position; if (position === 'fixed' || position === 'sticky') { const r = node.getBoundingClientRect(); return { position, x: r.x, y: r.y, w: r.width, h: r.height, cls: String(node.className).slice(0, 60) }; } node = node.parentElement; } return null; };
    return { top: pinnedAt(195, 24), bottom: pinnedAt(195, 780) };
  });
  await keep();
  await tall(mira, H + rects.postScroll, 'post-tall', () => mira.evaluate(() => { document.querySelector('#modal').scrollTop = 0; }));
  await phoneSize(mira);
  await settle(mira, 1000);
  await toComments();
  await mira.focus('#modal #comment-form input[name="text"]');
  await mira.keyboard.type(text.comment, { delay: 8 });
  await settle(mira, 500);
  await shot(mira, 'comment-typed');
  rects.comment.fieldStyle = await mira.evaluate(() => { const css = getComputedStyle(document.querySelector('#modal #comment-form input[name="text"]')); return { color: css.color, fontSize: css.fontSize, fontWeight: css.fontWeight, paddingLeft: css.paddingLeft }; });
  rects.comment.send = await mira.evaluate(() => { const form = document.querySelector('#modal #comment-form'); const button = form.querySelector('button[type="submit"]') || [...form.querySelectorAll('button')].pop(); const r = button.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await mira.evaluate(() => document.querySelector('#modal #comment-form').requestSubmit());
  await settle(mira, 1400);
  await toComments();
  await shot(mira, 'comment-sent');
  rects.comment.posted = await mira.evaluate(words => { const element = [...document.querySelectorAll('#modal .comments .comment')].find(node => node.textContent.includes(words)); const r = element?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; }, text.comment);
  await keep();
  await checkEnglish(mira, 'comments');

  /* 2. Кирилл: «Отзывы» in ИИ-мир, the sorting, the bugs as one task on his iPhone */
  const kirill = await signedIn('kirill');
  await go(kirill, `#/ai/w/${seed.workspace}/reviews`, 1800);
  await kirill.waitForSelector('[data-action="triage-run"]', { timeout: 15000 });
  await style(kirill, calm);
  await kirill.evaluate(() => window.scrollTo(0, 0));
  await sleep(500);
  await shot(kirill, 'ws-reviews');
  rects.wsReviews = { run: await box(kirill, '[data-action="triage-run"]'), card: await box(kirill, '.ws-reviews .fb-ai'), kinds: await box(kirill, '.ws-reviews .fb-kinds'), list: await box(kirill, '.ws-reviews .fb-list'), nav: await box(kirill, '.ws-nav'), dock: await box(kirill, '#dock') };
  rects.wsReviews.rows = await boxes(kirill, '.ws-reviews .fb-row', 10);
  rects.wsReviews.style = await kirill.evaluate(() => { const row = document.querySelector('.ws-reviews .fb-row'); const pick = element => { const css = getComputedStyle(element); return { background: css.backgroundColor, color: css.color, fontSize: css.fontSize, radius: css.borderRadius, padding: css.padding }; }; return { page: getComputedStyle(document.body).backgroundColor, row: row && pick(row) }; });
  await keep();
  await checkEnglish(kirill, 'ws-reviews');
  await kirill.click('[data-action="triage-run"]');
  await kirill.waitForSelector('.fb-kinds.ai', { timeout: 40000 });
  await settle(kirill, 1200);
  await kirill.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  await shot(kirill, 'ws-sorted');
  await kirill.click('.fb-kinds.ai [data-kind="ai:bug"]');
  await settle(kirill, 900);
  await kirill.evaluate(() => document.querySelector('.fb-batch')?.click());
  await kirill.waitForSelector('.comment-task .task-send', { timeout: 8000 });
  await sleep(700);
  await kirill.evaluate(() => document.querySelector('.comment-task .task-send').click());
  await settle(kirill, 1500);
  const detail = await kirill.evaluate(async id => (await (await fetch(`/api/workspaces/${id}`)).json()).workspace, seed.workspace);
  const task = [...(detail.tasks || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
  if (!task) throw new Error('no task from the reviews');
  console.log('task', task.id, task.engine, task.status);
  running.add(task.id);
  await hello();
  const send = (status, events) => agentCall('/api/agent/events', { taskId: task.id, status, events });
  const workspacePage = async (at = 'top') => {
    await go(kirill, `#/ai/w/${seed.workspace}`, 1600);
    await style(kirill, calm);
    await kirill.evaluate(() => document.querySelectorAll('details.thinking, .runs details.tgroup, .runs details:has(.diff)').forEach(node => { node.open = true; }));
    await sleep(500);
    await kirill.evaluate(where => { const last = [...document.querySelectorAll('.runs > *')].at(-1); if (!last) return; if (where === 'end') last.scrollIntoView({ block: 'end' }); else if (where === 'diff') { const diff = document.querySelector('.diff'); if (diff) window.scrollBy(0, diff.getBoundingClientRect().top - 190); } else window.scrollBy(0, last.getBoundingClientRect().top - 170); }, at);
    await settle(kirill, 600);
  };
  const windowsNote = L('// Windows кладёт image/bmp', '// Windows puts image/bmp');
  await send('running', [{ kind: 'start', engine: 'claude', model: 'claude-sonnet-5-5', sessionId: 'trailer4-kadr', version: '2.1.4', mode: 'edit' }]);
  await send('running', [{ kind: 'thinking', text: L('Шесть отзывов про баги, четыре разных бага. Начну с тени: о ней пишут чаще всего. Потом вставка на Windows, ретина и подпись.', 'Six bug reports, four different bugs. The shadow first: most people mention it. Then paste on Windows, Retina and the caption.') }]);
  await send('running', [{ kind: 'tool', id: 's1', tool: 'search', text: 'padding', path: 'src' }, { kind: 'tool_result', id: 's1', ok: true, output: 'src/export.ts:6  const pad = shot.padding\nsrc/export.ts:7  return render(box.grow(pad))' }]);
  await send('running', [{ kind: 'text', text: L('Нашёл: отступ при экспорте не учитывает тень — её размытие и сдвиг вниз. Добавляю их к отступу.', 'Found it: the export padding ignores the shadow — its blur and its offset down. Adding them to the padding.') }]);
  await send('running', [{ kind: 'tool', id: 'e1', tool: 'edit', path: 'src/export.ts', diff: [{ type: '@', text: '@@ export function exportPng(shot) {' }, { type: ' ', text: 'const { blur, y } = shot.shadow' }, { type: '-', text: 'const pad = shot.padding' }, { type: '+', text: 'const pad = shot.padding + blur * 2' }, { type: '-', text: 'return render(box.grow(pad))' }, { type: '+', text: 'return render(box.grow(pad, pad + y))' }] }, { kind: 'tool_result', id: 'e1', ok: true, output: '' }]);
  await send('running', [{ kind: 'tool', id: 'e2', tool: 'edit', path: 'src/clipboard.ts', diff: [{ type: '@', text: '@@ export function pick(items) {' }, { type: ' ', text: windowsNote }, { type: '-', text: 'return items.find(i => i.type == PNG)' }, { type: '+', text: 'return items.find(i => isImage(i.type))' }] }, { kind: 'tool_result', id: 'e2', ok: true, output: '' }]);
  await send('running', [{ kind: 'tool', id: 'e3', tool: 'edit', path: 'src/canvas.ts', diff: [{ type: '@', text: '@@ export function setup(canvas, w, h) {' }, { type: '+', text: 'const dpr = devicePixelRatio || 1' }, { type: '-', text: 'canvas.width = w' }, { type: '+', text: 'canvas.width = w * dpr' }, { type: '+', text: 'ctx.scale(dpr, dpr)' }] }, { kind: 'tool_result', id: 'e3', ok: true, output: '' }]);
  await workspacePage('diff');
  await shot(kirill, 'task-run');
  rects.taskRun = { diffs: await boxes(kirill, '.diff', 4) };
  await keep();
  await checkEnglish(kirill, 'task-run');
  await send('running', [{ kind: 'tool', id: 'e4', tool: 'edit', path: 'src/caption.ts', diff: [{ type: '@', text: '@@ setBackground(bg) {' }, { type: '-', text: 'this.layers = [bg]' }, { type: '+', text: 'this.layers = [bg, ...this.text]' }, { type: ' ', text: 'this.redraw()' }] }, { kind: 'tool_result', id: 'e4', ok: true, output: '' }]);
  await send('running', [{ kind: 'tool', id: 'b1', tool: 'bash', text: L('Прогоняю тесты по каждому багу', 'Running the tests for every bug'), command: 'npm test' }, { kind: 'tool_result', id: 'b1', ok: true, output: L('✓ тень не обрезается при экспорте\n✓ вставка картинки на Windows\n✓ чёткие скриншоты на ретине\n✓ подпись после смены фона\n24/24 тестов', '✓ shadow not cropped on export\n✓ image paste on Windows\n✓ sharp screenshots on Retina\n✓ caption after a backdrop change\n24/24 tests') }]);
  running.delete(task.id);
  await send('done', [{ kind: 'changes', files: ['export.ts', 'clipboard.ts', 'canvas.ts', 'caption.ts'].map(name => ({ path: `src/${name}`, status: 'M' })) }, { kind: 'done', ok: true, text: L('Готово: все баги из отзывов исправлены. Тень больше не обрезается при экспорте, картинка вставляется из буфера на Windows, на ретине скриншоты чёткие, подпись не пропадает после смены фона.', 'Done: every bug from the reviews is fixed. The shadow is no longer cropped on export, images paste from the clipboard on Windows, screenshots are sharp on Retina, and the caption stays after a backdrop change.'), durationMs: 84000 }]);
  await hello();
  await workspacePage('end');
  await kirill.evaluate(() => window.scrollBy(0, document.querySelector('[data-action="task-to-update"]').getBoundingClientRect().top - 470));
  await settle(kirill, 600);
  await shot(kirill, 'task-done');
  await measure(kirill, 'taskDone', { publish: '[data-action="task-to-update"]' });
  await checkEnglish(kirill, 'task-done');

  /* 3. The update: the form with Исправления 2.0.1 and a capsule, published */
  const art = await browser.newPage();
  await art.setViewport({ width: 1232, height: 706 });
  await art.goto(`${here('art.html').href}?art=capsule&v=fix&lang=${LANG}`);
  await art.waitForSelector('body[data-ready="1"]');
  await art.screenshot({ path: herePath(`${DIR}capsule-fix.jpg`), type: 'jpeg', quality: 90 });
  await art.close();
  await workspacePage('end');
  // The form asks the phone for its git log first; this stand-in agent never answers, so the server gives up
  // after 30 s and the form opens without it.
  await kirill.evaluate(() => document.querySelector('[data-action="task-to-update"]').click());
  await kirill.waitForSelector('#update-form', { timeout: 45000 });
  await sleep(600);
  await kirill.click('label.kind-pick:has(input[value="patch"])');
  await kirill.evaluate(title => {
    const form = document.querySelector('#update-form');
    const put = (name, value) => { const input = form.querySelector(`[name="${name}"]`); if (!input) return; input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
    put('version', '2.0.1');
    put('title', title);
  }, L('Экспорт без обрезки', 'Uncropped export'));
  try {
    const [chooser] = await Promise.all([kirill.waitForFileChooser({ timeout: 8000 }), kirill.click('.capsule-toggle')]);
    await chooser.accept([herePath(`${DIR}capsule-fix.jpg`)]);
    await kirill.waitForSelector('.crop-done', { timeout: 8000 });
    await sleep(900);
    await kirill.click('.crop-done');
    await kirill.waitForFunction(() => document.querySelector('.capsule-box.has img')?.complete, { timeout: 20000 });
  } catch (error) { console.warn('capsule skipped:', error.message); }
  await settle(kirill, 800);
  await style(kirill, calm);
  await kirill.evaluate(() => { document.querySelector('#modal').scrollTop = 0; });
  await sleep(400);
  await shot(kirill, 'update-form');
  await measure(kirill, 'form', { patch: 'label.kind-pick:has(input[value="patch"])', capsule: '#update-form .capsule-box', title: '#update-form [name="title"]' });
  await checkEnglish(kirill, 'update-form');
  await kirill.evaluate(() => { const modal = document.querySelector('#modal'); const button = document.querySelector('#update-form button[type="submit"]'); modal.scrollTop += button.getBoundingClientRect().bottom - 760; });
  await settle(kirill, 600);
  await shot(kirill, 'update-form-bottom');
  await measure(kirill, 'formBottom', { publish: '#update-form button[type="submit"]' });
  rects.formScroll = await kirill.evaluate(() => document.querySelector('#modal').scrollTop);
  await kirill.click('#update-form button[type="submit"]');
  await settle(kirill, 1800);

  /* 4. Linux: the cards, then the states of Claude Code's card */
  await go(kirill, '#/ai/connect/here', 1400);
  await style(kirill, calm);
  await kirill.evaluate(() => document.querySelector('[data-action="linux-open"]')?.click());
  await settle(kirill, 1800);
  if (!await kirill.evaluate(() => Boolean(document.querySelector('.linux-engine[data-engine="claude"]')))) throw new Error('linux: no cards');
  await shot(kirill, 'linux-home');
  await measure(kirill, 'linux', { claude: '.linux-engine[data-engine="claude"]', codex: '.linux-engine[data-engine="codex"]', connect: '.linux-engine[data-engine="claude"] [data-linux="connect"]', status: '.linux-status', head: '.linux-head' });
  await checkEnglish(kirill, 'linux-home');
  const stage = (status, body, ready = false) => kirill.evaluate((statusText, html, done) => {
    const card = document.querySelector('.linux-engine[data-engine="claude"]');
    card.querySelector('.linux-engine-body').innerHTML = html;
    card.classList.toggle('ready', done);
    const small = document.querySelector('.linux-status small');
    if (small) small.textContent = statusText;
  }, status, body, ready);
  const cancel = '<button class="linux-chip">Отмена</button>';
  const steps = '<ol class="linux-steps"><li><b>1</b><span>Открой вход и войди в аккаунт Claude. Может открыться приложение Claude — так тоже можно.</span></li><li><b>2</b><span>Нажми «Authorize». Кнопка иногда думает 10–20 секунд — подожди.</span></li><li><b>3</b><span>Скопируй код, вернись на эту страницу и вставь его сюда.</span></li></ol>';
  const external = await kirill.evaluate(() => document.querySelector('.linux-engine [data-linux] svg')?.outerHTML || '');
  await stage('Работает · 1024 МБ памяти · 2 ядра', `${steps}<a class="btn btn-ghost btn-block" href="#" data-linux="open-login">${external} Открыть вход Claude</a><form class="linux-code-form"><input name="code" placeholder="Код со страницы Claude" aria-label="Код со страницы Claude"><button type="button" class="btn btn-ghost">Вставить</button><button class="btn btn-primary">Готово</button></form>${cancel}`);
  await sleep(500);
  await shot(kirill, 'linux-signin');
  await measure(kirill, 'linuxSignin', { ready: '.linux-engine[data-engine="claude"] .linux-code-form .btn-primary', login: '.linux-engine[data-engine="claude"] [data-linux="open-login"]' });
  await checkEnglish(kirill, 'linux-signin');
  await stage('Работает · 1024 МБ памяти · 2 ядра', '<p class="linux-done">Подключён · 2.1.4. Задачи из ИИ-мира на этом телефоне можно отдавать Claude Code.</p><div class="linux-engine-actions"><button class="btn btn-ghost btn-sm" data-linux="open-tool">Открыть в терминале</button><button class="linux-chip">Выйти</button></div>', true);
  await sleep(500);
  await shot(kirill, 'linux-done');
  await measure(kirill, 'linuxDone', { done: '.linux-engine[data-engine="claude"] .linux-done' });
  await checkEnglish(kirill, 'linux-done');

  await mira.goto(BASE + '/#/feed', { waitUntil: 'networkidle2' });
  await mira.reload({ waitUntil: 'networkidle2' });
  await settle(mira, 1500);
  await style(mira, calm);
  await feedTo(mira, ids.kadr);
  await style(mira, noBars);
  await shot(mira, 'card-kadr-updated');
  await measure(mira, 'updated', { chip: '#feed .feed-item.in-view .card-update' });
  await checkEnglish(mira, 'card-kadr-updated');
} finally {
  clearInterval(beat);
  channel.abort();
  await browser.close();
}
console.log('capture4 done', LANG);
