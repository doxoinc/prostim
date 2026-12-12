import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanReward, rewardText } from '../server/admin.mjs';

// «Админка»: payment keys typed on the page, switches, bonus codes and invitations, only for admins.
const root = fileURLToPath(new URL('../', import.meta.url));
const port = 5600 + Math.floor(Math.random() * 100); // 5600–5699, apart from rename, boxes, updates and models
const base = `http://127.0.0.1:${port}`;
const TOKEN = 'cp-admin-secret-7781';
let server;
let mock;
let boss;
let other;
let dataDir;
const state = { crypto: 'active', payload: '' };

function startMock() {
  mock = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let body = '';
    for await (const chunk of request) body += chunk;
    const sent = body ? JSON.parse(body) : {};
    const json = (data, status = 200) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(data)); };
    const good = request.headers['crypto-pay-api-token'] === TOKEN;
    if (url.pathname === '/cryptopay/getMe') return good ? json({ ok: true, result: { app_id: 1, name: 'dotop shop' } }) : json({ ok: false, error: { name: 'UNAUTHORIZED' } }, 401);
    if (url.pathname === '/cryptopay/createInvoice') { state.payload = sent.payload; state.amount = sent.amount; return json({ ok: true, result: { invoice_id: 91, status: 'active', bot_invoice_url: 'https://t.me/CryptoBot?start=IVadmin' } }); }
    if (url.pathname === '/cryptopay/getInvoices') return json({ ok: true, result: { items: [{ invoice_id: 91, status: state.crypto, fiat: 'USD', amount: state.amount || '0.99', payload: state.payload }] } });
    json({}, 404);
  });
  return new Promise(resolve => mock.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${mock.address().port}`)));
}

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'prostim-admin-'));
  const mockUrl = await startMock();
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', AUTH_LIMIT: '500', ADMIN_HANDLES: 'boss', CLOUD_VAULT_KEY: 'test-vault', CRYPTOPAY_API_URL: `${mockUrl}/cryptopay`, PAYMENTS_SWEEP_MS: '600000', OAUTH_MOCK_URL: `${mockUrl}/oauth` };
  for (const name of ['TELEGRAM_BOT_TOKEN', 'CRYPTOPAY_TOKEN', 'NOWPAYMENTS_API_KEY', 'NOWPAYMENTS_IPN_SECRET', 'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYMENTS_TEST', 'BOX_RUNNER', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'YANDEX_CLIENT_ID', 'YANDEX_CLIENT_SECRET', 'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'APPLE_CLIENT_ID']) delete env[name];
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  let up = false;
  for (let attempt = 0; attempt < 50 && !up; attempt += 1) {
    try { up = (await fetch(`${base}/healthz`)).ok; } catch {}
    if (!up) await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!up) throw new Error('server did not start');
  boss = await person('boss');
  other = await person('other');
});

test.after(async () => {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  mock?.close();
  await rm(dataDir, { recursive: true, force: true });
});

// A cookie jar: the invitation cookie the page leaves, then the session.
function client(cookies = {}) {
  const jar = { ...cookies };
  const call = async (method, url, body) => {
    const cookie = Object.entries(jar).map(([name, value]) => `${name}=${value}`).join('; ');
    const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    for (const line of response.headers.getSetCookie?.() || []) {
      const [pair] = line.split(';');
      const index = pair.indexOf('=');
      jar[pair.slice(0, index)] = pair.slice(index + 1);
    }
    const text = await response.text();
    let data = {};
    try { data = JSON.parse(text); } catch {}
    return { status: response.status, body: data, text };
  };
  return call;
}

async function person(handle, cookies) {
  const call = client(cookies);
  const created = await call('POST', '/api/auth/register', { handle, name: handle, password: 'secret12' });
  assert.equal(created.status, 200, created.text);
  return call;
}


test('rewards are cleaned: a kind, an amount within its limit', () => {
  assert.deepEqual(cleanReward({ kind: 'plus', amount: '7.6' }), { kind: 'plus', amount: 8 });
  assert.deepEqual(cleanReward({ kind: 'cloud', amount: 2.345 }), { kind: 'cloud', amount: 2.35 });
  assert.equal(cleanReward({ kind: 'plus', amount: 0 }), null);
  assert.equal(cleanReward({ kind: 'money', amount: 5 }), null);
  assert.equal(cleanReward({ kind: 'sparks', amount: 1e9 }).amount, 100000);
  assert.equal(rewardText({ kind: 'plus', amount: 3 }), '3 дня Плюса');
});

test('only admins open the admin page; ADMIN_HANDLES are admins', async () => {
  assert.equal((await other('GET', '/api/admin')).status, 403);
  const page = await boss('GET', '/api/admin');
  assert.equal(page.status, 200);
  assert.equal(page.body.payments.mode, 'test');
  assert.deepEqual(page.body.payments.providers.map(item => item.id), ['stars', 'cryptobot', 'nowpayments', 'paypal', 'creem']);
  assert.deepEqual(page.body.admins.map(item => [item.handle, item.locked]), [['boss', true]]);
  assert.equal((await boss('GET', '/api/bootstrap')).body.account.admin, true);
  assert.equal((await other('GET', '/api/bootstrap')).body.account.admin, false);
  for (const [method, url] of [['POST', '/api/admin/payments'], ['POST', '/api/admin/codes'], ['POST', '/api/admin/features'], ['POST', '/api/admin/admins']]) {
    assert.equal((await other(method, url, { method: 'cryptobot', id: 'boxes', handle: 'other', kind: 'plus', amount: 1 })).status, 403, url);
  }
});

test('payment keys typed on the page turn a method on, are checked, kept sealed and never come back', async () => {
  const wrong = await boss('POST', '/api/admin/payments', { method: 'cryptobot', keys: { CRYPTOPAY_TOKEN: 'cp-wrong' } });
  assert.equal(wrong.body.check.ok, false);
  const saved = await boss('POST', '/api/admin/payments', { method: 'cryptobot', keys: { CRYPTOPAY_TOKEN: ` ${TOKEN}\n` } });
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.body.check.ok, saved.body.check.text], [true, 'Приложение «dotop shop»']);
  const crypto = saved.body.payments.providers.find(item => item.id === 'cryptobot');
  assert.deepEqual([crypto.live, crypto.keys[0].set, crypto.keys[0].tail, crypto.keys[0].from], [true, true, '7781', 'page']);
  assert.ok(!saved.text.includes(TOKEN), 'the key itself never goes back to the browser');
  let config = (await other('GET', '/api/bootstrap')).body.config;
  assert.deepEqual([config.payments, config.payMethods.map(item => item.id)], ['live', ['cryptobot']]);

  await boss('POST', '/api/admin/payments', { method: 'cryptobot', on: false });
  config = (await other('GET', '/api/bootstrap')).body.config;
  assert.deepEqual([config.payments, config.payMethods], ['test', []]);
  const off = await boss('POST', '/api/admin/test-payments', { on: false });
  assert.equal(off.body.payments.mode, '');
  await boss('POST', '/api/admin/test-payments', { on: true });
  await boss('POST', '/api/admin/payments', { method: 'cryptobot', on: true });
  assert.equal((await boss('POST', '/api/admin/payments/check', { method: 'cryptobot' })).body.check.ok, true);

  await new Promise(resolve => setTimeout(resolve, 400));
  const file = await readFile(path.join(dataDir, 'db.json'), 'utf8');
  assert.ok(file.includes('"CRYPTOPAY_TOKEN"') && !file.includes(TOKEN), 'sealed in the database');
  const log = (await boss('GET', '/api/admin')).body.log.map(item => item.text);
  assert.ok(log.includes('CryptoBot: новые ключи'));
});

test('bonus codes: once per person, used up, case does not matter, switched off', async () => {
  const made = await boss('POST', '/api/admin/codes', { code: 'hello-7', kind: 'plus', amount: 7, maxUses: 1, note: 'Для стримера' });
  assert.equal(made.status, 200);
  assert.deepEqual(made.body.codes.map(item => [item.code, item.rewardText, item.uses]), [['HELLO-7', '7 дней Плюса', 0]]);
  assert.equal((await boss('POST', '/api/admin/codes', { code: 'HELLO-7', kind: 'plus', amount: 1 })).status, 409);
  const first = await other('POST', '/api/codes/redeem', { code: ' hello-7 ' });
  assert.equal(first.status, 200, first.text);
  assert.ok(first.body.plusUntil > Date.now() + 6.9 * 864e5);
  assert.equal((await other('POST', '/api/codes/redeem', { code: 'HELLO-7' })).status, 409);
  const third = await person('third');
  assert.equal((await third('POST', '/api/codes/redeem', { code: 'HELLO-7' })).status, 410);
  assert.equal((await third('POST', '/api/codes/redeem', { code: 'NOPE' })).status, 404);

  const sparks = await boss('POST', '/api/admin/codes', { kind: 'sparks', amount: 40 });
  const auto = sparks.body.codes.find(item => item.reward.kind === 'sparks').code;
  assert.match(auto, /^[A-Z0-9]{8}$/);
  assert.equal((await third('POST', '/api/codes/redeem', { code: auto })).body.sparks, 40);

  await boss('PATCH', `/api/admin/codes/${auto}`, { active: false });
  assert.equal((await other('POST', '/api/codes/redeem', { code: auto })).status, 404);
  await boss('POST', '/api/admin/features', { id: 'codes', on: false });
  assert.equal((await other('GET', '/api/bootstrap')).body.config.codes, false);
  assert.equal((await other('POST', '/api/codes/redeem', { code: 'HELLO-7' })).status, 403);
  await boss('POST', '/api/admin/features', { id: 'codes', on: true });
  await boss('DELETE', `/api/admin/codes/${auto}`);
  assert.ok(!(await boss('GET', '/api/admin')).body.codes.some(item => item.code === auto));
});

test('invitations: the friend gets a gift at once, the inviter when the friend first pays for real', async () => {
  const friend = await person('friendly', { dotop_ref: 'boss' });
  const boot = (await friend('GET', '/api/bootstrap')).body;
  assert.ok(boot.account.plusUntil > Date.now() + 2.9 * 864e5, 'three days of Plus from the invitation');
  let mine = (await boss('GET', '/api/referrals')).body;
  assert.deepEqual([mine.joined, mine.paid, mine.inviter, mine.friend], [1, 0, '7 дней Плюса', '3 дня Плюса']);
  assert.equal(mine.link, `${base}/?ref=boss`);
  const before = (await boss('GET', '/api/bootstrap')).body.account.plusUntil;

  // The friend pays for Plus through CryptoBot.
  state.crypto = 'active';
  const { payment } = (await friend('POST', '/api/plus', { method: 'cryptobot' })).body;
  state.crypto = 'paid';
  assert.equal((await friend('GET', `/api/payments/${payment.id}`)).body.payment.status, 'succeeded');
  const after = (await boss('GET', '/api/bootstrap')).body.account.plusUntil;
  assert.ok(after >= Math.max(Date.now(), before) + 6.9 * 864e5, 'seven days of Plus for the inviter');
  mine = (await boss('GET', '/api/referrals')).body;
  assert.deepEqual([mine.joined, mine.paid], [1, 1]);
  const notices = (await boss('GET', '/api/notifications')).body;
  const texts = JSON.stringify(notices);
  assert.match(texts, /зарегистрировался по твоей ссылке/);
  assert.match(texts, /оплатил dotop — тебе за приглашение 7 дней Плюса/);

  // A second payment by the same friend brings nothing more; one's own link brings nothing.
  const page = (await boss('GET', '/api/admin')).body.referral;
  assert.deepEqual([page.joined, page.paid, page.top[0].handle], [1, 1, 'boss']);
  const self = await person('selfish', { dotop_ref: 'selfish' });
  assert.equal((await self('GET', '/api/bootstrap')).body.account.plusUntil, 0);

  await boss('POST', '/api/admin/referral', { inviter: { kind: 'cloud', amount: 2 }, friend: { kind: 'sparks', amount: 0 } });
  mine = (await boss('GET', '/api/referrals')).body;
  assert.deepEqual([mine.inviter, mine.friend], ['$2 на баланс', '']);
});

test('the admin credits a person by hand; the balance then pays for sparks and Plus at once', async () => {
  const tester = await person('walletuser');
  assert.equal((await other('POST', '/api/admin/grant', { handle: 'walletuser', kind: 'cloud', amount: 5 })).status, 403, 'only admins');
  assert.equal((await boss('POST', '/api/admin/grant', { handle: 'nobody-here', kind: 'cloud', amount: 5 })).status, 404);
  assert.equal((await boss('POST', '/api/admin/grant', { handle: 'walletuser', kind: 'cloud', amount: 0 })).status, 400);
  const made = await boss('POST', '/api/admin/grant', { handle: '@walletuser', kind: 'cloud', amount: 5, note: 'тест облачного ПК' });
  assert.equal(made.status, 200, made.text);
  assert.deepEqual(made.body.granted, { handle: 'walletuser', text: '$5 на баланс' });
  assert.match(JSON.stringify(made.body.log), /Начислено @walletuser: \$5 на баланс — тест облачного ПК/);
  let boot = (await tester('GET', '/api/bootstrap')).body;
  assert.equal(boot.account.balanceUsd, 5);
  assert.match(JSON.stringify((await tester('GET', '/api/notifications')).body), /dotop начисляет тебе \$5 на баланс/);
  assert.equal((await boss('POST', '/api/admin/grant', { handle: 'walletuser', kind: 'sparks', amount: 30 })).status, 200);

  // Sparks from the balance come at once; more than the balance holds is refused in plain words.
  const pack = await tester('POST', '/api/sparks/buy', { sparks: 100, method: 'balance' });
  assert.equal(pack.status, 200, pack.text);
  assert.equal(pack.body.payment.status, 'succeeded');
  boot = (await tester('GET', '/api/bootstrap')).body;
  assert.deepEqual([boot.account.sparks, boot.account.balanceUsd], [130, 3.01]);
  const big = await tester('POST', '/api/sparks/buy', { sparks: 500, method: 'balance' });
  assert.equal(big.status, 402);
  assert.match(big.body.error, /На балансе \$3\.01/);
  // The balance is not topped up from itself.
  assert.notEqual((await tester('POST', '/api/cloud/topup', { amount: 1, method: 'balance' })).status, 200);

  // Plus from what is left.
  const plus = await tester('POST', '/api/plus', { method: 'balance' });
  assert.equal(plus.status, 200, plus.text);
  boot = (await tester('GET', '/api/bootstrap')).body;
  assert.ok(boot.account.plusUntil > Date.now() + 29 * 864e5);
  assert.ok(boot.account.balanceUsd < 3.01);
});

test('features: the cloud PC can be switched off; admins can add and remove admins', async () => {
  await boss('POST', '/api/admin/features', { id: 'boxes', on: false });
  assert.equal((await other('GET', '/api/box')).body.enabled, false);
  const start = await other('POST', '/api/box/start', { size: 'standard' });
  assert.equal(start.status, 503);
  assert.match(start.body.error, /временно выключен/);
  await boss('POST', '/api/admin/features', { id: 'boxes', on: true });

  const added = await boss('POST', '/api/admin/admins', { handle: '@other' });
  const entry = added.body.admins.find(item => item.handle === 'other');
  assert.equal(entry.locked, false);
  assert.equal((await other('GET', '/api/admin')).status, 200);
  const bossId = added.body.admins.find(item => item.handle === 'boss').id;
  assert.equal((await other('DELETE', `/api/admin/admins/${entry.id}`)).status, 400, 'not oneself');
  await other('DELETE', `/api/admin/admins/${bossId}`);
  assert.equal((await boss('GET', '/api/admin')).status, 200, 'an admin from ADMIN_HANDLES stays');
  await boss('DELETE', `/api/admin/admins/${entry.id}`);
  assert.equal((await other('GET', '/api/admin')).status, 403);
});

test('the publisher’s desk: an application moves, the author gets changes to make and sends it back; services are ordered, priced and paid', async () => {
  const author = await person('gamedev1');
  const sent = await author('POST', '/api/applications', { title: 'Ровер', stage: 'Демо', description: 'Нужна страница и запуск', contact: '@rover', url: 'https://example.com/demo' });
  assert.equal(sent.status, 200, sent.text);
  const id = sent.body.application.id;
  assert.equal(sent.body.application.state, 'sent');
  assert.equal((await other('POST', `/api/admin/applications/${id}`, { state: 'review' })).status, 403, 'only the publisher');
  let desk = (await boss('GET', '/api/admin')).body.publisher;
  assert.equal(desk.applications[0].title, 'Ровер');
  assert.equal(desk.applications[0].author.handle, 'gamedev1');
  assert.ok((await boss('GET', '/api/bootstrap')).body.activity.unread >= 1, 'the publisher hears of it');

  const asked = await boss('POST', `/api/admin/applications/${id}`, { state: 'changes', note: 'Игра нравится', requests: 'Капсула без текста по краям\n\nТрейлер короче 90 секунд', notes: 'Сильный кандидат' });
  assert.equal(asked.status, 200, asked.text);
  assert.equal((await boss('POST', `/api/admin/applications/${id}`, { state: 'nope' })).status, 400);
  let mine = (await author('GET', '/api/bootstrap')).body;
  let application = mine.applications[0];
  assert.equal(application.state, 'changes');
  assert.equal(application.status, 'Нужны правки');
  assert.deepEqual(application.requests.map(item => [item.text, item.done]), [['Капсула без текста по краям', false], ['Трейлер короче 90 секунд', false]]);
  assert.equal(application.notes, undefined, 'the publisher’s own note stays on the desk');
  const chat = mine.threads.find(thread => thread.official);
  assert.match(JSON.stringify(chat), /Нужны правки[\s\S]*Игра нравится[\s\S]*Капсула без текста/);

  const ticked = await author('POST', `/api/applications/${id}/requests/${application.requests[0].id}`, { done: true });
  assert.equal(ticked.body.application.requests[0].done, true);
  const toAi = await author('POST', `/api/applications/${id}/requests/${application.requests[1].id}/task`, {});
  assert.equal(toAi.status, 409, 'without a post linked to a folder there is no AI to hand it to');
  assert.equal((await other('POST', `/api/applications/${id}/resubmit`, {})).status, 404);
  const back = await author('POST', `/api/applications/${id}/resubmit`, { note: 'Капсулу поправил' });
  assert.equal(back.body.application.state, 'review');
  assert.equal((await author('POST', `/api/applications/${id}/resubmit`, {})).status, 409);
  await boss('POST', `/api/admin/applications/${id}`, { state: 'soon', note: 'Страница на проверке Valve' });
  application = (await author('GET', '/api/bootstrap')).body.applications[0];
  assert.equal(application.state, 'soon');
  assert.deepEqual(application.history.map(entry => [entry.state, entry.by]), [['sent', 'author'], ['changes', 'publisher'], ['review', 'author'], ['soon', 'publisher']]);

  // Services: ordered from the catalog, priced by the publisher, paid (a test payment here), taken into work.
  assert.equal((await author('POST', '/api/orders', { offer: 'nothing', note: 'x' })).status, 400);
  const ordered = await author('POST', '/api/orders', { offer: 'review', note: 'Посмотрите страницу' });
  assert.equal(ordered.status, 200, ordered.text);
  const orderId = ordered.body.order.id;
  assert.equal(ordered.body.order.state, 'new');
  assert.equal((await author('POST', `/api/orders/${orderId}/pay`, {})).status, 409, 'nothing to pay before a price');
  assert.equal((await boss('POST', `/api/admin/orders/${orderId}`, { state: 'quoted' })).status, 400, 'a price is needed');
  await boss('POST', `/api/admin/orders/${orderId}`, { state: 'quoted', price: 35, note: 'Сделаем за 2 дня' });
  mine = (await author('GET', '/api/bootstrap')).body;
  assert.deepEqual([mine.orders[0].state, mine.orders[0].price], ['quoted', 35]);
  // Paid through CryptoBot, which an earlier test switched on.
  state.crypto = 'active';
  const payment = (await author('POST', `/api/orders/${orderId}/pay`, { method: 'cryptobot' })).body.payment;
  assert.deepEqual([payment.kind, payment.amount, payment.mode], ['service', 35, 'live']);
  state.crypto = 'paid';
  assert.equal((await author('GET', `/api/payments/${payment.id}`)).body.payment.status, 'succeeded');
  mine = (await author('GET', '/api/bootstrap')).body;
  assert.deepEqual([mine.orders[0].state, mine.orders[0].test], ['paid', false]);
  assert.equal((await author('POST', `/api/orders/${orderId}/cancel`, {})).status, 409, 'a paid order is the publisher’s to cancel');
  await boss('POST', `/api/admin/orders/${orderId}`, { state: 'working' });
  desk = (await boss('GET', '/api/admin')).body.publisher;
  assert.equal(desk.orders[0].state, 'working');
  assert.equal(desk.orders[0].author.handle, 'gamedev1');

  // The catalog: the publisher sets a starting price or takes a service out.
  await boss('POST', '/api/admin/offers/review', { price: 25 });
  assert.equal((await author('GET', '/api/bootstrap')).body.config.offers.find(item => item.id === 'review').price, 25);
  await boss('POST', '/api/admin/offers/trailer', { on: false });
  assert.equal((await author('GET', '/api/bootstrap')).body.config.offers.some(item => item.id === 'trailer'), false);
  assert.equal((await author('POST', '/api/orders', { offer: 'trailer', note: 'x' })).status, 400);
  assert.equal((await boss('POST', '/api/admin/offers/review', { price: -3 })).status, 400);
});

test('support with a sum of one’s own and the author’s rewards; a project removed from AI World does not come back', async () => {
  const maker = await person('maker1');
  const fan = await person('fan1');
  const post = (await maker('POST', '/api/projects', { title: 'Ровер', summary: 'Игра про ровер', category: 'games', players: ['single', 'coop', 'nope'] })).body.project;
  assert.deepEqual(post.players, ['single', 'coop'], 'the way a game is played, only known ones');
  const set = await maker('POST', `/api/projects/${post.id}/funding`, { goal: 500, rewards: [{ title: 'Имя в титрах', sparks: 50, kind: 'digital' }, { title: 'Футболка', sparks: 100, kind: 'physical', limit: 1 }, { title: '' }] });
  const rewards = set.body.project.funding.rewards;
  assert.deepEqual(rewards.map(item => [item.title, item.sparks, item.kind, item.limit, item.taken]), [['Имя в титрах', 50, 'digital', 0, 0], ['Футболка', 100, 'physical', 1, 0]]);
  await boss('POST', '/api/admin/codes', { code: 'FAN500', kind: 'sparks', amount: 500, maxUses: 5, days: 0 });
  await fan('POST', '/api/codes/redeem', { code: 'FAN500' });

  const own = await fan('POST', `/api/projects/${post.id}/gift`, { gift: 'custom', amount: 37, text: 'Держи' });
  assert.equal(own.status, 200, own.text);
  assert.equal(own.body.sparks, 463);
  assert.equal(own.body.project.funding.raised, 37);
  assert.equal((await fan('POST', `/api/projects/${post.id}/gift`, { gift: 'custom', amount: 0 })).status, 400);
  assert.equal((await fan('POST', `/api/projects/${post.id}/gift`, { gift: 'custom', amount: 30, reward: rewards[0].id })).status, 400, 'a reward needs its sum');
  const [shirt] = rewards.slice(1);
  assert.equal((await fan('POST', `/api/projects/${post.id}/gift`, { gift: 'flame', reward: shirt.id })).status, 400, 'a physical reward needs where to send it');
  const sent = await fan('POST', `/api/projects/${post.id}/gift`, { gift: 'flame', reward: shirt.id, contact: 'Кишинёв, ул. Тестовая 1' });
  assert.equal(sent.status, 200, sent.text);
  assert.equal(sent.body.project.funding.rewards[1].taken, 1);
  assert.equal((await fan('POST', `/api/projects/${post.id}/gift`, { gift: 'flame', reward: shirt.id, contact: 'x' })).status, 409, 'the last one is taken');
  const inbox = (await maker('GET', '/api/bootstrap')).body.threads.find(thread => thread.handle === 'fan1');
  assert.match(JSON.stringify(inbox), /Футболка[\s\S]*Кишинёв, ул\. Тестовая 1/, 'where to send it goes to the author alone');
  assert.doesNotMatch(JSON.stringify((await other('GET', '/api/bootstrap')).body), /Кишинёв/, 'nobody else sees it');

  // A computer with a folder; the project leaves AI World, and the next hello does not bring it back.
  const { code } = (await maker('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Мак' }) }).then(response => response.json());
  const agent = body => fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ engines: [{ id: 'demo', label: 'Демо', ok: true }], allow: 'edit', ...body }) }).then(response => response.json());
  const hello = await agent({ workspaces: [{ key: 'k1', name: 'rover' }, { key: 'k2', name: 'notes' }] });
  const workspaceId = hello.workspaces.k1;
  const task = (await maker('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Привет', mode: 'edit' })).body.task;
  assert.ok(task.id);
  assert.equal((await maker('POST', `/api/projects/${post.id}/link`, { workspaceId })).status, 200);
  assert.equal((await maker('GET', '/api/bootstrap')).body.projects.find(item => item.id === post.id).workspaceId, workspaceId);
  assert.equal((await other('POST', `/api/workspaces/${workspaceId}/remove`, {})).status, 404, 'not someone else’s');
  assert.equal((await maker('POST', `/api/workspaces/${workspaceId}/remove`, { files: true })).status, 400, 'files are deleted only on a cloud PC');
  const removed = await maker('POST', `/api/workspaces/${workspaceId}/remove`, {});
  assert.equal(removed.status, 200, removed.text);
  assert.equal(removed.body.tasks, 1);
  assert.equal((await maker('GET', `/api/workspaces/${workspaceId}`)).status, 404);
  assert.equal((await maker('GET', '/api/bootstrap')).body.projects.find(item => item.id === post.id).workspaceId, '', 'the post loses the folder');
  const again = await agent({ workspaces: [{ key: 'k1', name: 'rover' }, { key: 'k2', name: 'notes' }] });
  assert.equal(again.workspaces.k1, undefined, 'the computer does not bring it back');
  assert.ok(again.workspaces.k2);
  assert.deepEqual(again.forget, ['k1'], 'and is told to forget it');
  const forgot = await agent({ workspaces: [{ key: 'k2', name: 'notes' }] });
  assert.deepEqual(forgot.forget, [], 'once it forgot, the mark goes');
});

test('publish at once, check after: a Steam game posted again by another account is held for the admin, who keeps or takes posts down', async () => {
  const dev = await person('realdev');
  const copycat = await person('copycat');
  const fan = await person('watcher1');
  const link = 'https://store.steampowered.com/app/4242/';
  const first = (await dev('POST', '/api/projects', { title: 'Луна', summary: 'Моя игра в Steam', category: 'games', links: [link] })).body.project;
  const copy = (await copycat('POST', '/api/projects', { title: 'Луна (моя)', summary: 'Чужая игра', category: 'games', links: [link] })).body.project;
  const plain = (await copycat('POST', '/api/projects', { title: 'Без ссылки', summary: 'Просто пост', category: 'apps' })).body.project;
  assert.equal(first.review, null, 'the first post of a game is out at once');
  assert.deepEqual(copy.review, { state: 'open', reason: 'duplicate', other: 'realdev' }, 'its author sees why the copy waits');
  const seen = (await fan('GET', '/api/bootstrap')).body.projects.map(item => item.id);
  assert.ok(seen.includes(first.id) && seen.includes(plain.id));
  assert.ok(!seen.includes(copy.id), 'the copy is held back from everyone else');
  assert.equal((await fan('GET', `/api/projects/${copy.id}`)).status, 404);
  assert.match(JSON.stringify((await copycat('GET', '/api/notifications')).body), /на проверке/);

  let checks = (await boss('GET', '/api/admin')).body.checks;
  assert.deepEqual(checks.map(item => [item.id, item.reason, item.hidden]).slice(0, 2), [[copy.id, 'duplicate', true], [first.id, 'steam', false]], 'held first, then the rest');
  assert.ok(!checks.some(item => item.id === plain.id), 'a post without a game on Steam is not on the list');
  assert.equal((await other('POST', `/api/admin/checks/${copy.id}`, { decision: 'ok' })).status, 403);

  checks = (await boss('POST', `/api/admin/checks/${first.id}`, { decision: 'ok' })).body.checks;
  assert.ok(!checks.some(item => item.id === first.id), 'a kept post leaves the list');
  checks = (await boss('POST', `/api/admin/checks/${copy.id}`, { decision: 'remove' })).body.checks;
  assert.ok(!checks.some(item => item.id === copy.id));
  assert.match(JSON.stringify((await copycat('GET', '/api/notifications')).body), /снят после проверки/);
  const edited = await copycat('PATCH', `/api/projects/${copy.id}`, { title: 'Луна (моя)', summary: 'Чужая игра', category: 'games', links: ['https://store.steampowered.com/app/777/'] });
  assert.equal(edited.body.project.review.state, 'removed', 'a new link does not bring a taken-down post back');
  assert.ok(!(await fan('GET', '/api/bootstrap')).body.projects.some(item => item.id === copy.id));
});

test('the admin page counts visitors who did something on the page, not admins, not bots', async () => {
  const visit = (headers, body) => new Promise((resolve, reject) => {
    const text = JSON.stringify(body);
    const request = http.request(`${base}/api/visit`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), ...headers } }, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); });
    request.on('error', reject);
    request.end(text);
  });
  const browser = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', 'Accept-Language': 'ru-RU', 'Sec-Fetch-Site': 'same-origin', Origin: base };
  const proof = id => ({ id, moved: true, shown: 2000, langs: 1, screen: [393, 852] });
  // The days follow the admin's time zone: set it first, or between 22:00 and 24:00 UTC the visits land on another day.
  await boss('GET', `/api/admin?zone=${encodeURIComponent('Europe/Kyiv')}`);
  assert.equal(await visit(browser, proof('visitor-aaaaaaaaaaaa')), 200);
  assert.equal(await visit(browser, proof('visitor-aaaaaaaaaaaa')), 200);
  assert.equal(await visit({ ...browser, 'User-Agent': 'curl/8.4.0' }, proof('visitor-bbbbbbbbbbbb')), 200);
  // The country comes from CloudFront; where they came from and where they landed, from the page.
  assert.equal(await visit({ ...browser, 'CloudFront-Viewer-Country': 'MD', 'CloudFront-Is-Mobile-Viewer': 'true' }, { ...proof('visitor-cccccccccccc'), ref: 't.me', entry: 'ai' }), 200);
  const page = await boss('GET', `/api/admin?zone=${encodeURIComponent('Europe/Kyiv')}`);
  assert.equal(page.body.visits.zone, 'Europe/Kyiv');
  assert.equal(page.body.visits.period, '7d');
  assert.equal(page.body.visits.series.length, 7);
  const today = (await boss('GET', `/api/admin/visits?period=today&zone=${encodeURIComponent('Europe/Kyiv')}`)).body.visits;
  assert.deepEqual([today.period, today.total.people, today.total.views, today.total.bots], ['today', 2, 3, 1]);
  assert.deepEqual(today.regions.find(item => item.key === 'MD')?.count, 1);
  assert.deepEqual(today.sources.map(item => [item.key, item.count]).sort(), [['direct', 1], ['social', 1]]);
  assert.deepEqual(today.devices.map(item => item.key).sort(), ['phone']);
  assert.ok(today.total.signups >= 0 && today.series.length >= 23);
  assert.equal((await boss('GET', '/api/admin?visits=30d')).body.visits.series.length, 30);
  assert.equal((await other('GET', '/api/admin/visits?period=today')).status, 403);
});

test('sign-in keys typed on the page bring the button to the site, are kept sealed and can be taken back', async () => {
  const empty = (await boss('GET', '/api/admin')).body.signIn;
  assert.deepEqual(empty.providers.map(item => [item.id, item.ready]), [['google', false], ['yandex', false], ['github', false]]);
  assert.match(empty.providers.find(item => item.id === 'github').callback, /^http:\/\/127\.0\.0\.1:\d+\/api\/auth\/oauth\/github\/callback$/);
  assert.equal((await other('POST', '/api/admin/signin', { provider: 'github', keys: { GITHUB_CLIENT_ID: 'x' } })).status, 403);
  const half = await boss('POST', '/api/admin/signin', { provider: 'github', keys: { GITHUB_CLIENT_ID: 'Iv1.gh-client-0001' } });
  assert.equal(half.body.check, null, 'one key is not enough to check');
  assert.deepEqual((await other('GET', '/api/bootstrap')).body.config.providers, []);
  const secret = 'gh-secret-for-tests-0000-9f3a';
  const full = await boss('POST', '/api/admin/signin', { provider: 'github', keys: { GITHUB_CLIENT_SECRET: secret } });
  assert.equal(full.body.check.ok, true);
  const github = full.body.signIn.providers.find(item => item.id === 'github');
  assert.deepEqual([github.ready, github.keys.map(key => [key.set, key.tail, key.from])], [true, [[true, '0001', 'page'], [true, '9f3a', 'page']]]);
  assert.ok(!full.text.includes(secret), 'the secret never goes back to the browser');
  assert.deepEqual((await other('GET', '/api/bootstrap')).body.config.providers.map(item => item.id), ['github']);
  const start = await fetch(`${base}/api/auth/oauth/github/start`, { redirect: 'manual' });
  assert.match(start.headers.get('location'), /client_id=Iv1\.gh-client-0001/);
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.ok(!(await readFile(path.join(dataDir, 'db.json'), 'utf8')).includes(secret), 'sealed in the database');
  await boss('POST', '/api/admin/signin', { provider: 'github', clear: true });
  assert.deepEqual((await other('GET', '/api/bootstrap')).body.config.providers, []);
});
