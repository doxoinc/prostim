import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The self-shutdown of a cloud computer (agent/box-boot.sh, step 6), run on its own against a stand-in server:
// a computer the server no longer wants, or cannot be reached from, stops its agent by itself.
const script = fileURLToPath(new URL('../agent/box-boot.sh', import.meta.url));
const block = async () => {
  const text = await readFile(script, 'utf8');
  const found = /# >>> watchdog[^\n]*\n([\s\S]*?)# <<< watchdog/.exec(text);
  assert.ok(found, 'the watchdog block is marked in box-boot.sh');
  return found[1];
};

async function standIn(t, answer) {
  const server = http.createServer((request, response) => {
    const [status, body] = answer(request);
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

// Runs the block with a stand-in agent (a sleep) and reports whether the watchdog stopped it within `seconds`.
async function run(t, { server, lostMinutes = 30, seconds = 3 }) {
  const work = await mkdtemp(path.join(os.tmpdir(), 'dotop-watchdog-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  await mkdir(path.join(work, '.prostim'), { recursive: true });
  const code = `sleep 30 & agent=$!\n${await block()}\nwait "$agent"; status=$?; kill "$watchdog" 2>/dev/null; exit $status\n`;
  const child = spawn('bash', ['-c', code], { env: { ...process.env, WORK: work, DOTOP_SERVER: server, DOTOP_TOKEN: 'token-1', DOTOP_ALIVE_SECONDS: '0.1', DOTOP_LOST_MINUTES: String(lostMinutes) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  const timer = setTimeout(() => child.kill('SIGKILL'), seconds * 1000);
  const [exitCode, signal] = await once(child, 'exit');
  clearTimeout(timer);
  return { stopped: signal !== 'SIGKILL' && exitCode !== 0, output };
}

test('a computer the server still wants keeps running', async t => {
  const seen = [];
  const server = await standIn(t, request => { seen.push(request.headers.authorization); return [200, { keep: true }]; });
  const { stopped } = await run(t, { server, seconds: 2 });
  assert.equal(stopped, false);
  assert.ok(seen.length >= 5, 'it asks again and again');
  assert.equal(seen[0], 'Bearer token-1', 'with its own key');
});

test('a computer the server calls stopped shuts itself down after five answers', async t => {
  const server = await standIn(t, () => [200, { keep: false }]);
  const { stopped, output } = await run(t, { server });
  assert.equal(stopped, true);
  assert.match(output, /выключаюсь/);
});

test('a computer whose key the server no longer knows shuts itself down', async t => {
  const server = await standIn(t, () => [401, { error: 'Устройство не привязано' }]);
  assert.equal((await run(t, { server })).stopped, true);
});

test('a server without the check (404) changes nothing', async t => {
  const server = await standIn(t, () => [404, { error: 'Не найдено' }]);
  assert.equal((await run(t, { server, seconds: 2 })).stopped, false);
});

test('no answer from the server for the set time shuts the computer down', async t => {
  const { stopped, output } = await run(t, { server: 'http://127.0.0.1:9', lostMinutes: 3 });
  assert.equal(stopped, true);
  assert.match(output, /нет связи с сервером/);
});
