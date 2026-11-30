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
const port = 5600 + Math.floor(Math.random() * 300);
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
    if (url.pathname === '/cryptopay/createInvoice') { state.payload = sent.payload; return json({ ok: true, result: { invoice_id: 91, status: 'active', bot_invoice_url: 'https://t.me/CryptoBot?start=IVadmin' } }); }
    if (url.pathname === '/cryptopay/getInvoices') return json({ ok: true, result: { items: [{ invoice_id: 91, status: state.crypto, fiat: 'USD', amount: '0.99', payload: state.payload }] } });
    json({}, 404);
  });
  return new Promise(resolve => mock.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${mock.address().port}`)));
}

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'prostim-admin-'));
  const mockUrl = await startMock();
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', AUTH_LIMIT: '500', ADMIN_HANDLES: 'boss', CLOUD_VAULT_KEY: 'test-vault', CRYPTOPAY_API_URL: `${mockUrl}/cryptopay`, PAYMENTS_SWEEP_MS: '600000' };
  for (const name of ['TELEGRAM_BOT_TOKEN', 'CRYPTOPAY_TOKEN', 'NOWPAYMENTS_API_KEY', 'NOWPAYMENTS_IPN_SECRET', 'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYMENTS_TEST', 'BOX_RUNNER']) delete env[name];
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
  assert.deepEqual(page.body.payments.providers.map(item => item.id), ['stars', 'cryptobot', 'nowpayments', 'paypal']);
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
  assert.deepEqual([mine.inviter, mine.friend], ['$2 на баланс облака', '']);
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
