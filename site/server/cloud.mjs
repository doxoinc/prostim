// The cloud mode of ИИ-мир: Claude Code on the user's computer talks to dotop instead of Anthropic,
// and dotop calls the Claude API with its own key. The user needs neither an Anthropic account nor a
// subscription; their computer still reads and edits the files, the model runs behind our key.
//
//   Claude Code ──(ANTHROPIC_BASE_URL = <site>/llm/anthropic, token of the computer)──► /llm/anthropic/v1/messages
//   dotop: checks the token, the country of the address, the month's budget → Claude API → streams back
//
// The providers do not serve some countries, and serving people there through our key would get the key
// blocked for everyone: requests from those addresses are refused (CLOUD_BLOCKED, by IP, see geo.mjs).
// Spending is counted per account and month in dollars at list prices. Plus includes an amount each
// month; past it, or without Plus, calls are paid from a prepaid balance in dollars at our prices: the
// list price × CLOUD_MARKUP per million tokens.
//
// Own keys: a person may give dotop their own Anthropic or OpenAI API key. Their tasks then go through
// the same proxy and the same region rules, but on their key: they pay the provider, and neither Plus nor
// our budget is needed. The key is kept encrypted (AES-256-GCM, CLOUD_VAULT_KEY or a secret of the
// database) and never shown again, only its last four characters.
//
// A key may come with its own API address: a service compatible with the Anthropic or OpenAI API
// (AgentRouter and the like). Calls then go there from our server, so a service that binds keys to
// addresses needs the server's outgoing IPs on its list. The address must be a public https host: the
// server never calls its own network for someone (checked when saved and again before each call).
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { countryOf } from './geo.mjs';
import { fail as refuse, limiter } from './util.mjs';

const BODY_LIMIT = 32 * 1024 * 1024;
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

// List prices per million tokens; cache writes at 1.25× input (5-minute cache). An estimate for budgets.
const PRICES = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 }
};

export function cloudCost(model, usage = {}) {
  const price = PRICES[model] || PRICES['claude-opus-5-5'];
  const input = Number(usage.input_tokens) || 0;
  const write = Number(usage.cache_creation_input_tokens) || 0;
  const read = Number(usage.cache_read_input_tokens) || 0;
  const output = Number(usage.output_tokens) || 0;
  return (input * price.input + write * price.input * 1.25 + read * price.cacheRead + output * price.output) / 1e6;
}

const month = () => new Date().toISOString().slice(0, 7);

function anthropicError(response, status, type, message) {
  if (response.headersSent) { response.end(); return; }
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify({ type: 'error', error: { type, message } }));
}

// GPT through Codex: the OpenAI Responses API. Prices per million tokens come from the environment
// (they depend on the model chosen there); the defaults are a cautious estimate.
function openaiCost(env, usage = {}) {
  const input = Number(usage.input_tokens) || 0;
  const cached = Math.min(input, Number(usage.input_tokens_details?.cached_tokens) || 0);
  const output = Number(usage.output_tokens) || 0;
  const price = { input: Number(env.CLOUD_OPENAI_PRICE_IN ?? 2), cached: Number(env.CLOUD_OPENAI_PRICE_CACHED ?? 0.2), output: Number(env.CLOUD_OPENAI_PRICE_OUT ?? 10) };
  return ((input - cached) * price.input + cached * price.cached + output * price.output) / 1e6;
}

const MODEL_NAMES = { 'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-haiku-5-5': 'Claude Haiku 5.5' };
// The models a task in the cloud may ask for, strongest first, and the levels of reasoning (output_config.effort).
export const CLOUD_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
export const CLOUD_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
// Codex speaks the Responses API, whose reasoning has three levels: the top two of ours become its highest.
const GPT_EFFORT = { low: 'low', medium: 'medium', high: 'high', xhigh: 'high', max: 'high' };
// Chat models through the OpenAI Chat Completions API: DeepSeek, Gemini and any compatible service (a person's
// own address). With them the agent runs its own loop of tools (agent 0.15.0): nothing has to be installed on
// the computer. Our keys for them come from the environment; until they are set, only own keys work.
// Prices are list prices per million tokens; the cached input of DeepSeek and Gemini is cheaper.
export const CHAT_PROVIDERS = {
  deepseek: {
    name: 'DeepSeek', base: 'https://api.deepseek.com/v1', env: 'CLOUD_DEEPSEEK_API_KEY', efforts: [],
    // api-docs.deepseek.com, 2026-12-04: deepseek-flash is V4.1 Flash, deepseek-v4-pro is V4 Pro. Peak-hour prices
    // (off-peak ones are half): the older deepseek-chat and deepseek-reasoner are counted as Flash.
    models: [{ id: 'deepseek-flash', name: 'DeepSeek V4.1 Flash', note: 'быстрая и дешёвая' }, { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', note: 'сильная, думает дольше' }],
    price: model => (/pro/.test(String(model)) ? { input: 1.32, cached: 0.044, output: 3.96 } : { input: 0.3, cached: 0.006, output: 1.2 })
  },
  gemini: {
    name: 'Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', env: 'CLOUD_GEMINI_API_KEY', efforts: ['low', 'medium', 'high'],
    // aistudio.google.com/docs/pricing, 2026-12-04, prompts up to 200K. 3.8 Flash is at half price until 2027.
    models: [{ id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', note: 'самая сильная' }, { id: 'gemini-4-neon', name: 'Gemini 4 Neon', note: 'сильная' }, { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', note: 'быстрая, на каждый день' }, { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', note: 'быстрая и дешёвая' }, { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', note: 'для простых задач' }],
    price: model => {
      const id = String(model);
      if (/carbon|argon/.test(id)) return { input: 4, cached: 0.2, output: 20 };
      if (/neon/.test(id)) return { input: 3, cached: 0.15, output: 15 };
      if (/hydrogen/.test(id)) return { input: 1.5, cached: 0.075, output: 7.5 };
      if (/2\.5-flash-lite/.test(id)) return { input: 0.1, cached: 0.01, output: 0.4 };
      if (/flash-lite/.test(id)) return { input: 0.3, cached: 0.03, output: 2.5 };
      if (/3\.[68]-flash/.test(id)) return Date.now() < Date.UTC(2027, 0, 1) ? { input: 0.75, cached: 0.075, output: 3.75 } : { input: 1.5, cached: 0.15, output: 7.5 };
      if (/2\.5-flash/.test(id)) return { input: 0.3, cached: 0.075, output: 2.5 };
      if (/flash/.test(id)) return { input: 0.5, cached: 0.05, output: 3 };
      if (/2\.5-pro/.test(id)) return { input: 1.25, cached: 0.31, output: 10 };
      if (/3\.\d-pro/.test(id)) return { input: 2, cached: 0.2, output: 12 };
      return { input: 4, cached: 0.2, output: 20 };
    }
  },
  custom: { name: 'Своя модель', base: '', env: '', efforts: [], models: [], price: () => ({ input: 0, cached: 0, output: 0 }) }
};
export const CHAT_IDS = Object.keys(CHAT_PROVIDERS);
// GPT on a phone: there is no Codex there to pick a model, so the page asks for this one (developers.openai.com,
// 2026-12-22: the everyday model for coding and agents). CLOUD_OPENAI_MODEL and the model of an own key go first.
const GPT_PHONE_MODEL = 'gpt-6.2-sol';
// The engine of each chat provider on the site, and back.
export const chatEngine = provider => `cloud-${provider}`;
export const chatProviderOf = engine => (/^cloud-(deepseek|gemini|custom)$/.exec(String(engine || '')) || [])[1] || '';
const PROVIDERS = ['claude', 'gpt', ...CHAT_IDS];
// What a key of each provider looks like, so a typo is caught before the provider is asked.
const KEY_SHAPE = { claude: /^sk-ant-[\w-]{20,300}$/, gpt: /^sk-[\w-]{20,300}$/, deepseek: /^sk-[\w-]{16,200}$/, gemini: /^(?:AIza[\w-]{30,60}|AQ\.[\w.-]{20,300})$/ };
// Google AI Studio gives new keys as «AQ.Ab…» (53 characters, with dots) since mid-2026; older ones are «AIza…».
export const looksLikeKey = (provider, key) => Boolean(KEY_SHAPE[provider]?.test(String(key || '')));
const PROVIDER_NAMES = { claude: 'Anthropic', gpt: 'OpenAI', deepseek: 'DeepSeek', gemini: 'Google AI Studio', custom: 'сервис' };
// A provider of the agent's own loop goes through the chat route; Claude and GPT through the programs.
const isChat = provider => CHAT_IDS.includes(provider);
// Keys of other services are not shaped like the providers' own: any token without spaces.
const OTHER_KEY_SHAPE = /^[\w.:+/=-]{16,400}$/;
const MODEL_SHAPE = /^[\w.:/@-]{1,100}$/;

// Addresses of private, loopback, link-local and other non-public networks.
function privateAddress(address) {
  const text = String(address || '').toLowerCase();
  if (text.startsWith('::ffff:')) return privateAddress(text.slice(7));
  if (isIP(text) === 4) {
    const [a, b] = text.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
  }
  if (isIP(text) === 6) return text === '::' || text === '::1' || /^f[cd]/.test(text) || /^fe[89ab]/.test(text) || text.startsWith('ff');
  return true;
}

// hasPlus: any Plus (paid, a trial day, a week for sparks, a test payment); paidPlus: Plus paid through
// the bank. Every Plus has the cloud: paid Plus the full monthly amount, any other a small one, so a new
// account cannot spend much of our money for nothing.
export function createCloud({ D, save, env, clientIp, hasPlus, paidPlus = hasPlus }) {
  D.secrets ||= {};
  D.cloudUsage ||= {};
  D.cloudKeys ||= {};
  const key = () => env.CLOUD_ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY || '';
  const openaiKey = () => env.CLOUD_OPENAI_API_KEY || env.OPENAI_API_KEY || '';
  const openaiBase = () => String(env.CLOUD_OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const chatKey = provider => (CHAT_PROVIDERS[provider]?.env ? env[CHAT_PROVIDERS[provider].env] || '' : '');
  const anyKey = () => Boolean(key() || openaiKey() || CHAT_IDS.some(chatKey));
  // Model calls per computer per minute: a busy agent loop makes one call per step, a runaway one is cut off.
  const rate = limiter(Number(env.CLOUD_RATE ?? 120), 60 * 1000);
  const model = () => env.CLOUD_MODEL || 'claude-opus-5-5';
  const blockedList = () => String(env.CLOUD_BLOCKED ?? 'RU,BY,CN,KP,IR,SY,CU').split(',').map(code => code.trim().toUpperCase()).filter(Boolean);
  // The cloud is part of Plus: without it there is no budget unless the server sets one (CLOUD_FREE_USD).
  const limits = { free: () => Number(env.CLOUD_FREE_USD ?? 0), plus: () => Number(env.CLOUD_PLUS_USD ?? 5), trial: () => Number(env.CLOUD_TRIAL_USD ?? 0.5) };
  // Our prices: dollars of list price with our margin, in dollars of the balance.
  const markup = () => Number(env.CLOUD_MARKUP ?? 1.2);
  const ours = usd => usd * markup();
  const round = (value, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;
  const balanceOf = user => Number(user?.cloudUsd) || 0;
  let clientPromise = null;
  const anthropicOptions = apiKey => ({ apiKey, ...(env.CLOUD_ANTHROPIC_BASE_URL ? { baseURL: env.CLOUD_ANTHROPIC_BASE_URL } : {}), maxRetries: 0 });

  function client() {
    clientPromise ||= import('@anthropic-ai/sdk').then(module => ({ Anthropic: module.default, client: new module.default(anthropicOptions(key())) }));
    return clientPromise;
  }
  // A person's own key gets a client of its own for the call; it is cheap to make and holds nothing.
  async function clientFor(own) {
    const { Anthropic, client: ours } = await client();
    if (!own) return ours;
    // Another service's address: no redirects, so it cannot send the call on into another network.
    return new Anthropic({ ...anthropicOptions(own.key), ...(own.base ? { baseURL: own.base, fetchOptions: { redirect: 'error' } } : {}) });
  }

  // A service's address as the API wants it: Anthropic's SDK adds /v1 itself, OpenAI's base ends in it.
  function normalizeBase(provider, raw) {
    let url;
    try { url = new URL(String(raw || '').trim()); } catch { refuse(400, 'Адрес API — ссылка вида https://…'); }
    const local = env.CLOUD_CUSTOM_BASE_LOCAL === '1';
    if (!(url.protocol === 'https:' || (local && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash) refuse(400, 'Адрес API — ссылка https:// без логина и параметров');
    let path = url.pathname.replace(/\/+$/, '');
    if (provider === 'claude') path = path.replace(/\/v1$/, '');
    else if (!path) path = '/v1';
    return `${url.origin}${path}`;
  }
  // The host must be public; answers are kept a few minutes, so a busy task does not ask DNS each step.
  const hostChecks = new Map();
  async function publicHost(base) {
    if (env.CLOUD_CUSTOM_BASE_LOCAL === '1') return true;
    const host = new URL(base).hostname.replace(/^\[|\]$/g, '');
    const known = hostChecks.get(host);
    if (known && Date.now() - known.at < 5 * 60 * 1000) return known.ok;
    let ok = false;
    if (/^(localhost|.*\.(localhost|local|internal|lan|home|corp))$/i.test(host)) ok = false;
    else if (isIP(host)) ok = !privateAddress(host);
    else {
      try { const addresses = await lookup(host, { all: true }); ok = addresses.length > 0 && addresses.every(item => !privateAddress(item.address)); } catch { ok = false; }
    }
    hostChecks.set(host, { ok, at: Date.now() });
    return ok;
  }

  // The vault for own keys. The id of the vault key goes with every sealed key: if the key is changed,
  // old entries are not misread, they read as missing and the person is asked to add the key again.
  function vaultKey() {
    const raw = env.CLOUD_VAULT_KEY || (D.secrets.vault ||= randomBytes(32).toString('hex'));
    return createHash('sha256').update(`prostim-vault:${raw}`).digest();
  }
  const vaultId = secretKey => createHash('sha256').update(secretKey).digest('hex').slice(0, 12);
  function seal(text) {
    const secretKey = vaultKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', secretKey, iv);
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return { kid: vaultId(secretKey), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
  }
  function unseal(box) {
    const secretKey = vaultKey();
    if (!box?.data || box.kid !== vaultId(secretKey)) return '';
    try {
      const decipher = createDecipheriv('aes-256-gcm', secretKey, Buffer.from(box.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(box.tag, 'base64'));
      return Buffer.concat([decipher.update(Buffer.from(box.data, 'base64')), decipher.final()]).toString('utf8');
    } catch { return ''; }
  }
  const ownKey = (userId, provider) => (userId ? unseal(D.cloudKeys[userId]?.[provider]) : '');
  // The own key with where it goes: { key, base, model }, or null.
  function ownEntry(userId, provider) {
    const apiKey = ownKey(userId, provider);
    if (!apiKey) return null;
    const box = D.cloudKeys[userId][provider];
    return { key: apiKey, base: box.base || '', model: box.model || '' };
  }
  const hostOf = base => { try { return new URL(base).host; } catch { return ''; } };
  // Saving a key asks the provider: a few tries per person and hour, so this is not a key checker.
  const keyTries = limiter(Number(env.CLOUD_KEY_TRIES ?? 8), 60 * 60 * 1000);

  // The token of a computer for the cloud: derived from its id with a server secret, so nothing is stored
  // and revoking the computer revokes its cloud access too.
  function secret() {
    D.secrets.cloud ||= randomBytes(32).toString('hex');
    return D.secrets.cloud;
  }
  const sign = deviceId => createHmac('sha256', secret()).update(`cloud:${deviceId}`).digest('base64url');
  const tokenFor = device => `pc_${device.id}.${sign(device.id)}`;
  // An opaque id of our user in every model call, so the provider can tell users of the service apart
  // (and act on one of them, not on the whole account). No name, mail or anything else that identifies.
  const userTag = userId => createHmac('sha256', secret()).update(`user:${userId}`).digest('hex').slice(0, 32);

  function deviceOf(token) {
    const match = /^pc_([\w-]+)\.([\w-]+?)(?:~[\w-]+)?$/.exec(String(token || ''));
    if (!match) return null;
    const expected = Buffer.from(sign(match[1]));
    const given = Buffer.from(match[2]);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const device = D.devices?.[match[1]];
    return device && !device.revoked ? device : null;
  }

  // The task a model call belongs to: only a task of the same computer counts.
  function taskOf(token, device) {
    const id = /~([\w-]+)$/.exec(String(token || ''))?.[1];
    const task = id ? D.tasks?.[id] : null;
    return task && D.workspaces?.[task.workspaceId]?.deviceId === device.id ? task : null;
  }

  // When Anthropic or OpenAI says the service's own account has no money left, the cloud on our key is
  // off for a while for everyone, so tasks are not sent only to fail. A new key and a restart clear it.
  const creditOut = { claude: 0, gpt: 0, deepseek: 0, gemini: 0, custom: 0 };
  const CREDIT_PAUSE = 10 * 60 * 1000;
  const outOfCredit = provider => Date.now() - (creditOut[provider] || 0) < CREDIT_PAUSE;
  const creditMessage = error => /credit balance|insufficient_quota|billing|quota exceeded|exceeded your current quota/i.test(JSON.stringify(error || {}));

  const blockedCountry = address => {
    const country = countryOf(address);
    return country && blockedList().includes(country) ? country : '';
  };

  function usageOf(userId) {
    const entry = D.cloudUsage[userId];
    return entry?.month === month() ? entry : { month: month(), usd: 0, input: 0, output: 0, requests: 0 };
  }

  const limitFor = user => (!hasPlus(user) ? limits.free() : paidPlus(user) ? limits.plus() : limits.trial());

  function record(userId, modelId, usage, cost = cloudCost(modelId, usage), own = false, task = null) {
    if (!usage) return;
    const entry = usageOf(userId);
    // Per model, for the usage sheet: what went in, what came out and what it cost the person.
    const input = Number(usage.input_tokens) || 0;
    const output = Number(usage.output_tokens) || 0;
    const cacheRead = Number(usage.cache_read_input_tokens) || Number(usage.input_tokens_details?.cached_tokens) || 0;
    const cacheWrite = Number(usage.cache_creation_input_tokens) || 0;
    const paid = own ? cost : ours(cost);
    entry.models ||= {};
    const line = entry.models[modelId || 'unknown'] ||= { requests: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0, ownUsd: 0 };
    Object.assign(line, { requests: line.requests + 1, input: line.input + input, output: line.output + output, cacheRead: line.cacheRead + cacheRead, cacheWrite: line.cacheWrite + cacheWrite });
    if (own) line.ownUsd = round(line.ownUsd + paid, 6); else line.usd = round(line.usd + paid, 6);
    if (task) {
      const spent = task.cloud ||= { usd: 0, input: 0, output: 0, cacheRead: 0, requests: 0, own };
      Object.assign(spent, { usd: round(spent.usd + paid, 6), input: spent.input + input + cacheWrite, output: spent.output + output, cacheRead: spent.cacheRead + cacheRead, requests: spent.requests + 1, model: modelId || spent.model || '' });
    }
    // Calls on the person's own key are counted for them to see, apart from our budget.
    if (own) {
      entry.ownUsd = Math.round(((entry.ownUsd || 0) + cost) * 1e6) / 1e6;
      entry.ownRequests = (entry.ownRequests || 0) + 1;
      D.cloudUsage[userId] = entry;
      save();
      return;
    }
    // On our key the month's included amount (Plus, or a free one) goes first; the balance pays the rest.
    const user = D.users[userId];
    const covered = Math.min(cost, Math.max(0, (user ? limitFor(user) : 0) - entry.usd));
    entry.usd = Math.round((entry.usd + covered) * 1e6) / 1e6;
    if (user && cost > covered) {
      const usd = ours(cost - covered);
      user.cloudUsd = round(balanceOf(user) - usd);
      entry.paidUsd = round((entry.paidUsd || 0) + usd);
    }
    entry.input += (Number(usage.input_tokens) || 0) + (Number(usage.cache_creation_input_tokens) || 0) + (Number(usage.cache_read_input_tokens) || 0);
    entry.output += Number(usage.output_tokens) || 0;
    entry.requests += 1;
    D.cloudUsage[userId] = entry;
    save();
  }

  // What the site shows: whether the cloud works here and how much of the month is used.
  // The person's own keys as the site shows them: never the key, only its end and when it was added.
  function ownView(userId) {
    const saved = D.cloudKeys[userId] || {};
    return Object.fromEntries(PROVIDERS.map(provider => {
      const box = saved[provider];
      if (!box) return [provider, null];
      return [provider, { hint: box.hint, at: box.at, readable: Boolean(ownKey(userId, provider)), host: box.base ? hostOf(box.base) : '', model: box.model || '' }];
    }));
  }

  function view(user, address) {
    if (!user) return null;
    const entry = usageOf(user.id);
    const included = limitFor(user);
    return {
      available: anyKey(), claude: Boolean(key()), gpt: Boolean(openaiKey()), region: blockedCountry(address) ? 'blocked' : 'ok',
      usedUsd: Math.round(entry.usd * 100) / 100, limitUsd: included, requests: entry.requests, plus: hasPlus(user), plusPaid: Boolean(hasPlus(user) && paidPlus(user)),
      // Nothing to pay with: no Plus, no free amount, no money on the balance.
      needsPay: included - entry.usd <= 0 && balanceOf(user) <= 0,
      balanceUsd: Math.max(0, round(balanceOf(user), 2)), paidUsd: round(entry.paidUsd || 0, 2),
      includedUsd: round(ours(limits.plus()), 2), trialUsd: round(ours(limits.trial()), 2), prices: priceList(), catalog: catalog(),
      own: ownView(user.id), ownRequests: entry.ownRequests || 0, ownUsd: Math.round((entry.ownUsd || 0) * 100) / 100,
      models: modelList(user.id), gptModels: gptModelList(user.id), chat: chatView(user.id), efforts: CLOUD_EFFORTS, usage: usageLines(entry), tasks: recentTasks(user.id), projects: projectSpend(user.id),
      paused: { claude: outOfCredit('claude'), gpt: outOfCredit('gpt'), deepseek: outOfCredit('deepseek'), gemini: outOfCredit('gemini') }
    };
  }

  /* The chat providers: which models each one has for this person — the provider's own list when a key can
     ask for it (kept six hours), otherwise the known ones — and the price per million tokens. */
  const modelCache = new Map();
  const MODEL_TTL = 6 * 60 * 60 * 1000;
  // What the cloud would call for this person: their own key first, then ours. null when neither is there.
  function chatTarget(userId, provider) {
    const own = ownEntry(userId, provider);
    if (own) return { key: own.key, base: own.base || CHAT_PROVIDERS[provider].base, model: own.model || '', own: true };
    const ours = chatKey(provider);
    return ours && CHAT_PROVIDERS[provider].base ? { key: ours, base: CHAT_PROVIDERS[provider].base, model: '', own: false } : null;
  }
  const cacheKey = target => createHash('sha256').update(`${target.base}|${target.key}`).digest('hex').slice(0, 24);
  // The models a provider lists, cut to the ones that write text: no embeddings, pictures, speech or video.
  function listedModels(provider, data) {
    const known = new Map(CHAT_PROVIDERS[provider].models.map(item => [item.id, item]));
    return (Array.isArray(data?.data) ? data.data : [])
      .map(item => String(item?.id || '').replace(/^models\//, ''))
      .filter(id => MODEL_SHAPE.test(id))
      .filter(id => provider !== 'gemini' || (/^gemini-/.test(id) && !/embed|image|tts|audio|live|vision|aqa|thinking-exp/.test(id)))
      .filter((id, index, all) => all.indexOf(id) === index)
      .sort((left, right) => (known.has(right) - known.has(left)) || right.localeCompare(left, undefined, { numeric: true }))
      .slice(0, 24)
      .map(id => known.get(id) || { id, name: id, note: '' });
  }
  async function refreshModels(provider, target) {
    const keyId = cacheKey(target);
    const cached = modelCache.get(keyId);
    if (cached?.pending || (cached && Date.now() - cached.at < MODEL_TTL)) return cached?.models || null;
    modelCache.set(keyId, { ...(cached || {}), pending: true, at: cached?.at || 0, models: cached?.models || null });
    let models = null;
    try {
      if (!target.own || !target.base || (await publicHost(target.base))) {
        const answer = await fetch(`${target.base}/models`, { headers: { Authorization: `Bearer ${target.key}` }, signal: AbortSignal.timeout(15000), redirect: 'error' });
        if (answer.ok) models = listedModels(provider, await answer.json());
      }
    } catch {}
    modelCache.set(keyId, { at: Date.now(), models: models?.length ? models : cached?.models || null });
    return models;
  }
  function chatModels(userId, provider) {
    const target = chatTarget(userId, provider);
    const fallback = CHAT_PROVIDERS[provider].models;
    if (!target) return fallback;
    const cached = modelCache.get(cacheKey(target));
    if (!cached || Date.now() - cached.at >= MODEL_TTL) refreshModels(provider, target).catch(() => {});
    const listed = cached?.models?.length ? cached.models : fallback;
    // The model named with an own key comes first, even when the service does not list it.
    if (target.model && !listed.some(item => item.id === target.model)) return [{ id: target.model, name: target.model, note: 'из ключа' }, ...listed];
    return listed.length ? listed : target.model ? [{ id: target.model, name: target.model, note: '' }] : [];
  }
  function chatView(userId) {
    return Object.fromEntries(CHAT_IDS.map(provider => {
      const target = chatTarget(userId, provider);
      const at = value => round(target?.own ? value : ours(value), 3);
      const models = chatModels(userId, provider).map(item => {
        const price = CHAT_PROVIDERS[provider].price(item.id);
        return { ...item, ...(provider === 'custom' ? {} : { input: at(price.input), output: at(price.output), cacheRead: at(price.cached) }) };
      });
      return [provider, { name: CHAT_PROVIDERS[provider].name, available: Boolean(target), own: Boolean(target?.own), service: Boolean(chatKey(provider)), host: target?.own && provider === 'custom' ? hostOf(target.base) : '', models, efforts: CHAT_PROVIDERS[provider].efforts }];
    }));
  }

  // The Claude models a task may ask for and their price per million tokens: ours on our key, the
  // provider's on the person's own key (they pay it there).
  function modelList(userId) {
    const own = ownEntry(userId, 'claude');
    if (own?.base) return [];
    if (!own && !key()) return [];
    return CLOUD_MODELS.map(id => {
      const price = PRICES[id];
      const at = value => round(own ? value : ours(value), 3);
      return { id, name: MODEL_NAMES[id], input: at(price.input), output: at(price.output), cacheRead: at(price.cacheRead), cacheWrite: at(price.input * 1.25), own: Boolean(own) };
    });
  }

  // GPT runs one model (CLOUD_OPENAI_MODEL, or the one set with a person's own key): its price per million tokens
  // for the usage sheet. OpenAI charges nothing to write the cache, so that column has no price.
  function gptModelList(userId) {
    const own = ownEntry(userId, 'gpt');
    if (own?.base || (!own && !openaiKey())) return [];
    const at = value => round(own ? value : ours(value), 3);
    const name = String(own?.model || env.CLOUD_OPENAI_MODEL || 'GPT (Codex)').replace(/^gpt-/i, 'GPT-').replace(/-codex$/i, ' Codex');
    return [{ id: 'gpt', name, input: at(Number(env.CLOUD_OPENAI_PRICE_IN ?? 2)), output: at(Number(env.CLOUD_OPENAI_PRICE_OUT ?? 10)), cacheRead: at(Number(env.CLOUD_OPENAI_PRICE_CACHED ?? 0.2)), cacheWrite: null, own: Boolean(own) }];
  }

  const chatNames = Object.fromEntries(CHAT_IDS.flatMap(provider => CHAT_PROVIDERS[provider].models.map(item => [item.id, item.name])));
  function usageLines(entry) {
    return Object.entries(entry.models || {}).map(([id, line]) => ({ id, name: MODEL_NAMES[id] || chatNames[id] || id, ...line, usd: round(line.usd, 4), ownUsd: round(line.ownUsd, 4) })).sort((left, right) => (right.usd + right.ownUsd) - (left.usd + left.ownUsd));
  }

  // The person's last tasks that used the cloud this month: what each one cost.
  function recentTasks(userId) {
    const since = Date.parse(`${month()}-01T00:00:00Z`);
    return Object.values(D.tasks || {}).filter(task => task.userId === userId && task.cloud && task.createdAt >= since).sort((left, right) => right.createdAt - left.createdAt).slice(0, 12)
      .map(task => ({ id: task.id, workspaceId: task.workspaceId, folder: D.workspaces?.[task.workspaceId]?.name || '', prompt: String(task.prompt || '').split('\n')[0].slice(0, 90), model: MODEL_NAMES[task.cloud.model] || chatNames[task.cloud.model] || task.cloud.model || '', effort: task.effort || '', usd: round(task.cloud.usd, 4), input: task.cloud.input, output: task.cloud.output, own: Boolean(task.cloud.own), at: task.createdAt }));
  }

  // This month's cloud spend by project (the folder its tasks ran in), for the spending dashboard: what each one
  // cost on the cloud and on the person's own key, how many tasks and tokens.
  function projectSpend(userId) {
    const since = Date.parse(`${month()}-01T00:00:00Z`);
    const lines = new Map();
    for (const task of Object.values(D.tasks || {})) {
      if (task.userId !== userId || !task.cloud || task.createdAt < since) continue;
      const line = lines.get(task.workspaceId) || { workspaceId: task.workspaceId, folder: D.workspaces?.[task.workspaceId]?.name || '', usd: 0, ownUsd: 0, tasks: 0, input: 0, output: 0 };
      if (task.cloud.own) line.ownUsd += Number(task.cloud.usd) || 0; else line.usd += Number(task.cloud.usd) || 0;
      line.tasks += 1;
      line.input += Number(task.cloud.input) || 0;
      line.output += Number(task.cloud.output) || 0;
      lines.set(task.workspaceId, line);
    }
    return [...lines.values()].map(line => ({ ...line, usd: round(line.usd, 4), ownUsd: round(line.ownUsd, 4) })).sort((left, right) => (right.usd + right.ownUsd) - (left.usd + left.ownUsd));
  }

  // Every model the balance can pay for, by family, at our prices per million tokens; «ready» — dotop's own key
  // for the family is set, so it runs on the balance now (without it, only with a person's own key).
  const CLAUDE_NOTES = { 'claude-opus-5-5': 'самая сильная', 'claude-sonnet-5-5': 'сильная и быстрее', 'claude-haiku-5-5': 'быстрая и дешёвая' };
  function catalog() {
    const at = value => round(ours(value), 2);
    const gpt = String(env.CLOUD_OPENAI_MODEL || '').replace(/^gpt-/i, 'GPT-').replace(/-codex$/i, ' Codex');
    return [
      { id: 'claude', name: 'Claude', by: 'Anthropic', ready: Boolean(key()), models: CLOUD_MODELS.map(id => ({ name: MODEL_NAMES[id], note: CLAUDE_NOTES[id] || '', input: at(PRICES[id].input), output: at(PRICES[id].output) })) },
      { id: 'gpt', name: 'GPT', by: 'OpenAI', ready: Boolean(openaiKey()), models: [{ name: gpt || 'GPT в Codex', note: gpt ? 'в Codex' : 'модель выбирает Codex', input: at(Number(env.CLOUD_OPENAI_PRICE_IN ?? 2)), output: at(Number(env.CLOUD_OPENAI_PRICE_OUT ?? 10)) }] },
      ...['gemini', 'deepseek'].map(provider => ({ id: provider, name: CHAT_PROVIDERS[provider].name, by: provider === 'gemini' ? 'Google' : 'DeepSeek', ready: Boolean(chatKey(provider)), models: CHAT_PROVIDERS[provider].models.map(item => { const price = CHAT_PROVIDERS[provider].price(item.id); return { name: item.name, note: item.note, input: at(price.input), output: at(price.output) }; }) }))
    ];
  }

  // Our prices per million tokens in dollars, for the models the cloud runs.
  function priceList() {
    const list = [];
    if (key()) {
      for (const id of [...new Set([model(), 'claude-haiku-5-5'])]) {
        const price = PRICES[id] || PRICES['claude-opus-5-5'];
        list.push({ name: MODEL_NAMES[id] || id, input: round(ours(price.input), 2), output: round(ours(price.output), 2) });
      }
    }
    if (openaiKey()) list.push({ name: env.CLOUD_OPENAI_MODEL || 'GPT (Codex)', input: round(ours(Number(env.CLOUD_OPENAI_PRICE_IN ?? 2)), 2), output: round(ours(Number(env.CLOUD_OPENAI_PRICE_OUT ?? 10)), 2) });
    for (const provider of CHAT_IDS) {
      if (!chatKey(provider)) continue;
      const first = CHAT_PROVIDERS[provider].models[0];
      const price = CHAT_PROVIDERS[provider].price(first.id);
      list.push({ name: first.name, input: round(ours(price.input), 2), output: round(ours(price.output), 2) });
    }
    return list;
  }

  // Why a cloud task cannot start for this person right now, or '' when it can.
  function refusal(user, address, provider = 'claude') {
    const own = Boolean(user && ownKey(user.id, provider));
    if (!own && provider === 'custom') return 'Добавь адрес и ключ своей модели: «ИИ-мир → Подключить» → «Свой ключ API» → «Своя модель»';
    if (!own && isChat(provider) && !chatKey(provider)) return `${CHAT_PROVIDERS[provider].name} от dotop скоро — пока добавь свой ключ ${CHAT_PROVIDERS[provider].name}: «ИИ-мир → Подключить» → «Свой ключ API»`;
    if (!own && provider === 'gpt' && !openaiKey()) return 'GPT от dotop скоро — пока добавь свой ключ OpenAI: «ИИ-мир → Подключить» → «Свой ключ API»';
    if (!own && provider === 'claude' && !key()) return 'Облако dotop пока не включено — можно добавить свой ключ API в ИИ-мире';
    if (blockedCountry(address)) return 'Облачный режим недоступен в твоём регионе — подключи свой Claude Code или Codex';
    if (own) return '';
    if (outOfCredit(provider)) return `Облако dotop · ${provider === 'gpt' ? 'GPT' : provider === 'claude' ? 'Claude' : CHAT_PROVIDERS[provider].name} на паузе: у ключа сервиса закончились деньги у ${PROVIDER_NAMES[provider]}. Это не твой баланс — пока выбери другой движок или добавь свой ключ`;
    // The month's included amount first, then the balance; refused only when both are spent.
    if (user && usageOf(user.id).usd >= limitFor(user) && balanceOf(user) <= 0) {
      if (!hasPlus(user) && limits.free() <= 0) return 'Облако dotop — по балансу или в Плюсе: пополни баланс или подключи Плюс';
      return hasPlus(user) ? 'Облако из Плюса на этот месяц израсходовано — пополни баланс, чтобы продолжить' : 'Бесплатный лимит облака на этот месяц исчерпан — пополни баланс или подключи Плюс';
    }
    return '';
  }

  // The model GPT runs with on a phone, and its name for the page.
  function gptPhoneModel(userId) {
    const own = ownEntry(userId, 'gpt');
    return own?.model || (own ? '' : env.CLOUD_OPENAI_MODEL) || env.CLOUD_OPENAI_PHONE_MODEL || GPT_PHONE_MODEL;
  }
  const gptPhoneName = userId => gptPhoneModel(userId).replace(/^gpt-([\d.]+)(?:-(.+))?$/i, (all, number, rest) => `GPT-${number}${rest ? ` ${rest.replace(/(^|-)(\w)/g, (part, dash, letter) => `${dash ? ' ' : ''}${letter.toUpperCase()}`)}` : ''}`);

  // What the agent of a computer gets: its token and where to send each model. On the owner's own key
  // the model is left to Claude Code or Codex (the owner pays for it); on ours it is the one we run.
  function access(device) {
    const ownerId = device.ownerId;
    const ownClaude = Boolean(ownKey(ownerId, 'claude'));
    const ownGpt = Boolean(ownKey(ownerId, 'gpt'));
    const claude = ownClaude || Boolean(key());
    const gpt = ownGpt || Boolean(openaiKey());
    const chat = Object.fromEntries(CHAT_IDS.map(provider => [provider, Boolean(chatTarget(ownerId, provider))]));
    if (!claude && !gpt && !Object.values(chat).some(Boolean)) return null;
    return { token: tokenFor(device), base: claude ? '/llm/anthropic' : '', model: ownClaude ? '' : model(), openai: gpt ? { base: '/llm/openai/v1', model: ownGpt ? '' : env.CLOUD_OPENAI_MODEL || '', phone: gptPhoneModel(ownerId) } : null, chat: { base: '/llm/chat', ...chat } };
  }

  // How a computer's cloud engines read for its owner: named after the own key when there is one, and
  // not offered when the owner cannot use them (no Plus, no key), so a task is not sent only to be refused.
  function engineView(engine, user, mine = true) {
    const chat = chatProviderOf(engine.id);
    if (chat) return chatEngineView(engine, user, chat, mine);
    if (engine.id !== 'cloud' && engine.id !== 'cloud-gpt') return engine;
    const provider = engine.id === 'cloud-gpt' ? 'gpt' : 'claude';
    const own = user ? ownEntry(user.id, provider) : null;
    // An agent too old for the cloud says so first: no key helps until it is updated.
    if (engine.outdated) return { ...engine, ...(own ? { label: `${provider === 'gpt' ? 'GPT' : 'Claude'} · ${own.base ? hostOf(own.base) : mine ? 'свой ключ' : 'ключ владельца'}` } : {}) };
    if (own) return { ...engine, label: `${provider === 'gpt' ? 'GPT' : 'Claude'} · ${own.base ? hostOf(own.base) : mine ? 'свой ключ' : 'ключ владельца'}` };
    // A key that was saved but cannot be read any more (the vault key changed): ask for it again by name.
    if (user && D.cloudKeys[user.id]?.[provider] && engine.ok) return { ...engine, ok: false, note: `Свой ключ ${PROVIDER_NAMES[provider]} нужно добавить заново — сохранённый не читается. «ИИ-мир → Подключить» → «Свои ключи»`, needsKey: true };
    const why = refusal(user, '', provider);
    // A key of one's own gets it going when dotop has none for it, or ours is out of money.
    const needsKey = !(provider === 'gpt' ? openaiKey() : key()) || outOfCredit(provider);
    return why && engine.ok ? { ...engine, ok: false, note: why, ...(needsKey ? { needsKey: true } : {}) } : engine;
  }

  // A chat engine reads as its provider, with the models this person may ask it for (the agent cannot know them).
  function chatEngineView(engine, user, provider, mine) {
    const own = user ? ownEntry(user.id, provider) : null;
    const name = CHAT_PROVIDERS[provider].name;
    const label = own ? `${provider === 'custom' ? hostOf(own.base) || name : name} · ${mine ? 'свой ключ' : 'ключ владельца'}` : `Облако dotop · ${name}`;
    const models = user ? chatModels(user.id, provider) : CHAT_PROVIDERS[provider].models;
    const shaped = { ...engine, label, models: models.map(item => ({ id: item.id, name: item.name, note: item.note || '', efforts: CHAT_PROVIDERS[provider].efforts })), model: own?.model || models[0]?.id || '', efforts: CHAT_PROVIDERS[provider].efforts };
    if (engine.outdated) return shaped;
    if (user && D.cloudKeys[user.id]?.[provider] && !own && engine.ok) return { ...shaped, ok: false, note: `Свой ключ ${name} нужно добавить заново — сохранённый не читается. «ИИ-мир → Подключить» → «Свой ключ API»` };
    const why = refusal(user, '', provider);
    return why && engine.ok ? { ...shaped, ok: false, note: why } : shaped;
  }

  // Asks the provider whether the key works: a list of models costs nothing. A key it refuses is not
  // kept; when the provider cannot be reached the key is kept, and the first task will tell.
  async function checkKey(provider, apiKey, base = '') {
    const who = base ? hostOf(base) : PROVIDER_NAMES[provider];
    try {
      if (provider === 'claude') {
        const { Anthropic } = await client();
        await new Anthropic({ ...anthropicOptions(apiKey), ...(base ? { baseURL: base, fetchOptions: { redirect: 'error' } } : {}), timeout: 15000 }).models.list({ limit: 1 });
        return '';
      }
      const answer = await fetch(`${base || (isChat(provider) ? CHAT_PROVIDERS[provider].base : openaiBase())}/models`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15000), redirect: 'error' });
      if (answer.ok) return '';
      // Google answers a wrong key with 400 («Invalid Auth key», «Please pass a valid API key»), and a free key
      // from a country without the free tier with 400 «User location is not supported».
      const text = answer.status === 400 ? await answer.text().catch(() => '') : '';
      if (answer.status === 400 && /location is not supported/i.test(text)) return `${who} не работает с этим ключом из страны сервера без оплаты — включи биллинг в проекте ключа в Google AI Studio`;
      throw Object.assign(new Error('refused'), { status: answer.status === 400 && /api key|auth key|credential/i.test(text) ? 401 : answer.status });
    } catch (error) {
      // A service that binds keys to addresses answers 401 or 403 to a server that is not on its list.
      const list = base ? ' и что IP сервера dotop есть в белом списке ключа' : '';
      if (error?.status === 401) return `${who} не принял ключ — проверь, что он скопирован целиком и не отозван${list}`;
      if (error?.status === 403) return `${who} не даёт этому ключу работать с моделями — проверь права ключа и баланс${list}`;
      return '';
    }
  }

  // options: { base, model } — another service's API address and the model to ask it for.
  async function saveKey(user, provider, value, address, options = {}) {
    if (!PROVIDERS.includes(provider)) refuse(404, 'Нет такого провайдера');
    const apiKey = String(value || '').trim();
    // DeepSeek and Gemini have their own address; a model of one's own needs one.
    if (provider === 'custom' && !String(options.base || '').trim()) refuse(400, 'Нужен адрес API своей модели — например https://сервис/v1');
    const base = String(options.base || '').trim() && provider !== 'deepseek' && provider !== 'gemini' ? normalizeBase(provider, options.base) : '';
    const modelName = String(options.model || '').trim();
    const keyHint = { claude: 'Ключ Anthropic начинается с sk-ant-', gpt: 'Ключ OpenAI начинается с sk-', deepseek: 'Ключ DeepSeek начинается с sk-', gemini: 'Ключ Gemini — строка из Google AI Studio, начинается с AQ. или AIza' }[provider];
    if (base ? !OTHER_KEY_SHAPE.test(apiKey) : !looksLikeKey(provider, apiKey)) refuse(400, base ? 'Ключ — строка без пробелов, как её выдал сервис' : keyHint);
    if (modelName && !MODEL_SHAPE.test(modelName)) refuse(400, 'Название модели — без пробелов, как в документации сервиса');
    if (blockedCountry(address)) refuse(403, 'Облачный режим недоступен в твоём регионе — ключ не сохранён');
    if (base && !(await publicHost(base))) refuse(400, 'Этот адрес API недоступен с сервера — нужен публичный адрес https');
    if (!keyTries(user.id)) refuse(429, 'Слишком много попыток — попробуй через час');
    const why = await checkKey(provider, apiKey, base);
    if (why) refuse(400, why);
    D.cloudKeys[user.id] = { ...(D.cloudKeys[user.id] || {}), [provider]: { ...seal(apiKey), hint: apiKey.slice(-4), at: Date.now(), ...(base ? { base } : {}), ...(modelName ? { model: modelName } : {}) } };
    save();
    // The provider's list of models is asked right away, so the picker shows them with the first task.
    if (isChat(provider)) await refreshModels(provider, chatTarget(user.id, provider)).catch(() => {});
    return view(user, address);
  }

  function removeKey(user, provider, address) {
    if (!PROVIDERS.includes(provider)) refuse(404, 'Нет такого провайдера');
    const saved = D.cloudKeys[user.id];
    if (saved) {
      delete saved[provider];
      if (!Object.keys(saved).length) delete D.cloudKeys[user.id];
      save();
    }
    return view(user, address);
  }

  async function readBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > BODY_LIMIT) throw Object.assign(new Error('Запрос слишком большой'), { status: 413 });
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  // Claude Code may ask for any model; the cloud runs ours, and Haiku for its small background calls.
  // Without a task's choice (an agent before 0.7.0) the cloud runs the server's model.
  function pickModel(requested) {
    const allowed = new Set([model(), 'claude-haiku-5-5']);
    if (allowed.has(requested)) return requested;
    return /haiku/i.test(String(requested || '')) ? 'claude-haiku-5-5' : model();
  }

  // Reads the usage out of a streamed answer as it passes through: input on message_start, output on
  // message_delta (cumulative).
  function streamMeter() {
    let buffer = '';
    let modelId = '';
    let usage = null;
    return {
      push(text) {
        buffer += text;
        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          if (!line.startsWith('data:')) continue;
          let event;
          try { event = JSON.parse(line.slice(5)); } catch { continue; }
          if (event.type === 'message_start') { modelId = event.message?.model || modelId; usage = { ...(event.message?.usage || {}) }; }
          else if (event.type === 'message_delta' && event.usage) usage = { ...(usage || {}), ...event.usage };
        }
      },
      result: () => ({ modelId, usage })
    };
  }

  function openaiError(response, status, code, message) {
    if (response.headersSent) { response.end(); return; }
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ error: { message, type: code, code } }));
  }

  // Who is calling and whether they may: the same checks for Claude and for GPT.
  function admit(request, response, provider) {
    const fail = provider !== 'claude' ? (status, type, message) => openaiError(response, status, type, message) : (status, type, message) => anthropicError(response, status, type, message);
    const bearer = /^Bearer\s+(.+)$/i.exec(request.headers.authorization || '')?.[1];
    const device = deviceOf(request.headers['x-api-key'] || bearer);
    if (!device) { fail(401, 'authentication_error', 'Компьютер не подключён к dotop'); return null; }
    // Every attempt counts, refused ones too: a loop retrying a refusal is still a runaway loop.
    if (!rate(device.id)) { fail(429, 'rate_limit_error', 'Слишком много запросов к модели — подожди минуту'); return null; }
    const user = D.users[device.ownerId];
    const why = refusal(user, clientIp(request), provider);
    if (why) { fail(403, 'permission_error', why); return null; }
    return { device, user, own: ownEntry(user?.id, provider), task: taskOf(request.headers['x-api-key'] || bearer, device) };
  }

  // Codex → OpenAI Responses API, with our key. The model is the one Codex asks for, unless the server
  // fixes one (CLOUD_OPENAI_MODEL).
  async function handleOpenai(request, response, pathname) {
    if (pathname !== '/llm/openai/v1/responses' || request.method !== 'POST') return openaiError(response, 404, 'not_found', 'Не найдено');
    const who = admit(request, response, 'gpt');
    if (!who) return;
    let body;
    try { body = JSON.parse(await readBody(request)); } catch (error) { return openaiError(response, error.status || 400, 'invalid_request_error', error.status ? error.message : 'Нужен JSON'); }
    const { own } = who;
    if (own?.model) body.model = own.model;
    else if (env.CLOUD_OPENAI_MODEL && !own) body.model = env.CLOUD_OPENAI_MODEL;
    // Another service names its models its own way; to OpenAI only GPT models go.
    if (!own?.base && !/^(gpt|o\d|codex)/i.test(String(body.model || ''))) return openaiError(response, 400, 'invalid_request_error', 'Облако dotop работает только с моделями GPT');
    if (!own?.base) body.safety_identifier = userTag(who.user.id);
    if (who.task?.effort && !own?.base) body.reasoning = { ...(body.reasoning || {}), effort: GPT_EFFORT[who.task.effort] || 'medium' };
    if (own?.base && !(await publicHost(own.base))) return openaiError(response, 403, 'permission_error', 'Адрес API этого ключа недоступен с сервера');
    const abort = new AbortController();
    request.on('close', () => { if (!response.writableEnded) abort.abort(); });
    let upstream;
    try {
      upstream = await fetch(`${own?.base || openaiBase()}/responses`, { method: 'POST', headers: { Authorization: `Bearer ${own?.key || openaiKey()}`, 'Content-Type': 'application/json', Accept: String(request.headers.accept || '*/*') }, body: JSON.stringify(body), signal: abort.signal, redirect: 'error' });
    } catch (error) {
      if (abort.signal.aborted) return response.end();
      console.error('cloud gpt:', error?.message || error);
      return openaiError(response, 502, 'api_error', 'Не удалось связаться с моделью — попробуй ещё раз');
    }
    const type = upstream.headers.get('content-type') || 'application/json';
    response.writeHead(upstream.status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    const streamed = type.includes('text/event-stream');
    const decoder = new TextDecoder();
    let buffer = '';
    let usage = null;
    // OpenAI may answer a streamed request with 200 and put «no quota» into the stream (response.failed or error).
    let creditFailed = false;
    const chunks = [];
    try {
      for await (const chunk of upstream.body) {
        response.write(chunk);
        if (!streamed) { chunks.push(Buffer.from(chunk)); continue; }
        buffer += decoder.decode(chunk, { stream: true });
        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          if (!line.startsWith('data:')) continue;
          try {
            const event = JSON.parse(line.slice(5));
            if (event.type === 'response.completed' && event.response?.usage) usage = event.response.usage;
            if ((event.type === 'response.failed' || event.type === 'error') && creditMessage(event)) creditFailed = true;
          } catch {}
        }
      }
    } catch (error) {
      if (!abort.signal.aborted) console.error('cloud gpt stream:', error?.message || error);
    }
    response.end();
    if (creditFailed) return noteCredit('gpt', own, who.task);
    if (upstream.status >= 400) {
      if (!streamed && creditMessage(Buffer.concat(chunks).toString('utf8'))) noteCredit('gpt', own, who.task);
      return;
    }
    if (!streamed) { try { usage = JSON.parse(Buffer.concat(chunks).toString('utf8')).usage || null; } catch {} }
    if (usage) record(who.user.id, body.model, usage, openaiCost(env, usage), Boolean(own), who.task);
  }

  // Money ran out at the provider: on our key the cloud pauses for everyone and the server log says so;
  // either way the task learns whose balance it was, so the person is told what to do.
  function noteCredit(provider, own, task) {
    if (!own) {
      if (!outOfCredit(provider)) console.error(`cloud: на ключе ${PROVIDER_NAMES[provider]} у сервиса закончились деньги — пополни счёт или замени ключ (SSM /prostim/env/${provider === 'gpt' ? 'CLOUD_OPENAI_API_KEY' : provider === 'claude' ? 'CLOUD_ANTHROPIC_API_KEY' : CHAT_PROVIDERS[provider]?.env})`);
      creditOut[provider] = Date.now();
    }
    if (task) { task.cloudIssue = own ? 'own-credit' : 'credit'; save(); }
  }

  // The agent's own loop → a chat model (DeepSeek, Gemini, a model of one's own) through the Chat Completions API.
  // The model is the task's when the provider has it (any, on one's own key), otherwise the first one.
  async function handleChat(request, response, pathname) {
    const match = /^\/llm\/chat\/(deepseek|gemini|custom)\/v1\/chat\/completions$/.exec(pathname);
    if (!match || request.method !== 'POST') return openaiError(response, 404, 'not_found', 'Не найдено');
    const provider = match[1];
    const who = admit(request, response, provider);
    if (!who) return;
    const target = chatTarget(who.user?.id, provider);
    if (!target) return openaiError(response, 403, 'permission_error', refusal(who.user, '', provider) || 'Модель недоступна');
    let body;
    try { body = JSON.parse(await readBody(request)); } catch (error) { return openaiError(response, error.status || 400, 'invalid_request_error', error.status ? error.message : 'Нужен JSON'); }
    const models = chatModels(who.user.id, provider);
    const asked = String(who.task?.model || body.model || '');
    body.model = models.some(item => item.id === asked) || (target.own && MODEL_SHAPE.test(asked)) ? asked : target.model || models[0]?.id || '';
    if (!body.model) return openaiError(response, 400, 'invalid_request_error', 'Не задана модель — укажи её вместе с ключом');
    const effort = GPT_EFFORT[who.task?.effort];
    if (provider === 'gemini' && effort) body.reasoning_effort = effort;
    if (body.stream) body.stream_options = { ...(body.stream_options || {}), include_usage: true };
    if (target.own && provider === 'custom' && !(await publicHost(target.base))) return openaiError(response, 403, 'permission_error', 'Адрес API этого ключа недоступен с сервера');
    const abort = new AbortController();
    request.on('close', () => { if (!response.writableEnded) abort.abort(); });
    let upstream;
    try {
      upstream = await fetch(`${target.base}/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${target.key}`, 'Content-Type': 'application/json', Accept: String(request.headers.accept || '*/*') }, body: JSON.stringify(body), signal: abort.signal, redirect: 'error' });
    } catch (error) {
      if (abort.signal.aborted) return response.end();
      console.error(`cloud ${provider}:`, error?.message || error);
      return openaiError(response, 502, 'api_error', 'Не удалось связаться с моделью — попробуй ещё раз');
    }
    const type = upstream.headers.get('content-type') || 'application/json';
    response.writeHead(upstream.status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    const streamed = type.includes('text/event-stream');
    const decoder = new TextDecoder();
    let buffer = '';
    let usage = null;
    const chunks = [];
    try {
      for await (const chunk of upstream.body) {
        response.write(chunk);
        if (!streamed) { chunks.push(Buffer.from(chunk)); continue; }
        buffer += decoder.decode(chunk, { stream: true });
        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          if (!line.startsWith('data:') || line === 'data: [DONE]') continue;
          try { const event = JSON.parse(line.slice(5)); if (event.usage) usage = event.usage; } catch {}
        }
      }
    } catch (error) {
      if (!abort.signal.aborted) console.error(`cloud ${provider} stream:`, error?.message || error);
    }
    response.end();
    if (upstream.status >= 400) {
      if (creditMessage(Buffer.concat(chunks).toString('utf8')) || upstream.status === 402) noteCredit(provider, target.own ? target : null, who.task);
      return;
    }
    if (!streamed) { try { usage = JSON.parse(Buffer.concat(chunks).toString('utf8')).usage || null; } catch {} }
    if (!usage) return;
    // Chat usage in the shape the counter keeps: input without the cached part, the cached part, output.
    const prompt = Number(usage.prompt_tokens) || 0;
    const cached = Math.min(prompt, Number(usage.prompt_cache_hit_tokens ?? usage.prompt_tokens_details?.cached_tokens) || 0);
    const output = Number(usage.completion_tokens) || 0;
    const price = CHAT_PROVIDERS[provider].price(body.model);
    const cost = ((prompt - cached) * price.input + cached * price.cached + output * price.output) / 1e6;
    record(who.user.id, body.model, { input_tokens: prompt - cached, cache_read_input_tokens: cached, output_tokens: output }, cost, target.own, who.task);
  }

  /* The site itself asks a model (sorting a post's comments, for one): the person picks the model from the ones
     they can use — dotop's cloud or their own key — with the same checks of country, money and pauses as a
     task, and the cost goes to their account like any cloud call. */
  const siteRate = limiter(Number(env.CLOUD_SITE_RATE ?? 60), 60 * 1000);
  const SITE_PROVIDERS = ['deepseek', 'gemini', 'claude', 'gpt', 'custom'];
  const providerName = provider => (provider === 'claude' ? 'Claude' : provider === 'gpt' ? 'GPT' : CHAT_PROVIDERS[provider]?.name || provider);

  function siteModels(user, address) {
    if (!user) return [];
    return SITE_PROVIDERS.map(provider => {
      const why = refusal(user, address, provider);
      const own = ownEntry(user.id, provider);
      const at = value => round(own ? value : ours(value), 3);
      let models = [];
      if (isChat(provider)) {
        models = chatModels(user.id, provider).map(item => {
          const price = CHAT_PROVIDERS[provider].price(item.id);
          return { id: item.id, name: item.name, note: item.note || '', ...(provider === 'custom' ? {} : { input: at(price.input), output: at(price.output) }) };
        });
      } else if (provider === 'claude') {
        models = own?.base ? [{ id: own.model || '', name: own.model || hostOf(own.base), note: hostOf(own.base) }]
          : [...CLOUD_MODELS].reverse().map(id => ({ id, name: MODEL_NAMES[id], note: '', input: at(PRICES[id].input), output: at(PRICES[id].output) }));
      } else {
        const id = own?.model || (!own ? env.CLOUD_OPENAI_MODEL || '' : '');
        models = [{ id, name: String(id || 'GPT').replace(/^gpt-/i, 'GPT-'), note: own?.base ? hostOf(own.base) : '', ...(own?.base ? {} : { input: at(Number(env.CLOUD_OPENAI_PRICE_IN ?? 2)), output: at(Number(env.CLOUD_OPENAI_PRICE_OUT ?? 10)) }) }];
      }
      return { provider, name: providerName(provider), own: Boolean(own), host: own?.base ? hostOf(own.base) : '', ok: !why && models.length > 0, why, models };
    });
  }

  const jsonText = text => String(text || '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '');
  const keyRefused = (provider, own) => refuse(400, own ? `Свой ключ ${PROVIDER_NAMES[provider]} не подошёл — проверь его в «ИИ-мир → Подключить → Свой ключ API»` : `Облако dotop · ${providerName(provider)} сейчас не принимает запросы — выбери другую модель`);
  const creditRefused = (provider, own) => refuse(402, own ? `На твоём ключе ${PROVIDER_NAMES[provider]} закончились деньги или квота` : `У облака dotop · ${providerName(provider)} закончились деньги у ${PROVIDER_NAMES[provider]} — выбери другую модель`);

  // One answer as text (a JSON object when `json`): { text, model, usd, own }. Refusals come as errors with a status.
  async function complete(user, address, { provider, model = '', system, prompt, maxTokens = 6000, json = true, schema = null }) {
    if (!user) refuse(401, 'Войди в аккаунт');
    if (!SITE_PROVIDERS.includes(provider)) refuse(400, 'Такой модели нет');
    const why = refusal(user, address, provider);
    if (why) refuse(403, why);
    if (!siteRate(user.id)) refuse(429, 'Слишком много запросов к модели — подожди минуту');
    if (provider === 'claude') return completeClaude(user, { model, system, prompt, maxTokens, schema });
    if (provider === 'gpt') return completeGpt(user, { model, system, prompt, maxTokens, json });
    return completeChat(user, provider, { model, system, prompt, maxTokens, json });
  }

  async function completeClaude(user, { model, system, prompt, maxTokens, schema }) {
    const own = ownEntry(user.id, 'claude');
    const chosen = own?.base ? own.model || model : CLOUD_MODELS.includes(model) ? model : 'claude-haiku-5-5';
    if (!chosen) refuse(400, 'Не задана модель — укажи её вместе с ключом');
    if (own?.base && !(await publicHost(own.base))) refuse(403, 'Адрес API этого ключа недоступен с сервера');
    const api = await clientFor(own);
    let answer;
    try {
      answer = await api.messages.create({
        model: chosen, max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }],
        ...(own?.base ? {} : { metadata: { user_id: userTag(user.id) }, ...(schema ? { output_config: { format: { type: 'json_schema', schema } } } : {}) })
      });
    } catch (error) {
      const status = Number(error?.status) || 0;
      if (creditMessage(error?.error || error?.message)) { noteCredit('claude', own, null); creditRefused('claude', Boolean(own)); }
      if (status === 401 || status === 403) keyRefused('claude', Boolean(own));
      console.error('cloud site claude:', status, error?.message || error);
      refuse(502, 'Модель не ответила — попробуй ещё раз или выбери другую');
    }
    const text = (answer.content || []).filter(block => block.type === 'text').map(block => block.text).join('');
    const cost = cloudCost(chosen, answer.usage);
    record(user.id, chosen, answer.usage, cost, Boolean(own), null);
    return { text: jsonText(text), model: chosen, usd: round(own ? cost : ours(cost), 6), own: Boolean(own), stop: answer.stop_reason };
  }

  async function completeGpt(user, { model, system, prompt, maxTokens, json }) {
    const own = ownEntry(user.id, 'gpt');
    const chosen = own?.model || (!own ? env.CLOUD_OPENAI_MODEL : '') || model;
    if (!chosen) refuse(400, 'Не задана модель — укажи её вместе с ключом');
    if (!own?.base && !/^(gpt|o\d|codex)/i.test(chosen)) refuse(400, 'Облако dotop работает только с моделями GPT');
    if (own?.base && !(await publicHost(own.base))) refuse(403, 'Адрес API этого ключа недоступен с сервера');
    const body = { model: chosen, instructions: system, input: prompt, max_output_tokens: maxTokens, ...(json ? { text: { format: { type: 'json_object' } } } : {}), ...(own?.base ? {} : { safety_identifier: userTag(user.id) }) };
    let upstream;
    try {
      upstream = await fetch(`${own?.base || openaiBase()}/responses`, { method: 'POST', headers: { Authorization: `Bearer ${own?.key || openaiKey()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000), redirect: 'error' });
    } catch (error) {
      console.error('cloud site gpt:', error?.message || error);
      refuse(502, 'Не удалось связаться с моделью — попробуй ещё раз');
    }
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      if (creditMessage(data) || upstream.status === 402) { noteCredit('gpt', own, null); creditRefused('gpt', Boolean(own)); }
      if (upstream.status === 401 || upstream.status === 403) keyRefused('gpt', Boolean(own));
      refuse(502, `Модель не ответила (${upstream.status}) — попробуй ещё раз или выбери другую`);
    }
    const text = (data.output || []).flatMap(item => item.content || []).filter(part => part.type === 'output_text').map(part => part.text).join('');
    const cost = data.usage ? openaiCost(env, data.usage) : 0;
    if (data.usage) record(user.id, chosen, data.usage, cost, Boolean(own), null);
    return { text: jsonText(text), model: chosen, usd: round(own ? cost : ours(cost), 6), own: Boolean(own) };
  }

  async function completeChat(user, provider, { model, system, prompt, maxTokens, json }) {
    const target = chatTarget(user.id, provider) || refuse(403, refusal(user, '', provider) || 'Модель недоступна');
    const models = chatModels(user.id, provider);
    const chosen = models.some(item => item.id === model) || (target.own && MODEL_SHAPE.test(model)) ? model : target.model || models[0]?.id || '';
    if (!chosen) refuse(400, 'Не задана модель — укажи её вместе с ключом');
    if (target.own && provider === 'custom' && !(await publicHost(target.base))) refuse(403, 'Адрес API этого ключа недоступен с сервера');
    const ask = withFormat => fetch(`${target.base}/chat/completions`, {
      method: 'POST', headers: { Authorization: `Bearer ${target.key}`, 'Content-Type': 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(180000),
      body: JSON.stringify({ model: chosen, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }], ...(withFormat ? { response_format: { type: 'json_object' } } : {}), ...(provider === 'gemini' ? { reasoning_effort: 'low' } : {}) })
    });
    let upstream;
    try {
      upstream = await ask(json);
      // Not every model knows the JSON mode: asked plainly, the answer is still told to be JSON.
      if (json && upstream.status === 400) upstream = await ask(false);
    } catch (error) {
      console.error(`cloud site ${provider}:`, error?.message || error);
      refuse(502, 'Не удалось связаться с моделью — попробуй ещё раз');
    }
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      if (creditMessage(data) || upstream.status === 402) { noteCredit(provider, target.own ? target : null, null); creditRefused(provider, target.own); }
      if (upstream.status === 401 || upstream.status === 403) keyRefused(provider, target.own);
      refuse(502, `Модель не ответила (${upstream.status}) — попробуй ещё раз или выбери другую`);
    }
    const text = String(data.choices?.[0]?.message?.content || '');
    const usage = data.usage || {};
    const promptTokens = Number(usage.prompt_tokens) || 0;
    const cached = Math.min(promptTokens, Number(usage.prompt_cache_hit_tokens ?? usage.prompt_tokens_details?.cached_tokens) || 0);
    const output = Number(usage.completion_tokens) || 0;
    const price = CHAT_PROVIDERS[provider].price(chosen);
    const cost = ((promptTokens - cached) * price.input + cached * price.cached + output * price.output) / 1e6;
    if (data.usage) record(user.id, chosen, { input_tokens: promptTokens - cached, cache_read_input_tokens: cached, output_tokens: output }, cost, target.own, null);
    return { text: jsonText(text), model: chosen, usd: round(target.own ? cost : ours(cost), 6), own: target.own };
  }

  async function handle(request, response, pathname) {
    if (pathname.startsWith('/llm/openai/')) return handleOpenai(request, response, pathname);
    if (pathname.startsWith('/llm/chat/')) return handleChat(request, response, pathname);
    const route = pathname === '/llm/anthropic/v1/messages' ? 'messages' : pathname === '/llm/anthropic/v1/messages/count_tokens' ? 'count' : '';
    if (request.method !== 'POST' || !route) return anthropicError(response, 404, 'not_found_error', 'Не найдено');
    const who = admit(request, response, 'claude');
    if (!who) return;
    const { user, own, task } = who;
    let body;
    try { body = JSON.parse(await readBody(request)); } catch (error) { return anthropicError(response, error.status || 400, 'invalid_request_error', error.status ? error.message : 'Нужен JSON'); }
    // The task may name a model and a level of reasoning (agent 0.7.0 and newer). Claude Code's small
    // background calls (Haiku) stay as they are.
    const chosen = CLOUD_MODELS.includes(task?.model) ? task.model : '';
    const background = /haiku/i.test(String(body.model || '')) && chosen !== 'claude-haiku-5-5';
    // On the person's own key the model is theirs to choose; on ours it is one of the models we run.
    body.model = own ? own.model || (chosen && !background && !own.base ? chosen : body.model) || model() : background ? 'claude-haiku-5-5' : chosen || pickModel(body.model);
    if (route === 'messages' && task?.effort && CLOUD_EFFORTS.includes(task.effort) && !background && !own?.base) body.output_config = { ...(body.output_config || {}), effort: task.effort };
    // Our tag and our extras go to Anthropic only; another service may not know them.
    if (route === 'messages' && !own?.base) body.metadata = { ...(body.metadata || {}), user_id: userTag(user.id) };
    if (own?.base && !(await publicHost(own.base))) return anthropicError(response, 403, 'permission_error', 'Адрес API этого ключа недоступен с сервера');
    const betas = String(request.headers['anthropic-beta'] || '').split(',').map(item => item.trim()).filter(Boolean);
    if (route === 'messages' && !own?.base && /opus-5-5|sonnet-5-5/.test(body.model) && body.fallbacks === undefined) {
      // A refused request is answered by another model instead of failing the task.
      body.fallbacks = 'default';
      if (!betas.includes(FALLBACK_BETA)) betas.push(FALLBACK_BETA);
    }
    const abort = new AbortController();
    request.on('close', () => { if (!response.writableEnded) abort.abort(); });
    // Claude Code's own API version goes through as is: the SDK would otherwise send its newer default,
    // which changes what some fields mean for a client written against another version.
    const headers = { ...(betas.length ? { 'anthropic-beta': betas.join(',') } : {}), ...(request.headers['anthropic-version'] ? { 'anthropic-version': String(request.headers['anthropic-version']) } : {}) };
    const options = { headers, signal: abort.signal, timeout: 15 * 60 * 1000 };
    let upstream;
    try {
      const anthropic = await clientFor(own);
      upstream = await (route === 'count' ? anthropic.messages.countTokens(body, options) : anthropic.messages.create(body, options)).asResponse();
    } catch (error) {
      if (abort.signal.aborted) return response.end();
      if (error?.status) {
        if (creditMessage(error.error || error.message)) noteCredit('claude', own, task);
        response.writeHead(error.status, { 'Content-Type': 'application/json; charset=utf-8' });
        return response.end(JSON.stringify(error.error || { type: 'error', error: { type: 'api_error', message: error.message } }));
      }
      console.error('cloud:', error?.message || error);
      return anthropicError(response, 502, 'api_error', 'Не удалось связаться с моделью — попробуй ещё раз');
    }
    const type = upstream.headers.get('content-type') || 'application/json';
    response.writeHead(upstream.status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...(upstream.headers.get('request-id') ? { 'request-id': upstream.headers.get('request-id') } : {}) });
    if (route === 'count') { response.end(Buffer.from(await upstream.arrayBuffer())); return; }
    const streamed = type.includes('text/event-stream');
    const meter = streamMeter();
    const decoder = new TextDecoder();
    const chunks = [];
    try {
      for await (const chunk of upstream.body) {
        response.write(chunk);
        if (streamed) meter.push(decoder.decode(chunk, { stream: true })); else chunks.push(Buffer.from(chunk));
      }
    } catch (error) {
      if (!abort.signal.aborted) console.error('cloud stream:', error?.message || error);
    }
    response.end();
    if (upstream.status >= 400) return;
    if (streamed) {
      const { modelId, usage } = meter.result();
      record(user.id, modelId || body.model, usage, undefined, Boolean(own), task);
    } else {
      try { const message = JSON.parse(Buffer.concat(chunks).toString('utf8')); record(user.id, message.model || body.model, message.usage, undefined, Boolean(own), task); } catch {}
    }
  }

  return { handle, view, refusal, access, engineView, gptPhoneName, saveKey, removeKey, blockedCountry, available: anyKey, complete, siteModels, seal, unseal };
}
