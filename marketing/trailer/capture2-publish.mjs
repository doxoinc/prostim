// The two taps of the second cut's publish, filmed on a server that ran capture2.mjs: the end of the AI's task with
// «Опубликовать как обновление «Кадр»» above the composer (task-bottom.png, rects.task), and the bottom of the update
// form — the same «Исправления» 2.0.1 with its capsule and the AI's text as update-form.png, scrolled down to
// «Опубликовать обновление» (update-form-bottom.png, rects.formBottom), so the cut can scroll from one to the other.
// The form is opened from the post, not sent.
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, herePath, sleep } from './chrome.mjs';

const BASE = process.env.TRAILER_URL || 'http://127.0.0.1:4197';
const ids = JSON.parse(await readFile(herePath('shots2/seed.json'), 'utf8'));
const passwords = JSON.parse(await readFile(herePath('.accounts.json'), 'utf8'));
const W = 390, H = 797;
const BODY = 'Готово: все баги из отзывов исправлены. Тень больше не обрезается при экспорте, картинка вставляется из буфера на Windows, на ретине скриншоты чёткие, подпись не пропадает после смены фона.';

const browser = await launch();
const page = await browser.newPage();
await page.setBypassServiceWorker(true);
await page.emulate({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', viewport: { width: W, height: H, deviceScaleFactor: 3, isMobile: true, hasTouch: true } });
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
await page.goto(BASE + '/', { waitUntil: 'networkidle2' });
const login = await page.evaluate(async (who, password) => (await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: who, password }) })).status, 'kirill', passwords.kirill);
if (login !== 200) throw new Error(`login: ${login}`);
await page.reload({ waitUntil: 'networkidle2' });

const settle = async (ms = 900) => { await page.waitForNetworkIdle({ idleTime: 400, timeout: 8000, concurrency: 2 }).catch(() => {}); await sleep(ms); };
const calm = '#toast, .ptr, .mode-scrim, .skip-link, .boost-glow, .boost-next { display: none !important; } * { caret-color: transparent !important; }';
const box = selector => page.evaluate(target => {
  const rect = document.querySelector(target)?.getBoundingClientRect();
  return rect && rect.width ? { x: Math.round(rect.x * 10) / 10, y: Math.round(rect.y * 10) / 10, w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10 } : null;
}, selector);

// The end of the task: the page scrolled to its bottom, where the button stands above the composer. Once the update
// is out the button reads «Уже в обновлениях»; the shot shows it as it was a moment before, ready to tap.
const agentConfig = join(tmpdir(), `dotop-trailer-agent-${process.pid}.json`);
await writeFile(agentConfig, JSON.stringify({ ...JSON.parse(await readFile(herePath('.agent/agent.json'), 'utf8')), server: BASE }));
const agent = spawn(process.execPath, [herePath('../../site/agent/prostim-agent.mjs')], { env: { ...process.env, HOME: herePath('.agent/home'), PROSTIM_AGENT_CONFIG: agentConfig }, stdio: 'ignore' });
const api = path => page.evaluate(async target => (await fetch(target)).json(), path);
for (let attempt = 0; attempt < 60; attempt += 1) { if ((await api('/api/workspaces')).workspaces?.some(item => item.id === ids.workspace && item.device?.online)) break; await sleep(250); }
await page.goto(`${BASE}/#/ai/w/${ids.workspace}`, { waitUntil: 'networkidle2' });
await page.waitForSelector('[data-action="task-to-update"]', { timeout: 15000 });
await settle(1600);
await page.evaluate(text => { const tag = document.createElement('style'); tag.textContent = text; document.head.append(tag); }, calm);
await page.evaluate(() => {
  const button = document.querySelector('[data-action="task-to-update"]');
  const send = document.querySelector('.task-composer .send svg')?.outerHTML || '';
  button.className = 'btn btn-ghost btn-sm turn-publish';
  button.removeAttribute('disabled'); button.removeAttribute('aria-disabled'); button.removeAttribute('title');
  button.querySelector('svg')?.remove();
  button.querySelector('span').textContent = 'Опубликовать как обновление «Кадр»';
  button.insertAdjacentHTML('afterbegin', send);
  document.querySelectorAll('.turn-publish-why').forEach(node => node.remove());
  window.scrollTo(0, document.documentElement.scrollHeight);
});
await sleep(800);
await page.screenshot({ path: herePath('shots2/task-bottom.png') });
console.log('shot task-bottom');
const task = { publish: await box('[data-action="task-to-update"]') };
console.log(task);
agent.kill();

await page.goto(`${BASE}/#/project/${ids.kadr}`, { waitUntil: 'networkidle2' });
await settle(1600);
const opened = await page.evaluate(() => { const button = document.querySelector('#modal [data-action="new-update"]'); button?.click(); return Boolean(button); });
if (!opened) throw new Error('no «Новое обновление» on the post');
await page.waitForSelector('#update-form', { timeout: 10000 });
await sleep(600);
await page.click('label.kind-pick:has(input[value="patch"])');
await page.evaluate(() => {
  const form = document.querySelector('#update-form');
  const put = (name, value) => { const input = form.querySelector(`[name="${name}"]`); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
  put('version', '2.0.1');
  put('title', 'Экспорт без обрезки');
});
// The AI's words as the update's text, typed into its first text block.
const field = await page.$('#modal .pe-host textarea, #modal .pe-host [contenteditable="true"]');
if (!field) throw new Error('no text block in the update editor');
await field.focus();
await page.keyboard.type(BODY, { delay: 2 });
const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), page.click('.capsule-toggle')]);
await chooser.accept([herePath('shots2/capsule-fix.jpg')]);
await page.waitForSelector('.crop-done', { timeout: 8000 });
await sleep(900);
await page.click('.crop-done');
await page.waitForFunction(() => document.querySelector('.capsule-box.has img')?.complete, { timeout: 20000 });
await settle(800);
await page.evaluate(text => { const tag = document.createElement('style'); tag.textContent = text; document.head.append(tag); }, calm);
// The text block shows as it reads, without the tools of a block being edited.
await page.evaluate(() => { document.activeElement?.blur(); document.querySelectorAll('#modal .peb.on').forEach(node => node.classList.remove('on')); const modal = document.querySelector('#modal'); modal.scrollTop = modal.scrollHeight; });
await sleep(700);
await page.screenshot({ path: herePath('shots2/update-form-bottom.png') });
console.log('shot update-form-bottom');
const rects = { publish: await box('#update-form button[type="submit"]'), title: await box('#update-form [name="title"]'), version: await box('#update-form [name="version"]') };
console.log(rects);

const capture = JSON.parse(await readFile(herePath('shots2/capture.json'), 'utf8'));
capture.rects.formBottom = rects;
capture.rects.task = task;
await writeFile(herePath('shots2/capture.json'), JSON.stringify(capture, null, 2));
await browser.close();
