// The phone's screens in the film are the real site: this fills an empty local dotop with a small demo and films it at
// 390 × 852 points, 3×, into assets/screens/. The game's cover is Blender's (scenes/cover.py). Local test accounts only.
//   node model.mjs 4210 &  DATA_DIR=<empty folder> PORT=4266 AI_COMPAT_URL=http://127.0.0.1:4210/v1 AI_COMPAT_KEY=local AI_COMPAT_MODEL=deepseek-chat
//   MAIL_TRANSPORT=console REQUIRE_EMAIL=0 DATABASE_URL= AUTH_LIMIT=500 STEAM_SYNC=0 CLOUD_CUSTOM_BASE_LOCAL=1 node ../../site/server/index.mjs   then   node capture.mjs
import puppeteer from 'puppeteer-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BASE = process.env.RISE_URL || 'http://127.0.0.1:4266';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(BASE)) throw new Error('capture.mjs only films a local server');
const here = path => fileURLToPath(new URL(path, import.meta.url)), sleep = ms => new Promise(ok => setTimeout(ok, ms));
const data = async path => `data:image/jpeg;base64,${(await readFile(here(path))).toString('base64')}`;
async function call(who, method, path, body, headers = {}) {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(who?.cookie ? { cookie: who.cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }), text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 200)}`);
  return { data: text ? JSON.parse(text) : {}, cookie: r.headers.get('set-cookie') };
}
const names = { polaris: 'Студия Полярис', nika: 'Ника Ритм', kirill: 'Кирилл Ланцев', mira: 'Мира Котова', lesha: 'Лёша Орлов', vera: 'Вера Лис', gleb: 'Глеб Смирнов', sasha: 'Саша Белов' }, people = {};
await mkdir(here('assets/screens/'), { recursive: true });
for (const [handle, name] of Object.entries(names)) { const r = await call(null, 'POST', '/api/auth/register', { handle, name, password: 'localTest123' }); people[handle] = { cookie: r.cookie.split(';')[0] }; }
const art = name => `../trailer/shots2/cover-${name}.jpg`, web = { stage: 'release', platforms: ['web'] };
const posts = [['game', 'kirill', 'games', 'Острова', 'Поднимись на воздушном шаре от воды до самого маяка.', 'assets/cover-game.jpg', { demo: 'https://example.com/islands/', platforms: ['web'], stage: 'beta', pricing: 'open', links: ['https://github.com/kirill/islands'], tags: ['Аркада', 'Инди'] }],
  ['rhythm', 'nika', 'apps', 'Ритм', 'Трекер привычек, который не ругает: вода, сон и шаги в трёх кольцах.', art('rhythm'), { ...web, demo: 'https://example.com/r/' }],
  ['kadr', 'nika', 'tools', 'Кадр', 'Делает из скриншота картинку для поста: фон, тень и рамка за секунду.', art('kadr'), { ...web, demo: 'https://example.com/k/' }],
  ['pulse', 'gleb', 'tools', 'Пульс', 'Следит за сайтом и пишет, когда он упал.', art('pulse'), { ...web, demo: 'https://example.com/p/' }],
  ['palette', 'vera', 'tools', 'Палитра', 'Пробел, и новая палитра для проекта готова.', art('palette'), { ...web, demo: 'https://example.com/c/' }],
  ['vizitka', 'vera', 'sites', 'Визитка', 'Страница о себе за пять минут.', art('vizitka'), { ...web, demo: 'https://example.com/v/' }],
  ['whale', 'polaris', 'games', 'Небесный кит', 'Тихое приключение на спине кита: острова в облаках, ветер и закаты.', art('whale'), { stage: 'demo', platforms: ['web'], demo: 'https://example.com/w/' }]];
const ids = {};
for (const [key, who, category, title, summary, cover, more] of posts) ids[key] = (await call(people[who], 'POST', '/api/projects', { title, category, summary, images: [await data(cover)], ...more })).data.project.id;
for (const id of Object.values(ids)) for (const who of ['mira', 'lesha', 'vera', 'gleb', 'sasha']) await call(people[who], 'POST', `/api/projects/${id}/vote`).catch(() => {});
for (const who of ['mira', 'vera', 'sasha']) await call(people[who], 'POST', `/api/projects/${ids.game}/demo`, { rating: 5 }).catch(() => {});
const say = async (who, key, text) => (await call(people[who], 'POST', `/api/projects/${ids[key]}/comments`, { text })).data;
for (const [who, text] of [['lesha', 'Залип на полчаса, очень уютно'], ['vera', 'Прогресс не сохраняется, начинаю с нуля'], ['gleb', 'Хочу летать вдвоём с другом'], ['sasha', 'После паузы пропадает звук'], ['polaris', 'Сделайте ночной режим с огнями'], ['nika', 'Слишком легко после третьего острова'], ['vera', 'Красиво! Спасибо'], ['lesha', 'Телефон греется на мосту'], ['gleb', 'Дайте свои раскраски для шара']]) await say(who, 'game', text);
const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
await call(people.mira, 'POST', `/api/projects/${ids.game}/bugs`, { kind: '', text: 'Остров рассыпается под шаром', record: { v: 1, url: 'https://example.com/islands/', log: [0, 16, 33], size: [390, 700, 3], errors: [{ at: 11800, kind: 'error', text: 'island.body is undefined', where: 'islands.js:42' }], trail: [], ms: 12000, ua, touch: 5, title: 'Острова', platform: 'iPhone', languages: ['ru'], shot: await data('assets/cover-game.jpg') } });
// Мира has helped before: her comments came out in other people's updates.
const commentsOf = async (who, key) => (await (await fetch(`${BASE}/api/projects/${ids[key]}`, { headers: { cookie: people[who].cookie } })).json()).project?.comments || [];
for (const [who, key, text, title] of [['polaris', 'whale', 'Кит застревает в облаке на втором уровне', 'Кит летит свободно'], ['nika', 'kadr', 'Тень обрезается при экспорте в PNG', 'Тень целиком'], ['nika', 'rhythm', 'Шаги считаются дважды после полуночи', 'Точные шаги'], ['gleb', 'pulse', 'Нужны уведомления только ночью', 'Тихие часы'], ['vera', 'palette', 'Копировать цвет одним нажатием', 'Цвет в буфер']]) {
  await say('mira', key, text); const c = (await commentsOf(who, key)).find(x => x.text === text)?.id; if (!c) { console.log('no comment', key); continue; }
  await call(people[who], 'POST', `/api/projects/${ids[key]}/comments/${c}/accept`).catch(e => console.log(e.message)); await call(people[who], 'POST', `/api/projects/${ids[key]}/updates`, { title, text: `Спасибо @mira!`, version: '1.1', feedbackIds: [c] }).catch(e => console.log(e.message));
}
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
  const picture = await data('assets/cover-game.jpg');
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
const shot = async (tab, name, more = {}) => { await tab.evaluate(() => { for (const b of document.querySelectorAll('#modal[open] button')) if (b.textContent.trim() === 'Пропустить') b.click(); }); await sleep(250); await tab.screenshot({ path: here(`assets/screens/${name}.png`), ...more }); console.log('shot', name); };

const only = process.argv[2]?.split(',');
const kirill = await page('kirill');
// The new post, being written.
await kirill.evaluate(() => { document.querySelector('[data-action="publish"]')?.click(); }); await sleep(900); await style(kirill, calm);
{ const file = await kirill.$('#publish-form input[type="file"]'); if (file) { await file.uploadFile(here('assets/cover-game.jpg')); await sleep(1500); }
  await kirill.evaluate(() => { const f = document.querySelector('#publish-form'), set = (n, v) => { const e = f.elements[n]; if (e) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } }; set('title', 'Острова'); set('summary', 'Поднимись на воздушном шаре от воды до самого маяка.'); document.activeElement?.blur(); }); await sleep(600); await shot(kirill, 'publish'); await kirill.evaluate(() => document.querySelector('#modal[open]')?.close()); }
const mira = await page('mira');
for (const key of Object.keys(ids)) {
  await style(mira, `${calm} #topbar,#dock{visibility:hidden!important}`);
  await mira.evaluate(id => { const feed = document.querySelector('#feed'), item = [...feed.querySelectorAll('.feed-item')].find(e => e.dataset.project === id && !e.dataset.boost); if (!item) return; feed.style.scrollSnapType = 'none'; feed.scrollTop = item.offsetTop; feed.dispatchEvent(new Event('scroll')); }, ids[key]); await sleep(700);
  await shot(mira, `feed-${key}`);
}
await style(mira, `${calm} #feed{visibility:hidden!important} html,body,#app,main{background:transparent!important}`); await shot(mira, 'chrome', { omitBackground: true });
await mira.evaluate(() => { location.hash = '#/me/contrib'; }); await sleep(1500); await style(mira, calm); await shot(mira, 'contrib'); await mira.evaluate(() => window.scrollBy(0, 420)); await sleep(500); await shot(mira, 'contrib-2');
// The reviews, before and after the AI put them in order.
await kirill.evaluate(id => { location.hash = `#/ai/w/${id}/reviews`; }, ws); await sleep(2200); await style(kirill, calm); await shot(kirill, 'reviews');
await kirill.evaluate(() => document.querySelector('[data-action="triage-run"]')?.click()); await sleep(3500); await style(kirill, calm); await shot(kirill, 'sorted');
await kirill.evaluate(() => { document.querySelector('.fb-kinds')?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -120); }); await sleep(500); await shot(kirill, 'sorted-2');

const task = (await call(people.kirill, 'POST', `/api/workspaces/${ws}/tasks`, { prompt: 'Почини: остров рассыпается под шаром. Запись бага приложена.', engine: 'claude', mode: 'edit' })).data.task;
await hello([task.id]);
const send = (status, events) => call(null, 'POST', '/api/agent/events', { taskId: task.id, status, events }, auth);
await send('running', [{ kind: 'start', engine: 'claude', model: 'claude-opus-5-6', sessionId: 'rise', version: '2.1.4', mode: 'edit' }]);
await send('running', [{ kind: 'text', text: 'Повторил запись: остров теряет опору на 12-й секунде. Причина в islands.js.' }]);
await send('running', [{ kind: 'tool', id: 'e1', tool: 'edit', path: 'src/islands.js', diff: [{ type: '@', text: '@@ function land(balloon, island) {' }, { type: '-', text: 'island.body.remove()' }, { type: '+', text: 'island.body.hold(balloon)' }, { type: '-', text: 'balloon.y = island.y' }, { type: '+', text: 'balloon.y = island.y + balloon.r' }] }, { kind: 'tool_result', id: 'e1', ok: true, output: '' }]);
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
await call(people.kirill, 'POST', `/api/projects/${ids.game}/updates`, { title: 'Острова держат', text: 'Починили остров, который рассыпался под шаром. Спасибо @mira!', version: '1.1', ...(bug ? { feedbackIds: [bug] } : {}) });
for (const [who, title] of [['sasha', 'Острова. Ночь'], ['nika', 'Острова вдвоём'], ['gleb', 'Острова. Зима']]) { const f = (await call(people[who], 'POST', `/api/projects/${ids.game}/fork`, { title })).data.project; await call(people[who], 'POST', `/api/projects/${f.id}/updates`, { title: 'Первая сборка', text: 'Своя версия.', version: '0.1' }).catch(e => console.log(e.message)); }
const again = await page('mira'); await style(again, calm);
await again.evaluate(() => { location.hash = '#/activity'; }); await sleep(1500); await style(again, calm); await shot(again, 'news');
await again.evaluate(id => { location.hash = `#/project/${id}`; }, ids.game); await sleep(1600); await style(again, calm); await shot(again, 'fresh');
await again.evaluate(() => { document.querySelector('.fork-strip')?.scrollIntoView({ block: 'center' }); }); await sleep(500); await shot(again, 'fork');
stream.abort(); browser.process()?.kill(); process.exit(0);
