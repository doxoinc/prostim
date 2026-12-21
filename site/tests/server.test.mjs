import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
// Real little videos (tests/fixtures): the server reads every uploaded video's frame and codecs.
const fixture = name => readFileSync(path.join(root, 'tests', 'fixtures', name));
// An MP4 grown to a size with a «free» box at the end, which players skip.
const padVideo = (bytes, total) => { const box = Buffer.alloc(total - bytes.length); box.writeUInt32BE(box.length, 0); box.write('free', 4, 'latin1'); return Buffer.concat([bytes, box]); };
const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-hide_banner', '-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const port = 4600 + Math.floor(Math.random() * 300);
const base = `http://127.0.0.1:${port}`;
let server;
let dataDir;
let oauthMock;
let oauthMockUrl = '';
// What the stand-in for the Claude API received: headers and bodies of the cloud mode's calls.
const anthropicCalls = [];
// What a stand-in for another compatible service (AgentRouter and the like) received.
const relayCalls = [];

// A stand-in for Google: it hands out one code, checks the secret, and returns a fixed profile.
function startOauthMock() {
  oauthMock = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let body = '';
    for await (const chunk of request) body += chunk;
    const json = data => { response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(data)); };
    if (url.pathname === '/google/token') {
      const form = new URLSearchParams(body);
      if (form.get('code') !== 'good-code' || form.get('client_secret') !== 'gsecret') { response.writeHead(400); return response.end('{}'); }
      return json({ access_token: 'g-token' });
    }
    if (url.pathname === '/apple/token') {
      const form = new URLSearchParams(body);
      if (form.get('code') !== 'apple-code' || form.get('client_secret') !== 'asecret') { response.writeHead(400); return response.end('{}'); }
      const claims = Buffer.from(JSON.stringify({ iss: 'https://appleid.apple.com', aud: 'aid', sub: 'apple-001', email: 'x7f3q@privaterelay.appleid.com', email_verified: 'true', is_private_email: 'true' })).toString('base64url');
      return json({ access_token: 'a-token', id_token: `e30.${claims}.sig` });
    }
    // The key check of own API keys: a list of models, or 401 for a key the provider does not know.
    if (url.pathname === '/anthropic/v1/models' || url.pathname === '/openai/v1/models' || url.pathname === '/relay/v1/models') {
      const given = request.headers['x-api-key'] || String(request.headers.authorization || '').replace(/^Bearer /, '');
      if (/bad/.test(given)) { response.writeHead(401, { 'Content-Type': 'application/json' }); return response.end('{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}'); }
      return json({ data: [], has_more: false });
    }
    // Another service with both APIs at one address: plain answers with usage.
    if (url.pathname.startsWith('/relay/')) {
      const sent = JSON.parse(body || '{}');
      relayCalls.push({ path: url.pathname, key: request.headers['x-api-key'] || String(request.headers.authorization || '').replace(/^Bearer /, ''), beta: request.headers['anthropic-beta'] || '', body: sent });
      if (url.pathname === '/relay/v1/messages') return json({ id: 'msg_r', type: 'message', role: 'assistant', model: sent.model, content: [{ type: 'text', text: 'relay' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } });
      if (url.pathname === '/relay/v1/responses') return json({ id: 'resp_r', object: 'response', model: sent.model, output: [], usage: { input_tokens: 10, output_tokens: 5 } });
      response.writeHead(404);
      return response.end('{}');
    }
    // A stand-in for the Claude API behind the cloud mode: a streamed or a plain answer with usage.
    if (url.pathname.startsWith('/anthropic/')) {
      const sent = JSON.parse(body || '{}');
      anthropicCalls.push({ path: url.pathname, key: request.headers['x-api-key'] || String(request.headers.authorization || '').replace(/^Bearer /, ''), beta: request.headers['anthropic-beta'] || '', version: request.headers['anthropic-version'] || '', body: sent });
      if (url.pathname.endsWith('/count_tokens')) return json({ input_tokens: 42 });
      if (JSON.stringify(sent.messages || []).includes('NO_CREDIT')) { response.writeHead(400, { 'Content-Type': 'application/json' }); return response.end('{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}'); }
      const usage = { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1 };
      if (!sent.stream) return json({ id: 'msg_1', type: 'message', role: 'assistant', model: sent.model, content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', usage: { ...usage, output_tokens: 500 } });
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const event = (name, data) => response.write(`event: ${name}\ndata: ${JSON.stringify({ type: name, ...data })}\n\n`);
      event('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: sent.model, content: [], usage } });
      event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Готово' } });
      event('content_block_stop', { index: 0 });
      event('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 500 } });
      event('message_stop', {});
      return response.end();
    }
    // A stand-in for the OpenAI Responses API behind GPT in the cloud mode.
    if (url.pathname.startsWith('/openai/')) {
      const sent = JSON.parse(body || '{}');
      anthropicCalls.push({ path: url.pathname, key: String(request.headers.authorization || '').replace(/^Bearer /, ''), body: sent });
      const usage = { input_tokens: 1000, input_tokens_details: { cached_tokens: 400 }, output_tokens: 500 };
      const noQuota = JSON.stringify(sent.input || '').includes('NO_QUOTA');
      if (noQuota && !sent.stream) { response.writeHead(429, { 'Content-Type': 'application/json' }); return response.end('{"error":{"message":"You exceeded your current quota, please check your plan and billing details.","type":"insufficient_quota","code":"insufficient_quota"}}'); }
      if (!sent.stream) return json({ id: 'resp_1', object: 'response', model: sent.model, output: [], usage });
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      if (noQuota) {
        // The way the Responses API reports it on a stream: HTTP 200, then a failed response.
        response.write(`event: response.failed\ndata: ${JSON.stringify({ type: 'response.failed', response: { id: 'resp_q', status: 'failed', error: { code: 'insufficient_quota', message: 'You exceeded your current quota, please check your plan and billing details.' } } })}\n\n`);
        return response.end();
      }
      response.write(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: 'Сделано' })}\n\n`);
      response.write(`event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: { id: 'resp_1', model: sent.model, usage } })}\n\n`);
      return response.end();
    }
    if (url.pathname === '/google/userinfo') {
      if (request.headers.authorization !== 'Bearer g-token') { response.writeHead(401); return response.end('{}'); }
      return json({ sub: 'g-123', email: 'Ivan.Petrov@gmail.com', email_verified: true, name: 'Иван Петров' });
    }
    response.writeHead(404);
    response.end();
  });
  return new Promise(resolve => oauthMock.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${oauthMock.address().port}`)));
}

async function lastCode(email) {
  const lines = (await readFile(path.join(dataDir, 'outbox.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  const letter = lines.reverse().find(item => item.to === email);
  return /\b(\d{6})\b/.exec(letter?.text || '')?.[1];
}

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'prostim-test-'));
  const mockUrl = await startOauthMock();
  oauthMockUrl = mockUrl;
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsecret', APPLE_CLIENT_ID: 'aid', APPLE_CLIENT_SECRET: 'asecret', OAUTH_MOCK_URL: mockUrl, YOOKASSA_SHOP_ID: '', YOOKASSA_SECRET_KEY: '', PAYMENTS_TEST: '', ANTHROPIC_API_KEY: '', CLOUD_ANTHROPIC_API_KEY: 'sk-test-cloud', CLOUD_ANTHROPIC_BASE_URL: `${mockUrl}/anthropic`, CLOUD_FREE_USD: '0.02', OPENAI_API_KEY: '', CLOUD_OPENAI_API_KEY: 'sk-test-openai', CLOUD_OPENAI_BASE_URL: `${mockUrl}/openai/v1`, CLOUD_RATE: '30', CLOUD_CUSTOM_BASE_LOCAL: '1', CLOUD_TEST_TOPUP: '1', PLUS_REMIND_TEST: '1', ADMIN_HANDLES: 'sparkbank' }, stdio: 'pipe' });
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
  oauthMock?.close();
  await rm(dataDir, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  return async (method, url, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' || raw ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: method === 'GET' ? undefined : raw ? body : JSON.stringify(body ?? {}) });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
}

test('accounts, ratings and follows build a trust profile', async () => {
  const alice = client();
  const bob = client();
  assert.equal((await alice('POST', '/api/auth/register', { handle: 'alice', name: 'Алиса', password: 'secret12' })).status, 200);
  assert.equal((await bob('POST', '/api/auth/register', { handle: 'bob', name: 'Боб', password: 'secret12' })).status, 200);
  assert.equal((await bob('POST', '/api/auth/register', { handle: 'alice', name: 'X', password: 'secret12' })).status, 409);
  assert.equal((await client()('POST', '/api/auth/login', { handle: 'alice', password: 'wrong-pass' })).status, 401);
  assert.equal((await alice('POST', '/api/users/alice/rate', { score: 5 })).status, 400, 'self rating is refused');
  const rated = await bob('POST', '/api/users/alice/rate', { score: 4, text: 'помог' });
  assert.equal(rated.body.user.ratingCount, 1);
  assert.equal(rated.body.user.trust, 'member');
  await bob('POST', '/api/users/alice/rate', { score: 5 });
  const followed = await bob('POST', '/api/users/alice/follow');
  assert.equal(followed.body.following, true);
  assert.equal(followed.body.user.followers, 1);
  assert.equal(followed.body.user.ratingAverage, 5, 'a second rating replaces the first');
  const reviews = await client()('GET', '/api/users/alice/reviews');
  assert.equal(reviews.body.reviews[0].handle, 'bob');
  const boot = await alice('GET', '/api/bootstrap');
  assert.equal(boot.body.me.handle, 'alice');
  assert.equal(boot.body.threads[0].handle, 'dotop', 'a welcome message is waiting from the official account');
});

test('several accounts on one device: signing in keeps the other one, a tap switches, signing out moves to the next', async () => {
  // A browser's cookie jar: every cookie the server sets, by name, sent back on each request.
  const jar = new Map();
  const device = async (method, url, body) => {
    const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const response = await fetch(`${base}${url}`, { method, headers: { 'X-Forwarded-For': '10.42.0.7', ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(';');
      const [name, value] = pair.split('=');
      if (attributes.some(item => /max-age=0/i.test(item.trim())) || !value) jar.delete(name); else jar.set(name, value);
      if (name === 'ps_saved') assert.match(line, /HttpOnly/, 'the saved sign-ins are out of the page\'s reach');
      if (name === 'ps_saved') assert.match(line, /Path=\/api\/auth/, 'and go only to the sign-in addresses');
    }
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  const who = async () => (await device('GET', '/api/bootstrap')).body.me?.handle || null;
  const accounts = async () => (await device('GET', '/api/auth/accounts')).body.accounts.map(item => `${item.handle}${item.current ? '*' : ''}`);
  await device('POST', '/api/auth/register', { handle: 'multi_a', name: 'Аня', password: 'secret12' });
  await device('POST', '/api/auth/register', { handle: 'multi_b', name: 'Боря', password: 'secret12' });
  assert.equal(await who(), 'multi_b');
  assert.deepEqual(await accounts(), ['multi_b*', 'multi_a'], 'the account signed in before stays on the device');
  assert.equal((await device('POST', '/api/auth/switch', { handle: 'multi_a' })).status, 200);
  assert.equal(await who(), 'multi_a', 'one tap, no password');
  assert.deepEqual(await accounts(), ['multi_a*', 'multi_b']);
  assert.equal((await device('POST', '/api/auth/switch', { handle: 'nobody' })).status, 401, 'only accounts signed in here');
  // Signing in again to an account already here keeps one sign-in of it.
  await device('POST', '/api/auth/login', { handle: 'multi_b', password: 'secret12' });
  assert.deepEqual(await accounts(), ['multi_b*', 'multi_a']);
  const out = await device('POST', '/api/auth/logout');
  assert.equal(out.body.switched, 'multi_a', 'signing out of one moves to the next one still signed in');
  assert.equal(await who(), 'multi_a');
  assert.deepEqual(await accounts(), ['multi_a*']);
  await device('POST', '/api/auth/login', { handle: 'multi_b', password: 'secret12' });
  await device('POST', '/api/auth/forget', { handle: 'multi_a' });
  assert.deepEqual(await accounts(), ['multi_b*'], '«Убрать с устройства» ends that sign-in here');
  assert.equal((await device('POST', '/api/auth/switch', { handle: 'multi_a' })).status, 401);
  await device('POST', '/api/auth/register', { handle: 'multi_c', name: 'Вера', password: 'secret12' });
  await device('POST', '/api/auth/logout', { all: true });
  assert.equal(await who(), null, '«all» signs out of every account here');
  assert.deepEqual(await accounts(), []);
});

test('writes need a session and JSON, and user text is stored as plain text', async () => {
  assert.equal((await client()('POST', '/api/projects', { title: 'x', summary: 'y' })).status, 401);
  const carol = client();
  await carol('POST', '/api/auth/register', { handle: 'carol', name: 'Кэрол', password: 'secret12' });
  const form = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'a=1' });
  assert.equal(form.status, 415);
  const created = await carol('POST', '/api/projects', { title: '<b>Игра</b>', summary: 'Тест', category: 'games', url: 'javascript:alert(1)', images: [] });
  assert.equal(created.status, 200);
  assert.equal(created.body.project.url, '');
  assert.equal(created.body.project.title, '<b>Игра</b>');
  const bad = await carol('POST', '/api/projects', { title: 'x', summary: 'y', images: ['data:image/png;base64,AAAA'] });
  assert.equal(bad.status, 400, 'non-image bytes are rejected');
});

test('a paired device receives tasks and streams events back to the owner', async () => {
  const owner = client();
  const guest = client();
  await owner('POST', '/api/auth/register', { handle: 'owner1', name: 'Владелец', password: 'secret12' });
  await guest('POST', '/api/auth/register', { handle: 'guest1', name: 'Гость', password: 'secret12' });
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Test Mac', allow: 'edit' }) }).then(response => response.json());
  assert.ok(claim.token);
  const reuse = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  assert.equal(reuse.status, 401, 'a pairing code works once');
  const agent = (url, body) => fetch(`${base}${url}`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(response => response.json());
  const hello = await agent('/api/agent/hello', { engines: [{ id: 'demo', label: 'Демо', ok: true }], workspaces: [{ key: 'k1', name: 'game' }], allow: 'edit' });
  const workspaceId = hello.workspaces.k1;
  assert.ok(workspaceId);
  assert.equal((await guest('GET', `/api/workspaces/${workspaceId}`)).status, 404, 'strangers cannot see the project');
  assert.equal((await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Привет', mode: 'full' })).status, 403, 'mode above the device limit is refused');
  const created = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Привет', mode: 'edit' });
  assert.equal(created.body.task.status, 'waiting', 'offline device: task waits');
  await agent('/api/agent/events', { taskId: created.body.task.id, status: 'running', events: [{ kind: 'start', engine: 'demo' }, { kind: 'tool', id: 't1', tool: 'read', path: 'README.md' }] });
  // A draft is shown while the model writes, never kept as a step; a batch sent again is skipped.
  await agent('/api/agent/events', { taskId: created.body.task.id, batch: 1, events: [{ kind: 'draft', text: 'Пишу ответ' }] });
  const writing = (await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace.tasks[0];
  assert.deepEqual(writing.draft, { text: 'Пишу ответ', of: 'text' });
  assert.equal(writing.events.length, 2);
  await agent('/api/agent/events', { taskId: created.body.task.id, batch: 2, events: [{ kind: 'text', text: 'Пишу ответ целиком' }] });
  const again = await agent('/api/agent/events', { taskId: created.body.task.id, batch: 2, events: [{ kind: 'text', text: 'Пишу ответ целиком' }] });
  assert.equal(again.repeated, true);
  await agent('/api/agent/events', { taskId: created.body.task.id, status: 'done', batch: 3, events: [{ kind: 'done', ok: true, text: 'Готово', sessionId: 's-1' }] });
  const detail = await owner('GET', `/api/workspaces/${workspaceId}`);
  const task = detail.body.workspace.tasks[0];
  assert.equal(task.status, 'done');
  assert.equal(task.draft, null);
  assert.deepEqual(task.events.map(event => event.seq), [1, 2, 3, 4]);
  assert.equal(task.events.filter(event => event.kind === 'text').length, 1, 'the repeated batch is not added twice');
  await owner('POST', `/api/workspaces/${workspaceId}/shares`, { handle: 'guest1', role: 'view' });
  assert.equal((await guest('GET', `/api/workspaces/${workspaceId}`)).status, 200);
  assert.equal((await guest('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'x', mode: 'read' })).status, 403, 'viewers cannot run tasks');
  await owner('POST', `/api/workspaces/${workspaceId}/shares`, { handle: 'guest1', role: 'run' });
  const guestTask = await guest('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'x', mode: 'read' });
  assert.equal(guestTask.status, 200);
  // The AI asks: a command only the owner allows, a question the task's author answers too; the agent waiting for
  // the answer gets it at once.
  const taskId = guestTask.body.task.id;
  await agent('/api/agent/events', { taskId, status: 'running', events: [{ kind: 'start', engine: 'demo' }] });
  const asked = await agent(`/api/agent/tasks/${taskId}/asks`, { kind: 'tool', tool: 'Bash', command: 'npm test' });
  assert.match(asked.id, /^q-/);
  const waiting = fetch(`${base}/api/agent/tasks/${taskId}/asks/${asked.id}`, { headers: { Authorization: `Bearer ${claim.token}` } }).then(response => response.json());
  assert.equal((await guest('POST', `/api/tasks/${taskId}/asks/${asked.id}`, { allow: true })).status, 403, 'a guest cannot allow a command');
  assert.equal((await owner('POST', `/api/tasks/${taskId}/asks/${asked.id}`, { allow: true, always: true })).status, 200);
  assert.deepEqual((await waiting).answer, { allow: true, always: true, text: '' });
  const question = await agent(`/api/agent/tasks/${taskId}/asks`, { kind: 'question', questions: [{ question: 'Какой цвет?', options: [{ label: 'Синий' }, { label: 'Красный' }] }] });
  assert.equal((await guest('POST', `/api/tasks/${taskId}/asks/${question.id}`, { answers: {} })).status, 400);
  assert.equal((await guest('POST', `/api/tasks/${taskId}/asks/${question.id}`, { answers: { 'Какой цвет?': 'Синий' } })).status, 200, 'the author answers a question');
  const heard = await fetch(`${base}/api/agent/tasks/${taskId}/asks/${question.id}`, { headers: { Authorization: `Bearer ${claim.token}` } }).then(response => response.json());
  assert.deepEqual(heard.answer, { answers: { 'Какой цвет?': 'Синий' } });
  const events = (await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace.tasks.find(item => item.id === taskId).events;
  assert.deepEqual(events.filter(event => ['ask', 'answer'].includes(event.kind)).map(event => event.kind), ['ask', 'answer', 'ask', 'answer']);
  await agent('/api/agent/events', { taskId, status: 'done', events: [{ kind: 'done', ok: true, text: '' }] });
  const late = await fetch(`${base}/api/agent/tasks/${taskId}/asks`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'tool', tool: 'Bash' }) });
  assert.equal(late.status, 409, 'a finished task asks nothing');
  assert.equal((await owner('POST', `/api/tasks/${taskId}/say`, { text: 'ещё' })).body.accepted, false, 'a finished task hears nothing');
});

test('chats of a folder: a task goes on in its chat, resumes that chat\'s session of the same program, a new chat starts afresh', async () => {
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'chatowner', name: 'Чаты', password: 'secret12' }, { 'X-Forwarded-For': '10.6.7.1' });
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.8.201.9' }, body: JSON.stringify({ code, name: 'Чат-Мак', allow: 'edit' }) }).then(response => response.json());
  const agent = (url, body) => fetch(`${base}${url}`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(response => response.json());
  const hello = await agent('/api/agent/hello', { engines: [{ id: 'claude', label: 'Claude Code', ok: true }, { id: 'codex', label: 'Codex', ok: true }], workspaces: [{ key: 'c1', name: 'chats' }], allow: 'edit' });
  const workspaceId = hello.workspaces.c1;
  const stream = await fetch(`${base}/api/agent/stream`, { headers: { Authorization: `Bearer ${claim.token}` } });
  const reader = stream.body.getReader();
  const commands = new Map();
  const reading = (async () => {
    let text = '';
    for (;;) {
      const { value, done } = await reader.read().catch(() => ({ done: true }));
      if (done) return;
      text += new TextDecoder().decode(value);
      for (const match of text.matchAll(/event: cmd\ndata: (.+)\n/g)) { const command = JSON.parse(match[1]); if (command.type === 'task') commands.set(command.taskId, command); }
    }
  })();
  const sent = async taskId => { for (let attempt = 0; attempt < 80 && !commands.has(taskId); attempt += 1) await new Promise(resolve => setTimeout(resolve, 25)); return commands.get(taskId); };
  const send = async body => (await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { mode: 'edit', ...body })).body.task;
  const finish = (taskId, sessionId) => agent('/api/agent/events', { taskId, status: 'done', events: [{ kind: 'done', ok: true, text: 'Готово', sessionId }] });
  try {
    const first = await send({ prompt: 'Сделай меню', engine: 'claude', newChat: true });
    assert.equal(first.chatId, first.id, 'a new chat is named after its first task');
    assert.equal((await sent(first.id)).sessionId, null);
    await finish(first.id, 's-a');
    const second = await send({ prompt: 'Добавь звук', engine: 'claude', chatId: first.chatId });
    assert.equal(second.chatId, first.chatId);
    assert.equal((await sent(second.id)).sessionId, 's-a', 'the chat goes on in its session');
    await finish(second.id, 's-a2');
    const switched = await send({ prompt: 'Проверь код', engine: 'codex', chatId: first.chatId });
    assert.equal(switched.chatId, first.chatId, 'another program goes on in the same chat');
    assert.equal((await sent(switched.id)).sessionId, null, 'it starts its own session');
    await finish(switched.id, 'c-1');
    const other = await send({ prompt: 'Другая игра', engine: 'claude', newChat: true });
    assert.equal(other.chatId, other.id);
    assert.equal((await sent(other.id)).sessionId, null, 'a new chat starts afresh');
    await finish(other.id, 's-b');
    const older = await send({ prompt: 'Ещё (старая страница)', engine: 'claude', continue: true });
    assert.equal(older.chatId, other.chatId, 'an older page with «продолжить диалог» goes on in the last chat of that program');
    assert.equal((await sent(older.id)).sessionId, 's-b');
    const back = await send({ prompt: 'Вернёмся к меню', engine: 'claude', chatId: first.chatId });
    assert.equal((await sent(back.id)).sessionId, 's-a2', 'back in the first chat, its newest session of that program goes on');
    const stranger = await send({ prompt: 'Чужой чат', engine: 'claude', chatId: 'k-nope' });
    assert.equal(stranger.chatId, stranger.id, 'an unknown chat becomes a new one');

    const view = (await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace;
    assert.equal(view.chats.length, 3);
    assert.equal(view.chat, stranger.chatId, 'the newest chat opens first');
    const firstChat = view.chats.find(chat => chat.id === first.chatId);
    assert.equal(firstChat.count, 4);
    assert.deepEqual(firstChat.engines, ['claude', 'codex']);
    assert.equal(firstChat.title, 'Сделай меню');
    const opened = (await owner('GET', `/api/workspaces/${workspaceId}?chat=${first.chatId}`)).body.workspace;
    assert.equal(opened.chat, first.chatId);
    assert.deepEqual(opened.tasks.map(task => task.id), [first.id, second.id, switched.id, back.id]);
    assert.ok(opened.tasks.every(task => task.chatId === first.chatId));

    // A chat renamed keeps its tasks; a chat deleted takes its tasks with it; a running one waits.
    const renamed = await owner('POST', `/api/workspaces/${workspaceId}/chats/${first.chatId}`, { title: 'Меню паузы' });
    assert.equal(renamed.body.workspace.chats.find(chat => chat.id === first.chatId).title, 'Меню паузы');
    assert.equal((await owner('POST', `/api/workspaces/${workspaceId}/chats/k-nothing`, { title: 'x' })).status, 404);
    assert.equal((await owner('DELETE', `/api/workspaces/${workspaceId}/chats/${stranger.chatId}`)).status, 409, 'its task is still running');
    await finish(stranger.id, 's-x');
    const dropped = await owner('DELETE', `/api/workspaces/${workspaceId}/chats/${stranger.chatId}`);
    assert.equal(dropped.status, 200, JSON.stringify(dropped.body));
    assert.equal(dropped.body.deleted, 1);
    assert.deepEqual(dropped.body.workspace.chats.map(chat => chat.id).sort(), [first.chatId, other.chatId].sort());
    assert.equal(dropped.body.workspace.chat, dropped.body.workspace.chats[0].id, 'the newest chat that is left opens');

    // «Новый чат отсюда»: a chat of its own from a turn of another; its AI gets that conversation up to the turn.
    const forked = await send({ prompt: 'А теперь меню паузы', engine: 'claude', newChat: true, forkOf: second.id });
    assert.equal(forked.chatId, forked.id, 'a chat of its own');
    assert.deepEqual(forked.forkOf, { taskId: second.id, chatId: first.chatId }, 'it says where it comes from');
    const told = await sent(forked.id);
    assert.equal(told.sessionId, null, 'no session is taken back to the middle');
    assert.match(told.prompt, /^А теперь меню паузы\n\n— Заметка dotop: Это первое сообщение нового чата/, 'the person\'s words come first');
    assert.match(told.prompt, /\n\nЧеловек: Сделай меню\nИИ: Готово\n\nЧеловек: Добавь звук\nИИ: Готово$/, 'the conversation up to that turn');
    assert.doesNotMatch(told.prompt, /Проверь код|Вернёмся к меню/, 'nothing after it');
    await finish(forked.id, 's-f');
    const goesOn = await send({ prompt: 'Ещё кнопку', engine: 'claude', chatId: forked.chatId });
    assert.deepEqual([(await sent(goesOn.id)).prompt, (await sent(goesOn.id)).sessionId], ['Ещё кнопку', 's-f'], 'its session has the conversation now');
    const codex = await send({ prompt: 'Проверь', engine: 'codex', chatId: forked.chatId });
    assert.match((await sent(codex.id)).prompt, /^Проверь\n\n— Заметка dotop: [\s\S]*Человек: Добавь звук/, 'another program starting in that chat gets it too');
    assert.equal((await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'x', mode: 'edit', engine: 'claude', newChat: true, forkOf: 'k-nope' })).status, 404);
    const shown = (await owner('GET', `/api/workspaces/${workspaceId}?chat=${forked.chatId}`)).body.workspace;
    assert.deepEqual(shown.tasks[0].forkOf, { taskId: second.id, chatId: first.chatId });
    assert.equal(shown.tasks[0].forkContext, undefined, 'the text for the AI stays on the server');
  } finally {
    await reader.cancel().catch(() => {});
    await reading;
  }
});

test('media uploads: owner-only reuse, type sniffing and byte ranges for video', async () => {
  const dave = client();
  const eve = client();
  await dave('POST', '/api/auth/register', { handle: 'dave', name: 'Дэйв', password: 'secret12' });
  await eve('POST', '/api/auth/register', { handle: 'eve', name: 'Ева', password: 'secret12' });
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle: 'dave', password: 'secret12' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const mp4 = fixture('clip-360p.mp4');
  const upload = await fetch(`${base}/api/uploads`, { method: 'POST', headers: { 'Content-Type': 'video/mp4', Cookie: cookie }, body: mp4 }).then(response => response.json());
  assert.match(upload.url, /^\/uploads\/v-[\w-]+\.mp4$/);
  const fake = await fetch(`${base}/api/uploads`, { method: 'POST', headers: { 'Content-Type': 'video/mp4', Cookie: cookie }, body: Buffer.from('not a video at all') });
  assert.equal(fake.status, 400);
  const form = await fetch(`${base}/api/uploads`, { method: 'POST', headers: { 'Content-Type': 'text/plain', Cookie: cookie }, body: 'x' });
  assert.equal(form.status, 415);
  const partial = await fetch(`${base}${upload.url}`, { headers: { Range: 'bytes=0-9' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), `bytes 0-9/${mp4.length}`);
  assert.equal((await partial.arrayBuffer()).byteLength, 10);
  // A big video goes out in slices of up to 4 MB, so the server never reads it whole for one request.
  const SLICE = 4 * 1024 * 1024;
  const big = padVideo(mp4, 5 * 1024 * 1024 + 300);
  const bigUpload = await fetch(`${base}/api/uploads`, { method: 'POST', headers: { 'Content-Type': 'video/mp4', Cookie: cookie }, body: big }).then(response => response.json());
  const first = await fetch(`${base}${bigUpload.url}`, { headers: { Range: 'bytes=0-' } });
  assert.equal(first.status, 206);
  assert.equal(first.headers.get('content-range'), `bytes 0-${SLICE - 1}/${big.length}`);
  assert.equal((await first.arrayBuffer()).byteLength, SLICE);
  const rest = await fetch(`${base}${bigUpload.url}`, { headers: { Range: `bytes=${SLICE}-` } });
  assert.equal(rest.headers.get('content-range'), `bytes ${SLICE}-${big.length - 1}/${big.length}`);
  assert.deepEqual(Buffer.from(await rest.arrayBuffer()), big.subarray(SLICE));
  assert.equal((await fetch(`${base}${bigUpload.url}`, { headers: { Range: `bytes=${big.length}-` } })).status, 416);
  const whole = await fetch(`${base}${bigUpload.url}`);
  assert.equal(whole.headers.get('content-length'), String(big.length));
  assert.deepEqual(Buffer.from(await whole.arrayBuffer()), big, 'the whole file goes out slice by slice');

  // A bigger video goes up in parts of up to 8 MB: a part after a gap is refused, the same part twice changes
  // nothing, the server says where it stopped, and the finished file joins the uploads.
  const PART = 8 * 1024 * 1024;
  const video = padVideo(mp4, 9 * 1024 * 1024 + 500);
  const call = (method, url, body) => fetch(`${base}${url}`, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body && JSON.stringify(body) });
  const started = await call('POST', '/api/uploads/parts', { type: 'video/mp4', size: video.length }).then(response => response.json());
  assert.ok(started.id);
  assert.equal(started.part, PART);
  const put = (id, offset, bytes) => fetch(`${base}/api/uploads/parts/${id}?offset=${offset}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', Cookie: cookie }, body: bytes });
  assert.equal((await put(started.id, PART, video.subarray(PART))).status, 409, 'a part after a gap is refused');
  assert.deepEqual(await put(started.id, 0, video.subarray(0, PART)).then(response => response.json()), { received: PART });
  assert.deepEqual(await put(started.id, 0, video.subarray(0, PART)).then(response => response.json()), { received: PART }, 'the same part again');
  assert.equal((await call('POST', `/api/uploads/parts/${started.id}/finish`, {})).status, 409, 'an unfinished video is not taken');
  assert.deepEqual(await call('GET', `/api/uploads/parts/${started.id}`).then(response => response.json()), { id: started.id, received: PART, size: video.length });
  assert.equal((await put(started.id, PART, Buffer.alloc(2 * 1024 * 1024))).status, 400, 'more than was declared');
  assert.equal((await put(started.id, PART, Buffer.alloc(PART + 1))).status, 413, 'a part over 8 MB');
  assert.deepEqual(await put(started.id, PART, video.subarray(PART)).then(response => response.json()), { received: video.length });
  const finished = await call('POST', `/api/uploads/parts/${started.id}/finish`, {}).then(response => response.json());
  assert.match(finished.url, /^\/uploads\/v-[\w-]+\.mp4$/);
  assert.deepEqual(Buffer.from(await fetch(`${base}${finished.url}`).then(response => response.arrayBuffer())), video);
  assert.equal((await call('GET', `/api/uploads/parts/${started.id}`)).status, 404, 'a finished upload is gone');
  const second = await call('POST', '/api/uploads/parts', { type: 'video/mp4', size: 100 }).then(response => response.json());
  assert.equal((await eve('GET', `/api/uploads/parts/${second.id}`)).status, 404, 'someone else does not see it');
  assert.deepEqual(await put(second.id, 0, Buffer.alloc(100, 1)).then(response => response.json()), { received: 100 });
  assert.equal((await call('POST', `/api/uploads/parts/${second.id}/finish`, {})).status, 400, 'not a video');
  assert.equal((await call('POST', '/api/uploads/parts', { type: 'image/png', size: 100 })).status, 415);
  assert.equal((await call('POST', '/api/uploads/parts', { type: 'video/mp4', size: 301 * 1024 * 1024 })).status, 413);
  assert.equal((await fetch(`${base}/api/uploads/parts/${second.id}?offset=0`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: 'x' })).status, 401);

  // The server checks every video against the quality its author picked, like TikTok: 2K is Plus, so without Plus a
  // 1440p video is compressed to Full HD on the server, and the page waits for it; a MOV is repacked into MP4.
  const sendVideo = async (bytes, quality, as = call) => {
    const begun = await as('POST', '/api/uploads/parts', { type: 'video/mp4', size: bytes.length, quality }).then(response => response.json ? response.json() : response.body);
    for (let offset = 0; offset < bytes.length; offset += PART) await fetch(`${base}/api/uploads/parts/${begun.id}?offset=${offset}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', Cookie: as === call ? cookie : eveCookie }, body: bytes.subarray(offset, offset + PART) });
    const finish = await as('POST', `/api/uploads/parts/${begun.id}/finish`, {});
    return { id: begun.id, status: finish.status, body: finish.json ? await finish.json() : finish.body };
  };
  const waitVideo = async id => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const state = await call('GET', `/api/uploads/parts/${id}`).then(response => response.json());
      if (state.state !== 'processing') return state;
      assert.ok(state.progress >= 0 && state.progress <= 1);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('the server did not finish the video');
  };
  const { probeVideoFile } = await import('../server/video.mjs');
  const probeUrl = async url => {
    const file = path.join(dataDir, `probe-${Date.now()}.mp4`);
    await writeFile(file, Buffer.from(await fetch(`${base}${url}`).then(response => response.arrayBuffer())));
    try { return await probeVideoFile(file); } finally { await rm(file, { force: true }); }
  };
  const wide = fixture('clip-1440p.mp4');
  const squeezed = await sendVideo(wide, '2k');
  if (hasFfmpeg) {
    assert.equal(squeezed.status, 200);
    assert.equal(squeezed.body.state, 'processing', 'above the quality: the server compresses it');
    assert.deepEqual(await call('POST', `/api/uploads/parts/${squeezed.id}/finish`, {}).then(response => response.json()).then(body => body.state === 'processing' || body.state === 'done'), true, 'finish asked again gives the same answer');
    const done = await waitVideo(squeezed.id);
    assert.equal(done.state, 'done');
    assert.match(done.url, /^\/uploads\/v-[\w-]+\.mp4$/);
    const result = await probeUrl(done.url);
    assert.deepEqual([result.width, result.height, result.codec, result.audioCodec, result.container, result.moovFirst], [1920, 1080, 'avc', 'aac', 'mp4', true], '2K without Plus becomes Full HD');
    const repacked = await sendVideo(fixture('clip-360p.mov'), 'fhd');
    assert.equal(repacked.body.state, 'processing');
    const mov = await waitVideo(repacked.id);
    assert.match(mov.url, /\.mp4$/);
    assert.deepEqual(await probeUrl(mov.url).then(info => [info.width, info.height, info.container, info.moovFirst]), [640, 360, 'mp4', true], 'a MOV is repacked into MP4');
  } else {
    assert.equal(squeezed.status, 422, 'without ffmpeg a frame above the quality is refused');
  }
  // With Plus the same 1440p video is within 2K and goes in as it is.
  const eveLogin = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle: 'eve', password: 'secret12' }) });
  const eveCookie = eveLogin.headers.get('set-cookie').split(';')[0];
  await fetch(`${base}/api/plus/trial`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: eveCookie }, body: '{}' });
  const eveCall = (method, url, body) => fetch(`${base}${url}`, { method, headers: { 'Content-Type': 'application/json', Cookie: eveCookie }, body: body && JSON.stringify(body) });
  const kept = await sendVideo(wide, '2k', eveCall);
  assert.equal(kept.status, 200);
  assert.match(kept.body.url, /^\/uploads\/v-[\w-]+\.mp4$/, 'within the quality: kept as it is');
  assert.deepEqual(Buffer.from(await fetch(`${base}${kept.body.url}`).then(response => response.arrayBuffer())), wide);
  // A video sent whole by an old page is kept only within Full HD.
  assert.equal((await fetch(`${base}/api/uploads`, { method: 'POST', headers: { 'Content-Type': 'video/mp4', Cookie: cookie }, body: wide })).status, 409);
  const stolen = await eve('POST', '/api/projects', { title: 'x', summary: 'y', media: [{ url: upload.url }] });
  assert.equal(stolen.status, 400, 'another user cannot attach someone else’s upload');
  const created = await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ title: 'Видео', summary: 'Трейлер', media: [{ url: upload.url }], video: 'https://www.youtube.com/watch?v=abc' }) }).then(response => response.json());
  assert.deepEqual(created.project.media, [{ type: 'video', url: upload.url }]);
  assert.equal(created.project.video, 'https://www.youtube.com/watch?v=abc');
  // The small copy of the cover for the feed's grid goes with the cover; someone else's is dropped, the post saves.
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const small = await fetch(`${base}/api/uploads`, { method: 'POST', headers: { 'Content-Type': 'image/png', Cookie: cookie }, body: png }).then(response => response.json());
  const withThumb = await fetch(`${base}/api/projects`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ title: 'С обложкой', summary: 'Сетка', media: [{ url: bigUpload.url, thumb: small.url }] }) }).then(response => response.json());
  assert.deepEqual(withThumb.project.media, [{ type: 'video', url: bigUpload.url, thumb: small.url }]);
  const unknownThumb = await fetch(`${base}/api/projects/${withThumb.project.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ title: 'С обложкой', summary: 'Сетка', media: [{ url: bigUpload.url, thumb: '/uploads/i-nobody.png' }] }) }).then(response => response.json());
  assert.deepEqual(unknownThumb.project.media, [{ type: 'video', url: bigUpload.url, thumb: small.url }], 'an unknown copy is ignored and the old one stays');
});

test('feed events build post stats for everyone and a taste for the signed-in viewer', async () => {
  const viewer = client();
  await viewer('POST', '/api/auth/register', { handle: 'viewer1', name: 'Зритель', password: 'secret12' });
  const events = [
    { id: 'pulse', type: 'view', dwell: 9000, expected: 4000 },
    { id: 'pulse', type: 'save' },
    { id: 'forest-light', type: 'view', dwell: 300, expected: 4000 },
    { id: 'missing', type: 'view', dwell: 5000 },
    { id: 'pulse', type: 'teleport' }
  ];
  const sent = await viewer('POST', '/api/feed/events', { events });
  assert.equal(sent.body.accepted, 3, 'unknown posts and event types are ignored');
  await client()('POST', '/api/feed/events', { events: [{ id: 'pulse', type: 'view', dwell: 2000, expected: 4000 }] });
  const boot = await viewer('GET', '/api/bootstrap');
  const pulse = boot.body.projects.find(project => project.id === 'pulse');
  assert.equal(pulse.stats.impressions, 2, 'guests count towards post stats');
  assert.equal(pulse.stats.completes, 1);
  assert.equal(boot.body.projects.find(project => project.id === 'forest-light').stats.skips, 1);
  assert.ok(boot.body.taste.weights['cat:tools'] > 0);
  assert.ok(boot.body.taste.weights['cat:games'] < 0);
  const reset = await viewer('DELETE', '/api/me/taste');
  assert.deepEqual(reset.body.taste.weights, {});
});

test('the author sees the statistics of a post and of the account; 100 views bring a note that opens them', async () => {
  const author = client();
  const fan = client();
  const stranger = client();
  await author('POST', '/api/auth/register', { handle: 'statauthor', name: 'Автор', password: 'secret12' }, { 'X-Forwarded-For': '10.9.0.1' });
  await fan('POST', '/api/auth/register', { handle: 'statfan', name: 'Фанат', password: 'secret12' }, { 'X-Forwarded-For': '10.9.0.2' });
  await stranger('POST', '/api/auth/register', { handle: 'statother', name: 'Чужой', password: 'secret12' }, { 'X-Forwarded-For': '10.9.0.3' });
  const created = await author('POST', '/api/projects', { title: 'Счётчик', summary: 'Пост для статистики', category: 'games' });
  const id = created.body.project.id;
  const browser = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', 'CloudFront-Viewer-Country': 'DE', 'CloudFront-Is-Mobile-Viewer': 'true' };
  const views = count => Array.from({ length: count }, () => ({ id, type: 'view', dwell: 5000, expected: 4000, source: 'following' }));
  await fan('POST', '/api/feed/events', { events: [...views(39), { id, type: 'open', source: 'search' }], visitor: 'visitor-fan-000000001' }, browser);
  await fan('POST', '/api/feed/events', { events: [...views(40)], visitor: 'visitor-fan-000000001' }, browser);
  await author('POST', '/api/feed/events', { events: views(40) }, browser);
  await client()('POST', '/api/feed/events', { events: views(40) }, { 'User-Agent': 'curl/8.4.0' });
  await fan('POST', `/api/projects/${id}/vote`);
  await fan('POST', '/api/users/statauthor/follow', { from: id });
  await stranger('POST', '/api/feed/events', { events: [{ type: 'profile', handle: 'statauthor' }] }, browser);
  const own = await author('GET', `/api/projects/${id}/stats?days=7`);
  assert.equal(own.status, 200);
  const stats = own.body.stats;
  assert.equal(stats.days, 7);
  assert.deepEqual([stats.total.views, stats.total.viewers, stats.total.opens, stats.total.likes, stats.total.follows], [79, 1, 1, 1, 1], 'the author and bots are not counted');
  assert.deepEqual(stats.regions, [{ key: 'DE', count: 1 }]);
  assert.deepEqual(stats.devices, [{ key: 'phone', count: 1 }]);
  assert.deepEqual(stats.sources, [{ key: 'following', count: 1 }]);
  assert.equal(stats.retention[0], 100);
  assert.equal(stats.counts.likes, 1);
  assert.equal(stats.lifetime.views, 119, 'feed stats count guests, bots by name are left to the visitors page');
  assert.equal((await stranger('GET', `/api/projects/${id}/stats`)).status, 403);
  assert.equal((await client()('GET', '/api/me/stats')).status, 401);
  const account = (await author('GET', '/api/me/stats?days=28')).body.stats;
  assert.deepEqual([account.total.views, account.total.followers, account.total.followersGained, account.total.profileViews], [79, 1, 1, 1]);
  assert.equal(account.posts.find(item => item.id === id).title, 'Счётчик');
  assert.equal(account.series.length, 28);
  const notes = (await author('GET', '/api/notifications')).body;
  const note = (notes.items || notes.notifications || []).find(item => item.type === 'views');
  assert.ok(note, 'a note when the post passes 100 views');
  assert.equal(note.url, `/#/project/${id}/stats`);
  assert.match(note.text, /^«Счётчик» набрал 100 просмотров/);
});

test('a post page keeps facts, links, theme and blocks; only the author edits it', async () => {
  const author = client();
  const other = client();
  await author('POST', '/api/auth/register', { handle: 'pageauthor', name: 'Автор', password: 'secret12' });
  await other('POST', '/api/auth/register', { handle: 'pageother', name: 'Другой', password: 'secret12' });
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle: 'pageauthor', password: 'secret12' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(40, 1)]);
  const upload = await fetch(`${base}/api/uploads`, { method: 'POST', headers: { 'Content-Type': 'image/gif', Cookie: cookie }, body: gif }).then(response => response.json());
  assert.match(upload.url, /\.gif$/, 'GIFs are stored as GIFs, so they keep moving');
  const served = await fetch(`${base}${upload.url}`);
  assert.equal(served.headers.get('content-type'), 'image/gif');
  const body = {
    title: 'Ритм', summary: 'Раннер', category: 'games', stage: 'demo', platforms: ['web', 'ps9'], pricing: 'free', seeking: ['testers'], ai: true, madeWith: 'Godot, Claude Code',
    links: ['https://store.steampowered.com/app/1', 'javascript:alert(1)'], theme: { bg: '#241631', accent: 'red', font: 'display' },
    page: [{ type: 'heading', text: 'Привет', size: 'xl', color: '#ffd84d' }, { type: 'image', url: upload.url, caption: 'Геймплей' }, { type: 'script', text: 'x' }]
  };
  const created = await author('POST', '/api/projects', body);
  assert.equal(created.status, 200);
  const post = created.body.project;
  assert.deepEqual([post.stage, post.platforms, post.pricing, post.ai, post.madeWith], ['demo', ['web'], 'free', true, ['Godot', 'Claude Code']]);
  assert.deepEqual(post.links, ['https://store.steampowered.com/app/1']);
  assert.deepEqual(post.theme, { bg: '#241631', accent: '', font: 'display' });
  assert.deepEqual(post.page.map(block => block.type), ['heading', 'image']);
  assert.equal(post.scene, '', 'a post without photos gets the title cover');
  const foreign = await other('POST', '/api/projects', { ...body, page: [{ type: 'image', url: upload.url }] });
  assert.equal(foreign.status, 400, 'page blocks cannot use someone else’s files');
  const hijack = await other('PATCH', `/api/projects/${post.id}`, { title: 'Чужое', summary: 'x' });
  assert.equal(hijack.status, 403);
  const edited = await author('PATCH', `/api/projects/${post.id}`, { ...body, title: 'Ритм 2', theme: { bg: '#f5efe6', font: 'serif' }, page: [post.page[1], post.page[0]] });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.project.title, 'Ритм 2');
  assert.equal(edited.body.project.theme.font, 'serif');
  assert.deepEqual(edited.body.project.page.map(block => block.type), ['image', 'heading'], 'blocks keep the new order and existing files');
});

test('chat: stickers, pictures, voice messages and one reaction per person', async () => {
  const ann = client();
  const bob = client();
  await ann('POST', '/api/auth/register', { handle: 'chatann', name: 'Аня', password: 'secret12' }, { 'X-Forwarded-For': '10.9.0.1' });
  await bob('POST', '/api/auth/register', { handle: 'chatbob', name: 'Боб', password: 'secret12' }, { 'X-Forwarded-For': '10.9.0.2' });
  assert.equal((await ann('POST', '/api/messages/chatbob', { sticker: 'nope' })).status, 400, 'unknown stickers and empty messages are refused');
  let threads = (await ann('POST', '/api/messages/chatbob', { sticker: 'gg' })).body.threads;
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.0.3' }, body: JSON.stringify({ handle: 'chatann', password: 'secret12' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const picture = await fetch(`${base}/api/uploads`, { method: 'POST', headers: { 'Content-Type': 'image/png', Cookie: cookie }, body: png }).then(response => response.json());
  assert.equal((await bob('POST', '/api/messages/chatann', { image: picture.url })).status, 400, 'cannot send someone else’s upload');
  threads = (await ann('POST', '/api/messages/chatbob', { image: picture.url, text: 'Скрин' })).body.threads;
  const messages = threads.find(thread => thread.handle === 'chatbob').messages;
  assert.deepEqual(messages.map(message => [message.sticker, message.image, message.text]), [['gg', '', ''], ['', picture.url, 'Скрин']]);
  const id = messages[0].id;
  assert.equal((await bob('POST', '/api/messages/chatann/react', { id, emoji: '💩' })).status, 400, 'only the offered reactions');
  await bob('POST', '/api/messages/chatann/react', { id, emoji: '❤️' });
  let seen = (await ann('GET', '/api/bootstrap')).body.threads.find(thread => thread.handle === 'chatbob').messages[0].reactions;
  assert.deepEqual(seen, { counts: { '❤️': 1 }, mine: '' });
  await bob('POST', '/api/messages/chatann/react', { id, emoji: '❤️' });
  seen = (await ann('GET', '/api/bootstrap')).body.threads.find(thread => thread.handle === 'chatbob').messages[0].reactions;
  assert.deepEqual(seen.counts, {}, 'the same reaction again takes it back');
  // Voice messages: recorded like voice comments, for everyone in chats.
  const webm = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(400, 3)]);
  const voice = await fetch(`${base}/api/uploads`, { method: 'POST', headers: { 'Content-Type': 'audio/webm', Cookie: cookie }, body: webm }).then(response => response.json());
  assert.equal((await bob('POST', '/api/messages/chatann', { voice: voice.url, duration: 6 })).status, 400, 'cannot send someone else’s recording');
  threads = (await ann('POST', '/api/messages/chatbob', { voice: voice.url, duration: 6 })).body.threads;
  const said = threads.find(thread => thread.handle === 'chatbob').messages.at(-1);
  assert.deepEqual([said.voice, said.duration, said.text], [voice.url, 6, '']);
  await ann('POST', '/api/users/chatbob/follow');
  const notice = (await bob('GET', '/api/notifications')).body.items.find(item => item.type === 'follow');
  assert.deepEqual([notice.who.handle, notice.who.name], ['chatann', 'Аня'], 'a notice brings the face of who did it');
  const stranger = client();
  await stranger('POST', '/api/auth/register', { handle: 'chatcarl', name: 'Карл', password: 'secret12' }, { 'X-Forwarded-For': '10.9.0.4' });
  assert.equal((await stranger('POST', '/api/messages/chatann/react', { id, emoji: '👍' })).status, 404, 'outsiders cannot react to a private chat');
});

test('AI task attachments: private files that only the task computer can fetch', async () => {
  const registered = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.0.5' }, body: JSON.stringify({ handle: 'fileowner', name: 'Файлы', password: 'secret12' }) });
  const cookie = registered.headers.get('set-cookie').split(';')[0];
  const owner = (method, url, body) => fetch(`${base}${url}`, { method, headers: { Cookie: cookie, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }).then(async response => ({ status: response.status, body: await response.json().catch(() => ({})) }));
  const upload = await fetch(`${base}/api/files`, { method: 'POST', headers: { 'Content-Type': 'audio/mpeg', 'X-File-Name': encodeURIComponent('голос заметка.mp3'), Cookie: cookie }, body: Buffer.concat([Buffer.from('ID3'), Buffer.alloc(40, 2)]) }).then(response => response.json());
  assert.match(upload.id, /^f-[\w-]+\.mp3$/);
  assert.equal(upload.kind, 'audio');
  assert.equal(upload.filename, 'голос заметка.mp3');
  assert.equal((await fetch(`${base}/uploads/${upload.id}`)).status, 404, 'attachments are not public');
  const clip = await fetch(`${base}/api/files`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'gameplay.mp4', Cookie: cookie }, body: Buffer.alloc(64) }).then(response => response.json());
  assert.equal(clip.kind, 'video', 'a video is recognised by its extension too');
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.0.6' }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const hello = await fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '0.3.0', engines: [{ id: 'demo', label: 'Демо', ok: true }], workspaces: [{ key: 'kf', name: 'app' }], allow: 'edit' }) }).then(response => response.json());
  const workspaceId = hello.workspaces.kf;
  const fetchFile = () => fetch(`${base}/api/agent/files/${upload.id}`, { headers: { Authorization: `Bearer ${claim.token}` } });
  assert.equal((await fetchFile()).status, 403, 'not attached to any task yet');
  assert.equal((await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Послушай', mode: 'read', attachments: ['f-missing.bin'] })).status, 400);
  const created = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Послушай', mode: 'read', attachments: [upload.id] });
  assert.deepEqual(created.body.task.attachments, [{ id: upload.id, filename: 'голос заметка.mp3', size: 43, kind: 'audio' }]);
  const file = await fetchFile();
  assert.equal(file.status, 200);
  assert.equal((await file.arrayBuffer()).byteLength, 43);
  assert.equal((await fetch(`${base}/api/agent/files/${upload.id}`)).status, 401, 'needs the device token');
  const view = (await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace;
  assert.deepEqual(view.tasks.find(task => task.id === created.body.task.id).attachments.map(item => item.removed), [undefined], 'a file the computer just took stays for a day');
  assert.equal((await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace.device.version, '0.3.0');
});

test('e-mail codes: sign-up confirms the address, then the address signs in with a password or a code', async () => {
  const ip = { 'X-Forwarded-For': '10.9.1.1' };
  const dana = client();
  const start = await dana('POST', '/api/auth/email/start', { purpose: 'register', email: 'Dana@Example.com ', handle: 'dana', name: 'Дана', password: 'secret12' }, ip);
  assert.equal(start.status, 200);
  assert.equal(start.body.email, 'dana@example.com');
  assert.equal((await dana('POST', '/api/auth/email/start', { purpose: 'register', email: 'dana@example.com', handle: 'dana', name: 'Дана', password: 'secret12' }, ip)).status, 429, 'no new letter within 45 s');
  const code = await lastCode('dana@example.com');
  assert.match(code, /^\d{6}$/);
  const wrong = await dana('POST', '/api/auth/email/verify', { email: 'dana@example.com', code: code === '000000' ? '111111' : '000000' }, ip);
  assert.equal(wrong.status, 400);
  assert.match(wrong.body.error, /осталось попыток: 4/);
  assert.equal((await dana('POST', '/api/auth/email/verify', { email: 'dana@example.com', code }, ip)).status, 200);
  const boot = (await dana('GET', '/api/bootstrap')).body;
  assert.equal(boot.me.handle, 'dana');
  assert.equal(boot.account.email, 'dana@example.com');
  assert.equal(boot.users.find(user => user.handle === 'dana').email, undefined, 'the address is not public');
  assert.equal((await dana('POST', '/api/auth/email/verify', { email: 'dana@example.com', code }, ip)).status, 400, 'a code works once');
  assert.equal((await client()('POST', '/api/auth/email/start', { purpose: 'register', email: 'dana@example.com', handle: 'dana2', name: 'Д', password: 'secret12' }, ip)).status, 409);
  assert.equal((await client()('POST', '/api/auth/login', { handle: 'DANA@example.com', password: 'secret12' }, ip)).status, 200, 'the address works as a login');
  const later = client();
  assert.equal((await later('POST', '/api/auth/email/start', { purpose: 'login', email: 'nobody@example.com' }, ip)).status, 404);
  assert.equal((await later('POST', '/api/auth/email/start', { purpose: 'login', email: 'dana@example.com' }, ip)).status, 200);
  assert.equal((await later('POST', '/api/auth/email/verify', { email: 'dana@example.com', code: await lastCode('dana@example.com') }, ip)).status, 200);
  assert.equal((await later('GET', '/api/bootstrap')).body.me.handle, 'dana');
});

test('Google sign-in checks the state, creates the account once and finds it again', async () => {
  const startUrl = `${base}/api/auth/oauth/google/start`;
  const started = await fetch(startUrl, { redirect: 'manual' });
  assert.equal(started.status, 302);
  const target = new URL(started.headers.get('location'));
  assert.equal(target.pathname, '/google/authorize');
  assert.equal(target.searchParams.get('client_id'), 'gid');
  assert.equal(target.searchParams.get('redirect_uri'), `${base}/api/auth/oauth/google/callback`);
  const state = target.searchParams.get('state');
  const stateCookie = started.headers.get('set-cookie').split(';')[0];
  const forged = await fetch(`${base}/api/auth/oauth/google/callback?code=good-code&state=other`, { redirect: 'manual', headers: { Cookie: stateCookie } });
  assert.match(forged.headers.get('location'), /auth_error/, 'a state that does not match the cookie is refused');
  const noCookie = await fetch(`${base}/api/auth/oauth/google/callback?code=good-code&state=${state}`, { redirect: 'manual' });
  assert.match(noCookie.headers.get('location'), /auth_error/);
  const signIn = async () => {
    const first = await fetch(startUrl, { redirect: 'manual' });
    const firstState = new URL(first.headers.get('location')).searchParams.get('state');
    const back = await fetch(`${base}/api/auth/oauth/google/callback?code=good-code&state=${firstState}`, { redirect: 'manual', headers: { Cookie: first.headers.get('set-cookie').split(';')[0] } });
    assert.equal(back.headers.get('location'), '/#/me');
    const session = back.headers.getSetCookie().find(cookie => cookie.startsWith('ps_session='));
    return (await fetch(`${base}/api/bootstrap`, { headers: { Cookie: session.split(';')[0] } }).then(response => response.json()));
  };
  const once = await signIn();
  assert.equal(once.me.name, 'Иван Петров');
  assert.equal(once.me.handle, 'ivan_petrov');
  assert.equal(once.account.email, 'ivan.petrov@gmail.com');
  assert.deepEqual(once.account.providers, ['google']);
  const twice = await signIn();
  assert.equal(twice.me.id, once.me.id, 'the same Google account signs into the same profile');
  const badCode = await fetch(startUrl, { redirect: 'manual' });
  const badState = new URL(badCode.headers.get('location')).searchParams.get('state');
  const refused = await fetch(`${base}/api/auth/oauth/google/callback?code=stolen&state=${badState}`, { redirect: 'manual', headers: { Cookie: badCode.headers.get('set-cookie').split(';')[0] } });
  assert.match(refused.headers.get('location'), /auth_error/);
  assert.match((await fetch(`${base}/api/auth/oauth/github/start`, { redirect: 'manual' })).headers.get('location'), /auth_error/, 'providers without keys are off');
  assert.deepEqual((await client()('GET', '/api/bootstrap')).body.config.providers, [{ id: 'google', label: 'Google' }, { id: 'apple', label: 'Apple' }]);
});

test('Apple sign-in: the posted answer becomes a GET with the cookie, the name comes from the form', async () => {
  const started = await fetch(`${base}/api/auth/oauth/apple/start`, { redirect: 'manual' });
  const target = new URL(started.headers.get('location'));
  assert.equal(target.pathname, '/apple/authorize');
  assert.equal(target.searchParams.get('response_mode'), 'form_post');
  assert.match(target.search, /scope=name%20email/, 'scopes are joined with %20');
  const state = target.searchParams.get('state');
  const cookie = started.headers.get('set-cookie').split(';')[0];
  // Apple posts a form from its own site: no cookie comes with it.
  const posted = await fetch(`${base}/api/auth/oauth/apple/callback`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: 'apple-code', state, user: JSON.stringify({ name: { firstName: 'Ольга', lastName: 'Смирнова' } }) }) });
  assert.equal(posted.status, 303);
  const back = new URL(posted.headers.get('location'), base);
  assert.equal(back.pathname, '/api/auth/oauth/apple/callback');
  assert.equal(back.searchParams.get('name'), 'Ольга Смирнова');
  const done = await fetch(back, { redirect: 'manual', headers: { Cookie: cookie } });
  assert.equal(done.headers.get('location'), '/#/me');
  const session = done.headers.getSetCookie().find(item => item.startsWith('ps_session=')).split(';')[0];
  const boot = await fetch(`${base}/api/bootstrap`, { headers: { Cookie: session } }).then(response => response.json());
  assert.equal(boot.me.name, 'Ольга Смирнова');
  assert.doesNotMatch(boot.me.handle, /x7f3q/, 'a private relay address does not become the nick');
  assert.deepEqual(boot.account.providers, ['apple']);
  assert.equal(boot.account.hasPassword, false);
  const set = await fetch(`${base}/api/me/password`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: session }, body: JSON.stringify({ password: 'apple-pass1' }) });
  assert.equal(set.status, 200, 'an account from a provider can set a password');
});

test('password: changing needs the old one, a fresh code sign-in replaces a forgotten one', async () => {
  const ip = { 'X-Forwarded-For': '10.7.0.1' };
  const kate = client();
  await kate('POST', '/api/auth/email/start', { purpose: 'register', email: 'kate@example.com', handle: 'kate', name: 'Катя', password: 'first-pass' }, ip);
  await kate('POST', '/api/auth/email/verify', { email: 'kate@example.com', code: await lastCode('kate@example.com') }, ip);
  const byPassword = client();
  await byPassword('POST', '/api/auth/login', { handle: 'kate', password: 'first-pass' }, ip);
  assert.equal((await byPassword('GET', '/api/bootstrap')).body.account.passwordReset, false);
  assert.equal((await byPassword('POST', '/api/me/password', { password: 'second-pass' }, ip)).status, 403, 'the old password is needed');
  assert.equal((await byPassword('POST', '/api/me/password', { current: 'first-pass', password: 'second-pass' }, ip)).status, 200);
  const forgot = client();
  await forgot('POST', '/api/auth/email/start', { purpose: 'login', email: 'kate@example.com' }, ip);
  await forgot('POST', '/api/auth/email/verify', { email: 'kate@example.com', code: await lastCode('kate@example.com') }, ip);
  assert.equal((await forgot('GET', '/api/bootstrap')).body.account.passwordReset, true);
  assert.equal((await forgot('POST', '/api/me/password', { password: 'third-pass' }, ip)).status, 200, 'right after a code sign-in the old password is not needed');
  assert.equal((await client()('POST', '/api/auth/login', { handle: 'kate', password: 'third-pass' }, ip)).status, 200);
});

test('playtests: the author hands out a task and the folder, testers report step by step', async () => {
  const author = client();
  const tester = client();
  const late = client();
  await author('POST', '/api/auth/register', { handle: 'ptauthor', name: 'Автор', password: 'secret12' }, { 'X-Forwarded-For': '10.8.0.1' });
  await tester('POST', '/api/auth/register', { handle: 'pttester', name: 'Тестер', password: 'secret12' }, { 'X-Forwarded-For': '10.8.0.2' });
  await late('POST', '/api/auth/register', { handle: 'ptlate', name: 'Опоздал', password: 'secret12' }, { 'X-Forwarded-For': '10.8.0.3' });
  const { project } = (await author('POST', '/api/projects', { title: 'Ровер', summary: 'Марсоход', category: 'games', images: [] })).body;
  const id = project.id;
  assert.equal((await author('POST', `/api/projects/${id}/playtest`, { title: 'Первые 5 минут', steps: 'Открой\nПройди обучение', access: 'run' })).status, 400, 'folder access needs a linked folder');
  const { code } = (await author('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const hello = await fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ engines: [], workspaces: [{ key: 'rover', name: 'rover' }], allow: 'edit' }) }).then(response => response.json());
  const workspaceId = hello.workspaces.rover;
  await author('POST', `/api/projects/${id}/link`, { workspaceId });
  const made = await author('POST', `/api/projects/${id}/playtest`, { title: 'Первые 5 минут', steps: '1. Открой билд\n2. Пройди обучение\n\n', build: 'example.itch.io/rover', platform: 'Android', version: '0.4', notes: 'Логин test / test', prompt: 'Собери билд', access: 'run', slots: 1 });
  assert.equal(made.status, 200);
  assert.deepEqual(made.body.project.playtest.steps, ['Открой билд', 'Пройди обучение']);
  assert.equal(made.body.project.playtest.build, 'https://example.itch.io/rover');
  assert.ok(made.body.project.seeking.includes('testers'), 'the post says it looks for testers');
  const outside = (await tester('GET', '/api/bootstrap')).body.projects.find(item => item.id === id).playtest;
  assert.equal(outside.title, 'Первые 5 минут');
  assert.equal(outside.prompt, undefined, 'the environment is only for testers');
  assert.equal((await tester('GET', `/api/workspaces/${workspaceId}`)).status, 404);
  const joined = await tester('POST', `/api/projects/${id}/playtest/join`);
  assert.equal(joined.body.project.playtest.prompt, 'Собери билд');
  assert.equal(joined.body.project.playtest.notes, 'Логин test / test');
  assert.equal((await tester('GET', `/api/workspaces/${workspaceId}`)).body.workspace.role, 'run', 'the tester gets the folder');
  assert.equal((await late('POST', `/api/projects/${id}/playtest/join`)).status, 409, 'no free places');
  assert.equal((await late('POST', `/api/projects/${id}/playtest/report`, { results: [{ ok: true }] })).status, 403);
  assert.equal((await tester('POST', `/api/projects/${id}/playtest/report`, { results: [] })).status, 400, 'at least one step is marked');
  const report = await tester('POST', `/api/projects/${id}/playtest/report`, { results: [{ ok: true }, { ok: false, note: 'вылет на 2 уровне' }], text: 'Красиво', platform: 'Pixel 7' });
  assert.equal(report.status, 200);
  const comment = report.body.project.comments.find(item => item.id === report.body.comment);
  assert.equal(comment.kind, 'bug', 'a failed step makes it a bug report');
  assert.deepEqual([comment.test.passed, comment.test.failed], [1, 1]);
  assert.equal(comment.test.note, 'Красиво');
  assert.match(comment.text, /✗ 2\. Пройди обучение — вылет на 2 уровне/);
  const again = await tester('POST', `/api/projects/${id}/playtest/report`, { results: [{ ok: true }, { ok: true }] });
  assert.equal(again.body.project.comments.filter(item => item.test).length, 1, 'a new report replaces the old one');
  const view = (await author('GET', '/api/bootstrap')).body.projects.find(item => item.id === id).playtest;
  assert.equal(view.testers[0].handle, 'pttester');
  assert.equal(view.testers[0].passed, 2);
  const notices = (await author('GET', '/api/notifications')).body.items.map(item => item.type);
  assert.ok(notices.includes('tester') && notices.includes('test-report'));
  const accepted = await author('POST', `/api/projects/${id}/comments/${again.body.comment}/accept`);
  assert.equal(accepted.status, 200);
  assert.equal((await tester('GET', '/api/bootstrap')).body.account.sparks, 0, 'an accepted report makes no new sparks: only a fix that ships does');
  assert.equal((await author('POST', `/api/projects/${id}/playtest/invite`, { handle: 'ptlate' })).body.ok, true);
  assert.equal((await author('POST', `/api/projects/${id}/playtest/invite`, { handle: 'ptlate' })).body.again, true, 'one invite per person');
  assert.ok((await late('GET', '/api/notifications')).body.items.some(item => item.type === 'tester-invite'));
  await author('POST', `/api/projects/${id}/playtest`, { title: 'Первые 5 минут', steps: 'Открой билд\nПройди обучение', access: 'view', slots: 1 });
  assert.equal((await tester('GET', `/api/workspaces/${workspaceId}`)).body.workspace.role, 'view', 'a changed access reaches the testers who took the task');
  await author('POST', `/api/projects/${id}/playtest`, { open: false });
  assert.equal((await tester('POST', `/api/projects/${id}/playtest/report`, { results: [{ ok: true }] })).status, 400, 'no reports after the playtest is closed');
  assert.equal((await tester('GET', `/api/workspaces/${workspaceId}`)).status, 404, 'closing takes the folder back');
  assert.equal((await tester('GET', '/api/bootstrap')).body.projects.find(item => item.id === id).playtest, null);
});

test('playtest rewards: the author pays a bounty from own sparks, Plus opens more places', async () => {
  const helper = client();
  const author = client();
  await helper('POST', '/api/auth/register', { handle: 'bhelper', name: 'Помощник', password: 'secret12' }, { 'X-Forwarded-For': '10.6.0.1' });
  await author('POST', '/api/auth/register', { handle: 'bauthor', name: 'Автор', password: 'secret12' }, { 'X-Forwarded-For': '10.6.0.2' });
  // The author has sparks of their own (here from the admin).
  const bank = client();
  await bank('POST', '/api/auth/register', { handle: 'sparkbank', name: 'Банк', password: 'secret12' }, { 'X-Forwarded-For': '10.6.0.3' });
  assert.equal((await bank('POST', '/api/admin/grant', { handle: 'bauthor', kind: 'sparks', amount: 20 })).status, 200);
  assert.equal((await author('GET', '/api/bootstrap')).body.account.sparks, 20);
  const own = (await author('POST', '/api/projects', { title: 'Вторая', summary: 'y', category: 'games', images: [] })).body.project.id;
  assert.equal((await author('POST', `/api/projects/${own}/playtest`, { title: 'Т', steps: 'Шаг', slots: 30 })).status, 402, 'more than 10 places is Plus');
  assert.equal((await author('POST', `/api/projects/${own}/playtest`, { title: 'Т', steps: 'Шаг', bounty: 25 })).status, 400, 'a bounty needs the sparks for it');
  const edit = (slots, bounty = 10) => author('POST', `/api/projects/${own}/playtest`, { title: 'Т', steps: 'Шаг', bounty, slots });
  assert.equal((await edit(10)).status, 400, 'all ten rewards must be funded');
  const made = await edit(2);
  assert.equal(made.body.sparks, 0);
  assert.equal(made.body.reserved, 20);
  const next = (await author('POST', '/api/projects', { title: 'Ещё одна', summary: 'y', category: 'games', images: [] })).body.project.id;
  assert.equal((await author('POST', `/api/projects/${next}/playtest`, { title: 'Т', steps: 'Шаг', bounty: 10, slots: 1 })).status, 400, 'another round cannot use the same funds');
  assert.equal(made.body.project.playtest.bounty, 10);
  await helper('POST', `/api/projects/${own}/playtest/join`);
  assert.equal((await edit(2, 0)).status, 409, 'reward locked after the first join');
  const back = await helper('POST', `/api/projects/${own}/playtest/report`, { results: [{ ok: false, note: 'баг' }] });
  const accepted = await author('POST', `/api/projects/${own}/comments/${back.body.comment}/accept`);
  assert.equal(accepted.body.bounty, 'paid');
  assert.equal(accepted.body.reserved, 10);
  assert.equal(accepted.body.sparks, 0);
  assert.equal((await helper('POST', `/api/projects/${own}/playtest/report`, { results: [{ ok: true }] })).status, 409, 'a paid seat cannot submit again');
  assert.equal((await edit(1)).body.sparks, 10, 'reducing the number of seats frees the unused hold');
  assert.equal((await helper('GET', '/api/bootstrap')).body.account.sparks, 10, 'the author\'s 10, nothing made out of thin air');
  assert.equal((await author('GET', '/api/bootstrap')).body.account.sparks, 10, 'the bounty leaves the author\'s balance');
  await author('POST', `/api/projects/${own}/comments/${back.body.comment}/accept`);
  const again = await author('POST', `/api/projects/${own}/comments/${back.body.comment}/accept`);
  assert.equal(again.body.bounty, '', 'one bounty per report');
  assert.equal((await edit(2)).body.reserved, 10);
  const closed = await author('POST', `/api/projects/${own}/playtest`, { open: false });
  assert.equal(closed.body.sparks, 10);
  assert.equal(closed.body.reserved, 0);
  assert.ok((await helper('GET', '/api/notifications')).body.items.some(item => item.type === 'bounty'));
});

test('promotion: paid in test mode, shown to others between posts, never to Plus subscribers', async () => {
  const owner = client();
  const viewer = client();
  const other = client();
  await owner('POST', '/api/auth/register', { handle: 'adowner', name: 'Рекламодатель', password: 'secret12' }, { 'X-Forwarded-For': '10.9.1.2' });
  await viewer('POST', '/api/auth/register', { handle: 'adviewer', name: 'Зритель', password: 'secret12' }, { 'X-Forwarded-For': '10.9.1.3' });
  await other('POST', '/api/auth/register', { handle: 'adother', name: 'Другой', password: 'secret12' }, { 'X-Forwarded-For': '10.9.1.4' });
  const project = (await owner('POST', '/api/projects', { title: 'Неон', summary: 'Гонки', category: 'games', images: [] })).body.project;
  assert.equal((await viewer('POST', '/api/promotions', { projectId: project.id, plan: 'week' })).status, 403, 'only the author promotes a post');
  assert.equal((await owner('POST', '/api/promotions', { projectId: project.id, plan: 'forever' })).status, 400);
  const bought = await owner('POST', '/api/promotions', { projectId: project.id, plan: 'week' });
  assert.equal(bought.status, 200);
  assert.equal(bought.body.payment.amount, 39.99);
  assert.equal(bought.body.payment.mode, 'test');
  assert.equal(bought.body.promotion.status, 'pending');
  const bought_ = list => list.filter(ad => !ad.id.startsWith('ad-demo-'));
  const before = (await viewer('GET', '/api/bootstrap')).body.ads;
  assert.deepEqual(before.map(ad => ad.projectId).sort(), ['between-shores', 'pulse'], 'two demo posts run as ads from the start');
  assert.deepEqual(bought_(before), [], 'nothing is shown before payment');
  assert.equal((await viewer('POST', `/api/payments/${bought.body.payment.id}/test`)).status, 404, 'nobody else can settle the payment');
  assert.equal((await owner('POST', `/api/payments/${bought.body.payment.id}/test`)).body.payment.status, 'succeeded');
  const ads = bought_((await viewer('GET', '/api/bootstrap')).body.ads);
  assert.deepEqual(ads.map(ad => ad.projectId), [project.id]);
  assert.equal((await owner('POST', '/api/promotions', { projectId: project.id, plan: 'day' })).status, 409, 'one campaign at a time');
  await viewer('POST', `/api/boosts/${ads[0].id}/seen`);
  await viewer('POST', `/api/boosts/${ads[0].id}/seen`);
  await other('POST', `/api/boosts/${ads[0].id}/seen`);
  await owner('POST', `/api/boosts/${ads[0].id}/seen`);
  await viewer('POST', `/api/boosts/${ads[0].id}/click`);
  // The old path (blocked by EasyList on onrender.com) still counts for pages loaded before the change.
  await viewer('POST', `/api/ads/${ads[0].id}/click`);
  await other('POST', `/api/ads/${ads[0].id}/click`);
  const stats = (await owner('GET', '/api/bootstrap')).body.promotions[0];
  assert.equal(stats.status, 'active');
  assert.equal(stats.shown, 2, 'each viewer counts once, the author not at all');
  assert.equal(stats.clicks, 2);
  const plus = await viewer('POST', '/api/plus');
  assert.equal(plus.body.payment.amount, 0.99, 'the first month is cheaper');
  await viewer('POST', `/api/payments/${plus.body.payment.id}/test`);
  const after = (await viewer('GET', '/api/bootstrap')).body;
  assert.deepEqual(after.ads, [], 'Plus means no ads');
  assert.ok(after.account.plusUntil > Date.now() + 29 * 864e5);
  assert.equal(after.users.find(user => user.handle === 'adviewer').plus, true);
  const discounted = await viewer('POST', '/api/projects', { title: 'Мой', summary: 'Тест', category: 'apps', images: [] });
  assert.equal((await viewer('POST', '/api/promotions', { projectId: discounted.body.project.id, plan: 'week' })).body.payment.amount, 31.99, 'Plus takes 20% off');
});

test('versions: an open project is continued as its own post, and its code goes to the new author’s computer', async () => {
  const maker = client();
  const fan = client();
  await maker('POST', '/api/auth/register', { handle: 'forkmaker', name: 'Автор', password: 'secret12' }, { 'X-Forwarded-For': '10.9.1.1' });
  await fan('POST', '/api/auth/register', { handle: 'forkfan', name: 'Фанат', password: 'secret12' }, { 'X-Forwarded-For': '10.9.1.2' });
  const closed = (await maker('POST', '/api/projects', { title: 'Закрытый', summary: 'код не открыт', category: 'tools', links: ['https://github.com/maker/closed'] })).body.project;
  const open = (await maker('POST', '/api/projects', { title: 'Заметки', summary: 'простые заметки', category: 'apps', pricing: 'open', links: ['https://github.com/maker/notes/tree/main'] })).body.project;
  assert.equal(closed.forkable, false, 'a repository link alone is not an invitation');
  assert.equal(open.forkable, true);
  assert.equal((await fan('POST', `/api/projects/${closed.id}/fork`)).status, 409);
  assert.equal((await maker('POST', `/api/projects/${open.id}/fork`)).status, 400, 'no version of your own project');

  const made = await fan('POST', `/api/projects/${open.id}/fork`, { title: 'Заметки с тёмной темой' });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const version = made.body.project;
  assert.deepEqual([version.title, version.forkOf.id, version.forkOf.handle, version.forkPending, version.links], ['Заметки с тёмной темой', open.id, 'forkmaker', true, ['https://github.com/maker/notes']]);
  assert.equal((await fan('POST', `/api/projects/${open.id}/fork`)).body.existing, true, 'one version per person');
  const parent = (await fan('GET', '/api/bootstrap')).body.projects.find(item => item.id === open.id);
  assert.deepEqual([parent.forks, parent.myFork], [1, version.id]);
  assert.equal((await maker('GET', '/api/notifications')).body.items[0].type, 'fork');

  // The code: the agent clones the original into a new folder, which gets linked to the version.
  assert.equal((await fan('POST', `/api/projects/${version.id}/fork/code`, { deviceId: 'nope' })).status, 404);
  const { code } = (await fan('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.1.3' }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const agent = (url, body) => fetch(`${base}${url}`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(response => response.json());
  const first = await agent('/api/agent/hello', { version: '0.3.0', engines: [], workspaces: [{ key: 'old', name: 'old' }], allow: 'edit' });
  assert.equal((await fan('POST', `/api/projects/${version.id}/fork/code`, { deviceId: first.deviceId })).status, 426, 'an old agent cannot clone');
  await agent('/api/agent/hello', { version: '0.4.0', engines: [], workspaces: [{ key: 'old', name: 'old' }], allow: 'edit' });
  const stream = await fetch(`${base}/api/agent/stream`, { headers: { Authorization: `Bearer ${claim.token}` } });
  const reader = stream.body.getReader();
  const answer = (async () => {
    let text = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return null;
      text += new TextDecoder().decode(value);
      const match = text.match(/event: cmd\ndata: (.+)\n/);
      if (!match) continue;
      const command = JSON.parse(match[1]);
      assert.deepEqual([command.type, command.repo], ['clone', 'https://github.com/maker/notes']);
      await agent('/api/agent/hello', { version: '0.4.0', engines: [], workspaces: [{ key: 'old', name: 'old' }, { key: 'cloned', name: command.name }], allow: 'edit' });
      await agent('/api/agent/reply', { id: command.id, ok: true, data: { key: 'cloned', name: command.name } });
      return command;
    }
  })();
  const linked = await fan('POST', `/api/projects/${version.id}/fork/code`, { deviceId: first.deviceId });
  await answer;
  await reader.cancel();
  assert.equal(linked.status, 200, JSON.stringify(linked.body));
  assert.ok(linked.body.project.workspaceId);
  const folders = (await fan('GET', '/api/bootstrap')).body.workspaces.map(item => item.name);
  assert.ok(folders.includes('Zametki-s-temnoy-temoy'), `the cloned folder is a project of the computer: ${folders}`);

  // The first update brings the version into the feed.
  await fan('POST', `/api/projects/${version.id}/updates`, { title: 'Тёмная тема' });
  assert.equal((await fan('GET', '/api/bootstrap')).body.projects.find(item => item.id === version.id).forkPending, false);
});

test('cloud mode: Claude Code on a paired computer goes through dotop, within a budget and outside blocked regions', async () => {
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'cloudowner', name: 'Облако', password: 'secret12' }, { 'X-Forwarded-For': '10.9.2.1' });
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.2.2' }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const hello = await fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '0.5.0', engines: [{ id: 'cloud', label: 'Облако dotop', ok: true }], workspaces: [{ key: 'cl', name: 'app' }], allow: 'edit' }) }).then(response => response.json());
  assert.equal(hello.cloud.base, '/llm/anthropic');
  assert.match(hello.cloud.token, /^pc_/);
  assert.notEqual(hello.cloud.token, claim.token, 'the cloud token is not the agent token');

  const call = (path, body, headers = {}) => fetch(`${base}/llm/anthropic/v1/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hello.cloud.token}`, 'anthropic-beta': 'interleaved-thinking-2025-05-14', 'anthropic-version': '2023-06-01', 'X-Forwarded-For': '178.168.1.1', ...headers }, body: JSON.stringify(body) });
  assert.equal((await fetch(`${base}/llm/anthropic/v1/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer pc_x.y' }, body: '{}' })).status, 401);

  const streamed = await call('messages', { model: 'claude-sonnet-4-5', max_tokens: 1024, stream: true, messages: [{ role: 'user', content: 'Привет' }] });
  assert.equal(streamed.status, 200);
  assert.match(streamed.headers.get('content-type'), /text\/event-stream/);
  assert.match(await streamed.text(), /Готово/, 'the stream passes through');
  const first = anthropicCalls.at(-1);
  assert.equal(first.key, 'sk-test-cloud', 'our key goes to the API, not the computer token');
  assert.equal(first.body.model, 'claude-opus-5-5', 'an unknown model becomes the cloud model');
  assert.equal(first.body.fallbacks, 'default');
  assert.equal(first.version, '2023-06-01', 'Claude Code keeps its API version');
  assert.match(first.body.metadata.user_id, /^[0-9a-f]{32}$/, 'an opaque id of our user goes with each call');
  assert.match(first.beta, /interleaved-thinking-2025-05-14/);
  assert.match(first.beta, /server-side-fallback-2026-07-01/);

  const haiku = await call('messages', { model: 'claude-3-5-haiku-latest', max_tokens: 64, messages: [{ role: 'user', content: 'кратко' }] });
  assert.equal((await haiku.json()).content[0].text, 'ok');
  assert.equal(anthropicCalls.at(-1).body.model, 'claude-haiku-5-5', 'small background calls stay on Haiku');
  assert.equal(anthropicCalls.at(-1).body.fallbacks, undefined);
  assert.deepEqual(await (await call('messages/count_tokens', { model: 'claude-opus-5-5', messages: [{ role: 'user', content: 'x' }] })).json(), { input_tokens: 42 });

  const used = (await owner('GET', '/api/bootstrap')).body.cloud;
  assert.equal(used.available, true);
  assert.equal(used.requests, 2);
  assert.ok(used.usedUsd > 0, JSON.stringify(used));

  const russia = await call('messages', { model: 'claude-opus-5-5', max_tokens: 64, messages: [{ role: 'user', content: 'x' }] }, { 'X-Forwarded-For': '77.88.55.88' });
  assert.equal(russia.status, 403);
  assert.equal((await russia.json()).error.type, 'permission_error');

  // The free budget here is $0.02: one more full answer runs past it, then the cloud refuses.
  await (await call('messages', { model: 'claude-opus-5-5', max_tokens: 1024, stream: true, messages: [{ role: 'user', content: 'ещё' }] })).text();
  const over = await call('messages', { model: 'claude-opus-5-5', max_tokens: 64, messages: [{ role: 'user', content: 'x' }] });
  assert.equal(over.status, 403);
  assert.match((await over.json()).error.message, /лимит/i);
  const task = await owner('POST', `/api/workspaces/${hello.workspaces.cl}/tasks`, { prompt: 'Почини', mode: 'edit', engine: 'cloud' });
  assert.equal(task.status, 403, 'no cloud task past the budget');
});

test('cloud mode: Codex reaches GPT through dotop with our key, an opaque user id and a rate limit', async () => {
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'gptowner', name: 'GPT', password: 'secret12' }, { 'X-Forwarded-For': '10.9.3.1' });
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.3.2' }, body: JSON.stringify({ code, name: 'PC', allow: 'edit' }) }).then(response => response.json());
  const hello = await fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '0.5.0', engines: [{ id: 'cloud-gpt', label: 'Облако dotop · GPT', ok: true }], workspaces: [{ key: 'g', name: 'app' }], allow: 'edit' }) }).then(response => response.json());
  assert.equal(hello.cloud.openai.base, '/llm/openai/v1');
  const call = (body, headers = {}) => fetch(`${base}/llm/openai/v1/responses`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hello.cloud.token}`, 'X-Forwarded-For': '178.168.1.1', ...headers }, body: JSON.stringify(body) });

  const streamed = await call({ model: 'gpt-5-codex', stream: true, input: 'Почини кнопку' });
  assert.equal(streamed.status, 200);
  assert.match(await streamed.text(), /Сделано/);
  const sent = anthropicCalls.at(-1);
  assert.deepEqual([sent.path, sent.key, sent.body.model], ['/openai/v1/responses', 'sk-test-openai', 'gpt-5-codex']);
  assert.match(sent.body.safety_identifier, /^[0-9a-f]{32}$/);
  assert.equal((await call({ model: 'claude-opus-5-5', input: 'x' })).status, 400, 'only GPT models here');
  assert.equal((await call({ model: 'gpt-5-codex', input: 'x' }, { 'X-Forwarded-For': '77.88.55.88' })).status, 403);
  const cloud = (await owner('GET', '/api/bootstrap')).body.cloud;
  assert.deepEqual([cloud.gpt, cloud.claude, cloud.requests], [true, true, 1]);
  assert.equal(cloud.gptModels.length, 1, 'GPT has its line in the price table');
  assert.ok(cloud.gptModels[0].input > 2 && cloud.gptModels[0].cacheWrite === null, 'our price, no cache-write price');
  assert.ok(cloud.usedUsd >= 0);
  assert.equal((await owner('POST', `/api/workspaces/${hello.workspaces.g}/tasks`, { prompt: 'Почини', mode: 'edit', engine: 'cloud-gpt' })).status, 200);

  // Past CLOUD_RATE calls a minute (30 here) the computer waits.
  let limited = false;
  for (let index = 0; index < 35 && !limited; index += 1) limited = (await call({ model: 'gpt-5-codex', input: 'x' })).status === 429;
  assert.ok(limited, 'a runaway loop is cut off');
});


test('an unlinked computer frees its place: a new pairing code works again', async () => {
  const owner = client();
  // An address of its own: sign-ins and pairings share a per-address limit with the other tests.
  const ip = { 'X-Forwarded-For': '10.9.7.7' };
  await owner('POST', '/api/auth/register', { handle: 'pclimit', name: 'Два компьютера', password: 'secret12' }, ip);
  const pair = async name => {
    const { code } = (await owner('POST', '/api/devices/pair-code')).body;
    return fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ip }, body: JSON.stringify({ code, name, allow: 'edit' }) }).then(response => response.json());
  };
  const first = await pair('Mac');
  await pair('PC');
  const full = await owner('POST', '/api/devices/pair-code');
  assert.equal(full.status, 403, 'without Plus two computers are the limit');
  assert.equal((await owner('DELETE', `/api/devices/${first.deviceId}`)).status, 200);
  const again = await owner('POST', '/api/devices/pair-code');
  assert.equal(again.status, 200, 'the unlinked one no longer counts');
  assert.ok(again.body.code);
});

test('own API keys: checked with the provider, kept encrypted, used for the owner only, without Plus or our budget', async () => {
  const owner = client();
  const ip = { 'X-Forwarded-For': '10.9.4.1' };
  await owner('POST', '/api/auth/register', { handle: 'ownkey', name: 'Свой ключ', password: 'secret12' }, ip);
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ip }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const hello = () => fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '0.5.0', engines: [{ id: 'cloud', label: 'Облако dotop · Claude', ok: true }, { id: 'cloud-gpt', label: 'Облако dotop · GPT', ok: true }], workspaces: [{ key: 'own', name: 'app' }], allow: 'edit' }) }).then(response => response.json());
  const first = await hello();
  assert.equal(first.cloud.model, 'claude-opus-5-5', 'on our key the agent runs our model');

  const claudeKey = 'sk-ant-api03-own-key-for-tests-0000-abcd';
  const save = (provider, key, headers = {}) => owner('POST', `/api/cloud/keys/${provider}`, { key }, { ...ip, ...headers });
  assert.equal((await save('claude', 'hello')).status, 400, 'not the shape of a key');
  const refused = await save('claude', 'sk-ant-api03-bad-key-for-tests-0000-zzzz');
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /не принял ключ/);
  assert.equal((await save('claude', claudeKey, { 'X-Forwarded-For': '77.88.55.88' })).status, 403, 'not saved from a blocked region');
  const saved = await save('claude', claudeKey);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.cloud.own.claude.hint, 'abcd');
  assert.equal(saved.body.cloud.own.claude.readable, true);
  assert.equal(saved.body.cloud.own.gpt, null);
  const bootstrap = await owner('GET', '/api/bootstrap');
  assert.doesNotMatch(JSON.stringify(bootstrap.body), /own-key-for-tests/, 'the key never goes back to the site');
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.doesNotMatch(await readFile(path.join(dataDir, 'db.json'), 'utf8'), /own-key-for-tests/, 'the key is stored encrypted');

  // The agent now leaves the model to Claude Code, and the owner sees the engine named after the key.
  assert.equal((await hello()).cloud.model, '');
  const workspace = (await owner('GET', `/api/workspaces/${first.workspaces.own}`)).body.workspace;
  assert.deepEqual(workspace.device.engines.map(engine => engine.label), ['Claude · свой ключ', 'Облако dotop · GPT', 'Облако dotop · DeepSeek', 'Облако dotop · Gemini', 'Облако dotop · Своя модель'], 'the chat models are listed for an agent too old to run them');

  const call = (body, headers = {}) => fetch(`${base}/llm/anthropic/v1/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${first.cloud.token}`, 'anthropic-version': '2023-06-01', 'X-Forwarded-For': '178.168.1.1', ...headers }, body: JSON.stringify(body) });
  const answer = await call({ model: 'claude-sonnet-5-5', max_tokens: 1024, stream: true, messages: [{ role: 'user', content: 'Привет' }] });
  assert.equal(answer.status, 200);
  await answer.text();
  assert.equal(anthropicCalls.at(-1).key, claudeKey, 'the owner’s key goes to the API');
  assert.equal(anthropicCalls.at(-1).body.model, 'claude-sonnet-5-5', 'on their own key the model is theirs');
  assert.equal((await call({ model: 'claude-sonnet-5-5', max_tokens: 64, messages: [{ role: 'user', content: 'x' }] }, { 'X-Forwarded-For': '77.88.55.88' })).status, 403, 'the region rule holds on an own key too');
  let cloud = (await owner('GET', '/api/bootstrap')).body.cloud;
  assert.equal(cloud.usedUsd, 0, 'our budget is untouched');
  assert.equal(cloud.ownRequests, 1);
  assert.ok(cloud.ownUsd > 0);

  // GPT on an own key: the model comes from Codex, the key is the owner's.
  const gptKey = 'sk-proj-own-gpt-key-for-tests-1111-wxyz';
  assert.equal((await save('gpt', gptKey)).status, 200);
  const gpt = await fetch(`${base}/llm/openai/v1/responses`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${first.cloud.token}`, 'X-Forwarded-For': '178.168.1.1' }, body: JSON.stringify({ model: 'gpt-6.1-sol', input: 'x' }) });
  assert.equal(gpt.status, 200);
  assert.equal(anthropicCalls.at(-1).key, gptKey);
  assert.equal(anthropicCalls.at(-1).body.model, 'gpt-6.1-sol');

  // Removed: the next call is on our key again, within our budget.
  const removed = await owner('DELETE', '/api/cloud/keys/claude', {}, ip);
  assert.equal(removed.status, 200);
  assert.equal(removed.body.cloud.own.claude, null);
  await (await call({ model: 'claude-sonnet-5-5', max_tokens: 64, messages: [{ role: 'user', content: 'x' }] })).text();
  assert.equal(anthropicCalls.at(-1).key, 'sk-test-cloud');
  assert.equal(anthropicCalls.at(-1).body.model, 'claude-opus-5-5');
  cloud = (await owner('GET', '/api/bootstrap')).body.cloud;
  assert.ok(cloud.usedUsd > 0);
});

test('a key of another compatible service goes to its address, with its model and without our extras', async () => {
  const owner = client();
  const ip = { 'X-Forwarded-For': '10.9.5.1' };
  await owner('POST', '/api/auth/register', { handle: 'relayuser', name: 'Сервис', password: 'secret12' }, ip);
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ip }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const hello = await fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '0.5.0', engines: [{ id: 'cloud', label: 'Облако dotop · Claude', ok: true }, { id: 'cloud-gpt', label: 'Облако dotop · GPT', ok: true }], workspaces: [{ key: 'r', name: 'app' }], allow: 'edit' }) }).then(response => response.json());
  const relay = `${oauthMockUrl}/relay/v1`;
  const save = (provider, fields) => owner('POST', `/api/cloud/keys/${provider}`, fields, ip);

  const refused = await save('gpt', { key: 'relay-bad-key-000000000001', base: relay });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /белом списке/, 'a service that binds keys to addresses: the hint names the list');
  const gpt = await save('gpt', { key: 'relay-key-000000000000000001', base: `${relay}/`, model: 'gpt-relay-mini' });
  assert.equal(gpt.status, 200, JSON.stringify(gpt.body));
  assert.equal(gpt.body.cloud.own.gpt.host, new URL(relay).host);
  assert.equal(gpt.body.cloud.own.gpt.model, 'gpt-relay-mini');

  const token = hello.cloud.token;
  const answer = await fetch(`${base}/llm/openai/v1/responses`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Forwarded-For': '178.168.1.1' }, body: JSON.stringify({ model: 'gpt-6.1-sol', input: 'x' }) });
  assert.equal(answer.status, 200);
  let call = relayCalls.at(-1);
  assert.equal(call.path, '/relay/v1/responses');
  assert.equal(call.key, 'relay-key-000000000000000001');
  assert.equal(call.body.model, 'gpt-relay-mini', 'the model the owner named');
  assert.equal(call.body.safety_identifier, undefined, 'our tag is for our providers only');

  // Claude through the same service: the address may be given with /v1, the SDK adds it itself.
  assert.equal((await save('claude', { key: 'relay-key-000000000000000002', base: relay, model: 'claude-relay' })).status, 200);
  const message = await fetch(`${base}/llm/anthropic/v1/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'anthropic-version': '2023-06-01', 'X-Forwarded-For': '178.168.1.1' }, body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 64, messages: [{ role: 'user', content: 'x' }] }) });
  assert.equal(message.status, 200);
  call = relayCalls.at(-1);
  assert.equal(call.path, '/relay/v1/messages');
  assert.equal(call.key, 'relay-key-000000000000000002');
  assert.equal(call.body.model, 'claude-relay');
  assert.equal(call.body.metadata, undefined);
  assert.equal(call.body.fallbacks, undefined);
  assert.doesNotMatch(call.beta, /server-side-fallback/);

  const workspace = (await owner('GET', `/api/workspaces/${hello.workspaces.r}`)).body.workspace;
  assert.deepEqual(workspace.device.engines.slice(0, 2).map(engine => engine.label), [`Claude · ${new URL(relay).host}`, `GPT · ${new URL(relay).host}`]);
  const cloud = (await owner('GET', '/api/bootstrap')).body.cloud;
  assert.equal(cloud.usedUsd, 0);
  assert.equal(cloud.ownRequests, 2);
});

test('cloud balance: a top-up through the payment, then calls past the included amount are paid from it', async () => {
  const owner = client();
  const ip = { 'X-Forwarded-For': '10.9.6.1' };
  await owner('POST', '/api/auth/register', { handle: 'balanceuser', name: 'Баланс', password: 'secret12' }, ip);
  assert.equal((await owner('POST', '/api/cloud/topup', { amount: 0 })).status, 400, 'not nothing');
  assert.equal((await owner('POST', '/api/cloud/topup', { amount: 501 })).status, 400, 'not above $500');
  assert.equal((await owner('POST', '/api/cloud/topup', { amount: 10 }, { 'X-Forwarded-For': '77.88.55.88' })).status, 403, 'not from a region the cloud does not serve');
  const { payment } = (await owner('POST', '/api/cloud/topup', { amount: 10 }, ip)).body;
  assert.equal(payment.kind, 'cloud');
  assert.equal(payment.amount, 10);
  assert.equal(payment.currency, 'USD');
  await owner('POST', `/api/payments/${payment.id}/test`);
  let cloud = (await owner('GET', '/api/bootstrap')).body.cloud;
  assert.equal(cloud.balanceUsd, 10);
  assert.ok(cloud.prices.length >= 2);

  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ip }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const hello = await fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '0.5.0', engines: [{ id: 'cloud', label: 'Облако dotop · Claude', ok: true }], workspaces: [{ key: 'b', name: 'app' }], allow: 'edit' }) }).then(response => response.json());
  const call = () => fetch(`${base}/llm/anthropic/v1/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hello.cloud.token}`, 'anthropic-version': '2023-06-01', 'X-Forwarded-For': '178.168.1.1' }, body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 64, messages: [{ role: 'user', content: 'x' }] }) }).then(response => response.json());
  // Each answer of the stand-in costs $0.014 at list price; the free amount here is $0.02.
  await call();
  cloud = (await owner('GET', '/api/bootstrap')).body.cloud;
  assert.equal(cloud.balanceUsd, 10, 'the free amount pays first');
  await call();
  await call();
  cloud = (await owner('GET', '/api/bootstrap')).body.cloud;
  // $0.042 in all: $0.02 free, $0.022 × 1.2 = $0.0264 from the balance.
  assert.equal(cloud.paidUsd, 0.03);
  assert.equal(cloud.balanceUsd, 9.97);
  assert.equal(cloud.usedUsd, 0.02);
  assert.equal(cloud.needsPay, false);
  assert.equal(cloud.topup, true);
  // The top-up sheet's prices: every family of models at our prices, the cheapest Claude for «from».
  assert.deepEqual(cloud.catalog.map(family => family.id), ['claude', 'gpt', 'gemini', 'deepseek']);
  const haiku = cloud.catalog[0].models.find(item => item.name === 'Claude Haiku 5.5');
  assert.deepEqual([haiku.input, haiku.output], [0.12, 0.6], 'list price × 1.2');
  assert.equal(cloud.catalog.find(family => family.id === 'deepseek').ready, false, 'no DeepSeek key of dotop here');
  assert.ok(Array.isArray(cloud.pcs));

  // A trial day is Plus everywhere, the cloud included, but with the small trial amount of it.
  await owner('POST', '/api/plus/trial');
  cloud = (await owner('GET', '/api/bootstrap')).body.cloud;
  assert.equal(cloud.plus, true);
  assert.equal(cloud.plusPaid, false);
  assert.equal(cloud.limitUsd, 0.5, 'the trial amount of the cloud');
  const { payment: plus } = (await owner('POST', '/api/plus')).body;
  await owner('POST', `/api/payments/${plus.id}/test`);
  cloud = (await owner('GET', '/api/bootstrap')).body.cloud;
  assert.equal(cloud.plusPaid, true, 'paid Plus (test payments count here only because the test server says so)');
  assert.equal(cloud.limitUsd, 5);
});

test('site files go compressed with an ETag, and a returning browser gets 304', async () => {
  const first = await new Promise((resolve, reject) => http.get(`${base}/app.js`, { headers: { 'Accept-Encoding': 'br, gzip' } }, response => {
    const chunks = [];
    response.on('data', chunk => chunks.push(chunk));
    response.on('end', () => resolve({ headers: response.headers, size: Buffer.concat(chunks).length }));
  }).on('error', reject));
  assert.equal(first.headers['content-encoding'], 'br');
  const raw = (await readFile(new URL('../src/app.js', import.meta.url))).length;
  assert.ok(first.size < raw / 3, `the bundle goes compressed (${first.size} of ${raw} bytes)`);
  assert.match(first.headers.etag, /^"[\w-]+"$/);
  const again = await fetch(`${base}/app.js`, { headers: { 'If-None-Match': first.headers.etag } });
  assert.equal(again.status, 304, 'nothing changed: nothing sent');
  const plain = await new Promise((resolve, reject) => http.get(`${base}/app.js`, response => { response.resume(); resolve(response.headers); }).on('error', reject));
  assert.equal(plain['content-encoding'], undefined, 'a client that cannot unpack gets the file as is');
  const health = await (await fetch(`${base}/healthz`)).json();
  assert.equal(health.ok, true);
  assert.equal(typeof health.commit, 'string');
});

test('the page at /app is the page at /, cross-origin isolated, and its frames keep its rules', async () => {
  const plain = await fetch(`${base}/`);
  const isolated = await fetch(`${base}/app`);
  assert.equal(isolated.status, 200);
  const html = await isolated.text();
  assert.equal(html, await plain.text(), 'the same page');
  assert.ok(html.indexOf('<script src="/isolate.js"></script>') > 0 && html.indexOf('<script src="/isolate.js"></script>') < html.indexOf('/app.js'), 'the move to /app comes before the app');
  assert.equal(isolated.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(isolated.headers.get('cross-origin-embedder-policy'), 'require-corp');
  assert.equal(plain.headers.get('cross-origin-embedder-policy'), null, 'the page at / is as it was');
  assert.equal(plain.headers.get('cross-origin-opener-policy'), null);
  assert.notEqual(isolated.headers.get('etag'), plain.headers.get('etag'), 'the headers are part of the tag: a cache keeps the two apart');
  const runner = await fetch(`${base}/runner-isolated.html`);
  assert.equal(runner.status, 200);
  assert.match(runner.headers.get('content-security-policy'), /^sandbox allow-scripts;/, 'the same sandbox');
  assert.equal(runner.headers.get('cross-origin-embedder-policy'), 'require-corp');
  assert.equal(runner.headers.get('cross-origin-resource-policy'), 'cross-origin');
  assert.equal(runner.headers.get('x-frame-options'), null);
  assert.equal(await runner.text(), await (await fetch(`${base}/runner.html`)).text());
  assert.equal((await fetch(`${base}/runner.html`)).headers.get('cross-origin-embedder-policy'), null);
  const script = await fetch(`${base}/isolate.js`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);
});

test('Plus reminds before it ends and says when it has ended, once each', async () => {
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'plusremind', name: 'Напомни', password: 'secret12' }, { 'X-Forwarded-For': '10.9.8.1' });
  await owner('POST', '/api/plus/trial');
  const plusNotes = async () => (await owner('GET', '/api/notifications')).body.items.filter(item => item.type.startsWith('plus-'));
  const round = now => owner('POST', '/api/test/remind-plus', { now });
  await round(Date.now());
  assert.equal((await plusNotes()).length, 0, 'a fresh trial day: nothing yet');
  await round(Date.now() + 22 * 3600e3);
  await round(Date.now() + 22.5 * 3600e3);
  let notes = await plusNotes();
  assert.deepEqual(notes.map(item => item.type), ['plus-ending'], 'three hours before the end of a trial day, once');
  assert.match(notes[0].text, /^Плюс закончится через 2 часа/);
  assert.equal(notes[0].url, '/#/plus');
  await round(Date.now() + 25 * 3600e3);
  await round(Date.now() + 26 * 3600e3);
  notes = await plusNotes();
  assert.deepEqual(notes.map(item => item.type), ['plus-ended', 'plus-ending'], 'and once when it has ended');
});

test('behind CloudFront the session cookie is Secure and the viewer address is the one limited', async () => {
  const register = (handle, headers) => fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ handle, name: 'Облако', password: 'secret12' }) });
  const viaCloudFront = await register('cfsecure', { 'CloudFront-Forwarded-Proto': 'https', 'CloudFront-Viewer-Address': '203.0.113.7:51234' });
  assert.equal(viaCloudFront.status, 200);
  assert.match(viaCloudFront.headers.get('set-cookie'), /; Secure/);
  const plain = await register('cfplain', { 'X-Forwarded-For': '10.9.8.2' });
  assert.equal(plain.status, 200);
  assert.doesNotMatch(plain.headers.get('set-cookie'), /Secure/);
  // A made-up X-Forwarded-For on every try must not reset the sign-in limit of one viewer.
  const statuses = [];
  for (let attempt = 0; attempt < 22; attempt += 1) {
    const response = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': '198.51.100.23:40000', 'X-Forwarded-For': `10.77.0.${attempt}` }, body: JSON.stringify({ handle: 'cfsecure', password: 'wrong-pass' }) });
    statuses.push(response.status);
  }
  assert.equal(statuses.at(-1), 429);
});

// The real agent against this server: a new project from the guide, commit times and the repository link.
test('the agent: «Новый проект» makes a folder and runs the first task; git reports times and the repository', async t => {
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); } catch { t.skip('git is not installed'); return; }
  const home = await mkdtemp(path.join(os.tmpdir(), 'prostim-agent-'));
  const existing = path.join(home, 'existing');
  await mkdir(existing);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=QA', '-c', 'user.email=qa@example.test', ...args], { cwd: existing, stdio: 'ignore' });
  git('init', '-q');
  execFileSync('git', ['remote', 'add', 'origin', 'https://qa:secret-token@github.com/qa-example/game.git'], { cwd: existing });
  await writeFile(path.join(existing, 'README.md'), '# Игра\n');
  git('add', 'README.md');
  git('commit', '-q', '-m', 'Первая версия');
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'agentowner', name: 'Агент', password: 'secret12' }, { 'X-Forwarded-For': '10.5.0.1' });
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const agent = spawn(process.execPath, [path.join(root, 'agent/prostim-agent.mjs'), '--server', base, '--code', code, '--dir', existing, '--allow', 'edit', '--name', 'Тест'], { env: { ...process.env, HOME: home, PROSTIM_AGENT_CONFIG: path.join(home, '.prostim', 'agent.json') }, stdio: 'ignore' });
  const until = async (check, label) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const value = await check();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error(`timed out: ${label}`);
  };
  try {
    const folder = await until(async () => (await owner('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'existing'), 'agent online');
    assert.equal(folder.device.version, /const VERSION = '([\d.]+)'/.exec(await readFile(path.join(root, 'agent/prostim-agent.mjs'), 'utf8'))[1]);
    assert.equal(folder.remote, 'https://github.com/qa-example/game', 'the repository comes without the login and the token');
    const report = (await owner('GET', `/api/workspaces/${folder.id}/git`)).body;
    assert.equal(report.remote, 'https://github.com/qa-example/game');
    assert.ok(report.log[0].at > 1700000000, 'commits carry their time in seconds');
    const made = await owner('POST', `/api/devices/${folder.device.id}/projects`, { name: 'Ровер на Марсе', idea: 'Марсоход собирает образцы', category: 'games', stack: 'Phaser' });
    assert.equal(made.status, 200);
    assert.equal(made.body.task, null, 'nothing is sent to the AI: the person writes the first task');
    const dir = path.join(home, 'prostim-projects', 'Rover-na-Marse');
    assert.match(await readFile(path.join(dir, 'README.md'), 'utf8'), /^# Ровер на Марсе\n\nМарсоход собирает образцы\n\nНа чём: Phaser\n/);
    assert.ok((await stat(path.join(dir, '.git'))).isDirectory(), 'a fresh Git repository');
    const detail = (await owner('GET', `/api/workspaces/${made.body.workspaceId}`)).body.workspace;
    assert.deepEqual([detail.guide.title, detail.guide.stack, detail.tasks.length], ['Ровер на Марсе', 'Phaser', 0]);
    // Only a name: the description is optional.
    const again = await owner('POST', `/api/devices/${folder.device.id}/projects`, { name: 'Ровер на Марсе', category: 'games' });
    assert.equal(again.status, 200);
    await stat(path.join(home, 'prostim-projects', 'Rover-na-Marse-2'));
  } finally {
    agent.kill('SIGTERM');
    await rm(home, { recursive: true, force: true });
  }
});

test('engines of a computer: all of them are kept, and an agent without the cloud is told to update', async () => {
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'engowner', name: 'Движки', password: 'secret12' }, { 'X-Forwarded-For': '10.4.0.1' });
  const claimFor = async () => {
    const { code } = (await owner('POST', '/api/devices/pair-code')).body;
    return fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.4.0.9' }, body: JSON.stringify({ code, name: 'Mac' }) }).then(response => response.json());
  };
  const hello = (token, body) => fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(response => response.json());
  const old = await claimFor();
  const oldMap = await hello(old.token, { version: '0.4.0', engines: [{ id: 'claude', label: 'Claude Code', ok: false, note: 'Не выполнен вход' }, { id: 'codex', label: 'Codex', ok: true }, { id: 'demo', label: 'Демо', ok: true }], workspaces: [{ key: 'a', name: 'a' }] });
  const view = id => owner('GET', '/api/workspaces').then(result => result.body.workspaces.find(item => item.id === id).device);
  const oldDevice = await view(oldMap.workspaces.a);
  assert.deepEqual(oldDevice.engines.map(engine => engine.id), ['claude', 'codex', 'demo', 'cloud', 'cloud-gpt', 'cloud-deepseek', 'cloud-gemini', 'cloud-custom'], 'the cloud is listed even when the agent does not know it');
  assert.match(oldDevice.engines.find(engine => engine.id === 'cloud-deepseek').note, /Обнови агент/, 'DeepSeek needs the agent with its own loop');
  assert.match(oldDevice.engines.find(engine => engine.id === 'cloud').note, /Обнови агент на компьютере до \d+\.\d+\.\d+/);
  assert.equal(oldDevice.engines.find(engine => engine.id === 'cloud').ok, false);
  const fresh = await claimFor();
  const five = [{ id: 'cloud', label: 'Облако · Claude', ok: true }, { id: 'codex', label: 'Codex', ok: true }, { id: 'cloud-gpt', label: 'Облако · GPT', ok: true }, { id: 'demo', label: 'Демо', ok: true }, { id: 'claude', label: 'Claude Code', ok: true }];
  const freshMap = await hello(fresh.token, { version: '0.6.0', engines: five, workspaces: [{ key: 'b', name: 'b' }] });
  const freshDevice = await view(freshMap.workspaces.b);
  assert.deepEqual(freshDevice.engines.map(engine => engine.id).slice(0, 5), ['cloud', 'codex', 'cloud-gpt', 'demo', 'claude'], 'the fifth engine is no longer dropped');
  assert.equal(freshDevice.engines.find(engine => engine.id === 'claude').ok, true);
  assert.match((await owner('GET', '/api/bootstrap')).body.config.agent, /^\d+\.\d+\.\d+$/, 'the site knows the newest agent');
});

// The real agent, already paired: the claim goes from an address of its own, since the sign-in limit of
// 127.0.0.1 is shared by every test that signs up without one and may be spent by the time a test runs.
let pairedAgents = 0;
async function pairedAgent(owner, home, args, env = {}) {
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  pairedAgents += 1;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.8.${pairedAgents}.9` }, body: JSON.stringify({ code, name: 'Агент' }) }).then(response => response.json());
  assert.ok(claim.token, JSON.stringify(claim));
  const configFile = path.join(home, '.prostim', 'agent.json');
  await mkdir(path.dirname(configFile), { recursive: true });
  await writeFile(configFile, JSON.stringify({ server: base, token: claim.token, deviceId: claim.deviceId, owner: claim.owner, workspaces: [] }));
  return spawn(process.execPath, [path.join(root, 'agent/prostim-agent.mjs'), ...args], { env: { ...process.env, HOME: home, PROSTIM_AGENT_CONFIG: configFile, ...env }, stdio: 'ignore' });
}

// Stand-ins for Claude Code and Codex: they answer the agent's questions, run a sign-in the way the real
// programs do (a link, then a code typed in / confirmed elsewhere) and write down how a task called them.
const fakeClaude = `#!/usr/bin/env node
const fs = require('fs'); const path = require('path');
const dir = process.env.FAKE_DIR; const signed = path.join(dir, 'claude-signed'); const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('2.1.332 (Claude Code)'); process.exit(0); }
if (args[0] === '--help') { console.log('  --effort <level>  Effort level\\n  --model <model>  Model'); process.exit(0); }
if (args[0] === 'auth' && args[1] === 'status') { console.log(JSON.stringify({ loggedIn: fs.existsSync(signed) })); process.exit(0); }
if (args[0] === 'auth' && args[1] === 'logout') { fs.rmSync(signed, { force: true }); process.exit(0); }
if (args[0] === 'auth' && args[1] === 'login') {
  process.stdout.write("Opening browser to sign in…\\nIf the browser didn't open, visit:\\nhttps://claude.ai/oauth/authorize?code=true&state=s1\\nPaste code here if prompted > ");
  let input = '';
  process.stdin.on('data', chunk => {
    input += chunk;
    if (!input.includes('\\n')) return;
    const code = input.trim(); input = '';
    if (code === 'good-code#s1') { fs.writeFileSync(signed, '1'); console.log('Login successful.'); process.exit(0); }
    process.stdout.write('OAuth login failed: invalid code\\nPaste code here if prompted > ');
  });
  return;
}
fs.writeFileSync(path.join(dir, 'claude-args.json'), JSON.stringify(args));
console.log(JSON.stringify({ type: 'system', subtype: 'init', model: 'claude-opus-5-5', session_id: 's-claude' }));
console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Готово', num_turns: 2, session_id: 's-claude' }));
`;
const fakeCodex = `#!/usr/bin/env node
const fs = require('fs'); const path = require('path');
const dir = process.env.FAKE_DIR; const signed = path.join(dir, 'codex-signed'); const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('codex-cli 0.172.0'); process.exit(0); }
if (args[0] === 'login' && args[1] === 'status') { console.log(fs.existsSync(signed) ? 'Logged in using ChatGPT' : 'Not logged in'); process.exit(0); }
if (args[0] === 'logout') { fs.rmSync(signed, { force: true }); process.exit(0); }
if (args[0] === 'login' && args[1] === '--device-auth') {
  console.log('\\x1b[90mFollow these steps\\x1b[0m\\n1. Open this link\\n   \\x1b[94mhttps://auth.openai.com/codex/device\\x1b[0m\\n2. Enter this one-time code\\n   \\x1b[94mQ7RT-K2M9X\\x1b[0m');
  setTimeout(() => { fs.writeFileSync(signed, '1'); process.exit(0); }, 600);
  return;
}
fs.writeFileSync(path.join(dir, 'codex-args.json'), JSON.stringify(args));
console.log(JSON.stringify({ type: 'thread.started', thread_id: 't-codex' }));
console.log(JSON.stringify({ type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: 'Готово' } }));
console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 10, output_tokens: 5 } }));
`;

test('the agent on a cloud computer: own Claude and ChatGPT sign-in from the site, the chosen model and reasoning reach the program', async t => {
  if (process.platform === 'win32') { t.skip('stand-in programs are scripts with a shebang'); return; }
  const home = await mkdtemp(path.join(os.tmpdir(), 'prostim-box-'));
  const project = path.join(home, 'game');
  const fakes = path.join(home, 'fakes');
  const codexHome = path.join(home, '.codex');
  await mkdir(project);
  await mkdir(fakes);
  await mkdir(codexHome);
  await writeFile(path.join(fakes, 'claude'), fakeClaude, { mode: 0o755 });
  await writeFile(path.join(fakes, 'codex'), fakeCodex, { mode: 0o755 });
  await writeFile(path.join(codexHome, 'config.toml'), 'model = "gpt-sol"\nmodel_reasoning_effort = "low"\n\n[tui]\nmodel = "ignored"\n');
  await writeFile(path.join(codexHome, 'models_cache.json'), JSON.stringify({ models: [
    { slug: 'gpt-terra', display_name: 'GPT Terra', visibility: 'list', priority: 2, supported_reasoning_levels: [{ effort: 'low' }, { effort: 'medium' }, { effort: 'high' }] },
    { slug: 'gpt-sol', display_name: 'GPT Sol', visibility: 'list', priority: 1, supported_reasoning_levels: [{ effort: 'low' }, { effort: 'medium' }, { effort: 'high' }, { effort: 'xhigh' }, { effort: 'max' }, { effort: 'ultra' }, { effort: 'turbo' }] },
    { slug: 'openai/gpt-luna', display_name: 'Luna', visibility: 'list', priority: 3, supported_reasoning_levels: [{ effort: 'low' }] },
    { slug: 'gpt-hidden', display_name: 'Hidden', visibility: 'hide', priority: 0 }
  ] }));
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'boxowner', name: 'Облако', password: 'secret12' }, { 'X-Forwarded-For': '10.6.0.1' });
  const agent = await pairedAgent(owner, home, ['--dir', project, '--allow', 'edit', '--name', 'Облачный ПК'], { PROSTIM_CLAUDE: path.join(fakes, 'claude'), PROSTIM_CODEX: path.join(fakes, 'codex'), CODEX_HOME: codexHome, CLAUDE_CONFIG_DIR: path.join(home, '.claude'), FAKE_DIR: fakes, DOTOP_BOX: 'b-test' });
  const until = async (check, label) => {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const value = await check();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error(`timed out: ${label}`);
  };
  const folder = () => owner('GET', '/api/workspaces').then(result => result.body.workspaces?.find(item => item.device?.online && item.name === 'game'));
  const engineOf = async id => (await folder())?.device.engines.find(engine => engine.id === id);
  try {
    const first = await until(folder, 'agent online');
    const deviceId = first.device.id;
    const claude = first.device.engines.find(engine => engine.id === 'claude');
    assert.equal(claude.ok, false);
    assert.equal(claude.login, true, 'a cloud computer offers the sign-in');
    assert.match(claude.note, /Свои аккаунты/);
    assert.deepEqual(claude.models.map(model => model.id), ['fable', 'opus', 'sonnet', 'haiku']);
    assert.deepEqual(claude.efforts, ['low', 'medium', 'high', 'xhigh', 'max'], 'this Claude Code takes --effort');
    const codex = first.device.engines.find(engine => engine.id === 'codex');
    assert.deepEqual(codex.models.map(model => model.id), ['gpt-sol', 'gpt-terra', 'openai/gpt-luna'], 'the cached models by priority, hidden ones left out, a provider\'s «/» kept');
    assert.deepEqual(codex.models[0].efforts, ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], 'Codex has «ultra»; levels the site does not know are dropped');
    assert.equal(codex.models[0].default, true, 'the first model of the list is what Codex runs by itself');
    assert.equal(codex.model, 'gpt-sol');
    assert.equal(codex.effort, 'low', 'what config.toml says, not a [section] below');

    // Claude: the link of claude.ai, then the code from that page; a wrong code says so and the sign-in waits on.
    const started = await owner('POST', `/api/devices/${deviceId}/sign-in`, { engine: 'claude' });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.url, 'https://claude.ai/oauth/authorize?code=true&state=s1');
    assert.equal(started.body.needsCode, true);
    const wrong = await owner('POST', `/api/devices/${deviceId}/sign-in/code`, { code: 'bad-code#s1' });
    assert.equal(wrong.status, 422);
    assert.match(wrong.body.error, /OAuth login failed: invalid code/);
    const right = await owner('POST', `/api/devices/${deviceId}/sign-in/code`, { code: 'good-code#s1' });
    assert.equal(right.status, 200, JSON.stringify(right.body));
    const signedClaude = await until(async () => { const engine = await engineOf('claude'); return engine?.ok ? engine : null; }, 'claude signed in');
    assert.equal(signedClaude.label, 'Claude Code · твой аккаунт');
    assert.equal(signedClaude.account, true);

    // Codex: a link and a one-time code to enter on OpenAI's page; the program finishes by itself.
    const device = await owner('POST', `/api/devices/${deviceId}/sign-in`, { engine: 'codex' });
    assert.equal(device.status, 200, JSON.stringify(device.body));
    assert.equal(device.body.url, 'https://auth.openai.com/codex/device');
    assert.equal(device.body.code, 'Q7RT-K2M9X');
    await until(async () => (await engineOf('codex'))?.ok, 'codex signed in');

    // Tasks: the chosen model and level go to the program; one it did not list is not passed on.
    const workspaceId = first.id;
    // Each of these tasks starts a chat of its own, named after it.
    const taskDone = async taskId => until(async () => {
      const view = (await owner('GET', `/api/workspaces/${workspaceId}?chat=${taskId}`)).body.workspace;
      const task = view.tasks.find(item => item.id === taskId);
      return ['done', 'error'].includes(task?.status) ? task : null;
    }, `task ${taskId}`);
    const claudeTask = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Сделай меню', mode: 'edit', engine: 'claude', model: 'opus', effort: 'max' });
    assert.equal(claudeTask.body.task.model, 'opus');
    assert.equal((await taskDone(claudeTask.body.task.id)).status, 'done');
    const claudeArgs = JSON.parse(await readFile(path.join(fakes, 'claude-args.json'), 'utf8'));
    assert.deepEqual(claudeArgs.slice(claudeArgs.indexOf('--model'), claudeArgs.indexOf('--model') + 4), ['--model', 'opus', '--effort', 'max']);
    const codexTask = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Поправь баг', mode: 'edit', engine: 'codex', model: 'gpt-terra', effort: 'medium' });
    assert.equal((await taskDone(codexTask.body.task.id)).status, 'done');
    const codexArgs = JSON.parse(await readFile(path.join(fakes, 'codex-args.json'), 'utf8'));
    assert.ok(codexArgs.includes('model="gpt-terra"') && codexArgs.includes('model_reasoning_effort="medium"'), codexArgs.join(' '));
    const slashTask = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Ещё', mode: 'edit', engine: 'codex', model: 'openai/gpt-luna', effort: 'low' });
    assert.equal((await taskDone(slashTask.body.task.id)).status, 'done');
    assert.ok(JSON.parse(await readFile(path.join(fakes, 'codex-args.json'), 'utf8')).includes('model="openai/gpt-luna"'), 'a model named with «/» reaches Codex');
    const odd = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'x', mode: 'edit', engine: 'codex', model: 'gpt"; rm -rf /', effort: 'xhigh' });
    assert.equal(odd.body.task.model, '', 'only a model the agent listed');
    assert.equal(odd.body.task.effort, 'xhigh', 'Codex as configured may run any level');
    const tooHigh = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'y', mode: 'edit', engine: 'codex', model: 'gpt-terra', effort: 'max' });
    assert.equal(tooHigh.body.task.effort, '', 'GPT Terra has no «max»');
    await taskDone(odd.body.task.id);
    await taskDone(tooHigh.body.task.id);

    // A picture with the task: Codex gets it with -i (the prompt after --), Claude Code finds its path in the task.
    const picture = await owner('POST', '/api/files', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'), { 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent('макет.png') });
    assert.equal(picture.body.kind, 'image', JSON.stringify(picture.body));
    const shown = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Сделай как на макете', mode: 'edit', engine: 'codex', attachments: [picture.body.id] });
    assert.equal((await taskDone(shown.body.task.id)).status, 'done');
    const withPicture = JSON.parse(await readFile(path.join(fakes, 'codex-args.json'), 'utf8'));
    const at = withPicture.indexOf('-i');
    assert.ok(at > 0 && /\.prostim\/inbox\/\w+-макет\.png$/.test(withPicture[at + 1]), withPicture.join(' '));
    assert.equal(withPicture.at(-2), '--', 'the prompt is not taken for one more picture');
    assert.match(withPicture.at(-1), /^Сделай как на макете\n\nК задаче приложены файлы, они лежат в папке проекта:\n- \.prostim\/inbox\/\w+-макет\.png \(изображение\)/);
    const claudeShown = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Посмотри макет', mode: 'edit', engine: 'claude', attachments: [picture.body.id] });
    assert.equal((await taskDone(claudeShown.body.task.id)).status, 'done');
    assert.match(JSON.parse(await readFile(path.join(fakes, 'claude-args.json'), 'utf8'))[1], /- \.prostim\/inbox\/\w+-макет\.png \(изображение\)/);

    // Out again: the program forgets the account, the site shows the sign-in once more.
    assert.equal((await owner('POST', `/api/devices/${deviceId}/sign-out`, { engine: 'claude' })).status, 200);
    await until(async () => (await engineOf('claude'))?.ok === false, 'claude signed out');
    const stranger = client();
    await stranger('POST', '/api/auth/register', { handle: 'boxstranger', name: 'Чужой', password: 'secret12' }, { 'X-Forwarded-For': '10.6.0.2' });
    assert.equal((await stranger('POST', `/api/devices/${deviceId}/sign-in`, { engine: 'claude' })).status, 404, 'only the owner');
  } finally {
    agent.kill('SIGTERM');
    await rm(home, { recursive: true, force: true });
  }
});

test('the agent sends how much the project weighs: every file, with node_modules and .git named on their own', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'prostim-size-'));
  const project = path.join(home, 'heavy');
  await mkdir(path.join(project, 'src'), { recursive: true });
  await mkdir(path.join(project, 'node_modules', 'lib'), { recursive: true });
  await writeFile(path.join(project, 'src', 'main.js'), 'x'.repeat(1000));
  await writeFile(path.join(project, 'node_modules', 'lib', 'index.js'), 'y'.repeat(5000));
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'sizeowner', name: 'Вес', password: 'secret12' }, { 'X-Forwarded-For': '10.6.0.7' });
  const agent = await pairedAgent(owner, home, ['--dir', project, '--allow', 'read']);
  try {
    let folder = null;
    for (let attempt = 0; attempt < 120 && !folder; attempt += 1) {
      folder = (await owner('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'heavy');
      if (!folder) await new Promise(resolve => setTimeout(resolve, 150));
    }
    assert.ok(folder, 'agent online');
    const tree = (await owner('GET', `/api/workspaces/${folder.id}/tree`)).body;
    assert.deepEqual(tree.entries.map(entry => entry.path), ['src', 'src/main.js'], 'the list leaves node_modules out');
    assert.equal(tree.size.bytes, 6000, 'the weight counts it');
    assert.equal(tree.size.files, 2);
    assert.equal(tree.size.partial, false);
    assert.deepEqual(tree.size.heavy, [['node_modules', 5000]]);
  } finally {
    agent.kill('SIGTERM');
    await rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
});

// A stand-in Claude Code that shows pictures: one saved in .prostim/outbox, one a browser tool returned, and one
// Read returned (a file of the project — not shown again).
const fakeShooter = `#!/usr/bin/env node
const fs = require('fs'); const path = require('path'); const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('2.1.332 (Claude Code)'); process.exit(0); }
if (args[0] === '--help') { console.log('  --effort <level>'); process.exit(0); }
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
fs.writeFileSync(path.join(process.env.FAKE_DIR, 'shooter-args.json'), JSON.stringify(args));
const png = Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001', 'hex');
fs.mkdirSync('.prostim/outbox', { recursive: true });
fs.writeFileSync('.prostim/outbox/menu.png', png);
fs.writeFileSync('.prostim/outbox/notes.txt', 'not a picture');
const out = value => console.log(JSON.stringify(value));
const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } };
out({ type: 'system', subtype: 'init', model: 'claude-opus-5-5', session_id: 's-shot' });
out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__playwright__browser_take_screenshot', input: {} }, { type: 'tool_use', id: 't2', name: 'Read', input: { file_path: 'art.png' } }] } });
out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [image] }, { type: 'tool_result', tool_use_id: 't2', content: [image] }] } });
setTimeout(() => out({ type: 'result', subtype: 'success', is_error: false, result: 'Вот как выглядит меню', num_turns: 2, session_id: 's-shot' }), 400);
`;

test('the AI shows pictures in the task: from .prostim/outbox and from a browser tool, seen only by people of the task', async t => {
  if (process.platform === 'win32') { t.skip('stand-in programs are scripts with a shebang'); return; }
  const home = await mkdtemp(path.join(os.tmpdir(), 'prostim-shots-'));
  const project = path.join(home, 'game');
  await mkdir(project);
  await writeFile(path.join(home, 'claude'), fakeShooter, { mode: 0o755 });
  // A Codex that answers at once: a real one on the machine can take long to start while other tests run.
  await writeFile(path.join(home, 'codex'), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "codex-cli 0.0.0"; else echo "Not logged in"; fi\n', { mode: 0o755 });
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'shotowner', name: 'Скрины', password: 'secret12' }, { 'X-Forwarded-For': '10.6.2.1' });
  const agent = await pairedAgent(owner, home, ['--dir', project, '--allow', 'edit', '--name', 'Скрины'], { PROSTIM_CLAUDE: path.join(home, 'claude'), PROSTIM_CODEX: path.join(home, 'codex'), CLAUDE_CONFIG_DIR: path.join(home, '.claude'), FAKE_DIR: home });
  const until = async (check, label) => {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const value = await check();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error(`timed out: ${label}`);
  };
  try {
    const folder = await until(async () => (await owner('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'game' && item.device.engines.some(engine => engine.id === 'claude' && engine.ok)), 'agent online');
    const made = await owner('POST', `/api/workspaces/${folder.id}/tasks`, { prompt: 'Покажи меню', mode: 'edit', engine: 'claude' });
    const task = await until(async () => {
      const found = (await owner('GET', `/api/workspaces/${folder.id}?chat=${made.body.task.chatId}`)).body.workspace.tasks.find(item => item.id === made.body.task.id);
      return found?.status === 'done' ? found : null;
    }, 'task done');
    const images = task.events.filter(event => event.kind === 'image');
    assert.deepEqual(images.map(event => event.name).sort(), ['menu.png', 'screenshot-1.png'], 'the outbox file and the browser screenshot, not the file Read looked at');
    assert.ok(!task.events.some(event => event.kind === 'notice' && /notes\.txt/.test(event.text)), 'a text file in the outbox is left alone');
    const args = JSON.parse(await readFile(path.join(home, 'shooter-args.json'), 'utf8'));
    assert.match(args[args.indexOf('--append-system-prompt') + 1], /\.prostim\/outbox/, 'Claude Code is told where to put pictures');
    assert.ok((await stat(path.join(project, '.prostim', 'shots'))).isDirectory(), 'the sent picture is kept in .prostim/shots');
    await assert.rejects(stat(path.join(project, '.prostim', 'outbox', 'menu.png')), 'and is gone from the outbox');
    assert.equal((await owner('GET', `/api/shots/${images[0].id}`)).status, 200, 'the owner sees it');
    const stranger = client();
    await stranger('POST', '/api/auth/register', { handle: 'shotstranger', name: 'Чужой', password: 'secret12' }, { 'X-Forwarded-For': '10.6.2.2' });
    assert.equal((await stranger('GET', `/api/shots/${images[0].id}`)).status, 404, 'not for people outside the task');
    assert.equal((await fetch(`${base}/uploads/${images[0].id}`)).status, 404, 'and not as a public upload');
  } finally {
    agent.kill('SIGTERM');
    await rm(home, { recursive: true, force: true });
  }
});

test('the screen of a computer with a desktop: the page and the agent meet on the site, bytes pass both ways', async t => {
  if (process.platform === 'win32') { t.skip('stand-in programs are scripts with a shebang'); return; }
  const net = await import('node:net');
  // A stand-in VNC server on the computer: it greets like RFB and answers every message with «echo:» and it.
  const vnc = net.createServer(socket => { socket.write('RFB 003.008\n'); socket.on('data', data => socket.write(Buffer.concat([Buffer.from('echo:'), data]))); });
  await new Promise(resolve => vnc.listen(0, '127.0.0.1', resolve));
  const home = await mkdtemp(path.join(os.tmpdir(), 'prostim-screen-'));
  const project = path.join(home, 'game');
  await mkdir(project);
  await writeFile(path.join(home, 'claude'), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; elif [ "$1" = "auth" ]; then echo "{\\"loggedIn\\":false}"; fi\n', { mode: 0o755 });
  await writeFile(path.join(home, 'codex'), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "codex-cli 0.0.0"; else echo "Not logged in"; fi\n', { mode: 0o755 });
  const signUp = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.6.3.1' }, body: JSON.stringify({ handle: 'screenowner', name: 'Экран', password: 'secret12' }) });
  const cookie = signUp.headers.get('set-cookie').split(';')[0];
  const owner = async (method, url, body) => { const response = await fetch(`${base}${url}`, { method, headers: { Cookie: cookie, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }); return { status: response.status, body: await response.json().catch(() => ({})) }; };
  const agent = await pairedAgent(owner, home, ['--dir', project, '--allow', 'edit', '--name', 'С экраном'], { PROSTIM_CLAUDE: path.join(home, 'claude'), PROSTIM_CODEX: path.join(home, 'codex'), DOTOP_SCREEN_PORT: String(vnc.address().port) });
  const until = async (check, label) => {
    for (let attempt = 0; attempt < 120; attempt += 1) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 150)); }
    throw new Error(`timed out: ${label}`);
  };
  const open = (deviceId, headers) => new Promise(resolve => {
    const socket = new WebSocket(`${base.replace('http', 'ws')}/api/devices/${deviceId}/screen`, { headers });
    socket.binaryType = 'arraybuffer';
    const got = [];
    socket.onmessage = event => got.push(Buffer.from(event.data).toString());
    socket.onopen = () => resolve({ socket, got, ok: true });
    socket.onerror = () => resolve({ socket, got, ok: false });
  });
  try {
    const folder = await until(async () => (await owner('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'game'), 'agent online');
    const deviceId = folder.device.id;
    const page = await open(deviceId, { Cookie: cookie, Origin: base });
    assert.equal(page.ok, true, 'the owner opens the screen');
    await until(() => page.got.includes('RFB 003.008\n'), 'the VNC greeting came through the agent');
    page.socket.send(new TextEncoder().encode('кадр'));
    await until(() => page.got.includes('echo:кадр'), 'and the answer to the page');
    page.socket.close();
    const signOther = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.6.3.2' }, body: JSON.stringify({ handle: 'screenstranger', name: 'Чужой', password: 'secret12' }) });
    const stranger = await open(deviceId, { Cookie: signOther.headers.get('set-cookie').split(';')[0], Origin: base });
    assert.equal(stranger.ok, false, 'not for someone else');
    const elsewhere = await open(deviceId, { Cookie: cookie, Origin: 'https://evil.example' });
    assert.equal(elsewhere.ok, false, 'not from another site with the owner\'s cookie');
  } finally {
    agent.kill('SIGTERM');
    vnc.close();
    await rm(home, { recursive: true, force: true });
  }
});

test('an older agent updates itself from the site between tasks and comes back as the new one', async t => {
  if (process.platform === 'win32') { t.skip('stand-in programs are scripts with a shebang'); return; }
  const home = await mkdtemp(path.join(os.tmpdir(), 'prostim-update-'));
  const project = path.join(home, 'game');
  await mkdir(project);
  const latest = /const VERSION = '([\d.]+)'/.exec(await readFile(path.join(root, 'agent/prostim-agent.mjs'), 'utf8'))[1];
  const old = path.join(home, 'prostim-agent.mjs');
  await writeFile(old, (await readFile(path.join(root, 'agent/prostim-agent.mjs'), 'utf8')).replace(`const VERSION = '${latest}'`, "const VERSION = '0.0.1'"));
  await writeFile(path.join(home, 'claude'), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.1.0 (Claude Code)"; elif [ "$1" = "auth" ]; then echo "{\\"loggedIn\\":false}"; fi\n', { mode: 0o755 });
  await writeFile(path.join(home, 'codex'), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "codex-cli 0.0.0"; else echo "Not logged in"; fi\n', { mode: 0o755 });
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'updateowner', name: 'Обновление', password: 'secret12' }, { 'X-Forwarded-For': '10.6.4.1' });
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.8.200.9' }, body: JSON.stringify({ code, name: 'Старый' }) }).then(response => response.json());
  const configFile = path.join(home, '.prostim', 'agent.json');
  await mkdir(path.dirname(configFile), { recursive: true });
  await writeFile(configFile, JSON.stringify({ server: base, token: claim.token, deviceId: claim.deviceId, workspaces: [] }));
  const agent = spawn(process.execPath, [old, '--dir', project, '--allow', 'edit'], { env: { ...process.env, HOME: home, PROSTIM_AGENT_CONFIG: configFile, PROSTIM_CLAUDE: path.join(home, 'claude'), PROSTIM_CODEX: path.join(home, 'codex'), PROSTIM_NO_UPDATE: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  agent.stdout.on('data', chunk => { said += chunk; });
  agent.stderr.on('data', chunk => { said += chunk; });
  try {
    for (let attempt = 0; attempt < 160; attempt += 1) {
      const device = (await owner('GET', '/api/workspaces')).body.workspaces?.find(item => item.name === 'game')?.device;
      if (device?.online && device.version === latest) break;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    const device = (await owner('GET', '/api/workspaces')).body.workspaces?.find(item => item.name === 'game')?.device;
    assert.equal(device?.version, latest, `the agent came back as the newest one; it said:\n${said}`);
    assert.equal(device.online, true);
    assert.match(await readFile(old, 'utf8'), new RegExp(`const VERSION = '${latest.replace(/\./g, '\\.')}'`), 'its file was replaced in place');
  } finally {
    agent.kill('SIGTERM');
    await rm(home, { recursive: true, force: true });
  }
});

test('a sign-in from the site is refused on an ordinary computer', async () => {
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'plainpc', name: 'Мак', password: 'secret12' }, { 'X-Forwarded-For': '10.6.1.1' });
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.6.1.2' }, body: JSON.stringify({ code, name: 'Mac' }) }).then(response => response.json());
  await fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '0.9.0', engines: [{ id: 'claude', label: 'Claude Code', ok: false, note: 'Не выполнен вход', models: [{ id: 'opus', name: 'Opus' }, { id: 'bad id', name: 'x' }], efforts: ['low', 'turbo'] }], workspaces: [{ key: 'p', name: 'p' }] }) });
  const refused = await owner('POST', `/api/devices/${claim.deviceId}/sign-in`, { engine: 'claude' });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /только на облачном ПК/);
  const engine = (await owner('GET', '/api/workspaces')).body.workspaces.find(item => item.device?.id === claim.deviceId).device.engines.find(item => item.id === 'claude');
  assert.deepEqual(engine.models.map(model => model.id), ['opus'], 'a model name that could break a command line is dropped');
  assert.deepEqual(engine.efforts, ['low']);
  assert.equal(engine.login, undefined);
});

// Last on purpose: running out of money pauses the cloud on our key for everyone for a while.
test('cloud per task: the chosen model and level of reasoning, what the task cost, and a pause when money ran out', async () => {
  const owner = client();
  await owner('POST', '/api/auth/register', { handle: 'modelowner', name: 'Модели', password: 'secret12' }, { 'X-Forwarded-For': '10.3.0.1' });
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.3.0.2' }, body: JSON.stringify({ code, name: 'Mac' }) }).then(response => response.json());
  const hello = await fetch(`${base}/api/agent/hello`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '0.7.0', engines: [{ id: 'cloud', label: 'Облако · Claude', ok: true }, { id: 'cloud-gpt', label: 'Облако · GPT', ok: true }], workspaces: [{ key: 'm', name: 'm' }], allow: 'edit' }) }).then(response => response.json());
  const workspaceId = hello.workspaces.m;
  const made = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Сделай меню', mode: 'edit', engine: 'cloud', model: 'claude-sonnet-5-5', effort: 'high' });
  assert.equal(made.body.task.model, 'claude-sonnet-5-5');
  assert.equal(made.body.task.effort, 'high');
  const odd = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'x', mode: 'edit', engine: 'cloud', model: 'claude-fable-5-2', effort: 'turbo' });
  assert.equal(odd.body.task.model, '', 'only the cloud models');
  assert.equal(odd.body.task.effort, '', 'only known levels');
  const call = (text, modelId = 'claude-opus-5-5') => fetch(`${base}/llm/anthropic/v1/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hello.cloud.token}~${made.body.task.id}`, 'anthropic-version': '2023-06-01', 'X-Forwarded-For': '178.168.1.1' }, body: JSON.stringify({ model: modelId, max_tokens: 64, messages: [{ role: 'user', content: text }] }) });
  assert.equal((await call('x')).status, 200);
  assert.equal(anthropicCalls.at(-1).body.model, 'claude-sonnet-5-5', 'the task chose Sonnet');
  assert.equal(anthropicCalls.at(-1).body.output_config.effort, 'high');
  await (await call('кратко', 'claude-3-5-haiku-latest')).json();
  assert.equal(anthropicCalls.at(-1).body.model, 'claude-haiku-5-5', 'background calls stay on Haiku');
  assert.equal(anthropicCalls.at(-1).body.output_config, undefined);
  const task = (await owner('GET', `/api/workspaces/${workspaceId}?chat=${made.body.task.chatId}`)).body.workspace.tasks.find(item => item.id === made.body.task.id);
  assert.equal(task.cloud.requests, 2);
  assert.ok(task.cloud.usd > 0, 'the task knows what it cost');
  const sheet = (await owner('GET', '/api/cloud')).body.cloud;
  assert.deepEqual(sheet.models.map(item => item.id), ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
  assert.ok(sheet.models[0].input > 4, 'our price per million is above the list price');
  assert.ok(sheet.usage.some(line => line.id === 'claude-sonnet-5-5' && line.requests === 1 && line.input === 1000));
  assert.equal(sheet.tasks[0].id, made.body.task.id);
  // The spending dashboard's «by project»: the month's task spend summed per folder.
  const folderLine = sheet.projects.find(line => line.workspaceId === workspaceId);
  assert.equal(folderLine.tasks, 1);
  assert.ok(Math.abs(folderLine.usd - task.cloud.usd) < 1e-4, `the project costs what its tasks cost: ${folderLine.usd} vs ${task.cloud.usd}`);
  assert.ok(folderLine.folder, 'the project comes with its folder name');
  const broke = await call('NO_CREDIT');
  assert.equal(broke.status, 400);
  assert.equal((await owner('GET', `/api/workspaces/${workspaceId}?chat=${made.body.task.chatId}`)).body.workspace.tasks.find(item => item.id === made.body.task.id).cloudIssue, 'credit');
  assert.equal((await owner('GET', '/api/cloud')).body.cloud.paused.claude, true);
  const refused = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'ещё', mode: 'edit', engine: 'cloud' });
  assert.equal(refused.status, 403);
  assert.match(refused.body.error, /на паузе.*не твой баланс/);

  // GPT: OpenAI reports «no quota» inside the stream (HTTP 200) — the task learns it and the GPT half pauses too.
  const gptTask = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'gpt', mode: 'edit', engine: 'cloud-gpt' });
  assert.equal(gptTask.status, 200, JSON.stringify(gptTask.body));
  const quota = await fetch(`${base}/llm/openai/v1/responses`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hello.cloud.token}~${gptTask.body.task.id}`, 'X-Forwarded-For': '178.168.1.1' }, body: JSON.stringify({ model: 'gpt-5-codex', stream: true, input: 'NO_QUOTA' }) });
  assert.match(await quota.text(), /insufficient_quota/);
  assert.equal((await owner('GET', `/api/workspaces/${workspaceId}?chat=${gptTask.body.task.chatId}`)).body.workspace.tasks.find(item => item.id === gptTask.body.task.id).cloudIssue, 'credit');
  assert.equal((await owner('GET', '/api/cloud')).body.cloud.paused.gpt, true);
  const refusedGpt = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'ещё', mode: 'edit', engine: 'cloud-gpt' });
  assert.match(refusedGpt.body.error, /GPT на паузе.*OpenAI.*не твой баланс/);
});

test('Creem: the webhook signature is the raw body\'s HMAC-SHA256 with the webhook secret', async () => {
  const { createHmac } = await import('node:crypto');
  const { creemWebhookOk } = await import('../server/payments.mjs');
  const env = { CREEM_WEBHOOK_SECRET: 'whsec_test' };
  const raw = '{"eventType":"checkout.completed","object":{"object":"checkout","request_id":"p1"}}';
  assert.ok(creemWebhookOk(env, raw, createHmac('sha256', 'whsec_test').update(raw).digest('hex')));
  assert.ok(!creemWebhookOk(env, raw, 'bad'));
  assert.ok(!creemWebhookOk({}, raw, createHmac('sha256', '').update(raw).digest('hex')), 'no secret, nothing passes');
});

test('Creem: a checkout at the custom price, back through the server, paid only when Creem says so in US dollars', async () => {
  const http = await import('node:http');
  const { createProviderPayment, providerStatus } = await import('../server/payments.mjs');
  let asked = null;
  let order = { status: 'paid', currency: 'USD', sub_total: 250, amount: 250 };
  const mock = http.createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    response.setHeader('Content-Type', 'application/json');
    if (request.method === 'POST' && request.url === '/v1/checkouts') {
      asked = { key: request.headers['x-api-key'], body: JSON.parse(raw) };
      return response.end(JSON.stringify({ id: 'ch_1', checkout_url: 'https://checkout.creem.test/ch_1', status: 'pending' }));
    }
    if (request.method === 'GET' && request.url === '/v1/checkouts?checkout_id=ch_1') return response.end(JSON.stringify({ id: 'ch_1', request_id: 'pay-1', status: 'completed', order }));
    response.statusCode = 404;
    response.end('{}');
  });
  await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
  const env = { CREEM_API_KEY: 'creem_test_key', CREEM_PRODUCT_ID: 'prod_1', CREEM_API_URL: `http://127.0.0.1:${mock.address().port}` };
  try {
    const payment = { id: 'pay-1', amount: 2.5, description: 'Баланс' };
    const made = await createProviderPayment('creem', payment, { returnUrl: 'https://dotop.app/?payment=pay-1#/ai/connect', origin: 'https://dotop.app', env });
    assert.equal(asked.key, 'creem_test_key');
    assert.equal(asked.body.custom_price, 250, 'the price in cents');
    assert.equal(asked.body.request_id, 'pay-1');
    assert.equal(asked.body.success_url, 'https://dotop.app/api/payments/back/pay-1', 'Creem adds its own parameters; the server sends the buyer on');
    assert.equal(made.returnTo, 'https://dotop.app/?payment=pay-1#/ai/connect');
    const stored = { ...payment, method: 'creem', providerId: made.providerId };
    assert.deepEqual(await providerStatus(stored, env), { paid: true, canceled: false });
    order = { status: 'paid', currency: 'EUR', sub_total: 250, amount: 250 };
    assert.equal((await providerStatus(stored, env)).paid, false, 'not in dollars');
    order = { status: 'paid', currency: 'USD', sub_total: 100, amount: 100 };
    assert.equal((await providerStatus(stored, env)).paid, false, 'less than asked');
  } finally {
    mock.close();
  }
});

// A signed-in person whose cookie a test can also use for the live channel.
function person() {
  const call = client();
  let cookie = '';
  const wrapped = async (method, url, body, headers = {}) => {
    const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  wrapped.cookie = () => cookie;
  wrapped.plain = call;
  return wrapped;
}

// An open page's live channel: every event it got, and a wait for the one a test expects.
function liveChannel(cookie, tab) {
  const events = [];
  return new Promise((resolve, reject) => {
    const request = http.get(`${base}/api/events?tab=${tab}`, { headers: { Cookie: cookie } }, response => {
      let buffer = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        buffer += chunk;
        let end;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const event = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (event && data) events.push({ event, data: JSON.parse(data) });
        }
      });
      const channel = {
        events,
        syncs: () => events.filter(item => item.event === 'sync').map(item => item.data),
        async next(match, label = 'event') {
          for (let attempt = 0; attempt < 60; attempt += 1) {
            const found = channel.syncs().find(match);
            if (found) return found;
            await new Promise(done => setTimeout(done, 50));
          }
          throw new Error(`no live ${label} for ${tab}: ${JSON.stringify(channel.syncs())}`);
        },
        close: () => request.destroy()
      };
      const ready = setInterval(() => { if (events.some(item => item.event === 'hello')) { clearInterval(ready); resolve(channel); } }, 20);
    });
    request.on('error', reject);
  });
}

test('live updates: a like on a comment, a follower, a like on a post and a deletion reach open pages without a reload', async () => {
  const ann = person();
  const ben = person();
  const cat = person();
  await ann('POST', '/api/auth/register', { handle: 'liveann', name: 'Аня', password: 'secret12' }, { 'X-Forwarded-For': '10.9.1.1' });
  await ben('POST', '/api/auth/register', { handle: 'liveben', name: 'Бен', password: 'secret12' }, { 'X-Forwarded-For': '10.9.1.2' });
  await cat('POST', '/api/auth/register', { handle: 'livecat', name: 'Кот', password: 'secret12' }, { 'X-Forwarded-For': '10.9.1.3' });
  const id = (await ann('POST', '/api/projects', { title: 'Живая игра', summary: 'Проверка', category: 'games', images: [] })).body.project.id;
  const commented = await ben('POST', `/api/projects/${id}/comments`, { text: 'Классно' });
  const commentId = commented.body.project.comments[0].id;
  await new Promise(done => setTimeout(done, 300)); // the comment's own live update goes out before the pages open
  const annTab = await liveChannel(ann.cookie(), 'ann-tab-1');
  const benTab = await liveChannel(ben.cookie(), 'ben-tab-1');
  const benPhone = await liveChannel(ben.cookie(), 'ben-tab-2');
  const catTab = await liveChannel(cat.cookie(), 'cat-tab-1');
  try {
    // ann likes ben's comment: ben sees the like; ann's own tab that did it gets nothing back.
    await ann('POST', `/api/projects/${id}/comments/${commentId}/like`, {}, { 'X-Dotop-Tab': 'ann-tab-1' });
    const liked = await benTab.next(data => data.project?.id === id, 'comment like');
    assert.equal(liked.project.comments.find(comment => comment.id === commentId).likes, 1);
    assert.deepEqual(annTab.syncs(), [], 'the tab that acted already shows its change');

    // ann follows ben: ben's follower count changes on his page.
    await ann('POST', '/api/users/liveben/follow', {}, { 'X-Dotop-Tab': 'ann-tab-1' });
    const followed = await benTab.next(data => data.user?.handle === 'liveben', 'follower');
    assert.equal(followed.user.followers, 1);

    // cat opens the post: from now on cat's page gets its changes; ben likes it from his computer —
    // ann (the author) sees the count, ben's phone sees his like, cat sees the fresh post.
    assert.equal((await cat('GET', `/api/projects/${id}?tab=cat-tab-1`)).body.project.id, id);
    await ben('POST', `/api/projects/${id}/vote`, {}, { 'X-Dotop-Tab': 'ben-tab-1' });
    assert.equal((await annTab.next(data => data.project?.id === id && data.project.votes === 1, 'post like')).project.votes, 1);
    assert.deepEqual((await benPhone.next(data => data.mine, 'own likes')).mine.votes, [id]);
    await catTab.next(data => data.project?.id === id && data.project.votes === 1, 'open post');
    assert.equal(benTab.syncs().some(data => data.mine), false, 'the tab that liked has its own like already');

    // ann renames herself: everyone's pages get the new name.
    await ann('PATCH', '/api/me', { name: 'Анна' }, { 'X-Dotop-Tab': 'ann-tab-1' });
    assert.equal((await catTab.next(data => data.user?.handle === 'liveann', 'new name')).user.name, 'Анна');

    // ann deletes the post: it leaves every open page.
    await ann('DELETE', `/api/projects/${id}`, {}, { 'X-Dotop-Tab': 'ann-tab-1' });
    for (const channel of [benTab, benPhone, catTab]) await channel.next(data => data.removed === id, 'deletion');
    assert.equal((await cat('GET', `/api/projects/${id}`)).status, 404, 'a deleted post answers 404');
  } finally {
    for (const channel of [annTab, benTab, benPhone, catTab]) channel.close();
  }
});

test('the background check: its page, script and worker are served under the page CSP, and /api/ping answers', async () => {
  const page = await fetch(`${base}/lab/background.html`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<script type="module" src="\/lab\/background\.js"><\/script>/);
  assert.doesNotMatch(html.replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/g, ''), /<script/, 'the CSP allows no inline script');
  for (const file of ['/lab/background.js', '/lab/background-worker.js']) {
    const answer = await fetch(`${base}${file}`);
    assert.equal(answer.status, 200, file);
    assert.match(answer.headers.get('content-type'), /javascript/);
  }
  const ping = await (await fetch(`${base}/api/ping`)).json();
  assert.ok(Number.isFinite(ping.at));
});
