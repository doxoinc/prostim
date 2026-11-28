// The cloud mode of ИИ-мир: Claude Code on the user's computer talks to про.стим instead of Anthropic,
// and про.стим calls the Claude API with its own key. The user needs neither an Anthropic account nor a
// subscription; their computer still reads and edits the files, the model runs behind our key.
//
//   Claude Code ──(ANTHROPIC_BASE_URL = <site>/llm/anthropic, token of the computer)──► /llm/anthropic/v1/messages
//   про.стим: checks the token, the country of the address, the month's budget → Claude API → streams back
//
// The providers do not serve some countries, and serving people there through our key would get the key
// blocked for everyone: requests from those addresses are refused (CLOUD_BLOCKED, by IP, see geo.mjs).
// Spending is counted per account and month in dollars at list prices: a small free amount, more with Plus.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { countryOf } from './geo.mjs';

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

export function createCloud({ D, save, env, clientIp, hasPlus }) {
  D.secrets ||= {};
  D.cloudUsage ||= {};
  const key = () => env.CLOUD_ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY || '';
  const model = () => env.CLOUD_MODEL || 'claude-opus-5-5';
  const blockedList = () => String(env.CLOUD_BLOCKED ?? 'RU,BY,CN,KP,IR,SY,CU').split(',').map(code => code.trim().toUpperCase()).filter(Boolean);
  const limits = { free: () => Number(env.CLOUD_FREE_USD ?? 0.5), plus: () => Number(env.CLOUD_PLUS_USD ?? 5) };
  let clientPromise = null;

  function client() {
    clientPromise ||= import('@anthropic-ai/sdk').then(module => ({ Anthropic: module.default, client: new module.default({ apiKey: key(), ...(env.CLOUD_ANTHROPIC_BASE_URL ? { baseURL: env.CLOUD_ANTHROPIC_BASE_URL } : {}), maxRetries: 0 }) }));
    return clientPromise;
  }

  // The token of a computer for the cloud: derived from its id with a server secret, so nothing is stored
  // and revoking the computer revokes its cloud access too.
  function secret() {
    D.secrets.cloud ||= randomBytes(32).toString('hex');
    return D.secrets.cloud;
  }
  const sign = deviceId => createHmac('sha256', secret()).update(`cloud:${deviceId}`).digest('base64url');
  const tokenFor = device => `pc_${device.id}.${sign(device.id)}`;

  function deviceOf(token) {
    const match = /^pc_([\w-]+)\.([\w-]+)$/.exec(String(token || ''));
    if (!match) return null;
    const expected = Buffer.from(sign(match[1]));
    const given = Buffer.from(match[2]);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const device = D.devices?.[match[1]];
    return device && !device.revoked ? device : null;
  }

  const blockedCountry = address => {
    const country = countryOf(address);
    return country && blockedList().includes(country) ? country : '';
  };

  function usageOf(userId) {
    const entry = D.cloudUsage[userId];
    return entry?.month === month() ? entry : { month: month(), usd: 0, input: 0, output: 0, requests: 0 };
  }

  const limitFor = user => (hasPlus(user) ? limits.plus() : limits.free());

  function record(userId, modelId, usage) {
    if (!usage) return;
    const entry = usageOf(userId);
    entry.usd = Math.round((entry.usd + cloudCost(modelId, usage)) * 1e6) / 1e6;
    entry.input += (Number(usage.input_tokens) || 0) + (Number(usage.cache_creation_input_tokens) || 0) + (Number(usage.cache_read_input_tokens) || 0);
    entry.output += Number(usage.output_tokens) || 0;
    entry.requests += 1;
    D.cloudUsage[userId] = entry;
    save();
  }

  // What the site shows: whether the cloud works here and how much of the month is used.
  function view(user, address) {
    if (!user) return null;
    const entry = usageOf(user.id);
    return { available: Boolean(key()), region: blockedCountry(address) ? 'blocked' : 'ok', usedUsd: Math.round(entry.usd * 100) / 100, limitUsd: limitFor(user), requests: entry.requests, plus: hasPlus(user) };
  }

  // Why a cloud task cannot start for this person right now, or '' when it can.
  function refusal(user, address) {
    if (!key()) return 'Облачный режим пока не включён на сервере';
    if (blockedCountry(address)) return 'Облачный режим недоступен в твоём регионе — подключи свой Claude Code или Codex';
    if (user && usageOf(user.id).usd >= limitFor(user)) return hasPlus(user) ? 'Лимит облачного режима на этот месяц исчерпан' : 'Бесплатный лимит облачного режима на этот месяц исчерпан — с Плюсом его больше';
    return '';
  }

  const access = device => (key() ? { token: tokenFor(device), base: '/llm/anthropic', model: model() } : null);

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

  async function handle(request, response, pathname) {
    const route = pathname === '/llm/anthropic/v1/messages' ? 'messages' : pathname === '/llm/anthropic/v1/messages/count_tokens' ? 'count' : '';
    if (request.method !== 'POST' || !route) return anthropicError(response, 404, 'not_found_error', 'Не найдено');
    const bearer = /^Bearer\s+(.+)$/i.exec(request.headers.authorization || '')?.[1];
    const device = deviceOf(request.headers['x-api-key'] || bearer);
    if (!device) return anthropicError(response, 401, 'authentication_error', 'Компьютер не подключён к про.стим');
    const user = D.users[device.ownerId];
    const why = refusal(user, clientIp(request));
    if (why) return anthropicError(response, 403, 'permission_error', why);
    let body;
    try { body = JSON.parse(await readBody(request)); } catch (error) { return anthropicError(response, error.status || 400, 'invalid_request_error', error.status ? error.message : 'Нужен JSON'); }
    body.model = pickModel(body.model);
    const betas = String(request.headers['anthropic-beta'] || '').split(',').map(item => item.trim()).filter(Boolean);
    if (route === 'messages' && /opus-5-5|sonnet-5-5/.test(body.model) && body.fallbacks === undefined) {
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
      const { client: anthropic } = await client();
      upstream = await (route === 'count' ? anthropic.messages.countTokens(body, options) : anthropic.messages.create(body, options)).asResponse();
    } catch (error) {
      if (abort.signal.aborted) return response.end();
      if (error?.status) {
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
      record(user.id, modelId || body.model, usage);
    } else {
      try { const message = JSON.parse(Buffer.concat(chunks).toString('utf8')); record(user.id, message.model || body.model, message.usage); } catch {}
    }
  }

  return { handle, view, refusal, access, blockedCountry, available: () => Boolean(key()) };
}
