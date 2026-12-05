// Payments for promotion, Plus and the ИИ-мир cloud balance, in US dollars. A provider is on when its
// keys are set; with several, the buyer picks one. Without any, the site runs in test mode (a «test
// payment» button, no money moves); PAYMENTS_TEST=0 turns that off as well.
//
//   Telegram Stars  TELEGRAM_BOT_TOKEN — a bot of its own: the server points the bot's webhook at
//                   <site>/api/payments/telegram. STARS_PER_USD — stars per dollar of price (77).
//   CryptoBot       CRYPTOPAY_TOKEN — Crypto Pay API (CRYPTOPAY_TESTNET=1: the test network).
//                   Webhook in @CryptoBot → Crypto Pay → the app: <site>/api/payments/cryptobot.
//   NOWPayments     NOWPAYMENTS_API_KEY + NOWPAYMENTS_IPN_SECRET (NOWPAYMENTS_SANDBOX=1: the sandbox).
//                   IPN goes to <site>/api/payments/nowpayments, set per invoice.
//   PayPal          PAYPAL_CLIENT_ID + PAYPAL_CLIENT_SECRET (PAYPAL_SANDBOX=1: the sandbox).
//                   No webhook: the buyer comes back and the server captures the approved order.
//   Creem           CREEM_API_KEY + CREEM_PRODUCT_ID (a one-time product; each checkout sets its own price)
//                   + CREEM_WEBHOOK_SECRET (CREEM_SANDBOX=1: test-api.creem.io). Cards, Apple Pay, Google Pay;
//                   Creem is the merchant of record, so no company is needed. Webhook: <site>/api/payments/creem.
//
// A payment counts only when the provider says so itself: a notification is checked by its signature,
// and then the status is asked from the provider (for PayPal, the server's own capture).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const METHODS = {
  stars: { label: 'Telegram Stars', hint: 'звёздами в Telegram', icon: 'star', ready: env => Boolean(env.TELEGRAM_BOT_TOKEN) },
  cryptobot: { label: 'Криптовалюта · CryptoBot', hint: 'USDT, TON и другие монеты в Telegram', icon: 'send', ready: env => Boolean(env.CRYPTOPAY_TOKEN) },
  nowpayments: { label: 'Криптовалюта · NOWPayments', hint: 'BTC, ETH, USDT и ещё сотни монет', icon: 'coins', ready: env => Boolean(env.NOWPAYMENTS_API_KEY && env.NOWPAYMENTS_IPN_SECRET) },
  paypal: { label: 'PayPal', hint: 'карта или аккаунт PayPal', icon: 'globe', ready: env => Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET) },
  // Creem's custom price starts at 100 cents: the first month of Plus ($0.99) goes by another method.
  creem: { label: 'Карта · Creem', hint: 'Visa, Mastercard, Apple Pay, Google Pay', icon: 'coins', min: 1, ready: env => Boolean(env.CREEM_API_KEY && env.CREEM_PRODUCT_ID) }
};

// The smallest sum a buyer can type in (a cloud top-up): a cent. Crypto, PayPal and Stars carry any sum;
// a method with a floor of its own (Creem, $1) is greyed out below it on the page and refused here.
export const MIN_PAYMENT_USD = 0.01;
// The smallest sum a method takes, 0 when it has no floor of its own.
export const methodMin = id => METHODS[id]?.min || 0;

// A method is offered when its keys are set and an admin has not switched it off (PAY_METHODS_OFF, see admin.mjs).
const switchedOff = env => String(env.PAY_METHODS_OFF || '').split(',').map(item => item.trim()).filter(Boolean);
export const methodReady = (id, env = process.env) => Boolean(METHODS[id]?.ready(env));
export const payMethods = (env = process.env) => Object.entries(METHODS).filter(([id, method]) => method.ready(env) && !switchedOff(env).includes(id)).map(([id, method]) => ({ id, label: method.label, hint: method.hint, icon: method.icon, ...(method.min ? { min: method.min } : {}) }));

export function paymentsMode(env = process.env) {
  if (payMethods(env).length) return 'live';
  return env.PAYMENTS_TEST === '0' ? '' : 'test';
}

const base = {
  telegram: env => String(env.TELEGRAM_API_URL || 'https://api.telegram.org').replace(/\/$/, ''),
  cryptobot: env => String(env.CRYPTOPAY_API_URL || (env.CRYPTOPAY_TESTNET === '1' ? 'https://testnet-pay.crypt.bot/api' : 'https://pay.crypt.bot/api')).replace(/\/$/, ''),
  nowpayments: env => String(env.NOWPAYMENTS_API_URL || (env.NOWPAYMENTS_SANDBOX === '1' ? 'https://api-sandbox.nowpayments.io/v1' : 'https://api.nowpayments.io/v1')).replace(/\/$/, ''),
  paypal: env => String(env.PAYPAL_API_URL || (env.PAYPAL_SANDBOX === '1' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com')).replace(/\/$/, ''),
  creem: env => String(env.CREEM_API_URL || (env.CREEM_SANDBOX === '1' ? 'https://test-api.creem.io' : 'https://api.creem.io')).replace(/\/$/, '')
};

const cents = amount => (Math.round(amount * 100) / 100).toFixed(2);
const enough = (paid, asked) => Number(paid) + 0.005 >= Number(asked);

// The provider's own words about a refusal ({ message }, { error }, a list of them), short, for the log and admins.
function providerReason(data) {
  const pick = value => (Array.isArray(value) ? value.map(pick).filter(Boolean).join('; ') : value && typeof value === 'object' ? pick(value.message || value.description || value.error || value.detail) : String(value || ''));
  const text = pick(data?.message || data?.error || data?.description || data?.detail || data?.errors).replace(/\s+/g, ' ').trim();
  return text ? `: ${text.slice(0, 240)}` : '';
}

async function call(url, options, who) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(`${who} ответил ${response.status}${providerReason(data)}`), { status: response.status, data });
  return data;
}

const sameText = (given, expected) => {
  const left = Buffer.from(String(given || ''));
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
};

/* Telegram Stars */

export const starsFor = (amount, env = process.env) => Math.max(1, Math.round(amount * Number(env.STARS_PER_USD || 77)));
// The secret Telegram repeats in every webhook call: derived from the bot token, nothing to configure.
const telegramSecret = env => createHash('sha256').update(`prostim-telegram:${env.TELEGRAM_BOT_TOKEN}`).digest('hex').slice(0, 48);
export const telegramWebhookOk = (env, header) => Boolean(env.TELEGRAM_BOT_TOKEN) && sameText(header, telegramSecret(env));

async function telegram(env, method, body) {
  const data = await call(`${base.telegram(env)}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 'Telegram');
  if (!data.ok) throw new Error(data.description || 'Telegram не принял запрос');
  return data.result;
}

let telegramHook = '';
async function ensureTelegramHook(env, origin) {
  if (telegramHook === origin) return;
  await telegram(env, 'setWebhook', { url: `${origin}/api/payments/telegram`, secret_token: telegramSecret(env), allowed_updates: ['pre_checkout_query', 'message'] });
  telegramHook = origin;
}

export const answerPreCheckout = (env, id, ok, message = '') => telegram(env, 'answerPreCheckoutQuery', { pre_checkout_query_id: id, ok, ...(ok ? {} : { error_message: message }) });

/* CryptoBot: Crypto Pay API */

const cryptoHeaders = env => ({ 'Crypto-Pay-API-Token': env.CRYPTOPAY_TOKEN, 'Content-Type': 'application/json' });
// The body's HMAC-SHA256 with the SHA-256 of the token as the key.
export function cryptoPayWebhookOk(env, rawBody, signature) {
  if (!env.CRYPTOPAY_TOKEN) return false;
  const key = createHash('sha256').update(env.CRYPTOPAY_TOKEN).digest();
  return sameText(signature, createHmac('sha256', key).update(rawBody).digest('hex'));
}

/* NOWPayments */

const sortDeep = value => (Array.isArray(value) ? value.map(sortDeep) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sortDeep(value[key])])) : value);
// The IPN's HMAC-SHA512 over its JSON with keys in order, with the IPN secret as the key.
export function nowPaymentsWebhookOk(env, body, signature) {
  if (!env.NOWPAYMENTS_IPN_SECRET) return false;
  return sameText(String(signature || '').toLowerCase(), createHmac('sha512', env.NOWPAYMENTS_IPN_SECRET).update(JSON.stringify(sortDeep(body))).digest('hex'));
}

/* Creem */

const creemHeaders = env => ({ 'x-api-key': env.CREEM_API_KEY, 'Content-Type': 'application/json' });
// The raw body's HMAC-SHA256 with the webhook secret, in hex («creem-signature»).
export function creemWebhookOk(env, rawBody, signature) {
  if (!env.CREEM_WEBHOOK_SECRET) return false;
  return sameText(String(signature || '').toLowerCase(), createHmac('sha256', env.CREEM_WEBHOOK_SECRET).update(rawBody).digest('hex'));
}

/* PayPal: Orders v2 */

let paypalToken = { value: '', until: 0 };
async function paypalAuth(env) {
  if (paypalToken.value && paypalToken.until > Date.now() + 60000) return paypalToken.value;
  const data = await call(`${base.paypal(env)}/v1/oauth2/token`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' }, 'PayPal');
  paypalToken = { value: data.access_token, until: Date.now() + (Number(data.expires_in) || 300) * 1000 };
  return paypalToken.value;
}
const paypalHeaders = async (env, extra = {}) => ({ Authorization: `Bearer ${await paypalAuth(env)}`, 'Content-Type': 'application/json', ...extra });

// Keys changed on the admin page: forget the PayPal token and the webhook set with the old ones.
export function resetPaymentCaches() {
  paypalToken = { value: '', until: 0 };
  telegramHook = '';
}

// The admin page's «Проверить»: the provider itself says whether the keys work. A key that fails may be from the
// other network (a sandbox key with real money switched on, or the other way round): that is asked too.
const SANDBOX = { cryptobot: 'CRYPTOPAY_TESTNET', nowpayments: 'NOWPAYMENTS_SANDBOX', paypal: 'PAYPAL_SANDBOX', creem: 'CREEM_SANDBOX' };
async function askProvider(method, env) {
  if (method === 'stars') {
    const me = await telegram(env, 'getMe', {});
    const hook = await telegram(env, 'getWebhookInfo', {}).catch(() => ({}));
    const host = hook?.url ? new URL(hook.url).host : '';
    return { text: `Бот @${me?.username || '?'}`, hook: host };
  }
  if (method === 'cryptobot') {
    const data = await call(`${base.cryptobot(env)}/getMe`, { headers: cryptoHeaders(env) }, 'CryptoBot');
    if (!data.ok) throw new Error('CryptoBot не принял токен');
    return { text: `Приложение «${data.result?.name || '?'}»` };
  }
  if (method === 'nowpayments') {
    const data = await call(`${base.nowpayments(env)}/merchant/coins`, { headers: { 'x-api-key': env.NOWPAYMENTS_API_KEY } }, 'NOWPayments');
    const coins = (data.selectedCurrencies || []).length;
    return { text: `Ключ работает${coins ? `, монет в магазине: ${coins}` : ''}${env.NOWPAYMENTS_IPN_SECRET ? '' : '. Нет IPN secret — без него оплата не засчитается'}` };
  }
  if (method === 'paypal') {
    await call(`${base.paypal(env)}/v1/oauth2/token`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' }, 'PayPal');
    return { text: 'Приложение PayPal работает' };
  }
  if (method === 'creem') {
    const id = encodeURIComponent(env.CREEM_PRODUCT_ID);
    const product = await call(`${base.creem(env)}/v1/products/${id}`, { headers: creemHeaders(env) }, 'Creem')
      .catch(error => (error.status === 404 ? call(`${base.creem(env)}/v1/products?product_id=${id}`, { headers: creemHeaders(env) }, 'Creem') : Promise.reject(error)));
    const problems = [
      product.billing_type && product.billing_type !== 'onetime' ? 'это подписка, а нужен разовый товар (One-time)' : '',
      product.currency && String(product.currency).toUpperCase() !== 'USD' ? `валюта ${product.currency}, а нужна USD` : ''
    ].filter(Boolean);
    if (problems.length) throw Object.assign(new Error(`Товар «${product.name || '?'}»: ${problems.join('; ')}`), { status: 422 });
    return { text: `Товар «${product.name || '?'}», $${((Number(product.price) || 0) / 100).toFixed(2)}${env.CREEM_WEBHOOK_SECRET ? '' : '. Нет webhook secret — без него оплата засчитается только через пару минут'}` };
  }
  throw new Error('Нет такого способа');
}

export async function checkProvider(method, env = process.env) {
  if (!METHODS[method]?.ready(env)) return { ok: false, text: 'Ключей нет — вставь их и сохрани' };
  const sandbox = SANDBOX[method] ? env[SANDBOX[method]] === '1' : false;
  try {
    const result = await askProvider(method, env);
    return { ok: true, ...result, text: `${result.text}${sandbox ? ' · песочница, настоящие деньги не придут' : ''}` };
  } catch (error) {
    if (SANDBOX[method]) {
      const other = await askProvider(method, { ...env, [SANDBOX[method]]: sandbox ? '' : '1' }).then(() => true, () => false);
      if (other) return { ok: false, text: sandbox ? 'Это ключи для настоящих денег — выключи «Песочница»' : 'Это ключи песочницы — настоящие деньги с ними не придут. Возьми ключи Live или включи «Песочница» для проверки' };
    }
    return { ok: false, text: error.status === 401 || error.status === 403 ? 'Сервис не принял ключ' : error.message };
  }
}

/* One interface for all */

// Creates the payment at the provider: where to send the buyer, and the provider's id of it.
export async function createProviderPayment(method, payment, { returnUrl, origin, env = process.env }) {
  if (method === 'stars') {
    await ensureTelegramHook(env, origin);
    const stars = starsFor(payment.amount, env);
    const title = String(payment.title || 'dotop').slice(0, 32);
    const link = await telegram(env, 'createInvoiceLink', { title, description: payment.description.slice(0, 255), payload: payment.id, currency: 'XTR', prices: [{ label: title, amount: stars }] });
    return { providerId: payment.id, confirmationUrl: link, stars };
  }
  if (method === 'cryptobot') {
    const data = await call(`${base.cryptobot(env)}/createInvoice`, { method: 'POST', headers: cryptoHeaders(env), body: JSON.stringify({ currency_type: 'fiat', fiat: 'USD', amount: cents(payment.amount), description: payment.description.slice(0, 1024), payload: payment.id, paid_btn_name: 'callback', paid_btn_url: returnUrl, allow_comments: false, expires_in: 3600 }) }, 'CryptoBot');
    if (!data.ok || !data.result?.invoice_id) throw new Error('CryptoBot не создал счёт');
    return { providerId: String(data.result.invoice_id), confirmationUrl: data.result.bot_invoice_url || data.result.mini_app_invoice_url || data.result.web_app_invoice_url || '' };
  }
  if (method === 'nowpayments') {
    const data = await call(`${base.nowpayments(env)}/invoice`, { method: 'POST', headers: { 'x-api-key': env.NOWPAYMENTS_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ price_amount: Number(cents(payment.amount)), price_currency: 'usd', order_id: payment.id, order_description: payment.description.slice(0, 200), ipn_callback_url: `${origin}/api/payments/nowpayments`, success_url: returnUrl, cancel_url: returnUrl }) }, 'NOWPayments');
    if (!data.id || !data.invoice_url) throw new Error('NOWPayments не создал счёт');
    return { providerId: String(data.id), confirmationUrl: data.invoice_url };
  }
  if (method === 'paypal') {
    const data = await call(`${base.paypal(env)}/v2/checkout/orders`, {
      method: 'POST',
      headers: await paypalHeaders(env, { 'PayPal-Request-Id': `create-${payment.id}` }),
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{ reference_id: payment.id, custom_id: payment.id, description: payment.description.slice(0, 127), amount: { currency_code: 'USD', value: cents(payment.amount) } }],
        payment_source: { paypal: { experience_context: { brand_name: 'dotop', user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING', return_url: returnUrl, cancel_url: returnUrl } } }
      })
    }, 'PayPal');
    const link = (data.links || []).find(item => item.rel === 'payer-action' || item.rel === 'approve');
    if (!data.id || !link) throw new Error('PayPal не создал заказ');
    return { providerId: data.id, confirmationUrl: link.href };
  }
  if (method === 'creem') {
    const data = await call(`${base.creem(env)}/v1/checkouts`, { method: 'POST', headers: creemHeaders(env), body: JSON.stringify({ product_id: env.CREEM_PRODUCT_ID, request_id: payment.id, units: 1, custom_price: Math.round(payment.amount * 100), success_url: `${origin}/api/payments/back/${encodeURIComponent(payment.id)}`, metadata: { payment: payment.id } }) }, 'Creem');
    if (!data.id || !data.checkout_url) throw new Error('Creem не создал оплату');
    return { providerId: String(data.id), confirmationUrl: data.checkout_url, returnTo: returnUrl };
  }
  throw new Error('Такой способ оплаты не подключён');
}

// Whether the provider has the money: { paid, canceled }. Stars report through the webhook only.
export async function providerStatus(payment, env = process.env) {
  if (payment.method === 'cryptobot') {
    const data = await call(`${base.cryptobot(env)}/getInvoices?invoice_ids=${encodeURIComponent(payment.providerId)}`, { headers: cryptoHeaders(env) }, 'CryptoBot');
    const invoice = data.result?.items?.[0];
    if (!invoice || invoice.payload !== payment.id) return { paid: false, canceled: false };
    return { paid: invoice.status === 'paid' && invoice.fiat === 'USD' && enough(invoice.amount, payment.amount), canceled: invoice.status === 'expired' };
  }
  if (payment.method === 'nowpayments') {
    if (!payment.providerPaymentId) return { paid: false, canceled: false };
    const data = await call(`${base.nowpayments(env)}/payment/${encodeURIComponent(payment.providerPaymentId)}`, { headers: { 'x-api-key': env.NOWPAYMENTS_API_KEY } }, 'NOWPayments');
    const ours = String(data.order_id || '') === payment.id && String(data.price_currency || '').toLowerCase() === 'usd';
    return { paid: ours && data.payment_status === 'finished' && enough(data.price_amount, payment.amount), canceled: ours && ['failed', 'expired', 'refunded'].includes(data.payment_status) };
  }
  if (payment.method === 'paypal') {
    const url = `${base.paypal(env)}/v2/checkout/orders/${encodeURIComponent(payment.providerId)}`;
    let order = await call(url, { headers: await paypalHeaders(env) }, 'PayPal');
    // Approved by the buyer: the money moves only when the server captures it, once (the request id).
    if (order.status === 'APPROVED') order = await call(`${url}/capture`, { method: 'POST', headers: await paypalHeaders(env, { 'PayPal-Request-Id': `capture-${payment.id}`, Prefer: 'return=representation' }), body: '{}' }, 'PayPal');
    const unit = order.purchase_units?.[0] || {};
    const capture = unit.payments?.captures?.[0];
    const ours = (unit.custom_id || unit.reference_id) === payment.id;
    return { paid: ours && order.status === 'COMPLETED' && capture?.status === 'COMPLETED' && capture.amount?.currency_code === 'USD' && enough(capture.amount?.value, payment.amount), canceled: order.status === 'VOIDED' };
  }
  if (payment.method === 'creem') {
    const data = await call(`${base.creem(env)}/v1/checkouts?checkout_id=${encodeURIComponent(payment.providerId)}`, { headers: creemHeaders(env) }, 'Creem');
    const ours = data.request_id === payment.id || data.metadata?.payment === payment.id;
    const order = data.order || {};
    // Tax on top: sub_total is the price; tax inside: amount is. In cents of USD.
    const cents = Math.max(Number(order.sub_total) || 0, Number(order.amount) || 0);
    const paid = ours && data.status === 'completed' && order.status === 'paid' && String(order.currency || '').toUpperCase() === 'USD' && enough(cents / 100, payment.amount);
    return { paid, canceled: ours && data.status === 'expired' };
  }
  return { paid: false, canceled: false };
}
