// Films the third cut (trailer3.html) into shots3/: a phone-sized dotop (390×797 points at 3×) on the local server
// seed3.mjs filled (the `prostim-trailer3` configuration in .claude/launch.json, port 4199). Runs once on a fresh seed:
// the comment, the task and the update happen for real.
//   1. Мира's feed, card by card without the bars, and the bars apart; she opens «Кадр» and writes the bug she found.
//   2. Кирилл sends her comment to the AI: the task goes to the folder «kadr» on his iPhone, a phone made a computer.
//      The phone speaks through its token as the page's agent does (phone.js): its channel stays open, so it is
//      «в сети», and the task's steps arrive as Claude Code in its Linux would send them — no model, no account.
//      Between the steps he leaves the project for the feed, his profile and Steam, where the agent's orb tells the step.
//   3. The Linux layer of «ИИ-мир → Подключить → Этот телефон» on its Claude Code and Codex cards. Their later states
//      (Linux starting, the download, the sign-in, «Подключён») are the layer's own markup, set on the page: nothing
//      boots, downloads or signs in here.
//   4. The fix goes out as update 2.0.1, and Мира's feed card of «Кадр» carries it.
// Where things are goes to shots3/capture.json.
//   node capture3.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { launch, herePath, sleep } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4199';
const TEXT = 'Нашла баг: экспорт обрезает тень, если она снизу';
const seed = JSON.parse(await readFile(herePath('shots3/seed.json'), 'utf8'));
const { ids, passwords } = seed;
const W = 390, H = 797;
const phone = {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  viewport: { width: W, height: H, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
};

const browser = await launch();
// The site's own sample posts stay out of the feed: only the cut's demo is there.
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
  await tab.emulate(phone);
  await tab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await tab.goto(BASE + '/', { waitUntil: 'networkidle2' });
  const status = await tab.evaluate(async (who, password) => (await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: who, password }) })).status, handle, passwords[handle]);
  if (status !== 200) throw new Error(`login ${handle}: ${status}`);
  // A new account first meets the interests picker: it is answered once, through the site's own call.
  await tab.evaluate(() => fetch('/api/me/onboarding', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ skip: true }) }));
  await tab.reload({ waitUntil: 'networkidle2' });
  return tab;
}

const settle = async (tab, ms = 900) => { await tab.waitForNetworkIdle({ idleTime: 400, timeout: 8000, concurrency: 2 }).catch(() => {}); await sleep(ms); };
const skipPicker = tab => tab.evaluate(() => { const skip = [...document.querySelectorAll('#modal[open] button')].find(button => button.textContent.trim() === 'Пропустить'); skip?.click(); return Boolean(skip); });
const shot = async (tab, name) => { if (await skipPicker(tab)) await sleep(700); await tab.screenshot({ path: herePath(`shots3/${name}.png`) }); console.log('shot', name); };
const style = (tab, css) => tab.evaluate(text => { let tag = document.querySelector('#capture-style'); if (!tag) { tag = document.createElement('style'); tag.id = 'capture-style'; document.head.append(tag); } tag.textContent = text; }, css);
// Nothing that comes and goes (toasts, pull-to-refresh, hints, the caret).
const calm = '#toast, .ptr, .mode-scrim, .skip-link, .boost-glow, .boost-next { display: none !important; } * { caret-color: transparent !important; } #modal .rail { display: none !important; }';
const noBars = `${calm} #topbar, #dock, #agent-orb { visibility: hidden !important; } video { visibility: hidden; }`;
const noOrb = `${calm} #agent-orb { display: none !important; }`;

const rects = {};
const box = (tab, selector) => tab.evaluate(target => {
  const element = document.querySelector(target);
  const rect = element?.getBoundingClientRect();
  return rect && rect.width ? { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 } : null;
}, selector);
const keep = () => writeFile(herePath('shots3/capture.json'), JSON.stringify({ width: W, height: H, scale: 3, at: new Date().toISOString(), rects }, null, 2));
const measure = async (tab, name, selectors) => { rects[name] ||= {}; for (const [key, selector] of Object.entries(selectors)) rects[name][key] = await box(tab, selector); await keep(); };
const go = async (tab, hash, ms = 1400) => { await tab.evaluate(value => { location.hash = value; }, hash); await settle(tab, ms); };

/* The iPhone's agent: its channel to the site stays open, so the phone is «в сети»; it reports its folder and the
   task it runs, and sends the task's steps. */
const agentHeaders = { authorization: `Bearer ${seed.token}`, 'content-type': 'application/json' };
const agentCall = async (path, body) => {
  const response = await fetch(BASE + path, { method: 'POST', headers: agentHeaders, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${(await response.text()).slice(0, 200)}`);
  return response.json();
};
const running = new Set();
const hello = () => agentCall('/api/agent/hello', { name: 'iPhone', allow: 'edit', version: '0.24.0', engines: seed.engines, workspaces: [{ key: 'kadr', name: 'kadr', isGit: true, branch: 'main', dirty: 0 }], running: [...running], screen: false });
const channel = new AbortController();
fetch(BASE + '/api/agent/stream', { headers: agentHeaders, signal: channel.signal }).then(async response => { for await (const chunk of response.body) void chunk; }).catch(() => {});
await sleep(400);
await hello();
const beat = setInterval(() => hello().catch(() => {}), 8000);

try {
  /* 1. Мира: the feed, then her comment under «Кадр» */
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
  for (const name of ['kadr', 'termy', 'whale', 'vizitka']) {
    await feedTo(mira, ids[name]);
    await style(mira, noBars);
    await shot(mira, `card-${name}`);
    if (name === 'kadr') await measure(mira, 'feed', { feed: '#feed', topbar: '#topbar', dock: '#dock' });
    await style(mira, calm);
  }
  // The bars alone, over nothing: the cut slides the cards under them.
  await style(mira, `${calm} #feed { visibility: hidden !important; } html, body, #app, main { background: transparent !important; }`);
  await mira.screenshot({ path: herePath('shots3/chrome-feed.png'), omitBackground: true });
  console.log('shot chrome-feed');
  await style(mira, calm);

  await mira.goto(`${BASE}/#/project/${ids.kadr}`, { waitUntil: 'networkidle2' });
  await settle(mira, 1600);
  await style(mira, calm);
  const toComments = async () => {
    await mira.evaluate(() => { const modal = document.querySelector('#modal'); const zone = modal.querySelector('.comments-zone') || modal.querySelector('.comments'); modal.scrollTop += zone.getBoundingClientRect().top - 64; });
    await settle(mira, 700);
  };
  await toComments();
  await mira.evaluate(() => [...document.querySelectorAll('#modal [data-action="comment-sort"]')].find(element => element.textContent.trim() === 'Новые')?.click());
  await settle(mira, 700);
  await toComments();
  await shot(mira, 'comment-list');
  rects.comment = { composer: await box(mira, '#modal #comment-form'), field: await box(mira, '#modal #comment-form input[name="text"]') };
  await mira.focus('#modal #comment-form input[name="text"]');
  await mira.keyboard.type(TEXT, { delay: 8 });
  await settle(mira, 500);
  await shot(mira, 'comment-typed');
  rects.comment.fieldStyle = await mira.evaluate(() => { const css = getComputedStyle(document.querySelector('#modal #comment-form input[name="text"]')); return { color: css.color, fontSize: css.fontSize, fontWeight: css.fontWeight, paddingLeft: css.paddingLeft }; });
  rects.comment.send = await mira.evaluate(() => { const form = document.querySelector('#modal #comment-form'); const button = form.querySelector('button[type="submit"]') || [...form.querySelectorAll('button')].pop(); const r = button.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await mira.evaluate(() => document.querySelector('#modal #comment-form').requestSubmit());
  await settle(mira, 1400);
  await toComments();
  await shot(mira, 'comment-sent');
  rects.comment.posted = await mira.evaluate(text => { const element = [...document.querySelectorAll('#modal .comments .comment')].find(node => node.textContent.includes(text)); const r = element?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; }, TEXT);
  await keep();

  /* 2. Кирилл: ИИ-мир with his iPhone, the comment as a task, its steps, the orb on other pages */
  const kirill = await signedIn('kirill');
  await go(kirill, '#/ai', 1800);
  await style(kirill, noOrb);
  await shot(kirill, 'ai-home');
  await kirill.goto(`${BASE}/#/project/${ids.kadr}`, { waitUntil: 'networkidle2' });
  await settle(kirill, 1600);
  await style(kirill, noOrb);
  const comment = await kirill.evaluate(text => {
    const node = [...document.querySelectorAll('#modal .comments .comment')].find(item => item.textContent.includes(text));
    return node?.dataset.comment || node?.querySelector('[data-action="comment-menu"], [data-action="comment-more"]')?.dataset.id || '';
  }, TEXT);
  if (!comment) throw new Error('kirill: no comment from Мира');
  // «В ИИ» from the comment's swipe: the same action, pressed on a button of its own.
  await kirill.evaluate((project, id) => { const button = document.createElement('button'); button.dataset.action = 'comment-task'; button.dataset.project = project; button.dataset.id = id; button.hidden = true; document.body.append(button); button.click(); button.remove(); }, ids.kadr, comment);
  await settle(kirill, 900);
  await shot(kirill, 'comment-task');
  await measure(kirill, 'commentTask', { send: '.comment-task .task-send', text: '.comment-task textarea', hint: '.comment-task .hub-hint' });
  await kirill.evaluate(() => document.querySelector('.comment-task .task-send').click());
  await settle(kirill, 1200);
  const detail = await kirill.evaluate(async id => (await (await fetch(`/api/workspaces/${id}`)).json()).workspace, seed.workspace);
  const task = [...(detail.tasks || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
  if (!task) throw new Error('no task from the comment');
  console.log('task', task.id, task.engine, task.status);
  running.add(task.id);
  await hello();
  const send = (status, events) => agentCall('/api/agent/events', { taskId: task.id, status, events });
  // The running task's card under the header (its steps in view), or the end of the chat.
  const workspacePage = async (at = 'top') => {
    await go(kirill, `#/ai/w/${seed.workspace}`, 1600);
    await style(kirill, noOrb);
    await kirill.evaluate(() => document.querySelectorAll('details.thinking, .runs details.tgroup, .runs details:has(.diff)').forEach(node => { node.open = true; }));
    await sleep(500);
    await kirill.evaluate(where => { const last = [...document.querySelectorAll('.runs > *')].at(-1); if (!last) return; if (where === 'end') last.scrollIntoView({ block: 'end' }); else window.scrollBy(0, last.getBoundingClientRect().top - 170); }, at);
    await settle(kirill, 600);
  };
  // Each page twice: bare, for the cut to draw the orb over it (its ring turns, its label changes), and with the
  // site's own orb telling its step, which the cut's drawing follows.
  const orbOn = async (hash, name, measureName, before = async () => {}) => {
    await go(kirill, hash, 1600);
    await before();
    await style(kirill, noOrb);
    await sleep(300);
    await shot(kirill, name.replace(/^orb-/, 'page-'));
    await style(kirill, calm);
    for (let round = 0; round < 3; round += 1) { await kirill.evaluate(() => document.querySelector('#agent-orb')?.classList.add('talk')); await sleep(500); }
    await shot(kirill, name);
    await measure(kirill, measureName, { orb: '#agent-orb', core: '#agent-orb .orb-core', label: '#agent-orb .orb-label' });
    rects[measureName].text = await kirill.evaluate(() => document.querySelector('#agent-orb .orb-label')?.textContent || '');
    await keep();
  };
  await send('running', [{ kind: 'start', engine: 'claude', model: 'claude-sonnet-5-5', sessionId: 'trailer3-kadr', version: '2.1.4', mode: 'edit' }]);
  await send('running', [{ kind: 'thinking', text: 'Тень обрезается снизу: значит, отступ при экспорте не учитывает её сдвиг вниз и размытие. Посмотрю exportPng.' }]);
  await send('running', [{ kind: 'tool', id: 's1', tool: 'search', text: 'padding', path: 'src' }, { kind: 'tool_result', id: 's1', ok: true, output: 'src/export.ts:6  const pad = shot.padding\nsrc/export.ts:7  return render(box.grow(pad))' }]);
  await send('running', [{ kind: 'tool', id: 'r1', tool: 'read', path: 'src/export.ts' }, { kind: 'tool_result', id: 'r1', ok: true, output: "import { render } from './canvas'\n\nexport function exportPng(shot) {\n  const box = shot.bounds()\n  const { blur, y } = shot.shadow\n  const pad = shot.padding\n  return render(box.grow(pad))\n}" }]);
  await workspacePage();
  await shot(kirill, 'ws-reading');
  await send('running', [{ kind: 'tool', id: 'e1', tool: 'edit', path: 'src/export.ts', diff: [{ type: '@', text: '@@ export function exportPng(shot) {' }, { type: ' ', text: 'const { blur, y } = shot.shadow' }, { type: '-', text: 'const pad = shot.padding' }, { type: '+', text: 'const pad = shot.padding + blur * 2' }, { type: '-', text: 'return render(box.grow(pad))' }, { type: '+', text: 'return render(box.grow(pad, pad + y))' }] }]);
  await workspacePage();
  await shot(kirill, 'ws-editing');
  await orbOn('#/feed', 'orb-feed', 'orbFeed', () => feedTo(kirill, ids.whale));
  await orbOn('#/me', 'orb-me', 'orbMe');
  await send('running', [{ kind: 'tool_result', id: 'e1', ok: true, output: '' }, { kind: 'tool', id: 'b1', tool: 'bash', text: 'npm test', command: 'npm test' }]);
  await orbOn('#/steam', 'orb-steam', 'orbSteam');
  await send('running', [{ kind: 'tool_result', id: 'b1', ok: true, output: '✓ тень не обрезается при экспорте\n✓ тень снизу и справа\n12/12 тестов' }]);
  running.delete(task.id);
  await send('done', [{ kind: 'changes', files: [{ path: 'src/export.ts', status: 'M' }] }, { kind: 'done', ok: true, text: 'Готово: тень больше не обрезается при экспорте — отступ учитывает её размытие и сдвиг вниз. Тесты проходят.', durationMs: 72000 }]);
  await hello();
  await orbOn('#/feed', 'orb-done', 'orbDone', () => feedTo(kirill, ids.vizitka));
  await workspacePage('end');
  await shot(kirill, 'ws-done');
  await measure(kirill, 'wsDone', { publish: '[data-action="task-to-update"]' });

  /* 3. Linux: the cards as they open, then the states of Claude Code's card */
  await go(kirill, '#/ai/connect/here', 1400);
  await style(kirill, noOrb);
  await shot(kirill, 'connect-here');
  await measure(kirill, 'connectHere', { linux: '[data-action="linux-open"]' });
  await kirill.evaluate(() => document.querySelector('[data-action="linux-open"]')?.click());
  await settle(kirill, 1800);
  const opened = await kirill.evaluate(() => Boolean(document.querySelector('.linux-engine[data-engine="claude"]')));
  if (!opened) throw new Error('linux: no cards');
  await shot(kirill, 'linux-home');
  await measure(kirill, 'linux', { claude: '.linux-engine[data-engine="claude"]', codex: '.linux-engine[data-engine="codex"]', connect: '.linux-engine[data-engine="claude"] [data-linux="connect"]', status: '.linux-status', head: '.linux-head' });
  const stage = (status, body, ready = false) => kirill.evaluate((statusText, html, done) => {
    const card = document.querySelector('.linux-engine[data-engine="claude"]');
    card.querySelector('.linux-engine-body').innerHTML = html;
    card.classList.toggle('ready', done);
    const layer = card.closest('[data-status]');
    if (layer) layer.dataset.status = /Работает/.test(statusText) ? 'running' : 'loading';
    const small = document.querySelector('.linux-status small');
    if (small) small.textContent = statusText;
  }, status, body, ready);
  const dots = '<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>';
  const cancel = '<button class="linux-chip">Отмена</button>';
  await stage('Ядро 18 / 31 МБ', `<p class="linux-progress">${dots}<span>Запускаю Linux…</span></p>${cancel}`);
  await sleep(300);
  await shot(kirill, 'linux-boot');
  await stage('Работает · 1024 МБ памяти · 2 ядра', `<p class="linux-progress">${dots}<span>Скачиваю Claude Code · 212 МБ</span></p>${cancel}`);
  await sleep(300);
  await shot(kirill, 'linux-download');
  const steps = '<ol class="linux-steps"><li><b>1</b><span>Открой вход и войди в аккаунт Claude. Может открыться приложение Claude — так тоже можно.</span></li><li><b>2</b><span>Нажми «Authorize». Кнопка иногда думает 10–20 секунд — подожди.</span></li><li><b>3</b><span>Скопируй код, вернись на эту страницу и вставь его сюда.</span></li></ol>';
  const external = await kirill.evaluate(() => document.querySelector('.linux-engine [data-linux] svg')?.outerHTML || '');
  await stage('Работает · 1024 МБ памяти · 2 ядра', `${steps}<a class="btn btn-ghost btn-block" href="#" data-linux="open-login">${external} Открыть вход Claude</a><form class="linux-code-form"><input name="code" placeholder="Код со страницы Claude" aria-label="Код со страницы Claude"><button type="button" class="btn btn-ghost">Вставить</button><button class="btn btn-primary">Готово</button></form>${cancel}`);
  await sleep(300);
  await shot(kirill, 'linux-signin');
  await measure(kirill, 'linuxSignin', { code: '.linux-engine[data-engine="claude"] .linux-code-form input', ready: '.linux-engine[data-engine="claude"] .linux-code-form .btn-primary', login: '.linux-engine[data-engine="claude"] [data-linux="open-login"]' });
  await stage('Работает · 1024 МБ памяти · 2 ядра', '<p class="linux-done">Подключён · 2.1.4. Задачи из ИИ-мира на этом телефоне можно отдавать Claude Code.</p><div class="linux-engine-actions"><button class="btn btn-ghost btn-sm" data-linux="open-tool">Открыть в терминале</button><button class="linux-chip">Выйти</button></div>', true);
  await sleep(300);
  await shot(kirill, 'linux-done');
  await measure(kirill, 'linuxDone', { done: '.linux-engine[data-engine="claude"] .linux-done' });

  /* 4. The fix as update 2.0.1; Мира's feed card carries it */
  const update = await kirill.evaluate(async (project, taskId) => {
    const response = await fetch(`/api/projects/${project}/updates`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'small', version: '2.0.1', title: 'Экспорт без обрезки', text: 'Тень больше не обрезается при экспорте — спасибо Мире за отзыв.', taskId }) });
    return `${response.status} ${(await response.text()).slice(0, 120)}`;
  }, ids.kadr, task.id);
  console.log('update', update);
  await mira.goto(BASE + '/#/feed', { waitUntil: 'networkidle2' });
  await mira.reload({ waitUntil: 'networkidle2' });
  await settle(mira, 1500);
  await style(mira, calm);
  await feedTo(mira, ids.kadr);
  await style(mira, noBars);
  await shot(mira, 'card-kadr-updated');
  await measure(mira, 'updated', { chip: '#feed .feed-item.in-view .card-update' });
} finally {
  clearInterval(beat);
  channel.abort();
  await browser.close();
}
