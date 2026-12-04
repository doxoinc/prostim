import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = 5200 + Math.floor(Math.random() * 40); // apart from social (4900–5199)
const base = `http://127.0.0.1:${port}`;
let server;
let dataDir;

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'prostim-moved-'));
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', MOVED_TO: 'https://new.example/', GIT_COMMIT: 'abcdef1234567' }, stdio: 'pipe' });
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try { if ((await fetch(`${base}/healthz`)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('server did not start');
});

test.after(async () => {
  server?.kill();
  await rm(dataDir, { recursive: true, force: true });
});

test('the old address sends every request to the new one and never opens the database', async () => {
  const health = await (await fetch(`${base}/healthz`)).json();
  assert.deepEqual(health, { ok: true, commit: 'abcdef1', movedTo: 'https://new.example' });
  const page = await fetch(`${base}/p/abc?ref=feed`, { redirect: 'manual' });
  assert.equal(page.status, 308);
  assert.equal(page.headers.get('location'), 'https://new.example/p/abc?ref=feed');
  const post = await fetch(`${base}/api/auth/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(post.status, 308, 'a POST keeps its method on the way over');
  assert.deepEqual(await readdir(dataDir), [], 'no db.json, no uploads folder');
});
