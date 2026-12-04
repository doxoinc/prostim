// Films the second cut (trailer2.html) into shots2/: a phone-sized dotop (390×797 points at 3×), signed in as
// «Кадр»'s author from seed2.mjs. The feed card by card and as a grid; then the whole loop for real:
// «Разбор с ИИ» sorts the players' comments (the server's cheap model is fake-model.mjs), the «Баги» filter, the
// bugs go to the AI as one task, the task's steps arrive the way the agent sends them (with its token) and the
// files change in the demo folder, «Опубликовать как обновление» opens the form — «Исправления», a capsule picked
// through the file chooser and the cropper — and the update lands: the post's list folds under fog with «Ещё»,
// the major update opens as a page, the feed card carries the fix. Where things are goes to shots2/capture.json.
// Runs once on a fresh seed: the triage and the update happen for real.
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { launch, herePath, sleep } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
const ids = JSON.parse(await readFile(herePath('shots2/seed.json'), 'utf8'));
const passwords = JSON.parse(await readFile(herePath('.accounts.json'), 'utf8'));
const W = 390, H = 797;
const phone = {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  viewport: { width: W, height: H, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
};

const browser = await launch();
// The site shows its own sample posts after the real ones (demoProjects in site/src/data.js), two of them games;
// the cut's feed is only the demo of seed2.mjs, so the tabs get data.js with that list empty.
async function withoutSamples(tab) {
  await tab.setBypassServiceWorker(true); // the site's service worker would hand out its cached data.js
  await tab.setRequestInterception(true);
  tab.on('request', async request => {
    if (new URL(request.url()).pathname !== '/data.js') { request.continue(); return; }
    const source = await (await fetch(request.url())).text();
    const body = source.replace(/export const demoProjects = \[[\s\S]*?\n\];\n/, 'export const demoProjects = [];\n');
    if (body === source) throw new Error('data.js: no demoProjects to empty');
    request.respond({ status: 200, contentType: 'text/javascript; charset=utf-8', body });
  });
}
async function signedIn(handle, context = browser) {
  const tab = await context.newPage();
  await withoutSamples(tab);
  await tab.emulate(phone);
  await tab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await tab.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await tab.evaluate(async (who, password) => {
    const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: who, password }) });
    if (!response.ok) throw new Error('login failed');
  }, handle, passwords[handle]);
  await tab.reload({ waitUntil: 'networkidle2' });
  return tab;
}
const page = await signedIn('kirill');
const api = (method, path, body) => page.evaluate(async (m, p, b) => { const response = await fetch(p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: response.status, body: await response.json().catch(() => ({})) }; }, method, path, body);

const settle = async (ms = 900, tab = page) => { await tab.waitForNetworkIdle({ idleTime: 400, timeout: 8000, concurrency: 2 }).catch(() => {}); await sleep(ms); };
const skipPicker = tab => tab.evaluate(() => { const skip = [...document.querySelectorAll('#modal[open] button')].find(button => button.textContent.trim() === 'Пропустить'); skip?.click(); return Boolean(skip); });
const shot = async (name, options = {}, tab = page) => { if (await skipPicker(tab)) await sleep(700); await tab.screenshot({ path: herePath(`shots2/${name}.png`), ...options }); console.log('shot', name); };
const style = (css, tab = page) => tab.evaluate(text => { let tag = document.querySelector('#capture-style'); if (!tag) { tag = document.createElement('style'); tag.id = 'capture-style'; document.head.append(tag); } tag.textContent = text; }, css);
// Nothing that comes and goes (toasts, pull-to-refresh, hints, the caret); the post's «Кто помог» stays out of
// the reviews shots so the AI's card and the comments fit one screen, and the post's floating play button out
// of every post shot (it sits over «В работу ИИ» and «Ещё»).
const calm = '#toast, .ptr, .mode-scrim, .skip-link, .boost-glow, .boost-next { display: none !important; } * { caret-color: transparent !important; } #modal .hub-group:has(.helpers), #modal .rail { display: none !important; }';
const noBars = `${calm} #topbar, #dock { visibility: hidden !important; } video { visibility: hidden; }`;

const rects = {};
const box = async (selector, tab = page) => tab.evaluate(target => {
  const element = document.querySelector(target);
  const rect = element?.getBoundingClientRect();
  return rect && rect.width ? { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 } : null;
}, selector);
const boxes = async (selector, limit = 12, tab = page) => tab.evaluate((target, count) => [...document.querySelectorAll(target)].slice(0, count).map(element => { const r = element.getBoundingClientRect(); return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, text: element.textContent.trim().replace(/\s+/g, ' ').slice(0, 60), cls: element.className }; }), selector, limit);
const measure = async (name, selectors, tab = page) => { rects[name] ||= {}; for (const [key, selector] of Object.entries(selectors)) rects[name][key] = await box(selector, tab); await keep(); };
// Saved as it goes, so a stop halfway keeps what was measured.
const keep = () => writeFile(herePath('shots2/capture.json'), JSON.stringify({ width: W, height: H, scale: 3, at: new Date().toISOString(), rects }, null, 2));

/* The feed, card by card: the cards without the bars, the bars apart on a clear background */
await page.goto(BASE + '/#/feed', { waitUntil: 'networkidle2' });
await settle(1500);
await style(calm);
// Right after a reload the feed may still be laying out, so it scrolls again until that card is the one in view.
async function feedTo(id) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await page.evaluate(target => {
      const feed = document.querySelector('#feed');
      const item = [...feed.querySelectorAll('.feed-item')].find(element => element.dataset.project === target && !element.dataset.boost);
      feed.style.scrollSnapType = 'none';
      feed.scrollTop = item.offsetTop;
      feed.dispatchEvent(new Event('scroll'));
    }, id);
    await settle(1200);
    if (await page.evaluate(target => document.querySelector('#feed .feed-item.in-view')?.dataset.project === target, id)) return;
  }
  throw new Error(`feed: ${id} never came into view`);
}
const voteButton = '#feed .feed-item.in-view [data-action="vote"]';
for (const name of ['kadr', 'termy', 'vizitka', 'whale', 'pulse']) {
  await feedTo(ids[name]);
  if (name === 'vizitka' && await page.evaluate(selector => document.querySelector(selector)?.getAttribute('aria-pressed') === 'true', voteButton)) {
    await page.evaluate(selector => document.querySelector(selector).click(), voteButton);
    await sleep(1200);
  }
  await style(noBars);
  await shot(`card-${name}`);
  if (name === 'kadr') { await measure('feed', { feed: '#feed', topbar: '#topbar', dock: '#dock', chip: '#feed .feed-item.in-view .card-update' }); }
  if (name === 'vizitka') {
    await measure('vizitka', { vote: voteButton });
    await page.evaluate(selector => document.querySelector(selector).click(), voteButton);
    await sleep(1400);
    await shot('card-vizitka-voted');
  }
  await style(calm);
}
await feedTo(ids.kadr);
await style(`${calm} #feed { visibility: hidden !important; } html, body { background: transparent !important; }`);
await shot('chrome-feed', { omitBackground: true });
await style(calm);

/* The grid: the corner button, then a two-finger pinch for three columns */
await feedTo(ids.pulse);
await page.evaluate(() => document.querySelector('[aria-label="Лента сеткой"]').click());
await settle(1600);
await shot('grid2');
await measure('grid2', { pulse: `#feed-grid .grid-tile[data-id="${ids.pulse}"]`, kadr: `#feed-grid .grid-tile[data-id="${ids.kadr}"]` });
const cdp = await page.createCDPSession();
const pinch = async (from, to, steps = 14) => {
  const at = gap => [{ x: W / 2 - gap / 2, y: 420, id: 1 }, { x: W / 2 + gap / 2, y: 420, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
  for (let step = 1; step <= steps; step += 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + (to - from) * step / steps) }); await sleep(24); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
await pinch(240, 110);
await settle(1600);
await page.evaluate(id => { const grid = document.querySelector('#feed-grid'); const tile = grid.querySelector(`.grid-tile[data-id="${id}"]`); grid.scrollTop += tile.getBoundingClientRect().top - 330; }, ids.kadr);
await settle(1200);
await shot('grid3');
await measure('grid3', { pulse: `#feed-grid .grid-tile[data-id="${ids.pulse}"]`, kadr: `#feed-grid .grid-tile[data-id="${ids.kadr}"]` });
await pinch(110, 240); await settle(1200);
await pinch(110, 260); await settle(1600);

/* The post and its reviews: «Разбор с ИИ» before, while it runs, after; the «Баги» filter */
const openPost = async () => { await page.goto(`${BASE}/#/project/${ids.kadr}`, { waitUntil: 'networkidle2' }); await settle(1600); await style(calm); };
const scrollModalTo = async (selector, top = 70) => { await page.evaluate((target, offset) => { const modal = document.querySelector('#modal'); const element = modal.querySelector(target); modal.scrollTop += element.getBoundingClientRect().top - offset; }, selector, top); await settle(700); };
await openPost();
await shot('post-top');
await measure('post', { gallery: '#modal .store-gallery', title: '#modal .store-title' });
await page.evaluate(() => document.querySelector('#modal .hub [data-tab="reviews"]').click());
await page.waitForSelector('#modal [data-action="triage-run"]', { timeout: 15000 });
await settle(600);
await scrollModalTo('.hub', 60);
await shot('fb-before');
await measure('fbBefore', { tabs: '#modal .hub-tabs', card: '#modal .fb-ai', run: '#modal [data-action="triage-run"]', model: '#modal .fb-ai-model', list: '#modal .fb-list' });
rects.fbBefore.rows = await boxes('#modal .fb-row', 10);
await page.click('#modal [data-action="triage-run"]');
await page.waitForSelector('#modal .fb-ai.running', { timeout: 8000 });
await sleep(500);
await shot('fb-running');
await measure('fbRunning', { card: '#modal .fb-ai', bar: '#modal .fb-ai-bar' });
await page.waitForSelector('#modal .fb-kinds.ai', { timeout: 30000 });
await settle(1200);
await scrollModalTo('.hub', 60);
await shot('fb-after');
await measure('fbAfter', { card: '#modal .fb-ai', kinds: '#modal .fb-kinds.ai', list: '#modal .fb-list' });
rects.fbAfter.chips = await boxes('#modal .fb-kinds.ai button', 12);
rects.fbAfter.rows = await boxes('#modal .fb-row', 12);
await page.click('#modal .fb-kinds.ai [data-kind="ai:bug"]');
await settle(900);
// The bugs with «В работу ИИ» under them, the button near the bottom of the screen.
await scrollModalTo('.fb-batch', H - 130);
await shot('fb-bugs');
await measure('fbBugs', { chip: '#modal .fb-kinds.ai [data-kind="ai:bug"]', batch: '#modal .fb-batch', list: '#modal .fb-list' });
rects.fbBugs.rows = await boxes('#modal .fb-row', 8);
await page.click('#modal .fb-batch');
await page.waitForSelector('.comment-task .task-send', { timeout: 8000 });
await sleep(700);
await shot('fb-task');
await measure('fbTask', { send: '.comment-task .task-send', text: '.comment-task textarea' });
await page.click('.comment-task .task-send');
await settle(1500);

/* The task: its steps as the agent sends them, the files changed in the demo folder */
const detail = (await api('GET', `/api/workspaces/${ids.workspace}`)).body.workspace;
const task = [...(detail.tasks || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
if (!task) throw new Error('no task from the reviews');
const folder = join(herePath('.agent/'), 'projects', 'kadr', 'src');
const fix = async (name, from, to) => { const file = join(folder, name); await writeFile(file, (await readFile(file, 'utf8')).replace(from, to)); };
await fix('export.ts', '  const pad = shot.padding\n  return render(box.grow(pad))', '  const pad = shot.padding + blur * 2\n  return render(box.grow(pad, pad + y))');
await fix('clipboard.ts', '  return items.find(i => i.type == PNG)', '  return items.find(i => isImage(i.type))');
await fix('canvas.ts', '  canvas.width = w\n  canvas.height = h', '  const dpr = devicePixelRatio || 1\n  canvas.width = w * dpr\n  canvas.height = h * dpr\n  ctx.scale(dpr, dpr)');
await fix('caption.ts', '    this.layers = [bg]', '    this.layers = [bg, ...this.text]');
const token = JSON.parse(await readFile(herePath('.agent/agent.json'), 'utf8')).token;
const send = (status, events) => fetch(`${BASE}/api/agent/events`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ taskId: task.id, status, events }) }).then(response => response.json());
const engine = task.engine === 'cloud' ? 'claude' : task.engine === 'cloud-gpt' ? 'codex' : task.engine;
const model = /codex|gpt/.test(engine) ? 'gpt-5.5-codex' : 'claude-sonnet-5-5';
const steps = [
  ['running', [{ kind: 'start', engine, model, sessionId: 'trailer2-kadr', version: '', mode: 'edit' }]],
  ['running', [{ kind: 'thinking', text: 'Шесть отзывов про баги, четыре разных бага. Начну с тени: о ней пишут чаще всего, Саша подтвердил. Потом вставка на Windows, ретина и подпись.' }]],
  ['running', [{ kind: 'tool', id: 's1', tool: 'search', text: 'padding', path: 'src' }, { kind: 'tool_result', id: 's1', ok: true, output: 'src/export.ts:6  const pad = shot.padding\nsrc/export.ts:7  return render(box.grow(pad))' }]],
  ['running', [{ kind: 'tool', id: 'r1', tool: 'read', path: 'src/export.ts' }, { kind: 'tool_result', id: 'r1', ok: true, output: "import { render } from './canvas'\n\nexport function exportPng(shot) {\n  const box = shot.bounds()\n  const { blur, y } = shot.shadow\n  const pad = shot.padding\n  return render(box.grow(pad))\n}" }]],
  ['running', [{ kind: 'text', text: 'Нашёл: отступ при экспорте не учитывает тень — её размытие и сдвиг вниз. Добавляю их к отступу.' }]],
  ['running', [{ kind: 'tool', id: 'e1', tool: 'edit', path: 'src/export.ts', diff: [{ type: '@', text: '@@ export function exportPng(shot) {' }, { type: ' ', text: 'const { blur, y } = shot.shadow' }, { type: '-', text: 'const pad = shot.padding' }, { type: '+', text: 'const pad = shot.padding + blur * 2' }, { type: '-', text: 'return render(box.grow(pad))' }, { type: '+', text: 'return render(box.grow(pad, pad + y))' }] }, { kind: 'tool_result', id: 'e1', ok: true, output: '' }]],
  ['running', [{ kind: 'tool', id: 'e2', tool: 'edit', path: 'src/clipboard.ts', diff: [{ type: '@', text: '@@ export function pick(items) {' }, { type: ' ', text: '// Windows кладёт image/bmp' }, { type: '-', text: 'return items.find(i => i.type == PNG)' }, { type: '+', text: 'return items.find(i => isImage(i.type))' }] }, { kind: 'tool_result', id: 'e2', ok: true, output: '' }]],
  ['running', [{ kind: 'tool', id: 'e3', tool: 'edit', path: 'src/canvas.ts', diff: [{ type: '@', text: '@@ export function setup(canvas, w, h) {' }, { type: '+', text: 'const dpr = devicePixelRatio || 1' }, { type: '-', text: 'canvas.width = w' }, { type: '+', text: 'canvas.width = w * dpr' }, { type: '+', text: 'ctx.scale(dpr, dpr)' }] }, { kind: 'tool_result', id: 'e3', ok: true, output: '' }]],
  ['running', [{ kind: 'tool', id: 'e4', tool: 'edit', path: 'src/caption.ts', diff: [{ type: '@', text: '@@ setBackground(bg) {' }, { type: '-', text: 'this.layers = [bg]' }, { type: '+', text: 'this.layers = [bg, ...this.text]' }, { type: ' ', text: 'this.redraw()' }] }, { kind: 'tool_result', id: 'e4', ok: true, output: '' }]],
  ['running', [{ kind: 'tool', id: 'b1', tool: 'bash', text: 'Прогоняю тесты по каждому багу', command: 'npm test' }, { kind: 'tool_result', id: 'b1', ok: true, output: '✓ тень не обрезается при экспорте\n✓ вставка картинки на Windows\n✓ чёткие скриншоты на ретине\n✓ подпись после смены фона\n24/24 тестов' }]],
  ['done', [{ kind: 'changes', files: ['export.ts', 'clipboard.ts', 'canvas.ts', 'caption.ts'].map(name => ({ path: `src/${name}`, status: 'M' })) }, { kind: 'done', ok: true, text: 'Готово: все баги из отзывов исправлены. Тень больше не обрезается при экспорте, картинка вставляется из буфера на Windows, на ретине скриншоты чёткие, подпись не пропадает после смены фона.', durationMs: 84000 }]]
];
for (const [status, events] of steps) { await send(status, events); await sleep(120); }

const agent = spawn(process.execPath, [herePath('../../site/agent/prostim-agent.mjs')], { env: { ...process.env, HOME: herePath('.agent/home'), PROSTIM_AGENT_CONFIG: herePath('.agent/agent.json') }, stdio: 'ignore' });
try {
  for (let attempt = 0; attempt < 60; attempt += 1) { if ((await api('GET', '/api/workspaces')).body.workspaces?.some(item => item.id === ids.workspace && item.device?.online)) break; await sleep(250); }
  await page.goto(`${BASE}/#/ai/w/${ids.workspace}`, { waitUntil: 'networkidle2' });
  await settle(2200);
  await style(calm);
  // The steps fold into «N шагов» now: open the group and the edits, so the diffs are on screen.
  await page.evaluate(() => document.querySelectorAll('details.thinking, .runs details.tgroup, .runs details:has(.diff)').forEach(node => { node.open = true; }));
  await settle(500);
  const scrollTo = (selector, block) => page.evaluate((target, where) => document.querySelector(target)?.scrollIntoView({ block: where }), selector, block);
  await scrollTo('.runs > *', 'start');
  await page.evaluate(() => window.scrollBy(0, -120));
  await settle(700);
  await shot('task-top');
  await page.evaluate(() => window.scrollBy(0, document.querySelector('.diff').getBoundingClientRect().top - 190));
  await settle(700);
  await shot('task-mid');
  rects.taskMid = { diffs: await boxes('.diff', 4) };
  await page.evaluate(() => window.scrollBy(0, document.querySelector('[data-action="task-to-update"]').getBoundingClientRect().top - 470));
  await settle(700);
  await shot('task-bottom');
  await measure('task', { publish: '[data-action="task-to-update"]' });

  /* «Опубликовать как обновление»: the form with the kinds and a capsule picked like a person would */
  await page.evaluate(() => document.querySelector('[data-action="task-to-update"]').click());
  await page.waitForSelector('#update-form', { timeout: 10000 });
  await sleep(600);
  await page.click('label.kind-pick:has(input[value="patch"])');
  await page.evaluate(() => {
    const form = document.querySelector('#update-form');
    const put = (name, value) => { const input = form.querySelector(`[name="${name}"]`); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
    put('version', '2.0.1');
    put('title', 'Экспорт без обрезки');
  });
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), page.click('.capsule-toggle')]);
  await chooser.accept([herePath('shots2/capsule-fix.jpg')]);
  await page.waitForSelector('.crop-done', { timeout: 8000 });
  await sleep(900);
  await page.click('.crop-done');
  await page.waitForFunction(() => document.querySelector('.capsule-box.has img')?.complete, { timeout: 20000 });
  await settle(800);
  await style(calm);
  await page.evaluate(() => { document.querySelector('#modal').scrollTop = 0; });
  await sleep(400);
  await shot('update-form');
  await measure('form', { kinds: '#update-form .kind-picks', patch: 'label.kind-pick:has(input[value="patch"])', major: 'label.kind-pick:has(input[value="major"])', capsule: '#update-form .capsule-box', toggle: '#update-form .capsule-toggle', title: '#update-form [name="title"]' });
  rects.form.picks = await boxes('#update-form .kind-pick', 5);
  await page.click('#update-form button[type="submit"]');
  await settle(1800);
} finally {
  agent.kill();
}

/* The post's updates: three, the fourth under fog with «Ещё», then the whole list; the major update's page */
await openPost();
await scrollModalTo('.updates', 70);
await shot('updates-folded');
await measure('updates', { section: '#modal .updates', fold: '#modal .updates-fold', more: '#modal .updates-more', capsule: '#modal .update-list .update-capsule' });
rects.updates.rows = await boxes('#modal .update-list > .update', 6);
// The fold in view, above the post's tabs that stick to the bottom; «Ещё» opens the rest in the same place.
await page.evaluate(bottom => { const modal = document.querySelector('#modal'); modal.scrollTop += document.querySelector('#modal .updates-fold').getBoundingClientRect().bottom - bottom; }, H - 105);
await settle(700);
await shot('updates-fog');
await measure('fog', { fold: '#modal .updates-fold', more: '#modal .updates-more' });
rects.fog.rows = await boxes('#modal .update-list > .update', 6);
await page.evaluate(() => document.querySelector('#modal .updates-more').click());
await settle(900);
await shot('updates-open');
rects.updatesOpen = { rows: await boxes('#modal .update-list > .update', 6), major: await box('#modal .update.major .update-card') };
await page.evaluate(() => { const modal = document.querySelector('#modal'); modal.scrollTop += document.querySelector('#modal .update.major').getBoundingClientRect().top - 90; });
await settle(700);
await shot('updates-major');
await measure('updatesMajor', { card: '#modal .update.major .update-card' });
await page.click('#modal .update.major .update-card');
await settle(1500);
await style(calm);
await page.evaluate(() => { document.querySelector('#modal').scrollTop = 0; });
await sleep(400);
await shot('update-page');
await measure('updatePage', { hero: '#modal .update-hero', title: '#modal .store-title', kind: '#modal .update-full-head .update-kind' });

/* The card in the feed carries the fix; the player who found the bug hears about it */
await page.goto(BASE + '/#/feed', { waitUntil: 'networkidle2' });
await page.reload({ waitUntil: 'networkidle2' });
await settle(1500);
await feedTo(ids.kadr);
await style(noBars);
await shot('card-kadr-updated');
await measure('updated', { chip: '#feed .feed-item.in-view .card-update' });
await style(calm);

const playerContext = await browser.createBrowserContext();
const player = await signedIn('mira', playerContext);
await player.goto(`${BASE}/#/activity`, { waitUntil: 'networkidle2' });
await settle(1400, player);
await style(calm, player);
await shot('player-activity', {}, player);
await playerContext.close();

// The way to Steam is the game studio's: «Небесный кит» with three items of its checklist done.
const studioContext = await browser.createBrowserContext();
const studio = await signedIn('polaris', studioContext);
await studio.goto(`${BASE}/#/steam`, { waitUntil: 'networkidle2' });
await settle(1500, studio);
await style(calm, studio);
await shot('steam', {}, studio);
await studioContext.close();

await writeFile(herePath('shots2/capture.json'), JSON.stringify({ width: W, height: H, scale: 3, at: new Date().toISOString(), rects }, null, 2));
await browser.close();
console.log('capture2 done');
