// Films the app for the trailer: screenshots of a phone-sized dotop (390×797 points at 3×, the screen under an
// iPhone status bar), logged in as the demo author from seed.mjs. Feed cards are taken without the top bar and
// the tab bar, and the bars on their own with a clear background, so the trailer can swipe the cards under
// bars that stay put. Then the loop between the feed and ИИ-мир happens for real, step by step: a player's bug
// becomes a task on the paired computer, the task's steps arrive the way the agent sends them, the result is
// published as an update of the post, and the player is told. Where things are on each shot goes to
// shots/capture.json, so the trailer can tap, highlight and zoom at the right spot. The loop runs once: a run
// after it keeps the shots from before the update.
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { launch, herePath, sleep } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
const ids = JSON.parse(await readFile(herePath('shots/seed.json'), 'utf8'));
const passwords = JSON.parse(await readFile(herePath('.accounts.json'), 'utf8'));
const W = 390, H = 797;
const phone = {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  viewport: { width: W, height: H, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
};

const browser = await launch();
async function signedIn(handle, context = browser) {
  const tab = await context.newPage();
  await tab.emulate(phone);
  await tab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await tab.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await tab.evaluate(async (who, password) => {
    const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: who, password }) });
    if (!response.ok) throw new Error('login failed');
  }, handle, passwords[handle]);
  await tab.reload({ waitUntil: 'networkidle2' });
  if (await tab.evaluate(() => document.querySelector('#dock')?.textContent.includes('Войти'))) throw new Error(`${handle} is not signed in`);
  return tab;
}
const page = await signedIn('polaris');
const api = (method, path, body) => page.evaluate(async (m, p, b) => { const response = await fetch(p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: response.status, body: await response.json().catch(() => ({})) }; }, method, path, body);
const projectNow = async id => (await api('GET', '/api/bootstrap')).body.projects.find(project => project.id === id);

const settle = async (ms = 900, tab = page) => { await tab.waitForNetworkIdle({ idleTime: 400, timeout: 8000, concurrency: 2 }).catch(() => {}); await sleep(ms); };
// A new account is asked once «Что тебе интересно?»; the demo people skip it whenever it comes up.
const skipPicker = tab => tab.evaluate(() => { const skip = [...document.querySelectorAll('#modal[open] button')].find(button => button.textContent.trim() === 'Пропустить'); skip?.click(); return Boolean(skip); });
const shot = async (name, options = {}, tab = page) => { if (await skipPicker(tab)) await sleep(700); await tab.screenshot({ path: herePath(`shots/${name}.png`), ...options }); console.log('shot', name); };
const style = (css, tab = page) => tab.evaluate(text => { let tag = document.querySelector('#capture-style'); if (!tag) { tag = document.createElement('style'); tag.id = 'capture-style'; document.head.append(tag); } tag.textContent = text; }, css);
// Nothing that comes and goes: toasts, pull-to-refresh, the «next is an ad» hint, the caret.
const calm = '#toast, .ptr, .mode-scrim, .skip-link, .boost-glow, .boost-next { display: none !important; } * { caret-color: transparent !important; }';
const noBars = `${calm} #topbar, #dock { visibility: hidden !important; } video { visibility: hidden; }`;

const previous = JSON.parse(await readFile(herePath('shots/capture.json'), 'utf8').catch(() => '{}'));
const rects = previous.rects || {};
const box = async (selector, tab = page) => tab.evaluate(target => {
  const element = document.querySelector(target);
  const rect = element?.getBoundingClientRect();
  return rect && rect.width ? { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 } : null;
}, selector);
const measure = async (name, selectors, tab = page) => { rects[name] = {}; for (const [key, selector] of Object.entries(selectors)) rects[name][key] = await box(selector, tab); };

/* The feed: card by card */
await page.goto(BASE + '/#/feed', { waitUntil: 'networkidle2' });
await settle(1500);
await style(calm);
async function feedTo(id) {
  await page.evaluate(target => {
    const feed = document.querySelector('#feed');
    const item = [...feed.querySelectorAll('.feed-item')].find(element => element.dataset.project === target && !element.dataset.boost);
    feed.style.scrollSnapType = 'none';
    feed.scrollTop = item.offsetTop;
  }, id);
  await settle(1200);
}
const voteButton = '#feed .feed-item.in-view [data-action="vote"]';
const flowDone = Boolean((await projectNow(ids.aurora))?.updates?.length);
for (const [name, id] of [['aurora', ids.aurora], ['termy', ids.termy], ['rhythm', ids.rhythm], ['pixel', ids.pixel], ['flowboard', ids.flowboard]]) {
  await feedTo(id);
  if (name === 'rhythm' && await page.evaluate(selector => document.querySelector(selector)?.getAttribute('aria-pressed') === 'true', voteButton)) {
    await page.evaluate(selector => document.querySelector(selector).click(), voteButton);
    await sleep(1200);
  }
  await style(noBars);
  if (!(name === 'aurora' && flowDone)) await shot(`card-${name}`);
  if (name === 'aurora') { await style(calm); await measure('feed', { feed: '#feed', topbar: '#topbar', dock: '#dock' }); }
  if (name === 'rhythm') {
    await measure('rhythm', { vote: voteButton });
    await page.evaluate(selector => document.querySelector(selector).click(), voteButton);
    await sleep(1400);
    await shot('card-rhythm-voted');
  }
}
await feedTo(ids.aurora);
await style(`${calm} #feed { visibility: hidden !important; } html, body { background: transparent !important; }`);
await shot('chrome-feed', { omitBackground: true });
await style(calm);

/* The feed as a grid: the corner button, then a two-finger pinch for three columns */
await feedTo(ids.flowboard);
await page.evaluate(() => document.querySelector('[aria-label="Лента сеткой"]').click());
await settle(1600);
await shot('grid2');
await measure('grid2', { flowboard: `#feed-grid .grid-tile[data-id="${ids.flowboard}"]`, aurora: `#feed-grid .grid-tile[data-id="${ids.aurora}"]` });
const cdp = await page.createCDPSession();
const pinch = async (from, to, steps = 14) => {
  const at = gap => [{ x: W / 2 - gap / 2, y: 420, id: 1 }, { x: W / 2 + gap / 2, y: 420, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
  for (let step = 1; step <= steps; step += 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + (to - from) * step / steps) }); await sleep(24); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
await pinch(240, 110);
await settle(1600);
// Three columns, scrolled so the tile the trailer opens sits in the middle of the screen.
await page.evaluate(id => { const grid = document.querySelector('#feed-grid'); const tile = grid.querySelector(`.grid-tile[data-id="${id}"]`); grid.scrollTop += tile.getBoundingClientRect().top - 330; }, ids.aurora);
await settle(1200);
await shot('grid3');
await measure('grid3', { flowboard: `#feed-grid .grid-tile[data-id="${ids.flowboard}"]`, aurora: `#feed-grid .grid-tile[data-id="${ids.aurora}"]` });
await pinch(110, 240); await settle(1200);
await pinch(110, 260); await settle(1600);

/* The post, its comments and the menu of a player's bug report */
const openPost = async () => { await page.goto(`${BASE}/#/project/${ids.aurora}`, { waitUntil: 'networkidle2' }); await settle(1600); await style(calm); };
const scrollModalTo = async selector => { await page.evaluate(target => { const modal = document.querySelector('#modal'); const element = modal.querySelector(target); modal.scrollTop += element.getBoundingClientRect().top - 70; }, selector); await settle(800); };
await openPost();
if (!flowDone) {
  await shot('post-top');
  await measure('post', { gallery: '#modal .store-gallery', top: '#modal .store-top', title: '#modal .store-title' });
}
const bug = (await projectNow(ids.aurora)).comments.find(item => /фонарь гаснет/.test(item.text));
if (!flowDone) {
  await scrollModalTo('.comments-zone');
  await shot('post-comments');
  rects.comments = { rows: await page.evaluate(() => [...document.querySelectorAll('#modal .comment')].slice(0, 4).map(row => { const r = row.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, text: row.textContent.slice(0, 40) }; })) };
  await page.evaluate(id => document.querySelector(`#modal .comment[data-comment="${id}"] [data-action="comment-menu"]`).click(), bug.id);
  await sleep(900);
  await shot('comment-menu');
  await measure('menu', { task: '.cmenu-host [data-action="comment-task"]', menu: '.cmenu-host .cmenu' });
  await page.keyboard.press('Escape');
  await sleep(400);

  /* The loop: bug → task on the computer → its steps → an update of the post */
  const created = await api('POST', `/api/projects/${ids.aurora}/comments/${bug.id}/task`, { mode: 'edit' });
  if (created.status !== 200) throw new Error(`task: ${created.status} ${JSON.stringify(created.body)}`);
  const task = created.body.task;
  // The fix itself, in the game's folder, so «Изменения» and git see it too.
  const lantern = join(herePath('.agent/'), 'projects', 'northern-lights', 'scripts', 'lantern.gd');
  await writeFile(lantern, (await readFile(lantern, 'utf8')).replace('light = save.get("light")', 'light = save.get("light", 1.0)\n\tif light <= 0.0:\n\t\tlight = 1.0'));
  const token = JSON.parse(await readFile(herePath('.agent/agent.json'), 'utf8')).token;
  const send = (status, events) => fetch(`${BASE}/api/agent/events`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ taskId: task.id, status, events }) }).then(response => response.json());
  const model = /codex|gpt/.test(task.engine) ? 'gpt-5.5-codex' : 'claude-sonnet-5-5';
  const steps = [
    ['running', [{ kind: 'start', engine: task.engine === 'cloud' ? 'claude' : task.engine === 'cloud-gpt' ? 'codex' : task.engine, model, sessionId: 'trailer', version: '', mode: 'edit' }]],
    ['running', [{ kind: 'thinking', text: 'Игрок пишет, что фонарь гаснет после сохранения. Посмотрю, откуда фонарь берёт свет при загрузке.' }]],
    ['running', [{ kind: 'tool', id: 's1', tool: 'search', text: 'light', path: 'scripts' }, { kind: 'tool_result', id: 's1', ok: true, output: 'scripts/lantern.gd:3  var light := 1.0\nscripts/lantern.gd:7  light = save.get("light")' }]],
    ['running', [{ kind: 'tool', id: 'r1', tool: 'read', path: 'scripts/lantern.gd' }, { kind: 'tool_result', id: 'r1', ok: true, output: 'extends Node3D\n\nvar light := 1.0\n\nfunc _ready():\n\tvar save := SaveGame.load_slot()\n\tlight = save.get("light")\n\t$Lamp.energy = light' }]],
    ['running', [{ kind: 'text', text: 'Нашёл: в старых сохранениях нет поля `light`, и `save.get("light")` возвращает пустое значение — фонарь гаснет. Поставлю значение по умолчанию.' }]],
    ['running', [{ kind: 'tool', id: 'e1', tool: 'edit', path: 'scripts/lantern.gd', diff: [{ type: '@', text: '@@ func _ready():' }, { type: ' ', text: 'var save := SaveGame.load_slot()' }, { type: '-', text: 'light = save.get("light")' }, { type: '+', text: 'light = save.get("light", 1.0)' }, { type: '+', text: 'if light <= 0.0:' }, { type: '+', text: '    light = 1.0' }, { type: ' ', text: '$Lamp.energy = light' }] }, { kind: 'tool_result', id: 'e1', ok: true, output: '' }]],
    ['running', [{ kind: 'tool', id: 'b1', tool: 'bash', text: 'Проверяю загрузку старого сохранения', command: 'godot --headless --script tests/test_lantern.gd' }, { kind: 'tool_result', id: 'b1', ok: true, output: '✓ фонарь горит после загрузки (3/3)' }]],
    ['done', [{ kind: 'changes', files: [{ path: 'scripts/lantern.gd', status: 'M' }] }, { kind: 'done', ok: true, text: 'Готово: фонарь больше не гаснет после загрузки. В `scripts/lantern.gd` у света теперь значение по умолчанию 1.0, если в старом сохранении его нет.', durationMs: 48000 }]]
  ];
  for (const [status, events] of steps) { await send(status, events); await sleep(120); }

  await filmTask(true);
  // «Опубликовать как обновление»: the update goes to the post, the bug is closed, the player is told.
  const published = await api('POST', `/api/projects/${ids.aurora}/updates`, { title: 'Фонарь больше не гаснет', version: '0.3', text: 'Старые сохранения загружаются со светом. Спасибо Мире за баг!', taskId: task.id });
  if (published.status !== 200) throw new Error(`update: ${published.status}`);
} else await filmTask(false);

// The task on the computer's page in ИИ-мир, with the computer online as it would be while the author works.
async function filmTask(withEnd) {
  const agent = spawn(process.execPath, [herePath('../../site/agent/prostim-agent.mjs')], { env: { ...process.env, HOME: herePath('.agent/home'), PROSTIM_AGENT_CONFIG: herePath('.agent/agent.json') }, stdio: 'ignore' });
  try {
    for (let attempt = 0; attempt < 60; attempt += 1) { if ((await api('GET', '/api/workspaces')).body.workspaces?.some(item => item.id === ids.workspace && item.device?.online)) break; await sleep(250); }
    await page.goto(`${BASE}/#/ai/w/${ids.workspace}`, { waitUntil: 'networkidle2' });
    await settle(2200);
    await style(calm);
    await page.evaluate(() => document.querySelectorAll('details.thinking').forEach(node => { node.open = true; }));
    await settle(500);
    // The page keeps itself at the newest step; each shot scrolls its own part into view.
    const scrollTo = (selector, block) => page.evaluate((target, where) => document.querySelector(target)?.scrollIntoView({ block: where }), selector, block);
    await scrollTo('.runs > *', 'start');
    await page.evaluate(() => window.scrollBy(0, -120));
    await settle(700);
    await shot('task-top');
    await scrollTo('.diff', 'center');
    await settle(700);
    await shot('task-mid');
    await measure('taskMid', { diff: '.diff' });
    if (withEnd) {
      await scrollTo('[data-action="task-to-update"]', 'center');
      await settle(700);
      await shot('task-bottom');
      await measure('task', { publish: '[data-action="task-to-update"]' });
    }
  } finally {
    agent.kill();
  }
}

// The post's card in the feed now carries its update (a reload: the page fetches the feed again).
await page.goto(BASE + '/#/feed', { waitUntil: 'networkidle2' });
await page.reload({ waitUntil: 'networkidle2' });
await settle(1500);
await feedTo(ids.aurora);
await style(noBars);
if (await skipPicker(page)) await sleep(700);
await shot('card-aurora-updated');
await measure('updated', { chip: '#feed .feed-item.in-view .card-update' });
await style(calm);

// The player who found the bug: her notifications.
const playerContext = await browser.createBrowserContext();
const player = await signedIn('mira', playerContext);
await player.goto(`${BASE}/#/activity`, { waitUntil: 'networkidle2' });
await settle(1400, player);
await style(calm, player);
await shot('player-activity', {}, player);
rects.notice = { text: await player.evaluate(() => [...document.querySelectorAll('main *')].filter(node => node.children.length < 6).map(node => node.textContent.trim().replace(/\s+/g, ' ')).find(text => text.length < 160 && /0\.3|Фонарь больше|исправ|почин/i.test(text)) || '') };
await playerContext.close();

/* The author's Steam tab and the publisher's page */
await openPost();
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
await page.goto(`${BASE}/#/steam`, { waitUntil: 'networkidle2' });
await settle(1500);
await style(calm);
await shot('steam');

await writeFile(herePath('shots/capture.json'), JSON.stringify({ width: W, height: H, scale: 3, at: new Date().toISOString(), rects }, null, 2));
await browser.close();
