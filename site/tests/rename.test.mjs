import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The service was called про.стим before it became dotop. A database from before the rename keeps working:
// the official account (id «prostim», which messages and notifications point to) takes the new name and handle.
const root = fileURLToPath(new URL('../', import.meta.url));
const port = 5700 + Math.floor(Math.random() * 50); // apart from the other suites (4600–5599)
const base = `http://127.0.0.1:${port}`;
let dataDir;

async function start() {
  const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', MOVED_TO: '' }, stdio: 'ignore' });
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try { if ((await fetch(`${base}/healthz`)).ok) return server; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error('server did not start');
}
async function stop(server) { server.kill(); await once(server, 'exit'); }

test.before(async () => { dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-rename-')); });
test.after(async () => { await rm(dataDir, { recursive: true, force: true }); });

test('a database from before the rename: the official account becomes dotop, and new people hear from @dotop', async () => {
  let server = await start();
  const file = path.join(dataDir, 'db.json');
  for (let attempt = 0; attempt < 50; attempt += 1) { try { await stat(file); break; } catch { await new Promise(resolve => setTimeout(resolve, 100)); } }
  await stop(server);
  const db = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(db.users.prostim.handle, 'dotop', 'a fresh database starts with the new handle');
  Object.assign(db.users.prostim, { name: 'про' + '.стим', handle: 'prostim', initials: 'ПС' });
  await writeFile(file, JSON.stringify(db));

  server = await start();
  try {
    const register = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle: 'newcomer', name: 'Новичок', password: 'pass-for-tests' }) });
    assert.equal(register.status, 200);
    const cookie = register.headers.get('set-cookie').split(';')[0];
    const boot = await (await fetch(`${base}/api/bootstrap`, { headers: { cookie } })).json();
    const official = boot.threads.find(thread => thread.handle === 'dotop');
    assert.ok(official, 'the welcome message comes from @dotop');
    assert.equal(official.name, 'dotop');
    const taken = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle: 'dotop', name: 'Самозванец', password: 'pass-for-tests' }) });
    assert.equal(taken.status, 409, 'nobody else can take the handle');
  } finally {
    await stop(server);
  }
});
