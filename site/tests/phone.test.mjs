import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeIndexedDb } from './fixtures/fake-indexeddb.mjs';

// A phone as a computer (src/phone.js): the page links the browser as a device, keeps projects in IndexedDB and
// runs the AI's loop itself, the model reached through the dotop cloud. Here the page is Node with the browser's
// storage stood in for, against the real server and a stand-in model.
const root = fileURLToPath(new URL('../', import.meta.url));
const port = 6100 + Math.floor(Math.random() * 40); // apart from the other suites (mcp, triage: 5920–5979)
const base = `http://127.0.0.1:${port}`;

// The page's globals: its storage, its document, fetch on the site's own origin.
const memory = new Map();
globalThis.indexedDB = fakeIndexedDb();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) };
globalThis.document = { visibilityState: 'visible', addEventListener() {} };
const realFetch = globalThis.fetch;
globalThis.fetch = (url, options) => realFetch(typeof url === 'string' && url.startsWith('/') ? `${base}${url}` : url, options);

const phone = await import('../src/phone.js');
const { clockJournal } = await import('../src/clock.js');

// A stand-in for an OpenAI-compatible service, answering chat calls from a script.
function fakeProvider(answer) {
  const calls = [];
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    calls.push({ url: request.url, body });
    if (request.url.endsWith('/models')) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: [{ id: 'mock-coder' }] }));
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    if (request.url.endsWith('/responses')) {
      const again = body.input.some(item => item.type === 'function_call_output');
      const items = again ? [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Готово: заметка записана.' }] }]
        : [{ type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'sealed' }, { type: 'function_call', id: 'fc_1', call_id: 'g1', name: 'write_file', arguments: '{"path":"gpt.txt","content":"от GPT"}' }];
      for (const item of items) response.write(`event: response.output_item.done\ndata: ${JSON.stringify({ type: 'response.output_item.done', item })}\n\n`);
      response.end(`event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: { usage: { input_tokens: 700, output_tokens: 30 } } })}\n\n`);
      return;
    }
    for (const event of answer(body)) response.write(`data: ${JSON.stringify(event)}\n\n`);
    response.end('data: [DONE]\n\n');
  });
  return { server, calls };
}

function client() {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const response = await realFetch(`${base}${url}`, { method, headers: { ...(method === 'GET' || raw ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: method === 'GET' ? undefined : raw ? body : JSON.stringify(body ?? {}) });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  // What the page's apiCall is: the answer, or the server's error as an exception.
  call.api = async (method, url, body) => { const answer = await call(method, url, body); if (answer.status >= 400) throw new Error(answer.body.error || `HTTP ${answer.status}`); return answer.body; };
  return call;
}

const until = async (check, label, tries = 150) => {
  for (let attempt = 0; attempt < tries; attempt += 1) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 200)); }
  throw new Error(`timed out: ${label}`);
};

test('paths stay inside the project; the conversation takes Claude\'s shape', () => {
  assert.equal(phone.phoneCleanPath('./src//game.js'), 'src/game.js');
  assert.equal(phone.phoneCleanPath('\\docs\\a.md'), 'docs/a.md');
  assert.throws(() => phone.phoneCleanPath('../secret'), /за папку проекта/);
  assert.throws(() => phone.phoneCleanPath('a/../../b'), /за папку проекта/);
  const shaped = phone.phoneToAnthropic([
    { role: 'system', content: 'правила' },
    { role: 'user', content: 'сделай' },
    { role: 'assistant', content: 'Смотрю', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.js"}' } }, { id: 'c2', type: 'function', function: { name: 'list_files', arguments: '' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'код' },
    { role: 'tool', tool_call_id: 'c2', content: 'a.js' },
    { role: 'user', content: 'Сообщение человека, пока ты работаешь: быстрее' },
    { role: 'assistant', content: 'Готово' }
  ]);
  assert.equal(shaped.system, 'правила');
  assert.deepEqual(shaped.messages.map(item => item.role), ['user', 'assistant', 'user', 'assistant'], 'one side in a row is one message');
  assert.deepEqual(shaped.messages[1].content[1], { type: 'tool_use', id: 'c1', name: 'read_file', input: { path: 'a.js' } });
  assert.deepEqual(shaped.messages[2].content.map(block => block.type), ['tool_result', 'tool_result', 'text'], 'the results and the message heard meanwhile go together');
  const pictured = phone.phoneToAnthropic([{ role: 'user', content: [{ type: 'text', text: 'как на макете' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBOR' } }] }]);
  assert.deepEqual(pictured.messages[0].content, [{ type: 'text', text: 'как на макете' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBOR' } }], 'a picture takes Claude\'s shape');
});

test('the conversation takes the shape of OpenAI\'s Responses API, sealed thoughts before the calls they led to', () => {
  const thought = { type: 'reasoning', summary: [], encrypted_content: 'sealed' };
  const shaped = phone.phoneToResponses([
    { role: 'system', content: 'правила' },
    { role: 'user', content: [{ type: 'text', text: 'как на макете' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBOR' } }] },
    { role: 'assistant', content: 'Смотрю', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.js"}' } }], thoughts: [thought] },
    { role: 'tool', tool_call_id: 'c1', content: 'код' }
  ]);
  assert.equal(shaped.instructions, 'правила');
  assert.deepEqual(shaped.input, [
    { role: 'user', content: [{ type: 'input_text', text: 'как на макете' }, { type: 'input_image', image_url: 'data:image/png;base64,iVBOR' }] },
    thought,
    { role: 'assistant', content: [{ type: 'output_text', text: 'Смотрю' }] },
    { type: 'function_call', call_id: 'c1', name: 'read_file', arguments: '{"path":"a.js"}' },
    { type: 'function_call_output', call_id: 'c1', output: 'код' }
  ]);
});

test('the phone is a computer: linked from the page, a project in the browser, the AI\'s task, files, preview, ZIP', async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-phone-'));
  const page = `<!doctype html><title>Ровер</title><link rel="stylesheet" href="style.css"><h1>Ровер</h1>`;
  const provider = fakeProvider(body => {
    if (body.messages.some(message => Array.isArray(message.content))) return [{ choices: [{ index: 0, delta: { content: 'Вижу макет.' }, finish_reason: 'stop' }] }];
    const tools = body.messages.filter(message => message.role === 'tool').length;
    if (tools === 0) return [{ choices: [{ index: 0, delta: { content: 'Пишу страницу.', tool_calls: [{ index: 0, id: 'w1', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'index.html', content: page }) } }, { index: 1, id: 'w2', type: 'function', function: { name: 'write_file', arguments: '{"path":"style.css","content":"h1{color:red}"}' } }] }, finish_reason: 'tool_calls' }] }];
    if (tools === 2) return [{ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'e1', type: 'function', function: { name: 'edit_file', arguments: JSON.stringify({ path: 'style.css', old_string: 'red', new_string: 'orange' }) } }, { index: 1, id: 'l1', type: 'function', function: { name: 'list_files', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] }];
    return [{ choices: [{ index: 0, delta: { content: 'Готово: страница игры в index.html.' }, finish_reason: 'stop' }] }, { choices: [], usage: { prompt_tokens: 900, completion_tokens: 40 } }];
  });
  provider.server.listen(0, '127.0.0.1');
  await once(provider.server, 'listening');
  const providerPort = provider.server.address().port;
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', BOX_RUNNER: '', CLOUD_ANTHROPIC_API_KEY: '', CLOUD_OPENAI_API_KEY: '', CLOUD_CUSTOM_BASE_LOCAL: '1' }, stdio: 'ignore' });
  try {
    await until(async () => { try { return (await realFetch(`${base}/healthz`)).ok; } catch { return false; } }, 'server');
    const owner = client();
    assert.equal((await owner('POST', '/api/auth/register', { handle: 'pocket', name: 'Карман', password: 'secret12' })).status, 200);
    const boot = (await owner('GET', '/api/bootstrap')).body;
    assert.ok(boot.account.id, 'the page knows whose phone it turns on');
    assert.equal((await owner('POST', '/api/cloud/keys/custom', { key: 'my-key-1234567890abcdef', base: `http://127.0.0.1:${providerPort}/v1` })).status, 200);

    // The code sandbox comes with a sandbox of its own: no origin, nothing of the account.
    const runner = await realFetch(`${base}/runner.html`);
    assert.equal(runner.status, 200);
    assert.match(runner.headers.get('content-security-policy'), /^sandbox allow-scripts;/);
    assert.equal(runner.headers.get('x-frame-options'), null, 'the page may put it in a frame');

    const deviceId = await phone.linkPhone(owner.api, boot.account.id, 'iPhone');
    await until(() => phone.phoneState().online, 'phone online');
    assert.equal(phone.isThisPhone(deviceId), true);
    assert.equal(JSON.parse(localStorage.getItem(phone.PHONE_KEY))[boot.account.id].deviceId, deviceId, 'the link is kept for this account');

    // A channel that said nothing for too long (the phone slept, the request stayed open) is opened again.
    phone.phoneCheckChannel(60000);
    assert.doesNotMatch(clockJournal(), /opening it again/, 'a channel that just spoke stays');
    phone.phoneCheckChannel(-1);
    assert.match(clockJournal(), /channel silent for \d+s; opening it again/);
    await until(() => /channel to the site lost[^\n]*\n[^]*channel to the site open/.test(clockJournal().slice(clockJournal().lastIndexOf('opening it again'))), 'channel open again');
    await until(() => phone.phoneState().online, 'phone online again');

    // «Новый проект» on the phone: the folder is made in the browser, with its README.
    const made = await owner('POST', `/api/devices/${deviceId}/projects`, { name: 'Ровер', idea: 'Марсоход собирает образцы', category: 'games' });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    const workspaceId = made.body.workspaceId;
    const view = (await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace;
    assert.equal(view.device.platform, 'phone');
    assert.ok(view.key, 'the owner\'s page finds the folder in its browser by its key');
    assert.equal(view.isGit, false);
    const custom = view.device.engines.find(item => item.id === 'cloud-custom');
    assert.equal(custom?.ok, true, JSON.stringify(view.device.engines));
    assert.equal(view.device.engines.some(item => item.outdated), false, 'no «update the agent» on a phone');
    const tree = (await owner('GET', `/api/workspaces/${workspaceId}/tree`)).body;
    assert.deepEqual(tree.entries.map(entry => entry.path), ['README.md']);
    assert.deepEqual([tree.size.files, tree.size.bytes, tree.size.partial], [1, tree.entries[0].size, false], 'the weight of the project comes with its list');
    const readme = (await owner('GET', `/api/workspaces/${workspaceId}/file?path=README.md`)).body;
    assert.match(readme.content, /^# Ровер\n\nМарсоход собирает образцы/);

    // The AI's task: the model is asked through the cloud, its tools change the files in the browser.
    const sent = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Сделай страницу игры', mode: 'edit', engine: 'cloud-custom', model: 'mock-coder' });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    const finished = await until(async () => {
      const found = (await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace?.tasks?.find(item => item.id === sent.body.task.id);
      return ['done', 'error', 'interrupted'].includes(found?.status) ? found : null;
    }, 'task finished');
    assert.equal(finished.status, 'done', JSON.stringify(finished.events?.slice(-3)));
    const kinds = finished.events.map(event => event.tool ? `${event.kind}:${event.tool}` : event.kind);
    for (const kind of ['start', 'text', 'tool:write', 'tool_result', 'tool:edit', 'tool:read', 'done']) assert.ok(kinds.includes(kind), `${kind} in ${kinds.join(', ')}`);
    assert.match(finished.events.find(event => event.kind === 'done').text, /Готово: страница игры/);
    const chat = provider.calls.filter(item => item.url === '/v1/chat/completions');
    assert.equal(chat.length, 3);
    assert.equal(chat[0].body.model, 'mock-coder');
    assert.deepEqual(chat[0].body.tools.map(item => item.function.name), ['list_files', 'read_file', 'search', 'write_file', 'edit_file', 'delete_file', 'run_js', 'run_python', 'ask_user', 'todo']);
    assert.match(chat[0].body.messages[0].content, /на телефоне человека/);
    assert.match(chat[2].body.messages.find(message => message.tool_call_id === 'l1').content, /index\.html \(\d+ Б\)/, 'the list shows the file just written');
    const css = (await owner('GET', `/api/workspaces/${workspaceId}/file?path=style.css`)).body;
    assert.equal(css.content, 'h1{color:orange}');

    // «Откатить»: the folder as it was before the task; «Вернуть» brings the task's files back.
    assert.ok(finished.events.some(event => event.kind === 'checkpoint'), 'a checkpoint before the task');
    assert.deepEqual(finished.events.find(event => event.kind === 'changes')?.files, [{ path: 'index.html', status: '??' }, { path: 'style.css', status: '??' }]);
    const reverted = await owner('POST', `/api/tasks/${sent.body.task.id}/revert`, {});
    assert.equal(reverted.status, 200, JSON.stringify(reverted.body));
    assert.equal(reverted.body.task.reverted.files, 2);
    assert.deepEqual((await owner('GET', `/api/workspaces/${workspaceId}/tree`)).body.entries.map(entry => entry.path), ['README.md']);
    assert.equal((await owner('POST', `/api/tasks/${sent.body.task.id}/revert`, { undo: true })).status, 200);
    assert.equal((await owner('GET', `/api/workspaces/${workspaceId}/file?path=style.css`)).body.content, 'h1{color:orange}');

    // A picture with the task: saved in the project's .prostim/inbox (hidden in Files), sent to the model itself.
    const picture = await owner('POST', '/api/files', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'), { 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent('макет.png') });
    assert.equal(picture.body.kind, 'image', JSON.stringify(picture.body));
    const looked = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Сделай как на макете', mode: 'edit', engine: 'cloud-custom', model: 'mock-coder', attachments: [picture.body.id] });
    const seen = await until(async () => {
      const found = (await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace?.tasks?.find(item => item.id === looked.body.task.id);
      return ['done', 'error', 'interrupted'].includes(found?.status) ? found : null;
    }, 'picture task finished');
    assert.equal(seen.status, 'done', JSON.stringify(seen.events?.slice(-3)));
    const asked = provider.calls.find(item => item.body?.messages?.some(message => Array.isArray(message.content)))?.body.messages.find(message => Array.isArray(message.content));
    assert.match(asked.content[0].text, /^Сделай как на макете\n\nК задаче приложены файлы, они лежат в папке проекта:\n- \.prostim\/inbox\/\w+-макет\.png \(изображение\)$/);
    assert.equal(asked.content[1].type, 'image_url');
    assert.match(asked.content[1].image_url.url, /^data:image\/png;base64,iVBORw0KGgo/);
    const inbox = /\.prostim\/inbox\/\w+-макет\.png/.exec(asked.content[0].text)[0];
    assert.equal((await owner('GET', `/api/workspaces/${workspaceId}/file?path=${encodeURIComponent(inbox)}`)).body.binary, true, 'the picture is in the project');
    assert.ok(!(await owner('GET', `/api/workspaces/${workspaceId}/tree`)).body.entries.some(entry => entry.path.startsWith('.prostim')), 'not shown in Files');

    // GPT: listed on the phone before there is a key (its tile leads to the keys); with one it does the task here,
    // without Codex, through the Responses API.
    const gptOf = async () => (await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace.device.engines.find(item => item.id === 'cloud-gpt');
    const waiting = await gptOf();
    assert.deepEqual([waiting.ok, waiting.needsKey], [false, true]);
    assert.match(waiting.note, /добавь свой ключ OpenAI/);
    assert.equal(waiting.runs, 'GPT-6.2 Sol', 'the page names the model it will run');
    assert.equal((await owner('POST', '/api/cloud/keys/gpt', { key: 'gpt-key-1234567890abcdef', base: `http://127.0.0.1:${providerPort}/v1` })).status, 200);
    assert.equal((await gptOf()).ok, true);
    const byGpt = await owner('POST', `/api/workspaces/${workspaceId}/tasks`, { prompt: 'Запиши заметку', mode: 'edit', engine: 'cloud-gpt' });
    assert.equal(byGpt.status, 200, JSON.stringify(byGpt.body));
    const noted = await until(async () => {
      const found = (await owner('GET', `/api/workspaces/${workspaceId}`)).body.workspace?.tasks?.find(item => item.id === byGpt.body.task.id);
      return ['done', 'error', 'interrupted'].includes(found?.status) ? found : null;
    }, 'GPT task finished');
    assert.equal(noted.status, 'done', JSON.stringify(noted.events?.slice(-3)));
    assert.equal((await owner('GET', `/api/workspaces/${workspaceId}/file?path=gpt.txt`)).body.content, 'от GPT');
    const steps = provider.calls.filter(item => item.url === '/v1/responses');
    assert.equal(steps.length, 2);
    assert.deepEqual([steps[0].body.model, steps[0].body.store, steps[0].body.tools[0].type], ['gpt-6.2-sol', false, 'function']);
    assert.deepEqual(steps[1].body.input.slice(-3).map(item => item.type), ['reasoning', 'function_call', 'function_call_output'], 'its sealed thought goes back with the call');

    // The person edits a file from the site: the hash guards against a newer one on the phone.
    assert.equal((await owner('PUT', `/api/workspaces/${workspaceId}/file`, { path: 'style.css', content: 'h1{color:blue}', baseHash: css.hash })).status, 200);
    const stale = await owner('PUT', `/api/workspaces/${workspaceId}/file`, { path: 'style.css', content: 'h1{color:green}', baseHash: css.hash });
    assert.notEqual(stale.status, 200, 'an edit from an old copy is refused');

    // The folder as a site: the page, its style by a root path, a folder without its slash.
    const { url } = (await owner('POST', `/api/workspaces/${workspaceId}/preview`, {})).body;
    const html = await realFetch(`${base}${url}`);
    assert.equal(html.status, 200);
    assert.match(await html.text(), /<h1>Ровер<\/h1>/);
    assert.match(html.headers.get('content-security-policy'), /^sandbox/);
    const style = await realFetch(`${base}${url}style.css`);
    assert.equal(await style.text(), 'h1{color:blue}');
    assert.match(style.headers.get('content-type'), /text\/css/);
    assert.equal((await realFetch(`${base}${url}.prostim/x`)).status, 404, 'hidden files stay closed');
    assert.equal(style.headers.get('cross-origin-embedder-policy'), null, 'a preview for the page at / is as it was');
    // A frame of the cross-origin isolated page (/app): its answers say they keep its rules and may be loaded from
    // the frame's own origin.
    const framed = (await owner('POST', `/api/workspaces/${workspaceId}/preview`, { isolated: true })).body.url;
    assert.notEqual(framed, url, 'a token of its own');
    for (const file of ['', 'style.css', 'missing.png']) {
      const answer = await realFetch(`${base}${framed}${file}`);
      assert.equal(answer.headers.get('cross-origin-embedder-policy'), 'require-corp', file);
      assert.equal(answer.headers.get('cross-origin-resource-policy'), 'cross-origin', file);
      await answer.arrayBuffer();
    }
    assert.equal((await owner('POST', `/api/workspaces/${workspaceId}/preview`, { port: 3000 })).status, 409, 'a phone has no servers');

    // Files from the phone and the project as a ZIP.
    assert.equal(await phone.addPhoneFiles(view.key, [new File(['{"level":1}'], 'level.json', { type: 'application/json' })]), 1);
    const zip = new Uint8Array(await (await phone.phoneZip(view.key)).arrayBuffer());
    assert.deepEqual([...zip.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04], 'a ZIP');
    const names = new TextDecoder().decode(zip);
    for (const name of ['README.md', 'index.html', 'style.css', 'level.json']) assert.ok(names.includes(name), name);

    // Removed from dotop: on a phone its files go with it.
    assert.equal((await owner('POST', `/api/workspaces/${workspaceId}/remove`, {})).status, 200);
    assert.equal((await (await phone.phoneZip(view.key)).arrayBuffer()).byteLength, 22, 'nothing left but an empty archive');

    // Off on this phone: the agent stops; the link is forgotten here, the device stays for the next time.
    phone.unlinkPhone();
    assert.equal(phone.phoneState().linked, false);
    assert.equal(JSON.parse(localStorage.getItem(phone.PHONE_KEY))[boot.account.id], undefined);
    const offline = await until(async () => { const answer = await owner('POST', `/api/devices/${deviceId}/projects`, { name: 'Ещё' }); return answer.status === 409 ? answer : null; }, 'phone offline');
    assert.equal(offline.body.error, 'Телефон «iPhone» не в сети — открой на нём dotop');

    // Three phones at most; the same phone turned on again is not a new one.
    for (let index = 0; index < 2; index += 1) assert.equal((await owner('POST', '/api/devices/phone', { name: 'Планшет' })).status, 200);
    assert.equal((await owner('POST', '/api/devices/phone', { name: 'Лишний' })).status, 403);
    const again = await owner('POST', '/api/devices/phone', { name: 'iPhone', deviceId });
    assert.equal(again.body.deviceId, deviceId);
  } finally {
    phone.stopPhone();
    server.kill();
    provider.server.close();
    // The server may still be writing its data as it exits.
    await rm(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
