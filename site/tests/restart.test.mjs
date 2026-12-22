// A new version must not be seen by the people on the site: the port is held by systemd (deploy/aws/prostim.socket),
// so what they ask while the server starts again waits, and the server on its way out answers what it has begun.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const ask = port => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: '/healthz', agent: false }, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); }).on('error', reject);
});

test('what is asked between two servers waits for the next one', { skip: process.platform === 'win32', timeout: 30000 }, async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-restart-'));
  const holder = net.createServer();
  await new Promise(resolve => holder.listen(0, '127.0.0.1', resolve));
  const { port } = holder.address();
  // The part of systemd is played by a shell: it keeps the open port as its number 3, answers nobody, and starts one
  // server after another with it, a server for every line it is given.
  const server = 'echo "pid $$"; LISTEN_FDS=1 LISTEN_PID=$$ exec "$0" server/index.mjs </dev/null';
  const keeper = spawn('/bin/sh', ['-c', 'while read line; do /bin/sh -c "$1" "$0"; echo "left $?"; done', process.execPath, server], {
    cwd: root, stdio: ['pipe', 'pipe', 'inherit', holder._handle.fd],
    env: { ...process.env, PORT: '1', HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', NODE_ENV: '', ASSETS: '' }
  });
  await new Promise(resolve => holder.close(resolve));
  let said = '';
  keeper.stdout.on('data', part => { said += part; });
  const hears = async pattern => {
    for (let wait = 0; wait < 1000; wait += 1) {
      const found = said.match(pattern);
      if (found) return found[1];
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(`no ${pattern} in: ${said}`);
  };
  let pid = 0;
  try {
    keeper.stdin.write('\n');
    pid = Number(await hears(/pid (\d+)/));
    assert.equal(await ask(port), 200);
    process.kill(pid, 'SIGTERM');
    assert.equal(await hears(/left (\d+)/), '0', 'it leaves by itself, with its data written');
    said = '';
    const waiting = Promise.all([ask(port), ask(port), ask(port)]);
    keeper.stdin.write('\n');
    pid = Number(await hears(/pid (\d+)/));
    assert.deepEqual(await waiting, [200, 200, 200]);
  } finally {
    keeper.stdin.end();
    try { if (pid) process.kill(pid, 'SIGKILL'); } catch {}
    keeper.kill();
    await rm(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('the deploy installs the port\'s unit, and gives the port back when the new version does not start', async () => {
  const [deploy, socket, service] = await Promise.all(['deploy.sh', 'prostim.socket', 'prostim.service'].map(name => readFile(path.join(root, '../deploy/aws', name), 'utf8')));
  assert.match(deploy, /for unit in prostim\.service prostim\.socket /);
  assert.ok(deploy.indexOf('systemctl start prostim.socket') < deploy.indexOf('systemctl restart prostim'));
  assert.match(deploy.slice(deploy.indexOf('did not come up')), /systemctl disable --now --quiet prostim\.socket/);
  const port = service.match(/PORT=(\d+)/)[1];
  assert.match(socket, new RegExp(`ListenStream=0\\.0\\.0\\.0:${port}\\n`));
});
