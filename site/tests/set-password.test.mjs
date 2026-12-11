import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dbPatch, makeJob } from '../../deploy/aws/set-password.mjs';
import { verifyPassword } from '../server/util.mjs';

// deploy/aws/set-password.mjs: what it runs on the server, against a copy of db.json, the way SSM runs it (sh -c).
const root = fileURLToPath(new URL('../', import.meta.url));
let dir;
const apply = async (file, job) => execFileSync('sh', ['-c', `node -e "${dbPatch(file, job)}"`]).toString().trim();

test.before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'prostim-pass-')); });
test.after(async () => { await rm(dir, { recursive: true, force: true }); });

test('a new account with its e-mail confirmed, then a new password; taken handles and e-mails are refused', async () => {
  const file = path.join(dir, 'db.json');
  await writeFile(file, JSON.stringify({ users: { u1: { id: 'u1', handle: 'eduardo', name: 'Edu', email: 'taken@example.com', passwordHash: 'old' } }, projects: [] }));
  assert.equal(await apply(file, await makeJob({ handle: 'warcudagames', email: 'warcudagames@example.com', name: 'Warcuda Games', create: true, password: 'first-pass-1' })), 'OK');
  let users = Object.values(JSON.parse(await readFile(file, 'utf8')).users);
  const made = users.find(user => user.handle === 'warcudagames');
  assert.deepEqual([made.name, made.initials, made.email, made.emailVerified, made.onboarding], ['Warcuda Games', 'WG', 'warcudagames@example.com', true, true]);
  assert.equal(await verifyPassword('first-pass-1', made.passwordHash), true);

  assert.equal(await apply(file, await makeJob({ handle: 'warcudagames', create: true, password: 'x-pass-12' })), 'HANDLE_TAKEN');
  assert.equal(await apply(file, await makeJob({ handle: 'another', email: 'taken@example.com', create: true, password: 'x-pass-12' })), 'EMAIL_TAKEN');
  assert.equal(await apply(file, await makeJob({ handle: 'nobody', password: 'x-pass-12' })), 'NO_USER');

  assert.equal(await apply(file, await makeJob({ handle: 'eduardo', password: 'second-pass-2' })), 'OK');
  users = Object.values(JSON.parse(await readFile(file, 'utf8')).users);
  assert.equal(await verifyPassword('second-pass-2', users.find(user => user.handle === 'eduardo').passwordHash), true);
  assert.equal(users.length, 2);
});

test('the site lets the new account in by handle and by e-mail', async () => {
  const data = path.join(dir, 'site');
  const port = 6200 + Math.floor(Math.random() * 40); // apart from every other suite (codex 5980–6019, linux 6050–6089)
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: data, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', ADMIN_HANDLES: 'warcudagames' };
  const start = async () => {
    const server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env, stdio: ['ignore', 'ignore', 'inherit'] });
    for (let attempt = 0; attempt < 50; attempt += 1) {
      try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) return server; } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('server did not start');
  };
  // A server that already exited (it could not take the port) would never send «exit» again.
  const stop = async server => { if (server.exitCode !== null || server.signalCode !== null) return; server.kill('SIGTERM'); await once(server, 'exit'); };
  await stop(await start());   // makes db.json, as the live server has it
  assert.equal(await apply(path.join(data, 'db.json'), await makeJob({ handle: 'warcudagames', email: 'warcudagames@example.com', name: 'Warcuda Games', create: true, password: 'warcuda-pass-1' })), 'OK');
  const server = await start();
  try {
    for (const login of ['warcudagames', 'WarcudaGames@Example.com']) {
      const response = await fetch(`http://127.0.0.1:${port}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle: login, password: 'warcuda-pass-1' }) });
      assert.equal(response.status, 200, login);
      const cookie = response.headers.get('set-cookie').split(';')[0];
      const boot = await (await fetch(`http://127.0.0.1:${port}/api/bootstrap`, { headers: { Cookie: cookie } })).json();
      assert.deepEqual([boot.me.handle, boot.account.email, boot.account.admin], ['warcudagames', 'warcudagames@example.com', true]);
    }
  } finally {
    await stop(server);
  }
});
