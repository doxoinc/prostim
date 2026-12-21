import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash, createHmac } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cryptoPayWebhookOk, nowPaymentsWebhookOk, starsFor } from '../server/payments.mjs';

// The four providers against stand-ins: a payment counts only when the provider confirms it.
const root = fileURLToPath(new URL('../', import.meta.url));
const port = 6300 + Math.floor(Math.random() * 100); // apart from github (5300–5599)
const base = `http://127.0.0.1:${port}`;
let server;
let mock;
let dataDir;
const seen = { telegram: [], crypto: [], now: [], paypal: [], captures: 0 };
const state = { crypto: 'active', now: 'waiting', paypal: 'PAYER_ACTION_REQUIRED', cryptoPayload: '', nowOrder: '', paypalCustom: '' };

function startMock() {
  mock = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let body = '';
    for await (const chunk of request) body += chunk;
    const sent = body && request.headers['content-type']?.includes('json') ? JSON.parse(body) : {};
    const json = data => { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(data)); };
    const tg = /^\/telegram\/bottg-test\/(\w+)$/.exec(url.pathname);
    if (tg) {
      seen.telegram.push({ method: tg[1], body: sent });
      if (tg[1] === 'createInvoiceLink') return json({ ok: true, result: 'https://t.me/$stars-invoice' });
      return json({ ok: true, result: true });
    }
    if (url.pathname === '/cryptopay/createInvoice') {
      seen.crypto.push({ token: request.headers['crypto-pay-api-token'], body: sent });
      state.cryptoPayload = sent.payload;
      return json({ ok: true, result: { invoice_id: 77, status: 'active', bot_invoice_url: 'https://t.me/CryptoBot?start=IVtest' } });
    }
    if (url.pathname === '/cryptopay/getInvoices') return json({ ok: true, result: { items: [{ invoice_id: 77, status: state.crypto, fiat: 'USD', amount: '10', payload: state.cryptoPayload }] } });
    if (url.pathname === '/nowpayments/invoice') {
      seen.now.push({ key: request.headers['x-api-key'], body: sent });
      state.nowOrder = sent.order_id;
      return json({ id: 555, invoice_url: 'https://nowpayments.example/invoice/555' });
    }
    if (url.pathname === '/nowpayments/payment/999') return json({ payment_id: 999, payment_status: state.now, order_id: state.nowOrder, price_amount: 0.99, price_currency: 'usd' });
    if (url.pathname === '/paypal/v1/oauth2/token') return json({ access_token: 'pp-token', expires_in: 3600 });
    if (url.pathname === '/paypal/v2/checkout/orders') {
      seen.paypal.push({ auth: request.headers.authorization, body: sent });
      state.paypalCustom = sent.purchase_units[0].custom_id;
      return json({ id: 'ORDER1', status: 'PAYER_ACTION_REQUIRED', links: [{ rel: 'payer-action', href: 'https://www.paypal.example/checkoutnow?token=ORDER1' }] });
    }
    if (url.pathname === '/paypal/v2/checkout/orders/ORDER1') return json({ id: 'ORDER1', status: state.paypal, purchase_units: [{ custom_id: state.paypalCustom }] });
    if (url.pathname === '/paypal/v2/checkout/orders/ORDER1/capture') {
      seen.captures += 1;
      state.paypal = 'COMPLETED';
      return json({ id: 'ORDER1', status: 'COMPLETED', purchase_units: [{ custom_id: state.paypalCustom, payments: { captures: [{ status: 'COMPLETED', amount: { currency_code: 'USD', value: '0.99' } }] } }] });
    }
    response.writeHead(404);
    response.end('{}');
  });
  return new Promise(resolve => mock.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${mock.address().port}`)));
}

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'prostim-pay-'));
  const mockUrl = await startMock();
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', AUTH_LIMIT: '500', ANTHROPIC_API_KEY: '', CLOUD_ANTHROPIC_API_KEY: 'sk-test-cloud', CLOUD_TEST_TOPUP: '', TELEGRAM_BOT_TOKEN: 'tg-test', TELEGRAM_API_URL: `${mockUrl}/telegram`, CRYPTOPAY_TOKEN: 'cp-test', CRYPTOPAY_API_URL: `${mockUrl}/cryptopay`, NOWPAYMENTS_API_KEY: 'np-key', NOWPAYMENTS_IPN_SECRET: 'np-secret', NOWPAYMENTS_API_URL: `${mockUrl}/nowpayments`, PAYPAL_CLIENT_ID: 'pp-id', PAYPAL_CLIENT_SECRET: 'pp-secret', PAYPAL_API_URL: `${mockUrl}/paypal`, CREEM_API_KEY: 'creem-test', CREEM_PRODUCT_ID: 'prod_test', CREEM_API_URL: `${mockUrl}/creem`, PAYMENTS_SWEEP_MS: '200' }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try { if ((await fetch(`${base}/healthz`)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('server did not start');
});

test.after(async () => {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  mock?.close();
  await rm(dataDir, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  return async (method, url, body, headers = {}) => {
    const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
}

async function person(handle) {
  const call = client();
  await call('POST', '/api/auth/register', { handle, name: handle, password: 'secret12' });
  return call;
}

const hook = (path, body, headers) => fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('signatures: CryptoBot signs with the SHA-256 of its token, NOWPayments over keys in order', () => {
  const env = { CRYPTOPAY_TOKEN: 'cp-test', NOWPAYMENTS_IPN_SECRET: 'np-secret' };
  const raw = '{"update_type":"invoice_paid","payload":{"invoice_id":77}}';
  const good = createHmac('sha256', createHash('sha256').update('cp-test').digest()).update(raw).digest('hex');
  assert.equal(cryptoPayWebhookOk(env, raw, good), true);
  assert.equal(cryptoPayWebhookOk(env, raw.replace('77', '78'), good), false);
  const ipn = { payment_status: 'finished', order_id: 'pay-1', payment_id: 9, price_amount: 1 };
  const signed = createHmac('sha512', 'np-secret').update(JSON.stringify({ order_id: 'pay-1', payment_id: 9, payment_status: 'finished', price_amount: 1 })).digest('hex');
  assert.equal(nowPaymentsWebhookOk(env, ipn, signed), true);
  assert.equal(nowPaymentsWebhookOk(env, { ...ipn, price_amount: 100 }, signed), false);
  assert.equal(starsFor(2.99, {}), 230);
});

test('the site offers the methods that have keys, and asks which one when there are several', async () => {
  const buyer = await person('payask');
  const config = (await buyer('GET', '/api/bootstrap')).body.config;
  assert.equal(config.payments, 'live');
  assert.deepEqual(config.payMethods.map(item => item.id), ['stars', 'cryptobot', 'nowpayments', 'paypal', 'creem']);
  const unasked = await buyer('POST', '/api/plus', {});
  assert.equal(unasked.status, 400);
  assert.match(unasked.body.error, /способ оплаты/);
  assert.equal((await buyer('POST', '/api/payments/nope/test')).status, 404);
});

test('Creem takes $1 and up: the first month of Plus ($0.99) is refused in plain words, before Creem is asked', async () => {
  const buyer = await person('paycreemmin');
  const config = (await buyer('GET', '/api/bootstrap')).body.config;
  assert.equal(config.payMethods.find(item => item.id === 'creem').min, 1, 'the page knows the floor and greys the card out');
  assert.equal(config.payMethods.find(item => item.id === 'paypal').min, undefined);
  const refused = await buyer('POST', '/api/plus', { method: 'creem' });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /от \$1/);
  assert.equal((await buyer('GET', '/api/bootstrap')).body.account.plusUntil, 0);
  // Any sum tops up the cloud: crypto carries 15 cents, only the card is refused below its floor.
  assert.equal((await buyer('POST', '/api/cloud/topup', { amount: 0.15, method: 'creem' })).status, 400);
  const small = await buyer('POST', '/api/cloud/topup', { amount: 0.15, method: 'cryptobot' });
  assert.equal(small.status, 200);
  assert.equal(small.body.payment.amount, 0.15);
});

test('Telegram Stars: the invoice in stars, the check before paying, Plus after successful_payment', async () => {
  const buyer = await person('paystars');
  const { payment } = (await buyer('POST', '/api/plus', { method: 'stars' })).body;
  const snapshot = async () => JSON.parse(await readFile(path.join(dataDir, 'db.json'), 'utf8'));
  assert.equal((await snapshot()).payments[payment.id].status, 'pending');
  assert.equal(payment.method, 'stars');
  assert.equal(payment.amount, 0.99);
  assert.equal(payment.stars, 76);
  assert.equal(payment.confirmationUrl, 'https://t.me/$stars-invoice');
  const webhook = seen.telegram.find(item => item.method === 'setWebhook').body;
  assert.match(webhook.url, /\/api\/payments\/telegram$/);
  const invoice = seen.telegram.find(item => item.method === 'createInvoiceLink').body;
  assert.deepEqual([invoice.currency, invoice.payload, invoice.prices[0].amount], ['XTR', payment.id, 76]);

  const secret = { 'X-Telegram-Bot-Api-Secret-Token': webhook.secret_token };
  assert.equal((await hook('/api/payments/telegram', { update_id: 1 }, { 'X-Telegram-Bot-Api-Secret-Token': 'wrong' })).status, 401);
  await hook('/api/payments/telegram', { pre_checkout_query: { id: 'q1', currency: 'XTR', total_amount: 10, invoice_payload: payment.id } }, secret);
  assert.equal(seen.telegram.at(-1).body.ok, false, 'a wrong sum is turned down before the money moves');
  await hook('/api/payments/telegram', { pre_checkout_query: { id: 'q2', currency: 'XTR', total_amount: 76, invoice_payload: payment.id } }, secret);
  assert.deepEqual([seen.telegram.at(-1).method, seen.telegram.at(-1).body.ok], ['answerPreCheckoutQuery', true]);
  const paid = { message: { successful_payment: { currency: 'XTR', total_amount: 76, invoice_payload: payment.id, telegram_payment_charge_id: 'ch-1' } } };
  const responses = await Promise.all([hook('/api/payments/telegram', paid, secret), hook('/api/payments/telegram', paid, secret)]);
  for (const response of responses) assert.equal(response.status, 200);
  const stored = await snapshot();
  const saved = stored.payments[payment.id];
  assert.equal(saved.status, 'succeeded');
  const until = stored.users[saved.userId].plus.until;
  assert.equal((await hook('/api/payments/telegram', paid, secret)).status, 200);
  const after = (await buyer('GET', `/api/payments/${payment.id}`)).body.payment;
  assert.equal(after.status, 'succeeded');
  const boot = (await buyer('GET', '/api/bootstrap')).body;
  assert.equal(boot.account.plusUntil, until);
  assert.ok(boot.account.plusUntil > Date.now());
  assert.equal(boot.cloud.plusPaid, true, 'real money: the cloud of paid Plus');
});

test('CryptoBot: an invoice in dollars, a signed webhook, the status asked from Crypto Pay', async () => {
  const buyer = await person('paycrypto');
  const { payment } = (await buyer('POST', '/api/cloud/topup', { amount: 10, method: 'cryptobot' })).body;
  assert.equal(payment.confirmationUrl, 'https://t.me/CryptoBot?start=IVtest');
  const created = seen.crypto.at(-1);
  assert.deepEqual([created.token, created.body.currency_type, created.body.fiat, created.body.amount, created.body.payload], ['cp-test', 'fiat', 'USD', '10.00', payment.id]);
  const raw = JSON.stringify({ update_type: 'invoice_paid', payload: { invoice_id: 77 } });
  const sign = text => createHmac('sha256', createHash('sha256').update('cp-test').digest()).update(text).digest('hex');
  assert.equal((await hook('/api/payments/cryptobot', raw, { 'crypto-pay-api-signature': 'bad' })).status, 401);
  // A signed notice while Crypto Pay still says «active» moves nothing.
  await hook('/api/payments/cryptobot', raw, { 'crypto-pay-api-signature': sign(raw) });
  assert.equal((await buyer('GET', `/api/payments/${payment.id}`)).body.payment.status, 'pending');
  state.crypto = 'paid';
  await hook('/api/payments/cryptobot', raw, { 'crypto-pay-api-signature': sign(raw) });
  assert.equal((await buyer('GET', `/api/payments/${payment.id}`)).body.payment.status, 'succeeded');
  assert.equal((await buyer('GET', '/api/bootstrap')).body.cloud.balanceUsd, 10);
});

test('NOWPayments: the invoice page, an IPN checked by signature, credited only when finished', async () => {
  const buyer = await person('paynow');
  const { payment } = (await buyer('POST', '/api/plus', { method: 'nowpayments' })).body;
  assert.equal(payment.confirmationUrl, 'https://nowpayments.example/invoice/555');
  const created = seen.now.at(-1);
  assert.deepEqual([created.key, created.body.price_currency, created.body.order_id], ['np-key', 'usd', payment.id]);
  assert.match(created.body.ipn_callback_url, /\/api\/payments\/nowpayments$/);
  const ipn = status => {
    const body = { payment_id: 999, payment_status: status, order_id: payment.id, price_amount: 0.99, price_currency: 'usd' };
    const sorted = JSON.stringify(Object.fromEntries(Object.keys(body).sort().map(key => [key, body[key]])));
    return hook('/api/payments/nowpayments', body, { 'x-nowpayments-sig': createHmac('sha512', 'np-secret').update(sorted).digest('hex') });
  };
  state.now = 'partially_paid';
  await ipn('partially_paid');
  assert.equal((await buyer('GET', `/api/payments/${payment.id}`)).body.payment.status, 'pending', 'part of the sum is not the payment');
  state.now = 'finished';
  await ipn('finished');
  assert.equal((await buyer('GET', `/api/payments/${payment.id}`)).body.payment.status, 'succeeded');
});

test('PayPal: an order to approve, captured by the server once the buyer is back', async () => {
  const buyer = await person('paypaypal');
  const { payment } = (await buyer('POST', '/api/plus', { method: 'paypal' })).body;
  assert.equal(payment.confirmationUrl, 'https://www.paypal.example/checkoutnow?token=ORDER1');
  const created = seen.paypal.at(-1);
  assert.equal(created.auth, 'Bearer pp-token');
  assert.deepEqual([created.body.intent, created.body.purchase_units[0].amount.currency_code, created.body.purchase_units[0].amount.value], ['CAPTURE', 'USD', '0.99']);
  assert.match(created.body.payment_source.paypal.experience_context.return_url, new RegExp(`payment=${payment.id}`));
  assert.equal((await buyer('GET', `/api/payments/${payment.id}`)).body.payment.status, 'pending', 'not approved yet');
  state.paypal = 'APPROVED';
  assert.equal((await buyer('GET', `/api/payments/${payment.id}`)).body.payment.status, 'succeeded');
  await buyer('GET', `/api/payments/${payment.id}`);
  assert.equal(seen.captures, 1, 'captured once');
});

test('a payment whose buyer never came back is found by the background sweep', async () => {
  const buyer = await person('paysweep');
  state.crypto = 'active';
  const { payment } = (await buyer('POST', '/api/plus', { method: 'cryptobot' })).body;
  assert.equal(payment.status, 'pending');
  // Paid in Telegram, the tab closed, no webhook: nobody asks /api/payments/:id.
  state.crypto = 'paid';
  let plusUntil = 0;
  for (let attempt = 0; attempt < 40 && !plusUntil; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 100));
    plusUntil = (await buyer('GET', '/api/bootstrap')).body.account.plusUntil || 0;
  }
  assert.ok(plusUntil > Date.now(), 'Plus arrives without the buyer asking');
});

test('sparks for money: a pack is paid for real, then the sparks are on the balance', async () => {
  const buyer = await person('paysparks');
  assert.equal((await buyer('GET', '/api/bootstrap')).body.config.sparksBuy, true);
  assert.equal((await buyer('POST', '/api/sparks/buy', { sparks: 7, method: 'cryptobot' })).status, 400, 'only the packs');
  state.crypto = 'active';
  const { payment } = (await buyer('POST', '/api/sparks/buy', { sparks: 500, method: 'cryptobot' })).body;
  assert.deepEqual([payment.kind, payment.amount, payment.status], ['sparks', 8.99, 'pending']);
  assert.equal((await buyer('GET', '/api/bootstrap')).body.account.sparks, 0, 'nothing before the money');
  state.crypto = 'paid';
  assert.equal((await buyer('GET', `/api/payments/${payment.id}`)).body.payment.status, 'succeeded');
  const account = (await buyer('GET', '/api/bootstrap')).body.account;
  assert.equal(account.sparks, 500);
  assert.equal(account.sparkLog[0].label, 'Покупка искр');
});
