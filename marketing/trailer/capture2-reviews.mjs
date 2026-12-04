// The author's side of the second cut, filmed after capture2-comment.mjs on the same server: Кирилл opens the folder
// of «Кадр» in ИИ-мир, on its «Отзывы» tab — the players' comments with «Разбор с ИИ» above them, Мира's new comment
// first. The cut flies her comment into this screen and sorts the list over it; the shot goes to shots2/ and where
// «Разобрать», the filters and the list are goes to shots2/capture.json under rects.wsReviews.
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, herePath, sleep } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
const ids = JSON.parse(await readFile(herePath('shots2/seed.json'), 'utf8'));
const passwords = JSON.parse(await readFile(herePath('.accounts.json'), 'utf8'));
const W = 390, H = 797;

const browser = await launch();
const page = await browser.newPage();
await page.setBypassServiceWorker(true);
await page.emulate({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', viewport: { width: W, height: H, deviceScaleFactor: 3, isMobile: true, hasTouch: true } });
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
await page.goto(BASE + '/', { waitUntil: 'networkidle2' });
const login = await page.evaluate(async (who, password) => (await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: who, password }) })).status, 'kirill', passwords.kirill);
if (login !== 200) throw new Error(`login: ${login}`);
await page.reload({ waitUntil: 'networkidle2' });

// The demo computer comes online for the shot: the trailer's agent, pointed at this server.
const agentConfig = join(tmpdir(), `dotop-trailer-agent-${process.pid}.json`);
await writeFile(agentConfig, JSON.stringify({ ...JSON.parse(await readFile(herePath('.agent/agent.json'), 'utf8')), server: BASE }));
const agent = spawn(process.execPath, [herePath('../../site/agent/prostim-agent.mjs')], { env: { ...process.env, HOME: herePath('.agent/home'), PROSTIM_AGENT_CONFIG: agentConfig }, stdio: 'ignore' });
const api = path => page.evaluate(async target => (await fetch(target)).json(), path);
for (let attempt = 0; attempt < 60; attempt += 1) { if ((await api('/api/workspaces')).workspaces?.some(item => item.id === ids.workspace && item.device?.online)) break; await sleep(250); }

const settle = async (ms = 900) => { await page.waitForNetworkIdle({ idleTime: 400, timeout: 8000, concurrency: 2 }).catch(() => {}); await sleep(ms); };
// «Кто помог» stays out, so the list starts right under «Разбор с ИИ».
const calm = '#toast, .ptr, .mode-scrim, .skip-link, .boost-glow, .boost-next { display: none !important; } * { caret-color: transparent !important; } .ws-reviews .hub-group:has(.helpers) { display: none !important; }';
const box = selector => page.evaluate(target => {
  const rect = document.querySelector(target)?.getBoundingClientRect();
  return rect && rect.width ? { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 } : null;
}, selector);

await page.goto(`${BASE}/#/ai/w/${ids.workspace}/reviews`, { waitUntil: 'networkidle2' });
await page.waitForSelector('[data-action="triage-run"]', { timeout: 15000 });
await settle(1600);
await page.evaluate(text => { const tag = document.createElement('style'); tag.textContent = text; document.head.append(tag); }, calm);
await page.evaluate(() => window.scrollTo(0, 0));
await sleep(500);
await page.screenshot({ path: herePath('shots2/ws-reviews.png') });
console.log('shot ws-reviews');

const rects = { run: await box('[data-action="triage-run"]'), card: await box('.ws-reviews .fb-ai'), kinds: await box('.ws-reviews .fb-kinds'), list: await box('.ws-reviews .fb-list'), nav: await box('.ws-nav'), link: await box('.ws-post-link') };
rects.rows = await page.evaluate(() => [...document.querySelectorAll('.ws-reviews .fb-row')].slice(0, 10).map(row => { const rect = row.getBoundingClientRect(); return { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10, text: row.textContent.trim().slice(0, 80) }; }));
// The list's own look, so the cut can draw its rows to match.
rects.style = await page.evaluate(() => {
  const row = document.querySelector('.ws-reviews .fb-row');
  const pick = element => { const style = getComputedStyle(element); return { background: style.backgroundColor, color: style.color, fontSize: style.fontSize, fontWeight: style.fontWeight, radius: style.borderRadius, padding: style.padding }; };
  return { page: getComputedStyle(document.body).backgroundColor, row: row && pick(row), name: row?.querySelector('b') && pick(row.querySelector('b')), text: row?.querySelector('p, .fb-text') && pick(row.querySelector('p, .fb-text')) };
});
console.log(JSON.stringify(rects, null, 1));

const capture = JSON.parse(await readFile(herePath('shots2/capture.json'), 'utf8'));
capture.rects.wsReviews = rects;
await writeFile(herePath('shots2/capture.json'), JSON.stringify(capture, null, 2));
await browser.close();
agent.kill();
