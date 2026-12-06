import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Codex as a server (codex app-server): a stand-in that speaks its protocol (JSON lines, requests both ways)
// shows what the agent does with it — approvals and questions go to the site, words stream, a message the
// person adds joins the turn, «Стоп» interrupts the turn.
const root = fileURLToPath(new URL('../', import.meta.url));
const agentFile = path.join(root, 'agent/prostim-agent.mjs');

const FAKE_CODEX = `#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const argv = process.argv.slice(2);
const log = entry => fs.appendFileSync(process.env.FAKE_CODEX_LOG, JSON.stringify(entry) + '\\n');
if (argv[0] === '--version') { console.log('codex-cli 0.174.0'); process.exit(0); }
if (argv[0] === 'login') { console.log('Logged in using ChatGPT'); process.exit(0); }
if (argv[0] === 'app-server' && argv.includes('--help')) { console.log('Commands: generate-ts generate-json-schema'); process.exit(0); }
if (argv[0] !== 'app-server') { console.error('only app-server here'); process.exit(2); }
log({ args: argv, cwd: process.cwd() });
const out = message => process.stdout.write(JSON.stringify(message) + '\\n');
const note = (method, params) => out({ method, params });
const waiting = new Map();
let asked = 100;
const ask = (method, params) => new Promise(resolve => { const id = asked++; waiting.set(id, resolve); out({ id, method, params }); });
let thread = '';
let turn = '';
let turns = 0;
let hold = null;
const item = (kind, value) => note('item/' + kind, { threadId: thread, turnId: turn, item: value });
const finish = (status, text) => {
  if (text) {
    item('started', { type: 'agentMessage', id: 'm' + turns, text: '' });
    for (const piece of text.match(/.{1,6}/g)) note('item/agentMessage/delta', { threadId: thread, turnId: turn, itemId: 'm' + turns, delta: piece });
    item('completed', { type: 'agentMessage', id: 'm' + turns, text });
  }
  note('thread/tokenUsage/updated', { threadId: thread, turnId: turn, tokenUsage: { last: { inputTokens: 120, outputTokens: 30 }, total: {} } });
  note('turn/completed', { threadId: thread, turn: { id: turn, status, error: status === 'failed' ? { message: 'boom' } : null, items: [] } });
};
async function work(prompt) {
  if (/команд/.test(prompt)) {
    note('turn/plan/updated', { threadId: thread, turnId: turn, plan: [{ step: 'Запустить команду', status: 'inProgress' }, { step: 'Спросить цвет', status: 'pending' }] });
    const command = "/bin/zsh -lc 'touch made.txt'";
    item('started', { type: 'commandExecution', id: 'c1', command, status: 'inProgress' });
    const approval = await ask('item/commandExecution/requestApproval', { threadId: thread, turnId: turn, itemId: 'c1', command, reason: 'Создать файл вне песочницы', availableDecisions: ['accept', 'acceptForSession', 'decline', 'cancel'] });
    log({ approval });
    const yes = approval.result && /^accept/.test(approval.result.decision);
    if (yes) fs.writeFileSync(path.join(process.cwd(), 'made.txt'), 'made');
    item('completed', { type: 'commandExecution', id: 'c1', command, status: yes ? 'completed' : 'declined', exitCode: yes ? 0 : null, aggregatedOutput: yes ? 'ok' : '' });
    item('completed', { type: 'fileChange', id: 'f1', status: 'completed', changes: [{ path: path.join(process.cwd(), 'notes.md'), kind: { type: 'add' }, diff: 'первая строка' }] });
    const question = await ask('item/tool/requestUserInput', { threadId: thread, turnId: turn, itemId: 'u1', isBlocking: true, questions: [{ id: 'color', header: 'Цвет', question: 'Какой цвет кнопки?', isOther: true, isSecret: false, options: [{ label: 'Синий', description: 'как в Steam' }, { label: 'Красный', description: '' }] }] });
    log({ question });
    const said = question.result?.answers?.color?.answers?.[0] || 'нет ответа';
    return finish('completed', 'Сделал: ' + said);
  }
  if (/жди/.test(prompt)) { hold = text => finish('completed', 'Услышал: ' + text); return; }
  finish('failed');
}
let rest = '';
process.stdin.on('data', chunk => {
  const lines = (rest + chunk).split('\\n');
  rest = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    const message = JSON.parse(line);
    log({ in: message });
    if (message.id !== undefined && !message.method) { waiting.get(message.id)?.(message); waiting.delete(message.id); continue; }
    const params = message.params || {};
    if (message.method === 'initialize') out({ id: message.id, result: { userAgent: 'fake' } });
    else if (message.method === 'thread/start' || message.method === 'thread/resume') {
      if (message.method === 'thread/resume' && params.threadId !== 'thr-1') { out({ id: message.id, error: { code: -32600, message: 'no rollout found for thread id ' + params.threadId } }); continue; }
      thread = 'thr-1';
      out({ id: message.id, result: { thread: { id: thread }, model: 'gpt-fake' } });
      note('thread/started', { thread: { id: thread } });
    } else if (message.method === 'turn/start') {
      turns += 1;
      turn = 'turn-' + turns;
      out({ id: message.id, result: { turn: { id: turn, status: 'inProgress', items: [] } } });
      note('turn/started', { threadId: thread, turn: { id: turn, status: 'inProgress' } });
      work(params.input.map(part => part.text).join(' '));
    } else if (message.method === 'turn/steer') {
      if (!hold || params.expectedTurnId !== turn) { out({ id: message.id, error: { code: -32600, message: 'no active turn' } }); continue; }
      out({ id: message.id, result: { turnId: turn } });
      const heard = hold; hold = null;
      setTimeout(() => heard(params.input.map(part => part.text).join(' ')), 50);
    } else if (message.method === 'turn/interrupt') {
      out({ id: message.id, result: {} });
      hold = null;
      finish('interrupted');
    } else if (message.method !== 'initialized') out({ id: message.id, error: { code: -32601, message: 'unknown method' } });
  }
});
process.stdin.on('end', () => { log({ closed: true }); process.exit(0); });
`;

test('Codex through its app server: the command and the question go to the site, the words stream, a message joins the turn, «Стоп» interrupts it', async () => {
  const port = 5980 + Math.floor(Math.random() * 40);
  const base = `http://127.0.0.1:${port}`;
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-codex-data-'));
  const home = await mkdtemp(path.join(os.tmpdir(), 'dotop-codex-home-'));
  const folder = path.join(home, 'shop');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'README.md'), '# Магазин\n');
  const codex = path.join(home, 'codex');
  await writeFile(codex, FAKE_CODEX);
  await chmod(codex, 0o755);
  const log = path.join(home, 'codex.log');
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', BOX_RUNNER: '', CLOUD_ANTHROPIC_API_KEY: '', CLOUD_OPENAI_API_KEY: '' }, stdio: 'ignore' });
  const client = () => {
    let cookie = '';
    return async (method, url, body) => {
      const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return { status: response.status, body: await response.json().catch(() => ({})) };
    };
  };
  const until = async (check, label) => {
    for (let attempt = 0; attempt < 200; attempt += 1) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 150)); }
    throw new Error(`timed out: ${label}`);
  };
  const entries = async () => (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  let agent;
  try {
    await until(async () => { try { return (await fetch(`${base}/healthz`)).ok; } catch { return false; } }, 'server');
    const author = client();
    await author('POST', '/api/auth/register', { handle: 'codexer', name: 'Автор', password: 'secret12' });
    const { code } = (await author('POST', '/api/devices/pair-code')).body;
    const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Mac' }) }).then(response => response.json());
    const configFile = path.join(home, '.prostim', 'agent.json');
    await mkdir(path.dirname(configFile), { recursive: true });
    await writeFile(configFile, JSON.stringify({ server: base, token: claim.token, deviceId: claim.deviceId, owner: claim.owner, workspaces: [] }));
    agent = spawn(process.execPath, [agentFile, '--dir', folder, '--allow', 'full'], { env: { ...process.env, HOME: home, CODEX_HOME: path.join(home, '.codex'), PROSTIM_AGENT_CONFIG: configFile, PROSTIM_NO_UPDATE: '1', PROSTIM_CODEX: codex, PROSTIM_CLAUDE: path.join(home, 'no-claude'), PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, FAKE_CODEX_LOG: log, OLLAMA_HOST: 'http://127.0.0.1:9' }, stdio: 'ignore' });
    const workspace = await until(async () => (await author('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'shop'), 'agent online');
    assert.ok(workspace.device.engines.find(item => item.id === 'codex')?.ok, JSON.stringify(workspace.device.engines));
    const view = async id => (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace.tasks.find(item => item.id === id);
    const ended = id => until(async () => { const found = await view(id); return ['done', 'error', 'cancelled'].includes(found?.status) ? found : null; }, `task ${id} finished`);

    // A command outside the sandbox and a question: both wait for the person on the site.
    const task = (await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Запусти команду и спроси цвет', mode: 'edit', engine: 'codex' })).body.task;
    const approval = await until(async () => (await view(task.id))?.events?.find(event => event.kind === 'ask' && event.type === 'tool'), 'Codex asks to run a command');
    assert.equal(approval.tool, 'Bash');
    assert.equal(approval.command, 'touch made.txt', 'the shell around the command is taken off');
    assert.equal(approval.text, 'Создать файл вне песочницы');
    await assert.rejects(readFile(path.join(folder, 'made.txt')), 'nothing runs before the yes');
    assert.equal((await author('POST', `/api/tasks/${task.id}/asks/${approval.id}`, { allow: true })).status, 200);
    const question = await until(async () => (await view(task.id))?.events?.find(event => event.kind === 'ask' && event.type === 'question'), 'Codex asks a question');
    assert.equal(question.questions[0].question, 'Какой цвет кнопки?');
    assert.deepEqual(question.questions[0].options.map(option => option.label), ['Синий', 'Красный']);
    assert.equal((await author('POST', `/api/tasks/${task.id}/asks/${question.id}`, { answers: { 'Какой цвет кнопки?': 'Синий' } })).status, 200);
    const done = await ended(task.id);
    assert.equal(done.status, 'done', JSON.stringify(done.events.slice(-3)));
    assert.equal(await readFile(path.join(folder, 'made.txt'), 'utf8'), 'made');
    const steps = done.events;
    assert.ok(steps.some(event => event.kind === 'start' && event.engine === 'codex' && event.sessionId === 'thr-1' && event.model === 'gpt-fake'));
    assert.ok(steps.some(event => event.kind === 'tool' && event.tool === 'bash' && event.command === 'touch made.txt'));
    assert.ok(steps.some(event => event.kind === 'tool_result' && event.id === 'c1' && event.ok === true));
    assert.ok(steps.some(event => event.kind === 'tool' && event.tool === 'write' && event.path === 'notes.md' && event.diff?.[0]?.text === 'первая строка'));
    assert.ok(steps.some(event => event.kind === 'tool' && event.tool === 'plan' && event.todos?.[0]?.status === 'in_progress'));
    assert.ok(steps.some(event => event.kind === 'text' && event.text === 'Сделал: Синий'));
    const finish = steps.find(event => event.kind === 'done');
    assert.equal(finish.text, 'Сделал: Синий');
    assert.equal(finish.tokens, 150);
    assert.equal(finish.sessionId, 'thr-1');
    const first = await entries();
    assert.ok(first[0].args.some(arg => arg.startsWith('mcp_servers.dotop.command=')), 'dotop\'s tools come as the MCP server «dotop»');
    const started = first.find(entry => entry.in?.method === 'thread/start').in.params;
    assert.equal(started.sandbox, 'workspace-write');
    assert.equal(started.approvalPolicy, 'on-request', '«Правки» ask before anything outside the folder');
    assert.equal(await realpath(started.cwd), await realpath(folder));
    assert.match(started.developerInstructions, /dotop_ask/, 'the note goes as instructions, not into the person\'s words');
    assert.equal(first.find(entry => entry.in?.method === 'turn/start').in.params.input[0].text, 'Запусти команду и спроси цвет');
    assert.equal(first.find(entry => entry.approval).approval.result.decision, 'accept');
    assert.deepEqual(first.find(entry => entry.question).question.result.answers, { color: { answers: ['Синий'] } });
    assert.ok(first.some(entry => entry.closed), 'Codex is let go when the turn ends');

    // The next task of the chat continues the thread; a message the person adds joins the running turn.
    const next = (await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Теперь жди', mode: 'edit', engine: 'codex', chatId: task.chatId })).body.task;
    await until(async () => (await entries()).filter(entry => entry.in?.method === 'turn/start').length === 2, 'the second turn started');
    await until(async () => (await view(next.id))?.status === 'running', 'running');
    const heard = await author('POST', `/api/tasks/${next.id}/say`, { text: 'и кнопку побольше' });
    assert.equal(heard.body.accepted, true, 'Codex hears a message while it works');
    const second = await ended(next.id);
    assert.equal(second.status, 'done', JSON.stringify(second.events.slice(-3)));
    assert.ok(second.events.some(event => event.kind === 'user' && event.text === 'и кнопку побольше'));
    assert.equal(second.events.find(event => event.kind === 'done').text, 'Услышал: и кнопку побольше');
    const log2 = await entries();
    assert.equal(log2.find(entry => entry.in?.method === 'thread/resume')?.in.params.threadId, 'thr-1', 'the chat\'s thread goes on');
    assert.equal(log2.find(entry => entry.in?.method === 'turn/steer')?.in.params.expectedTurnId, 'turn-1');

    // «Стоп» interrupts the turn: Codex ends it itself and the task is cancelled, not failed.
    const third = (await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Опять жди', mode: 'read', engine: 'codex', chatId: task.chatId })).body.task;
    await until(async () => (await entries()).filter(entry => entry.in?.method === 'turn/start').length === 3, 'the third turn started');
    await until(async () => (await view(third.id))?.status === 'running', 'running');
    await author('POST', `/api/tasks/${third.id}/cancel`);
    const stopped = await ended(third.id);
    assert.equal(stopped.status, 'cancelled', JSON.stringify(stopped.events.slice(-3)));
    const log3 = await entries();
    assert.ok(log3.some(entry => entry.in?.method === 'turn/interrupt'), 'the turn is interrupted, not the process killed');
    const resumed = log3.filter(entry => entry.in?.method === 'thread/resume').at(-1).in.params;
    assert.equal(resumed.sandbox, 'read-only');
    assert.equal(resumed.approvalPolicy, 'never', '«Анализ» asks nothing and changes nothing');
  } finally {
    agent?.kill('SIGTERM');
    server.kill();
    await once(server, 'exit').catch(() => {});
    await rm(dataDir, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});
