// The phone's screens in the short are the real site: this fills an empty local dotop with a small demo and films it at
// 390 × 852 points, 3×, into assets/. The game's cover and the picture of its bug come from the short itself
// (assets/cover-game.jpg and assets/bug-game.jpg, see README). Local test accounts only.
//   DATA_DIR=<empty folder> PORT=4265 … node server/index.mjs   (in site/), then   node capture.mjs
import puppeteer from 'puppeteer-core';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BASE = process.env.SHORT_URL || 'http://127.0.0.1:4265';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(BASE)) throw new Error('capture.mjs only films a local server');
const here = path => fileURLToPath(new URL(path, import.meta.url)), sleep = ms => new Promise(ok => setTimeout(ok, ms));
const data = async path => `data:image/jpeg;base64,${(await readFile(here(path))).toString('base64')}`;
async function call(who, method, path, body, headers = {}) {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(who?.cookie ? { cookie: who.cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }), text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 200)}`);
  return { data: text ? JSON.parse(text) : {}, cookie: r.headers.get('set-cookie') };
}
const names = { polaris: 'Студия Полярис', nika: 'Ника Ритм', kirill: 'Кирилл Ланцев', mira: 'Мира Котова', lesha: 'Лёша Орлов', vera: 'Вера Лис', gleb: 'Глеб Смирнов', sasha: 'Саша Белов' }, people = {};
for (const [handle, name] of Object.entries(names)) { const r = await call(null, 'POST', '/api/auth/register', { handle, name, password: 'localTest123' }); people[handle] = { cookie: r.cookie.split(';')[0] }; }
const posts = [['game', 'kirill', 'games', 'Острова', 'Прыгай по островам и собирай искры. Один палец, никакой спешки.', 'assets/cover-game.jpg', { demo: 'https://example.com/islands/', platforms: ['web'], stage: 'beta', pricing: 'free', tags: ['Аркада', 'Инди'] }],
  ['rhythm', 'nika', 'apps', 'Ритм', 'Трекер привычек, который не ругает: вода, сон и шаги в трёх кольцах.', '../promo/assets/covers/cover-rhythm.jpg', { stage: 'release', platforms: ['web'], demo: 'https://example.com/r/' }],
  ['kadr', 'nika', 'tools', 'Кадр', 'Делает из скриншота картинку для поста: фон, тень и рамка за секунду.', '../promo/assets/covers/cover-kadr.jpg', { stage: 'release', platforms: ['web'], demo: 'https://example.com/k/' }],
  ['whale', 'polaris', 'games', 'Небесный кит', 'Тихое приключение на спине кита: острова в облаках, ветер и закаты.', '../promo/assets/covers/cover-whale.jpg', { stage: 'demo', platforms: ['web'], demo: 'https://example.com/w/' }]];
const ids = {};
for (const [key, who, category, title, summary, cover, more] of posts) ids[key] = (await call(people[who], 'POST', '/api/projects', { title, category, summary, images: [await data(cover)], ...more })).data.project.id;
for (const id of Object.values(ids)) for (const who of ['mira', 'lesha', 'vera', 'gleb', 'sasha']) await call(people[who], 'POST', `/api/projects/${id}/vote`).catch(() => {});
for (const who of ['mira', 'vera']) await call(people[who], 'POST', `/api/projects/${ids.game}/demo`, { rating: 5 }).catch(() => {});
await call(people.lesha, 'POST', `/api/projects/${ids.game}/comments`, { text: 'Залип на полчаса, верните меня' });
const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
await call(people.mira, 'POST', `/api/projects/${ids.game}/bugs`, { kind: '', text: 'Остров рассыпается под ногами', record: { v: 1, url: 'https://example.com/islands/', log: [0, 16, 33], size: [390, 700, 3], errors: [{ at: 11800, kind: 'error', text: 'island.body is undefined', where: 'islands.js:42' }], trail: [], ms: 12000, ua, touch: 5, title: 'Острова', platform: 'iPhone', languages: ['ru'], shot: await data('assets/bug-game.jpg') } });
// The author's phone made a computer: the game's folder on it, and the AI at work there.
const phone = (await call(people.kirill, 'POST', '/api/devices/phone', { name: 'iPhone' })).data, auth = { authorization: `Bearer ${phone.token}` };
const engines = [{ id: 'claude', label: 'Claude Code · Linux', version: '2.1.4', ok: true, note: '' }, { id: 'codex', label: 'Codex · Linux', version: '0.98.0', ok: true, note: '' }];
const hello = running => call(null, 'POST', '/api/agent/hello', { name: 'iPhone', allow: 'edit', version: '0.24.0', engines, workspaces: [{ key: 'islands', name: 'islands', isGit: true, branch: 'main', dirty: 0 }], running, screen: false }, auth);
const ws = (await hello([])).data.workspaces.islands;
await call(people.kirill, 'POST', `/api/projects/${ids.game}/link`, { workspaceId: ws });
const stream = new AbortController(); fetch(`${BASE}/api/agent/stream`, { headers: auth, signal: stream.signal }).then(async r => { for await (const chunk of r.body) void chunk; }).catch(() => {});

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--hide-scrollbars', '--disable-site-isolation-trials', '--disable-features=IsolateOrigins,site-per-process'] });
const calm = ':root{--safe-t:52px!important;--safe-b:22px!important} #toast,.ptr,.cta-float,.mode-scrim,.skip-link,.boost-glow,.boost-next,#agent-orb,.dock-badge,#dock .badge,#topbar .badge{display:none!important} #modal .player.replay{padding-top:40px!important} *{caret-color:transparent!important;animation-duration:.01s!important}';
async function page(who) {
  const context = await browser.createBrowserContext(), tab = await context.newPage(); const [name, value] = people[who].cookie.split('='); await context.setCookie({ name, value, domain: '127.0.0.1', path: '/' });
  await tab.setUserAgent(ua); await tab.setViewport({ width: 390, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true }); await tab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await tab.evaluateOnNewDocument(() => { try { localStorage.setItem('dotop-lang', 'ru'); localStorage.setItem('dotop-theme', 'dark'); } catch {} });
  await tab.setBypassServiceWorker(true); await tab.setRequestInterception(true);
  const picture = await data('assets/bug-game.jpg');
  tab.on('request', async request => {
    const url = new URL(request.url());
    // The recording's own page is not on the internet: its stand-in shows where the game broke and tells the player so.
    if (url.hostname === 'example.com') return request.respond({ status: 200, contentType: 'text/html', body: `<body style="margin:0;background:#dff3ee"><img src="${picture}" style="width:100vw;height:100vh;object-fit:cover;object-position:50% 40%"><script>const say=m=>parent.postMessage(m,'*');say({type:'dotop:replay-ready',size:[390,700]});let n=0;setInterval(()=>{n=Math.min(9200,n+400);say({type:'dotop:replay-progress',ms:n,total:12000})},40)</script>` });
    if (url.pathname === '/data.js') { const source = await (await fetch(request.url())).text(); return request.respond({ status: 200, contentType: 'text/javascript; charset=utf-8', body: source.replace(/export const demoProjects = \[[\s\S]*?\n\];\n/, 'export const demoProjects = [];\n') }); }
    request.continue();
  });
  tab.on('pageerror', e => console.error(who, e.message));
  await tab.goto(`${BASE}/#/feed`, { waitUntil: 'networkidle2' }); await tab.evaluate(() => fetch('/api/me/onboarding', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ skip: true }) })); await tab.reload({ waitUntil: 'networkidle2' }); await sleep(900);
  return tab;
}
const style = (tab, css) => tab.evaluate(value => { let tag = document.querySelector('#film'); if (!tag) { tag = document.createElement('style'); tag.id = 'film'; document.head.append(tag); } tag.textContent = value; }, css);
const shot = async (tab, name, more = {}) => { await tab.evaluate(() => { for (const b of document.querySelectorAll('#modal[open] button')) if (b.textContent.trim() === 'Пропустить') b.click(); }); await sleep(250); await tab.screenshot({ path: here(`assets/${name}.png`), ...more }); console.log('shot', name); };

const mira = await page('mira');
for (const [key, name] of [['whale', 'feed-a'], ['kadr', 'feed-b'], ['rhythm', 'feed-c'], ['game', 'feed-game']]) {
  await style(mira, `${calm} #topbar,#dock{visibility:hidden!important}`);
  await mira.evaluate(id => { const feed = document.querySelector('#feed'), item = [...feed.querySelectorAll('.feed-item')].find(e => e.dataset.project === id && !e.dataset.boost); feed.style.scrollSnapType = 'none'; feed.scrollTop = item.offsetTop; feed.dispatchEvent(new Event('scroll')); }, ids[key]); await sleep(900);
  await shot(mira, name);
}
await style(mira, `${calm} #feed{visibility:hidden!important} html,body,#app,main{background:transparent!important}`); await shot(mira, 'chrome', { omitBackground: true });

const kirill = await page('kirill');
await kirill.evaluate(id => { location.hash = `#/project/${id}`; }, ids.game); await sleep(1500); await style(kirill, calm);
await kirill.evaluate(() => document.querySelector('[data-action="bug-replay"]').click()); await sleep(2200); await shot(kirill, 'author');
await kirill.evaluate(() => document.querySelector('#modal[open]')?.close());

const task = (await call(people.kirill, 'POST', `/api/workspaces/${ws}/tasks`, { prompt: 'Почини: остров рассыпается под ногами. Запись бага приложена.', engine: 'claude', mode: 'edit' })).data.task;
await hello([task.id]);
const send = (status, events) => call(null, 'POST', '/api/agent/events', { taskId: task.id, status, events }, auth);
await send('running', [{ kind: 'start', engine: 'claude', model: 'claude-opus-5-6', sessionId: 'short', version: '2.1.4', mode: 'edit' }]);
await send('running', [{ kind: 'text', text: 'Повторил запись: остров теряет опору на 12-й секунде. Причина в islands.js.' }]);
await send('running', [{ kind: 'tool', id: 'e1', tool: 'edit', path: 'src/islands.js', diff: [{ type: '@', text: '@@ function land(ball, island) {' }, { type: '-', text: 'island.body.remove()' }, { type: '+', text: 'island.body.hold(ball)' }, { type: '-', text: 'ball.y = island.y' }, { type: '+', text: 'ball.y = island.y + ball.r' }] }, { kind: 'tool_result', id: 'e1', ok: true, output: '' }]);
await send('running', [{ kind: 'tool', id: 'b1', tool: 'bash', text: 'Прогоняю запись ещё раз', command: 'node replay-run.mjs' }, { kind: 'tool_result', id: 'b1', ok: true, output: '✓ остров держит\n✓ запись прошла до конца' }]);
const work = async name => {
  await kirill.evaluate(id => { location.hash = '#/feed'; setTimeout(() => { location.hash = `#/ai/w/${id}`; }, 60); }, ws); await sleep(2200); await style(kirill, calm);
  await kirill.evaluate(() => { document.querySelectorAll('.runs details:has(.diff), .runs details.tgroup').forEach(d => { d.open = true; }); }); await sleep(500);
  await kirill.evaluate(() => { const last = [...document.querySelectorAll('.runs > *')].at(-1); if (last) window.scrollBy(0, last.getBoundingClientRect().top - 150); }); await sleep(600); await shot(kirill, name);
};
await work('task');
await send('done', [{ kind: 'changes', files: [{ path: 'src/islands.js', status: 'M' }] }, { kind: 'done', ok: true, text: 'Готово: остров больше не рассыпается. Запись игрока прошла до конца.' }]); await hello([]);
await work('done');
const bug = (await (await fetch(`${BASE}/api/projects/${ids.game}`, { headers: { cookie: people.kirill.cookie } })).json()).project?.comments?.find(c => c.replay)?.id;
await call(people.kirill, 'POST', `/api/projects/${ids.game}/updates`, { title: 'Острова держат', text: 'Починили остров, который рассыпался под ногами. Спасибо @mira!', version: '1.1', ...(bug ? { feedbackIds: [bug] } : {}) });
await writeFile(here('assets/seed.json'), JSON.stringify({ ids, ws }));
const again = await page('mira'); await style(again, calm);
await again.evaluate(() => { location.hash = '#/activity'; }); await sleep(1500); await style(again, calm); await shot(again, 'news');
await again.evaluate(id => { location.hash = `#/project/${id}`; }, ids.game); await sleep(1600); await style(again, calm); await shot(again, 'fresh');
stream.abort(); browser.process()?.kill(); process.exit(0);
