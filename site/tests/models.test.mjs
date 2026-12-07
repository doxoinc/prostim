import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCloud, looksLikeKey } from '../server/cloud.mjs';

// Models beyond Claude Code and Codex: DeepSeek, Gemini and a model of one's own go through the cloud of dotop
// (our key later, the person's own key now), and models on the computer (Ollama, LM Studio, --model-api) are
// asked by the agent itself. Either way the agent runs its own loop of tools: read, search, edit, run.
const root = fileURLToPath(new URL('../', import.meta.url));

// A stand-in for an OpenAI-compatible service: it lists models and answers chat calls from a script.
function fakeProvider(answer) {
  const calls = [];
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    calls.push({ url: request.url, auth: request.headers.authorization || '', body });
    if (request.url.endsWith('/models')) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: [{ id: 'mock-coder' }, { id: 'mock-embed' }, { id: 'other-model' }] }));
      return;
    }
    const events = answer(body, calls);
    // { status, message }: the service refuses the call.
    if (!Array.isArray(events)) {
      response.writeHead(events.status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { message: events.message } }));
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    for (const event of events) response.write(`data: ${JSON.stringify(event)}\n\n`);
    response.end('data: [DONE]\n\n');
  });
  return { server, calls };
}

const listen = async server => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return server.address().port; };

test('a model of one\'s own goes through the cloud on the person\'s key: its models, the task\'s model and the cost', async () => {
  const provider = fakeProvider(() => [{ choices: [{ index: 0, delta: { content: 'При' } }] }, { choices: [{ index: 0, delta: { content: 'вет' }, finish_reason: 'stop' }] }, { choices: [], usage: { prompt_tokens: 1000, completion_tokens: 50 } }]);
  const providerPort = await listen(provider.server);
  const D = { users: { u1: { id: 'u1' } }, devices: { d1: { id: 'd1', ownerId: 'u1' } }, workspaces: { w1: { id: 'w1', deviceId: 'd1' } }, tasks: { t1: { id: 't1', workspaceId: 'w1', userId: 'u1', model: 'other-model', createdAt: Date.now() } } };
  const cloud = createCloud({ D, save() {}, env: { CLOUD_CUSTOM_BASE_LOCAL: '1' }, clientIp: () => '', hasPlus: () => false });
  const proxy = http.createServer((request, response) => cloud.handle(request, response, new URL(request.url, 'http://x').pathname));
  const proxyPort = await listen(proxy);
  try {
    const user = D.users.u1;
    // Without a key: DeepSeek and Gemini wait for dotop's own accounts, a model of one's own for its address.
    assert.match(cloud.engineView({ id: 'cloud-deepseek', ok: true }, user).note, /DeepSeek от dotop скоро/);
    assert.equal(cloud.engineView({ id: 'cloud-deepseek', ok: true }, user).ok, false);
    assert.match(cloud.engineView({ id: 'cloud-custom', ok: true }, user).note, /Своя модель/);
    assert.equal(cloud.access(D.devices.d1), null, 'nothing to call yet');

    await assert.rejects(cloud.saveKey(user, 'custom', 'my-key-1234567890abcdef', '', {}), /адрес API/);
    const view = await cloud.saveKey(user, 'custom', 'my-key-1234567890abcdef', '', { base: `http://127.0.0.1:${providerPort}/v1` });
    assert.equal(view.chat.custom.available, true);
    assert.equal(view.chat.custom.own, true);
    assert.deepEqual(view.chat.custom.models.map(item => item.id), ['other-model', 'mock-coder', 'mock-embed'].sort((a, b) => b.localeCompare(a)), 'the service\'s own list, asked when the key is saved');
    assert.equal(view.own.custom.hint, 'cdef', 'only the end of the key is shown');

    const engine = cloud.engineView({ id: 'cloud-custom', ok: true }, user);
    assert.equal(engine.ok, true);
    assert.match(engine.label, /^127\.0\.0\.1:\d+ · свой ключ$/);
    assert.ok(engine.models.some(item => item.id === 'mock-coder'));
    const access = cloud.access(D.devices.d1);
    assert.equal(access.chat.custom, true);
    assert.equal(access.chat.deepseek, false);

    const answer = await fetch(`http://127.0.0.1:${proxyPort}/llm/chat/custom/v1/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${access.token}~t1`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'whatever', stream: true, messages: [{ role: 'user', content: 'привет' }] }) });
    assert.equal(answer.status, 200);
    const text = await answer.text();
    assert.match(text, /При/);
    const call = provider.calls.find(item => item.url === '/v1/chat/completions');
    assert.equal(call.auth, 'Bearer my-key-1234567890abcdef', 'the person\'s key goes to the service, not the computer\'s token');
    assert.equal(call.body.model, 'other-model', 'the task\'s model wins over what the client asked');
    assert.equal(call.body.stream_options.include_usage, true);
    assert.equal(D.tasks.t1.cloud.input, 1000);
    assert.equal(D.tasks.t1.cloud.own, true);
    assert.equal(D.cloudUsage.u1.ownRequests, 1);

    const stranger = await fetch(`http://127.0.0.1:${proxyPort}/llm/chat/custom/v1/chat/completions`, { method: 'POST', headers: { Authorization: 'Bearer pc_d1.wrong', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(stranger.status, 401);
  } finally {
    proxy.close();
    provider.server.close();
  }
});

test('DeepSeek and Gemini on dotop\'s key are part of the cloud budget, with the levels of reasoning Gemini has', () => {
  const D = { users: { paid: { id: 'paid', plus: { until: Date.now() + 864e5 } }, free: { id: 'free' } }, devices: { d1: { id: 'd1', ownerId: 'paid' } } };
  const cloud = createCloud({ D, save() {}, env: { CLOUD_DEEPSEEK_API_KEY: 'sk-service-0000000000000000' }, clientIp: () => '', hasPlus: user => Boolean(user?.plus?.until > Date.now()) });
  assert.equal(cloud.refusal(D.users.paid, '', 'deepseek'), '', 'Plus pays for it');
  assert.match(cloud.refusal(D.users.free, '', 'deepseek'), /Плюс/);
  assert.match(cloud.refusal(D.users.paid, '', 'gemini'), /Gemini от dotop скоро/, 'no Gemini key on the server yet');
  assert.equal(cloud.access(D.devices.d1).chat.deepseek, true);
  assert.ok(cloud.view(D.users.paid, '').prices.some(line => /DeepSeek/.test(line.name)));
});

/* The agent's own loop end to end: a model on «this computer» (--model-api) writes a file, publishes an update
   of the post in blocks and answers; the site sees each step and the update. */
const port = 5880 + Math.floor(Math.random() * 40);
const base = `http://127.0.0.1:${port}`;

function client() {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' || raw ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: method === 'GET' ? undefined : raw ? body : JSON.stringify(body ?? {}) });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  call.cookie = () => cookie;
  return call;
}

// The page's live stream (/api/events): the events of one kind as they come.
async function liveEvents(person, kind) {
  const response = await fetch(`${base}/api/events`, { headers: { Cookie: person.cookie() } });
  const reader = response.body.getReader();
  const seen = [];
  const decoder = new TextDecoder();
  let buffer = '';
  (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (/^event: (.+)$/m.exec(block)?.[1] === kind) seen.push(JSON.parse(/^data: (.+)$/m.exec(block)[1]));
      }
    }
  })().catch(() => {});
  return { seen, close: () => reader.cancel().catch(() => {}) };
}

const until = async (check, label, tries = 160) => {
  for (let attempt = 0; attempt < tries; attempt += 1) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 200)); }
  throw new Error(`timed out: ${label}`);
};

test('the agent runs a model of its own: tools edit the folder, an update goes to the post, the steps reach the chat', async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-models-'));
  const home = await mkdtemp(path.join(os.tmpdir(), 'dotop-models-home-'));
  const folder = path.join(home, 'game');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'README.md'), '# Игра\n');
  await writeFile(path.join(folder, 'AGENTS.md'), 'Пиши код без точек с запятой.\n');
  // The capsule the person gave for the update: a picture file in the folder (the smallest PNG).
  await writeFile(path.join(folder, 'cover.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  // The model's script: write a file (its arguments come in two pieces), write the update, then answer.
  const update = JSON.stringify({ kind: 'patch', title: 'Исправлен прыжок', version: '0.2.1', capsule: 'cover.png', blocks: [{ type: 'heading', text: 'Что исправили' }, { type: 'list', items: ['Прыжок', 'Камера'] }] });
  const provider = fakeProvider(body => {
    // A task with a picture: this model refuses pictures, and answers once it gets the task without them.
    if (body.messages.some(message => Array.isArray(message.content))) return { status: 400, message: 'This model does not support image input' };
    if (body.messages.some(message => String(message.content).startsWith('Посмотри макет'))) return [{ choices: [{ index: 0, delta: { content: 'Вижу путь к макету.' }, finish_reason: 'stop' }] }];
    const tools = body.messages.filter(message => message.role === 'tool').length;
    if (tools === 0) return [{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'write_file', arguments: '{"path":"src/jump.js",' } }] } }] }, { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '"content":"export const jump = 2;\\n"}' } }] }, finish_reason: 'tool_calls' }] }];
    if (tools === 1) return [{ choices: [{ index: 0, delta: { content: 'Пишу обновление.', tool_calls: [{ index: 0, id: 'c2', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: '.prostim/update.json', content: update }) } }] }, finish_reason: 'tool_calls' }] }];
    // dotop's own tools: the players' comments and a plan the person sees, in one answer.
    if (tools === 2) return [{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'f1', type: 'function', function: { name: 'dotop_feedback', arguments: '{}' } }, { index: 1, id: 't1', type: 'function', function: { name: 'todo', arguments: JSON.stringify({ items: [{ text: 'Исправить прыжок', status: 'completed' }, { text: 'Ответить игрокам', status: 'in_progress' }] }) } }] }, finish_reason: 'tool_calls' }] }];
    return [{ choices: [{ index: 0, delta: { content: 'Готово: прыжок исправлен.' }, finish_reason: 'stop' }] }];
  });
  const providerPort = await listen(provider.server);
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', BOX_RUNNER: '', CLOUD_ANTHROPIC_API_KEY: '', CLOUD_OPENAI_API_KEY: '' }, stdio: 'ignore' });
  let agent;
  try {
    await until(async () => { try { return (await fetch(`${base}/healthz`)).ok; } catch { return false; } }, 'server');
    const author = client();
    assert.equal((await author('POST', '/api/auth/register', { handle: 'modelist', name: 'Автор', password: 'secret12' })).status, 200);
    const project = (await author('POST', '/api/projects', { title: 'Прыгалка', summary: 'Тест', category: 'games' })).body.project;
    const { code } = (await author('POST', '/api/devices/pair-code')).body;
    const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Mac' }) }).then(response => response.json());
    const configFile = path.join(home, '.prostim', 'agent.json');
    await mkdir(path.dirname(configFile), { recursive: true });
    await writeFile(configFile, JSON.stringify({ server: base, token: claim.token, deviceId: claim.deviceId, owner: claim.owner, workspaces: [] }));
    agent = spawn(process.execPath, [path.join(root, 'agent/prostim-agent.mjs'), '--dir', folder, '--allow', 'edit', '--model-api', `http://127.0.0.1:${providerPort}/v1`, '--model-key', 'local-secret', '--model', 'mock-coder', '--model-name', 'Мой сервер'], { env: { ...process.env, HOME: home, PROSTIM_AGENT_CONFIG: configFile, PROSTIM_NO_UPDATE: '1', OLLAMA_HOST: 'http://127.0.0.1:9' }, stdio: 'ignore' });

    const workspace = await until(async () => (await author('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'game'), 'agent online');
    const engine = workspace.device.engines.find(item => item.id === 'api');
    assert.ok(engine?.ok, JSON.stringify(workspace.device.engines));
    assert.equal(engine.label, 'Мой сервер · своя модель');
    assert.equal(engine.model, 'mock-coder');
    assert.ok(engine.models.some(item => item.id === 'other-model'));
    assert.equal(JSON.stringify(workspace.device.engines).includes('local-secret'), false, 'the key stays on the computer');
    assert.equal((await readFile(configFile, 'utf8')).includes('local-secret'), true, 'it is kept in the agent\'s own settings');
    assert.equal((await author('POST', `/api/projects/${project.id}/link`, { workspaceId: workspace.id })).status, 200);
    // A player's comment under the post: the AI reads it with dotop_feedback.
    const player = client();
    await player('POST', '/api/auth/register', { handle: 'jumper', name: 'Игрок', password: 'secret12' });
    assert.equal((await player('POST', `/api/projects/${project.id}/comments`, { text: 'Прыжок слишком низкий на втором уровне', label: 'bug' })).status, 200);

    const task = await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Исправь прыжок и опубликуй патч', mode: 'edit', engine: 'api', model: 'mock-coder' });
    assert.equal(task.status, 200, JSON.stringify(task.body));
    const done = await until(async () => {
      const view = (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace;
      const found = view?.tasks?.find(item => item.id === task.body.task.id);
      return ['done', 'error'].includes(found?.status) ? found : null;
    }, 'task finished');
    assert.equal(done.status, 'done', JSON.stringify(done.events?.slice(-4)));
    assert.equal(await readFile(path.join(folder, 'src/jump.js'), 'utf8'), 'export const jump = 2;\n', 'the tool wrote the file the model asked for');

    const chat = provider.calls.filter(item => item.url === '/v1/chat/completions');
    assert.equal(chat.length, 4);
    assert.equal(chat[0].auth, 'Bearer local-secret');
    assert.equal(chat[0].body.model, 'mock-coder');
    assert.deepEqual(chat[0].body.tools.map(item => item.function.name), ['list_files', 'read_file', 'search', 'write_file', 'edit_file', 'ask_user', 'web_fetch', 'todo', 'task', 'dotop_post', 'dotop_feedback', 'dotop_publish_update', 'dotop_edit_post', 'dotop_github', 'dotop_show_image', 'dotop_preview'], 'no commands in the «Правки» mode on a computer that closes them; dotop\'s tools for a folder with a post');
    assert.match(chat[0].body.messages[0].content, /AGENTS\.md:\nПиши код без точек с запятой/, 'the project\'s own rules are in the system prompt');
    const feedback = chat[3].body.messages.find(message => message.role === 'tool' && message.tool_call_id === 'f1');
    assert.match(feedback.content, /Прыжок слишком низкий на втором уровне/, 'dotop_feedback gives the model the players\' comments');
    assert.match(feedback.content, /"author": "jumper"/);
    assert.match(chat[0].body.messages[0].content, /\.prostim\/update\.json/, 'the model is told how to publish an update');
    assert.match(chat[0].body.messages[0].content, /«Прыгалка»/, 'and which post the folder belongs to');
    assert.equal(chat[1].body.messages.at(-1).role, 'tool');

    const steps = done.events || (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace.tasks.find(item => item.id === task.body.task.id).events;
    assert.ok(steps.some(step => step.kind === 'tool' && step.tool === 'write' && step.path === 'src/jump.js'), 'the write shows as a step');
    assert.ok(steps.some(step => step.kind === 'update' && step.updateKind === 'patch'), 'and the published update as a card');
    assert.ok(steps.some(step => step.kind === 'tool' && step.tool === 'dotop' && step.name === 'dotop_feedback'), 'a dotop tool shows as its own step');
    assert.deepEqual(steps.find(step => step.kind === 'tool' && step.tool === 'plan')?.todos, [{ text: 'Исправить прыжок', status: 'completed' }, { text: 'Ответить игрокам', status: 'in_progress' }], 'the plan shows in the chat');

    const post = (await author('GET', '/api/bootstrap')).body.projects.find(item => item.id === project.id);
    const published = post.updates.find(item => item.title === 'Исправлен прыжок');
    assert.ok(published, 'the update is in the post');
    assert.equal(published.kind, 'patch');
    assert.equal(published.fromAi, true);
    assert.deepEqual(published.blocks[1], { type: 'list', items: ['Прыжок', 'Камера'] });
    assert.match(published.capsule, /^\/uploads\/i-/, 'the agent uploaded the capsule file');

    // «Откатить»: the folder goes back to how it was before the task; «Вернуть» brings the task's changes back.
    assert.ok(steps.some(step => step.kind === 'checkpoint' && /^[0-9a-f]{40}$/.test(step.id)), 'a task that may change files starts from a checkpoint');
    assert.notEqual((await player('POST', `/api/tasks/${task.body.task.id}/revert`, {})).status, 200, 'only the owner reverts');
    const reverted = await author('POST', `/api/tasks/${task.body.task.id}/revert`, {});
    assert.equal(reverted.status, 200, JSON.stringify(reverted.body));
    assert.equal(reverted.body.task.reverted.files, 1);
    await assert.rejects(readFile(path.join(folder, 'src/jump.js')), 'the file the task made is gone');
    assert.equal(await readFile(path.join(folder, 'README.md'), 'utf8'), '# Игра\n', 'what was there before stays');
    const back = await author('POST', `/api/tasks/${task.body.task.id}/revert`, { undo: true });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(back.body.task.reverted, null);
    assert.equal(await readFile(path.join(folder, 'src/jump.js'), 'utf8'), 'export const jump = 2;\n', '«Вернуть» brings it back');
    const marks = (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace.tasks.find(item => item.id === task.body.task.id).events.filter(event => event.kind === 'revert');
    assert.deepEqual(marks.map(event => event.undo), [false, true], 'both show in the chat');
    assert.equal((await author('POST', `/api/workspaces/${workspace.id}/terminal`, { command: 'ls' })).status, 403, 'no terminal on a computer that closes commands');

    // A picture with the task goes to the model as a picture; a model that refuses it gets the task without it.
    const picture = await author('POST', '/api/files', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'), { 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent('макет.png') });
    assert.equal(picture.body.kind, 'image', JSON.stringify(picture.body));
    const looked = await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Посмотри макет', mode: 'read', engine: 'api', model: 'mock-coder', attachments: [picture.body.id] });
    const lookedDone = await until(async () => {
      const found = (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace?.tasks?.find(item => item.id === looked.body.task.id);
      return ['done', 'error'].includes(found?.status) ? found : null;
    }, 'picture task finished');
    assert.equal(lookedDone.status, 'done', JSON.stringify(lookedDone.events?.slice(-4)));
    const tries = provider.calls.filter(item => item.url === '/v1/chat/completions' && JSON.stringify(item.body.messages).includes('Посмотри макет'));
    assert.equal(tries.length, 2, 'once with the picture, once without');
    assert.match(tries[0].body.messages.at(-1).content[1].image_url.url, /^data:image\/png;base64,iVBORw0KGgo/);
    assert.match(tries[1].body.messages.at(-1).content, /^Посмотри макет\n\nК задаче приложены файлы, они лежат в папке проекта:\n- \.prostim\/inbox\/\w+-макет\.png \(изображение\)$/);
    assert.ok(lookedDone.events.some(event => event.kind === 'notice' && /не приняла картинки/.test(event.text)), 'the person is told');
  } finally {
    agent?.kill('SIGTERM');
    server.kill();
    provider.server.close();
    await once(server, 'exit').catch(() => {});
    await rm(dataDir, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('Gemini keys of both kinds are taken: the new «AQ.Ab…» with dots and the older «AIza…»', () => {
  assert.equal(looksLikeKey('gemini', `AQ.Ab8RN6L${'x'.repeat(43)}`), true, 'a new AI Studio key, 53 characters');
  assert.equal(looksLikeKey('gemini', `AIzaSyD${'x_-'.repeat(11)}abc`), true, 'an older key');
  for (const wrong of ['', 'AQ.short', 'sk-123456789012345678901234567890', `AQ.Ab ${'x'.repeat(40)}`]) assert.equal(looksLikeKey('gemini', wrong), false, wrong);
});

test('own loop in «Правки» on a computer that allows commands: a command waits for the owner\'s yes, a message added meanwhile reaches the model', async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-ask-'));
  const home = await mkdtemp(path.join(os.tmpdir(), 'dotop-ask-home-'));
  const folder = path.join(home, 'tool');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'README.md'), '# Tool\n');
  const provider = fakeProvider(body => {
    const tools = body.messages.filter(message => message.role === 'tool').length;
    if (tools === 0) return [{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'r1', type: 'function', function: { name: 'run_command', arguments: JSON.stringify({ command: 'echo made > out.txt', description: 'Записать файл' }) } }] }, finish_reason: 'tool_calls' }] }];
    return [{ choices: [{ index: 0, delta: { content: 'Готово.' }, finish_reason: 'stop' }] }];
  });
  const providerPort = await listen(provider.server);
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', BOX_RUNNER: '', CLOUD_ANTHROPIC_API_KEY: '', CLOUD_OPENAI_API_KEY: '' }, stdio: 'ignore' });
  let agent;
  try {
    await until(async () => { try { return (await fetch(`${base}/healthz`)).ok; } catch { return false; } }, 'server');
    const author = client();
    await author('POST', '/api/auth/register', { handle: 'asker', name: 'Автор', password: 'secret12' });
    const { code } = (await author('POST', '/api/devices/pair-code')).body;
    const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Mac' }) }).then(response => response.json());
    const configFile = path.join(home, '.prostim', 'agent.json');
    await mkdir(path.dirname(configFile), { recursive: true });
    await writeFile(configFile, JSON.stringify({ server: base, token: claim.token, deviceId: claim.deviceId, owner: claim.owner, workspaces: [] }));
    agent = spawn(process.execPath, [path.join(root, 'agent/prostim-agent.mjs'), '--dir', folder, '--allow', 'full', '--model-api', `http://127.0.0.1:${providerPort}/v1`, '--model', 'mock-coder'], { env: { ...process.env, HOME: home, PROSTIM_AGENT_CONFIG: configFile, PROSTIM_NO_UPDATE: '1', OLLAMA_HOST: 'http://127.0.0.1:9' }, stdio: 'ignore' });
    const workspace = await until(async () => (await author('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'tool'), 'agent online');
    const task = (await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Запиши файл', mode: 'edit', engine: 'api', model: 'mock-coder' })).body.task;
    const view = async () => (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace.tasks.find(item => item.id === task.id);
    const ask = await until(async () => (await view())?.events?.find(event => event.kind === 'ask'), 'the agent asks');
    assert.equal(ask.type, 'tool');
    assert.equal(ask.command, 'echo made > out.txt');
    assert.equal(ask.text, 'Записать файл');
    await assert.rejects(readFile(path.join(folder, 'out.txt')), 'nothing runs before the yes');
    const heard = await author('POST', `/api/tasks/${task.id}/say`, { text: 'И напиши итог одной строкой' });
    assert.equal(heard.body.accepted, true, 'the own loop hears a message while it works');
    assert.equal((await author('POST', `/api/tasks/${task.id}/asks/${ask.id}`, { allow: true })).status, 200);
    const done = await until(async () => { const found = await view(); return ['done', 'error'].includes(found?.status) ? found : null; }, 'task finished');
    assert.equal(done.status, 'done', JSON.stringify(done.events.slice(-3)));
    assert.equal((await readFile(path.join(folder, 'out.txt'), 'utf8')).trim(), 'made');
    assert.ok(done.events.some(event => event.kind === 'answer' && event.allow === true));
    assert.ok(done.events.some(event => event.kind === 'user' && event.text === 'И напиши итог одной строкой'));
    const chat = provider.calls.filter(item => item.url === '/v1/chat/completions');
    assert.ok(chat[0].body.tools.some(item => item.function.name === 'run_command'), '«Правки» on a computer that allows commands offers them with a yes');
    assert.ok(chat.at(-1).body.messages.some(message => message.role === 'user' && /И напиши итог одной строкой/.test(message.content)), 'the model got the added message');
    assert.equal((await author('POST', `/api/tasks/${task.id}/asks/${ask.id}`, { allow: false })).status, 409, 'an answered question stays answered');

    // The terminal: a command runs in the folder, its output reaches the owner's page in pieces, «cd» carries on.
    const live = await liveEvents(author, 'terminal');
    const runOf = async command => {
      const started = await author('POST', `/api/workspaces/${workspace.id}/terminal`, { command });
      assert.equal(started.status, 200, JSON.stringify(started.body));
      return started.body.runId;
    };
    const output = runId => live.seen.filter(item => item.runId === runId).map(item => item.chunk || '').join('');
    const ended = runId => until(async () => live.seen.find(item => item.runId === runId && item.done), `terminal ${runId}`);
    const first = await runOf('mkdir -p sub && cd sub && echo привет-$((40+2))');
    const end = await ended(first);
    assert.match(output(first), /привет-42/);
    assert.equal(end.code, 0);
    assert.equal(end.cwd, 'sub', 'the folder the command went to');
    const second = await runOf('pwd; exit 3');
    assert.equal((await ended(second)).code, 3);
    assert.match(output(second), /\/sub\n/, 'the next command starts there');
    const long = await runOf('echo started; sleep 30');
    await until(async () => output(long).includes('started'), 'long command started');
    assert.equal((await author('POST', `/api/workspaces/${workspace.id}/terminal/stop`, { runId: long })).body.stopped, true);
    assert.equal((await ended(long)).code, null, 'a stopped command ends without an exit code');
    live.close();

    // The preview: the folder as a site and a server on a port of the computer, sandboxed, absolute paths kept inside.
    await writeFile(path.join(folder, 'index.html'), '<!doctype html><html><head><link rel="stylesheet" href="/style.css"></head><body><script type="module" src="/app.js"></script></body></html>');
    await writeFile(path.join(folder, 'style.css'), 'body { background: url(/bg.png) }');
    await writeFile(path.join(folder, 'app.js'), 'import "/lib.js";');
    await writeFile(path.join(folder, '.env'), 'SECRET=1');
    const site = await author('POST', `/api/workspaces/${workspace.id}/preview`, {});
    assert.equal(site.status, 200, JSON.stringify(site.body));
    const prefix = site.body.url.replace(/\/$/, '');
    const page = await fetch(`${base}${site.body.url}`);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /^sandbox allow-scripts/, 'the page runs in a sandbox');
    assert.doesNotMatch(page.headers.get('content-security-policy'), /allow-same-origin/, 'with an origin of its own: no dotop cookies or pages');
    assert.equal(page.headers.get('access-control-allow-origin'), '*');
    assert.match(html, /<script type="importmap">/);
    assert.ok(html.includes(`src="${prefix}/app.js"`) && html.includes(`href="${prefix}/style.css"`), html);
    const script = await fetch(`${base}${prefix}/app.js`);
    assert.match(script.headers.get('content-type'), /javascript/);
    assert.match(await (await fetch(`${base}${prefix}/style.css`)).text(), new RegExp(`url\\(${prefix}/bg\\.png\\)`));
    assert.equal((await fetch(`${base}${prefix}/.env`)).status, 404, 'hidden files stay closed');
    assert.equal((await fetch(`${base}/preview/${'x'.repeat(24)}/`)).status, 404);
    const app = http.createServer((request, response) => {
      if (request.url === '/go') { response.writeHead(302, { Location: '/there', 'Set-Cookie': 'evil=1; Path=/' }); return response.end(); }
      let raw = '';
      request.on('data', chunk => { raw += chunk; });
      request.on('end', () => { response.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'ps_session=stolen; Path=/' }); response.end(JSON.stringify({ method: request.method, url: request.url, raw })); });
    });
    const appPort = await listen(app);
    const served = await author('POST', `/api/workspaces/${workspace.id}/preview`, { port: appPort });
    assert.equal(served.status, 200, JSON.stringify(served.body));
    const portPrefix = served.body.url.replace(/\/$/, '');
    const echoed = await fetch(`${base}${portPrefix}/api/save?x=1`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"a":1}' });
    assert.deepEqual(await echoed.json(), { method: 'POST', url: '/api/save?x=1', raw: '{"a":1}' });
    assert.equal(echoed.headers.get('set-cookie'), null, 'the project sets no cookie on dotop');
    const moved = await fetch(`${base}${portPrefix}/go`, { redirect: 'manual' });
    assert.equal(moved.headers.get('location'), `${portPrefix}/there`);
    app.close();
    assert.equal((await author('POST', `/api/workspaces/${workspace.id}/preview`, { port: 80 })).status, 400);
  } finally {
    agent?.kill('SIGTERM');
    server.kill();
    provider.server.close();
    await once(server, 'exit').catch(() => {});
    await rm(dataDir, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('a chat in a copy of the project changes only its copy, runs apart from the folder and comes back with «Перенести в проект»', async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-copy-'));
  const home = await mkdtemp(path.join(os.tmpdir(), 'dotop-copy-home-'));
  const folder = path.join(home, 'repo');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'README.md'), '# Repo\n');
  const git = (...args) => new Promise((resolve, reject) => { const child = spawn('git', args, { cwd: folder }); let out = ''; child.stdout.on('data', chunk => { out += chunk; }); child.on('close', code => code === 0 ? resolve(out) : reject(new Error(`git ${args.join(' ')}: ${code}`))); });
  await git('init', '-q');
  await git('add', '-A');
  await git('-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'init');
  const provider = fakeProvider(body => body.messages.some(message => message.role === 'tool')
    ? [{ choices: [{ index: 0, delta: { content: 'Готово.' }, finish_reason: 'stop' }] }]
    : [{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'w1', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'feature.txt', content: 'new\n' }) } }] }, finish_reason: 'tool_calls' }] }]);
  const providerPort = await listen(provider.server);
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', BOX_RUNNER: '', CLOUD_ANTHROPIC_API_KEY: '', CLOUD_OPENAI_API_KEY: '' }, stdio: 'ignore' });
  let agent;
  try {
    await until(async () => { try { return (await fetch(`${base}/healthz`)).ok; } catch { return false; } }, 'server');
    const author = client();
    await author('POST', '/api/auth/register', { handle: 'copier', name: 'Автор', password: 'secret12' });
    const { code } = (await author('POST', '/api/devices/pair-code')).body;
    const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Mac' }) }).then(response => response.json());
    const configFile = path.join(home, '.prostim', 'agent.json');
    await mkdir(path.dirname(configFile), { recursive: true });
    await writeFile(configFile, JSON.stringify({ server: base, token: claim.token, deviceId: claim.deviceId, owner: claim.owner, workspaces: [] }));
    agent = spawn(process.execPath, [path.join(root, 'agent/prostim-agent.mjs'), '--dir', folder, '--allow', 'edit', '--model-api', `http://127.0.0.1:${providerPort}/v1`, '--model', 'mock-coder'], { env: { ...process.env, HOME: home, PROSTIM_AGENT_CONFIG: configFile, PROSTIM_NO_UPDATE: '1', OLLAMA_HOST: 'http://127.0.0.1:9' }, stdio: 'ignore' });
    const workspace = await until(async () => (await author('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'repo'), 'agent online');
    const created = await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Сделай фичу', mode: 'edit', engine: 'api', model: 'mock-coder', newChat: true, isolated: true });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const task = created.body.task;
    const done = await until(async () => { const found = (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace.tasks.find(item => item.id === task.id); return ['done', 'error'].includes(found?.status) ? found : null; }, 'task in the copy finished');
    assert.equal(done.status, 'done', JSON.stringify(done.events.slice(-3)));
    await assert.rejects(readFile(path.join(folder, 'feature.txt')), 'the folder itself is untouched');
    const view = (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace;
    assert.equal(view.chats.find(chat => chat.id === task.chatId)?.worktree, true, 'the chat says it lives in a copy');
    const next = await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Ещё', mode: 'read', engine: 'api', model: 'mock-coder', chatId: task.chatId });
    assert.equal(next.status, 200);
    await until(async () => { const found = (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace.tasks.find(item => item.id === next.body.task.id); return ['done', 'error'].includes(found?.status) ? found : null; }, 'second task finished');

    const merged = await author('POST', `/api/workspaces/${workspace.id}/chats/${task.chatId}/merge`);
    assert.equal(merged.status, 200, JSON.stringify(merged.body));
    assert.equal(merged.body.files, 1);
    assert.equal(await readFile(path.join(folder, 'feature.txt'), 'utf8'), 'new\n', '«Перенести в проект» brings the change in');
    assert.match(await git('status', '--porcelain'), /^A {2}feature\.txt$/m, 'as a staged change, not a commit');
    assert.equal((await git('log', '--oneline')).trim().split('\n').length, 1);

    // «Новый чат отсюда» from a chat in a copy works in that copy; the copy stays until the last of its chats goes.
    const forked = await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Дальше', mode: 'read', engine: 'api', model: 'mock-coder', newChat: true, forkOf: task.id });
    assert.equal(forked.status, 200, JSON.stringify(forked.body));
    await until(async () => { const found = (await author('GET', `/api/workspaces/${workspace.id}?chat=${forked.body.task.chatId}`)).body.workspace.tasks.find(item => item.id === forked.body.task.id); return ['done', 'error'].includes(found?.status) ? found : null; }, 'the task of the new chat finished');
    assert.ok(provider.calls.some(call => call.body?.messages?.some(message => message.role === 'user' && /^Дальше\n\n— Заметка dotop: [\s\S]*Человек: Сделай фичу/.test(message.content))), 'the model got the conversation');
    assert.equal((await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace.chats.find(chat => chat.id === forked.body.task.chatId)?.worktree, true, 'the new chat works in the same copy');
    assert.equal((await author('DELETE', `/api/workspaces/${workspace.id}/chats/${forked.body.task.chatId}`)).status, 200);
    assert.match(await git('branch', '--list', 'dotop/*'), /dotop\//, 'the copy stays while the other chat has it');
    assert.equal((await author('DELETE', `/api/workspaces/${workspace.id}/chats/${task.chatId}`)).status, 200);
    assert.doesNotMatch(await git('branch', '--list', 'dotop/*'), /dotop\//, 'deleting the chat takes its copy and branch away');
  } finally {
    agent?.kill('SIGTERM');
    server.kill();
    provider.server.close();
    await once(server, 'exit').catch(() => {});
    await rm(dataDir, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});
