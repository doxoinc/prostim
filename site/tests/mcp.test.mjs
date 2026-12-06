import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// dotop's own tools for Claude Code and Codex: the agent file started with --mcp is their MCP server «dotop»,
// and passes each call to the agent that runs the task, over the loopback, by the task's key.
const root = fileURLToPath(new URL('../', import.meta.url));
const agentFile = path.join(root, 'agent/prostim-agent.mjs');
const listen = async server => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return server.address().port; };

// Speaks MCP (JSON-RPC lines) with a started server.
function mcpClient(child) {
  const waiting = new Map();
  let buffer = '';
  let next = 1;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const message = JSON.parse(buffer.slice(0, index));
      buffer = buffer.slice(index + 1);
      waiting.get(message.id)?.(message);
    }
  });
  return {
    call: (method, params = {}) => new Promise(resolve => { const id = next++; waiting.set(id, resolve); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); }),
    notify: method => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`)
  };
}

test('the MCP server «dotop» speaks MCP and passes calls to the agent by the task\'s key, without settings of its own', async () => {
  const seen = [];
  const host = http.createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    seen.push({ url: request.url, key: request.headers['x-dotop-key'], body: JSON.parse(raw || '{}') });
    response.writeHead(request.headers['x-dotop-key'] === 'right' ? 200 : 403, { 'Content-Type': 'application/json' });
    if (request.headers['x-dotop-key'] !== 'right') return response.end(JSON.stringify({ error: 'Задача уже закончилась' }));
    if (request.url === '/tools') return response.end(JSON.stringify({ tools: [{ name: 'dotop_post', description: 'Пост', inputSchema: { type: 'object', properties: {} } }] }));
    const { name, arguments: args } = JSON.parse(raw);
    response.end(JSON.stringify({ text: `${name}: ${args.title || ''}`, isError: name !== 'dotop_post' }));
  });
  const port = await listen(host);
  const home = await mkdtemp(path.join(os.tmpdir(), 'dotop-mcp-'));
  const start = key => spawn(process.execPath, [agentFile, '--mcp'], { env: { ...process.env, HOME: home, PROSTIM_AGENT_CONFIG: path.join(home, 'none.json'), DOTOP_MCP: `http://127.0.0.1:${port}`, DOTOP_MCP_KEY: key }, stdio: ['pipe', 'pipe', 'inherit'] });
  try {
    const child = start('right');
    const mcp = mcpClient(child);
    const init = await mcp.call('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    assert.equal(init.result.protocolVersion, '2025-03-26', 'it answers in the version the client speaks');
    assert.equal(init.result.serverInfo.name, 'dotop');
    assert.deepEqual(init.result.capabilities, { tools: {} });
    mcp.notify('notifications/initialized');
    const list = await mcp.call('tools/list');
    assert.deepEqual(list.result.tools.map(tool => tool.name), ['dotop_post']);
    const called = await mcp.call('tools/call', { name: 'dotop_post', arguments: { title: 'Привет' } });
    assert.deepEqual(called.result, { content: [{ type: 'text', text: 'dotop_post: Привет' }] });
    const refused = await mcp.call('tools/call', { name: 'other', arguments: {} });
    assert.equal(refused.result.isError, true, 'a refused call is a tool error the model reads, not a protocol error');
    const unknown = await mcp.call('resources/list');
    assert.equal(unknown.error.code, -32601);
    assert.equal((await mcp.call('ping')).result && true, true);
    child.stdin.end();
    const [code] = await once(child, 'exit');
    assert.equal(code, 0, 'it ends when its client closes the input, with no settings file at all');
    assert.ok(seen.every(item => item.key === 'right'));

    const stale = start('wrong');
    const late = mcpClient(stale);
    await late.call('initialize', {});
    assert.deepEqual((await late.call('tools/list')).result.tools, [], 'the tools of a task that ended are gone');
    const after = await late.call('tools/call', { name: 'dotop_post', arguments: {} });
    assert.equal(after.result.isError, true);
    assert.match(after.result.content[0].text, /закончилась/);
    stale.stdin.end();
    await once(stale, 'exit');
  } finally {
    host.close();
    await rm(home, { recursive: true, force: true });
  }
});

// A stand-in for Claude Code: it says which options it has, starts the MCP servers it is given like Claude Code
// does, calls dotop's tools, writes what it saw to a log and answers in stream-json.
const FAKE_CLAUDE = `#!/usr/bin/env node
const { spawn } = require('child_process');
const fs = require('fs');
const argv = process.argv.slice(2);
if (argv[0] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
if (argv[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
if (argv[0] === '--help') { console.log('Usage: claude [options]\\n  --mcp-config <configs...>\\n  --allowedTools <tools...>\\n  --append-system-prompt <prompt>'); process.exit(0); }
const config = JSON.parse(argv[argv.indexOf('--mcp-config') + 1]).mcpServers.dotop;
const server = spawn(config.command, config.args, { env: { ...process.env, ...config.env }, stdio: ['pipe', 'pipe', 'inherit'] });
const waiting = new Map();
let buffer = '';
let next = 1;
server.stdout.on('data', chunk => { buffer += chunk; let i; while ((i = buffer.indexOf('\\n')) >= 0) { const message = JSON.parse(buffer.slice(0, i)); buffer = buffer.slice(i + 1); waiting.get(message.id)(message); } });
const call = (method, params) => new Promise(resolve => { const id = next++; waiting.set(id, resolve); server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\\n'); });
const out = event => process.stdout.write(JSON.stringify(event) + '\\n');
(async () => {
  const init = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '9.9.9' } });
  const tools = (await call('tools/list', {})).result.tools.map(tool => tool.name);
  out({ type: 'system', subtype: 'init', model: 'fake', session_id: 's1' });
  const feedback = (await call('tools/call', { name: 'dotop_feedback', arguments: {} })).result;
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'u1', name: 'mcp__dotop__dotop_feedback', input: {} }] } });
  out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u1', content: feedback.content, is_error: Boolean(feedback.isError) }] } });
  const update = (await call('tools/call', { name: 'dotop_publish_update', arguments: { title: 'Через MCP', kind: 'news', text: 'Привет игрокам' } })).result;
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'u2', name: 'mcp__dotop__dotop_publish_update', input: { title: 'Через MCP' } }] } });
  out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u2', content: update.content, is_error: Boolean(update.isError) }] } });
  fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ args: argv, server: init.result.serverInfo, tools, feedback, update, host: config.env }) + '\\n');
  out({ type: 'result', subtype: 'success', is_error: false, result: 'Готово', num_turns: 2, session_id: 's1' });
  server.stdin.end();
})();
`;

test('Claude Code gets dotop\'s tools as the MCP server «dotop»: players\' comments, an update published from the call, nothing to write in «Анализ»', async () => {
  const port = 6140 + Math.floor(Math.random() * 40); // apart from triage (5920–5959) and phone (6100–6139)
  const base = `http://127.0.0.1:${port}`;
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-mcp-data-'));
  const home = await mkdtemp(path.join(os.tmpdir(), 'dotop-mcp-home-'));
  const folder = path.join(home, 'game');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'README.md'), '# Игра\n');
  const claude = path.join(home, 'claude');
  await writeFile(claude, FAKE_CLAUDE);
  await chmod(claude, 0o755);
  const log = path.join(home, 'claude.log');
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
  let agent;
  try {
    await until(async () => { try { return (await fetch(`${base}/healthz`)).ok; } catch { return false; } }, 'server');
    const author = client();
    await author('POST', '/api/auth/register', { handle: 'mcpauthor', name: 'Автор', password: 'secret12' });
    const project = (await author('POST', '/api/projects', { title: 'Прыгалка', summary: 'Тест', category: 'games' })).body.project;
    const player = client();
    await player('POST', '/api/auth/register', { handle: 'mcpplayer', name: 'Игрок', password: 'secret12' });
    assert.equal((await player('POST', `/api/projects/${project.id}/comments`, { text: 'Камера дёргается при прыжке', label: 'bug' })).status, 200);
    const { code } = (await author('POST', '/api/devices/pair-code')).body;
    const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name: 'Mac' }) }).then(response => response.json());
    const configFile = path.join(home, '.prostim', 'agent.json');
    await mkdir(path.dirname(configFile), { recursive: true });
    await writeFile(configFile, JSON.stringify({ server: base, token: claim.token, deviceId: claim.deviceId, owner: claim.owner, workspaces: [] }));
    agent = spawn(process.execPath, [agentFile, '--dir', folder, '--allow', 'edit'], { env: { ...process.env, HOME: home, PROSTIM_AGENT_CONFIG: configFile, PROSTIM_NO_UPDATE: '1', PROSTIM_CLAUDE: claude, PROSTIM_CODEX: path.join(home, 'no-codex'), PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, FAKE_CLAUDE_LOG: log, OLLAMA_HOST: 'http://127.0.0.1:9' }, stdio: 'ignore' });
    const workspace = await until(async () => (await author('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'game'), 'agent online');
    assert.ok(workspace.device.engines.find(item => item.id === 'claude')?.ok, JSON.stringify(workspace.device.engines));
    assert.equal((await author('POST', `/api/projects/${project.id}/link`, { workspaceId: workspace.id })).status, 200);

    const finished = async mode => {
      const task = (await author('POST', `/api/workspaces/${workspace.id}/tasks`, { prompt: 'Посмотри отзывы и напиши новость', mode, engine: 'claude' })).body.task;
      return until(async () => {
        const found = (await author('GET', `/api/workspaces/${workspace.id}`)).body.workspace.tasks.find(item => item.id === task.id);
        return ['done', 'error'].includes(found?.status) ? found : null;
      }, `${mode} task finished`);
    };
    const done = await finished('edit');
    assert.equal(done.status, 'done', JSON.stringify(done.events.slice(-3)));
    const [run] = (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
    assert.equal(run.server.name, 'dotop');
    assert.deepEqual(run.args.slice(run.args.indexOf('--allowedTools'), run.args.indexOf('--allowedTools') + 2), ['--allowedTools', 'mcp__dotop'], 'Claude Code need not ask before dotop\'s tools: they keep to the mode themselves');
    assert.ok(['dotop_post', 'dotop_feedback', 'dotop_publish_update', 'dotop_edit_post', 'dotop_show_image'].every(name => run.tools.includes(name)), run.tools.join());
    assert.ok(!run.tools.includes('dotop_ask'), 'Claude Code asks with its own AskUserQuestion');
    assert.match(run.feedback.content[0].text, /Камера дёргается при прыжке/);
    assert.equal(run.update.isError, undefined, JSON.stringify(run.update));
    assert.match(run.update.content[0].text, /«Через MCP» опубликовано/);
    assert.match(run.args[run.args.indexOf('--append-system-prompt') + 1], /Инструменты dotop/, 'the note tells it to publish with the tools');
    assert.ok(done.events.some(event => event.kind === 'tool' && event.tool === 'dotop' && event.name === 'dotop_feedback'), 'the call shows as a dotop step');
    assert.ok(done.events.some(event => event.kind === 'update' && event.title === 'Через MCP'), 'the published update shows as a card at once');
    const post = (await author('GET', '/api/bootstrap')).body.projects.find(item => item.id === project.id);
    assert.ok(post.updates.some(item => item.title === 'Через MCP' && item.fromAi), 'the update is in the post');
    const gone = await fetch(`${run.host.DOTOP_MCP}/tools`, { method: 'POST', headers: { 'X-Dotop-Key': run.host.DOTOP_MCP_KEY } });
    assert.equal(gone.status, 403, 'the key ends with its task');

    const read = await finished('read');
    assert.equal(read.status, 'done');
    const second = (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line))[1];
    assert.ok(second.tools.includes('dotop_feedback'));
    assert.ok(!second.tools.some(name => ['dotop_publish_update', 'dotop_edit_post', 'dotop_github'].includes(name)), '«Анализ» publishes nothing');
    assert.equal(second.update.isError, true);
    assert.equal((await author('GET', '/api/bootstrap')).body.projects.find(item => item.id === project.id).updates.filter(item => item.title === 'Через MCP').length, 1);
  } finally {
    agent?.kill('SIGTERM');
    server.kill();
    await once(server, 'exit').catch(() => {});
    await rm(dataDir, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});
