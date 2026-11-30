#!/usr/bin/env node
// Turns on real payments on the AWS server: Telegram Stars, CryptoBot, NOWPayments and PayPal (server/payments.mjs).
// Run on the Mac after `aws login --region eu-north-1 --profile prostim`:
//
//   node deploy/aws/payments-setup.mjs          # take the keys from «the box 26» on Render, or type them in
//   node deploy/aws/payments-setup.mjs --check  # only check the keys already in SSM
//
// Keys come from the Render service of «the box 26» through the Render API (a key from Render → Account Settings →
// API Keys, used once and not saved), or are typed in with the input hidden. Each key is checked with its provider,
// sandbox and test-network keys are recognised, and everything goes to SSM /prostim/env/NAME as SecureString; then
// the server restarts and says which methods it offers. Values are never printed.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { promisify } from 'node:util';

const run = promisify(execFile);
const PROFILE = process.env.AWS_PROFILE || 'prostim';
const REGION = 'eu-north-1';
const INSTANCE = process.env.INSTANCE || 'i-00bebee882840e850';
const SITE = process.env.SITE || 'https://d2pkpkgmgzhbfy.cloudfront.net';
const RENDER_SERVICE = process.env.RENDER_SERVICE || 'the-box-26';
const AWS = process.env.AWS_CLI || (existsSync(path.join(os.homedir(), '.local/bin/aws')) ? path.join(os.homedir(), '.local/bin/aws') : 'aws');
const checkOnly = process.argv.includes('--check');

// What the server reads, and the names the same key may have had in another project.
const KEYS = {
  TELEGRAM_BOT_TOKEN: /^(TELEGRAM_)?(BOT_)?TOKEN$|^(TG|TELEGRAM)_?BOT_?TOKEN$|^BOT_TOKEN$/,
  CRYPTOPAY_TOKEN: /^CRYPTO_?(PAY|BOT)_?(API_)?(TOKEN|KEY)$/,
  NOWPAYMENTS_API_KEY: /^NOW_?PAYMENTS?_?(API_?)?KEY$/,
  NOWPAYMENTS_IPN_SECRET: /^NOW_?PAYMENTS?_?IPN_?(SECRET|KEY)?$/,
  PAYPAL_CLIENT_ID: /^PAYPAL_?(CLIENT_?)?ID$/,
  PAYPAL_CLIENT_SECRET: /^PAYPAL_?(CLIENT_?)?SECRET$/
};
const LABELS = {
  TELEGRAM_BOT_TOKEN: 'Telegram: токен бота (@BotFather)',
  CRYPTOPAY_TOKEN: 'CryptoBot: токен Crypto Pay API',
  NOWPAYMENTS_API_KEY: 'NOWPayments: API key',
  NOWPAYMENTS_IPN_SECRET: 'NOWPayments: IPN secret',
  PAYPAL_CLIENT_ID: 'PayPal: Client ID',
  PAYPAL_CLIENT_SECRET: 'PayPal: Secret'
};
// Flags that are not secret: set by the checks below when a key turns out to be for a sandbox or a test network.
const FLAGS = ['CRYPTOPAY_TESTNET', 'NOWPAYMENTS_SANDBOX', 'PAYPAL_SANDBOX'];

const ok = text => console.log(`  ✓ ${text}`);
const bad = text => console.log(`  ✗ ${text}`);
const say = text => console.log(`\n▸ ${text}`);

function ask(question, { secret = false } = {}) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    if (secret) rl._writeToOutput = text => { if (!muted) rl.output.write(text); };
    // A pasted key may come wrapped in the terminal's paste markers or with a stray space or line break.
    const clean = text => secret ? text.replace(/\x1b\[20[01]~/g, '').replace(/[\s\x00-\x1f\x7f]/g, '') : text.trim();
    rl.question(question, answer => { rl.close(); if (secret) process.stdout.write('\n'); resolve(clean(answer)); });
    muted = secret;
  });
}

async function aws(args, { json = true } = {}) {
  const { stdout } = await run(AWS, [...args, '--profile', PROFILE, '--region', REGION, '--output', json ? 'json' : 'text'], { maxBuffer: 16 * 1024 * 1024, env: { ...process.env, AWS_PAGER: '' } });
  return json ? JSON.parse(stdout || '{}') : stdout.trim();
}

async function getJson(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, ok: response.ok, data };
}

/* Where the keys come from */

async function fromRender(apiKey) {
  const headers = { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
  const services = await getJson('https://api.render.com/v1/services?limit=100', { headers });
  if (services.status === 401) {
    // The table on the settings page shows the key cut short («rnd_11qj…»): the whole key is shown only once.
    throw Object.assign(new Error(`Render не принял ключ: пришло ${apiKey.length} символов${apiKey.startsWith('rnd_') ? '' : ', а ключ Render начинается с rnd_'}. Целиком ключ показывается один раз — в окне сразу после «Create API key»; копия из таблицы обрезана`), { retry: true });
  }
  if (!services.ok) throw new Error(`Render ответил ${services.status}`);
  const wanted = RENDER_SERVICE.toLowerCase().replace(/[^a-z0-9]/g, '');
  const service = services.data.map(item => item.service).find(item => item.name.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted)
    || services.data.map(item => item.service).find(item => item.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes('box26'));
  if (!service) throw new Error(`на Render нет сервиса ${RENDER_SERVICE}: ${services.data.map(item => item.service.name).join(', ')}`);
  console.log(`  сервис ${service.name} (${service.id})`);
  const vars = {};
  const own = await getJson(`https://api.render.com/v1/services/${service.id}/env-vars?limit=100`, { headers });
  for (const item of own.ok ? own.data : []) vars[item.envVar.key] = item.envVar.value;
  const groups = await getJson('https://api.render.com/v1/env-groups?limit=100', { headers });
  for (const { envGroup } of groups.ok ? groups.data : []) {
    if (!(envGroup.serviceLinks || []).some(link => link.id === service.id)) continue;
    const group = await getJson(`https://api.render.com/v1/env-groups/${envGroup.id}`, { headers });
    for (const item of group.ok ? group.data.envVars || [] : []) vars[item.key] ??= item.value;
  }
  const found = {};
  for (const [target, pattern] of Object.entries(KEYS)) {
    const name = target in vars ? target : Object.keys(vars).find(key => pattern.test(key.toUpperCase()));
    if (name && vars[name]) { found[target] = vars[name]; ok(`${target} ← ${name}`); }
  }
  for (const flag of ['PAYPAL_MODE', 'PAYPAL_ENV', 'PAYPAL_ENVIRONMENT']) if (/sandbox/i.test(vars[flag] || '')) found.PAYPAL_SANDBOX = '1';
  if (/^(1|true)$/i.test(vars.CRYPTOPAY_TESTNET || vars.CRYPTO_PAY_TESTNET || '')) found.CRYPTOPAY_TESTNET = '1';
  if (/^(1|true)$/i.test(vars.NOWPAYMENTS_SANDBOX || '')) found.NOWPAYMENTS_SANDBOX = '1';
  if (!Object.keys(found).length) bad(`в ${service.name} не нашлось ключей оплаты; переменные: ${Object.keys(vars).join(', ') || 'нет'}`);
  return found;
}

async function fromSsm() {
  const names = [...Object.keys(KEYS), ...FLAGS, 'PAYMENTS_TEST'].map(name => `/prostim/env/${name}`);
  const values = {};
  for (let index = 0; index < names.length; index += 10) {
    const data = await aws(['ssm', 'get-parameters', '--with-decryption', '--names', ...names.slice(index, index + 10)]);
    for (const item of data.Parameters || []) values[item.Name.split('/').pop()] = item.Value;
  }
  return values;
}

/* Checks with the providers themselves */

async function checkTelegram(keys) {
  if (!keys.TELEGRAM_BOT_TOKEN) return;
  const api = method => getJson(`https://api.telegram.org/bot${keys.TELEGRAM_BOT_TOKEN}/${method}`);
  const me = await api('getMe');
  if (!me.data.ok) { bad('Telegram: токен не подошёл'); delete keys.TELEGRAM_BOT_TOKEN; return; }
  ok(`Telegram: бот @${me.data.result.username}`);
  const hook = (await api('getWebhookInfo')).data.result?.url || '';
  const host = hook ? new URL(hook).host : '';
  if (!host || host === new URL(SITE).host) return;
  // One bot has one webhook: dotop sets its own on the first payment, and the other site stops hearing the bot.
  console.log(`  ! Этот бот сейчас отправляет обновления на ${host}. Если подключить его к dotop, там бот перестанет`);
  console.log('    получать сообщения и оплаты. Лучше отдельный бот: @BotFather → /newbot, его токен — сюда.');
  if (checkOnly) return;
  const answer = await ask('    Токен другого бота (Enter — всё равно этот, «-» — без Stars): ', { secret: true });
  if (answer === '-') delete keys.TELEGRAM_BOT_TOKEN;
  else if (answer) { keys.TELEGRAM_BOT_TOKEN = answer; await checkTelegram(keys); }
}

async function checkCryptoBot(keys) {
  if (!keys.CRYPTOPAY_TOKEN) return;
  const tryAt = base => getJson(`${base}/getMe`, { headers: { 'Crypto-Pay-API-Token': keys.CRYPTOPAY_TOKEN } });
  let me = await tryAt('https://pay.crypt.bot/api');
  if (me.data.ok) { delete keys.CRYPTOPAY_TESTNET; ok(`CryptoBot: приложение «${me.data.result.name}»`); return; }
  me = await tryAt('https://testnet-pay.crypt.bot/api');
  if (me.data.ok) { keys.CRYPTOPAY_TESTNET = '1'; bad(`CryptoBot: «${me.data.result.name}» из тестовой сети — настоящие деньги не придут`); return; }
  bad('CryptoBot: токен не подошёл'); delete keys.CRYPTOPAY_TOKEN;
}

async function checkNowPayments(keys) {
  if (!keys.NOWPAYMENTS_API_KEY) return;
  const tryAt = base => getJson(`${base}/merchant/coins`, { headers: { 'x-api-key': keys.NOWPAYMENTS_API_KEY } });
  let answer = await tryAt('https://api.nowpayments.io/v1');
  if (answer.ok) { delete keys.NOWPAYMENTS_SANDBOX; ok(`NOWPayments: ключ работает, монет в магазине: ${(answer.data.selectedCurrencies || []).length || 'все'}`); }
  else if ((answer = await tryAt('https://api-sandbox.nowpayments.io/v1')).ok) { keys.NOWPAYMENTS_SANDBOX = '1'; bad('NOWPayments: ключ песочницы — настоящие деньги не придут'); }
  else { bad(`NOWPayments: ключ не подошёл (${answer.status})`); delete keys.NOWPAYMENTS_API_KEY; return; }
  if (!keys.NOWPAYMENTS_IPN_SECRET) bad('NOWPayments: нет IPN secret (Store Settings → IPN) — без него сайт не узнает об оплате');
}

async function checkPayPal(keys) {
  if (!keys.PAYPAL_CLIENT_ID || !keys.PAYPAL_CLIENT_SECRET) return;
  const tryAt = base => getJson(`${base}/v1/oauth2/token`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${keys.PAYPAL_CLIENT_ID}:${keys.PAYPAL_CLIENT_SECRET}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
  if ((await tryAt('https://api-m.paypal.com')).ok) { delete keys.PAYPAL_SANDBOX; ok('PayPal: живое приложение'); return; }
  if ((await tryAt('https://api-m.sandbox.paypal.com')).ok) { keys.PAYPAL_SANDBOX = '1'; bad('PayPal: ключи песочницы (sandbox) — настоящие деньги не придут; нужны ключи вкладки Live'); return; }
  bad('PayPal: Client ID и Secret не подошли'); delete keys.PAYPAL_CLIENT_ID; delete keys.PAYPAL_CLIENT_SECRET;
}

/* Main */

try { await aws(['sts', 'get-caller-identity']); } catch {
  console.error(`Нет входа в AWS. Сначала: ${AWS} login --region ${REGION} --profile ${PROFILE}`);
  process.exit(1);
}

const saved = await fromSsm();
let keys = { ...saved };
if (checkOnly) {
  say('Ключи в SSM');
  for (const name of Object.keys(KEYS)) console.log(`  ${saved[name] ? '•' : ' '} ${name}${saved[name] ? '' : ' — нет'}`);
} else {
  say(`Откуда взять ключи — «${RENDER_SERVICE}» на Render`);
  let renderKey = process.env.RENDER_API_KEY || await ask('  Ключ Render API (Render → Account Settings → API Keys; ввод скрыт; Enter — ввести ключи вручную): ', { secret: true });
  for (let attempt = 1; renderKey; attempt += 1) {
    try { keys = { ...keys, ...await fromRender(renderKey) }; break; } catch (error) {
      bad(error.message);
      if (!error.retry || attempt >= 3) break;
      renderKey = await ask('  Ещё раз ключ Render API (Enter — ввести ключи вручную): ', { secret: true });
    }
  }
  for (const name of Object.keys(KEYS)) {
    if (keys[name]) continue;
    const value = await ask(`  ${LABELS[name]} (Enter — пропустить): `, { secret: true });
    if (value) keys[name] = value;
  }
}

say('Проверка у самих сервисов');
await checkTelegram(keys);
await checkCryptoBot(keys);
await checkNowPayments(keys);
await checkPayPal(keys);
if (keys.NOWPAYMENTS_API_KEY && !keys.NOWPAYMENTS_IPN_SECRET) delete keys.NOWPAYMENTS_API_KEY;
if (!Object.keys(KEYS).some(name => keys[name])) { console.log('\nНи одного рабочего ключа — ничего не меняю.'); process.exit(1); }
if (checkOnly) process.exit(0);

say('SSM /prostim/env/');
const dir = await mkdtemp(path.join(os.tmpdir(), 'dotop-pay-'));
try {
  const put = async (name, value, type) => {
    const file = path.join(dir, `${name}.json`);
    await writeFile(file, JSON.stringify({ Name: `/prostim/env/${name}`, Value: value, Type: type, Overwrite: true }), { mode: 0o600 });
    await aws(['ssm', 'put-parameter', '--cli-input-json', `file://${file}`]);
    await rm(file, { force: true });
  };
  for (const name of Object.keys(KEYS)) {
    if (keys[name] && keys[name] !== saved[name]) { await put(name, keys[name], 'SecureString'); ok(`${name} записан`); }
    else if (keys[name]) ok(`${name} без изменений`);
  }
  for (const flag of FLAGS) {
    if (keys[flag] === '1' && saved[flag] !== '1') { await put(flag, '1', 'String'); ok(`${flag}=1`); }
    if (keys[flag] !== '1' && saved[flag] !== undefined) { await aws(['ssm', 'delete-parameter', '--name', `/prostim/env/${flag}`]); ok(`${flag} убран`); }
  }
  // Real payments only: no «test payment» button even if every key is removed later.
  if (saved.PAYMENTS_TEST !== '0') { await put('PAYMENTS_TEST', '0', 'String'); ok('PAYMENTS_TEST=0'); }
} finally {
  await rm(dir, { recursive: true, force: true });
}

say('Перезапуск сервера');
const command = await aws(['ssm', 'send-command', '--instance-ids', INSTANCE, '--document-name', 'AWS-RunShellScript', '--parameters', 'commands=["systemctl restart prostim"]', '--query', 'Command.CommandId'], { json: false });
await aws(['ssm', 'wait', 'command-executed', '--command-id', command, '--instance-id', INSTANCE], { json: false }).catch(() => {});
let config = null;
for (let attempt = 0; attempt < 30 && !config; attempt += 1) {
  await new Promise(resolve => setTimeout(resolve, 2000));
  config = (await getJson(`${SITE}/api/bootstrap`).catch(() => ({ data: {} }))).data.config || null;
}
if (!config) { bad('сервер не ответил за минуту — посмотри journalctl -u prostim'); process.exit(1); }
ok(`оплата: ${config.payments === 'live' ? config.payMethods.map(item => item.label).join(', ') : config.payments || 'выключена'}`);

console.log(`\nГотово. Что осталось сделать руками:
  • CryptoBot: @CryptoBot → Crypto Pay → My Apps → приложение → Webhooks → ${SITE}/api/payments/cryptobot
    (без этого оплата всё равно засчитается — сервер сам спрашивает CryptoBot, просто на минуту-две позже).
  • NOWPayments и PayPal: ничего, адреса возврата сервер передаёт с каждым счётом.
  • Telegram Stars: ничего, webhook бота сервер ставит сам при первой оплате.`);
