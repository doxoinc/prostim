import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../server/db.mjs';

async function tempDir(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'prostim-db-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('a new data folder starts with an empty state', async t => {
  const dir = await tempDir(t);
  const db = await openDatabase({ directory: dir });
  assert.deepEqual(db.data.users, {});
  db.data.users.a = { handle: 'a' };
  await db.flush();
  assert.equal(JSON.parse(await readFile(path.join(dir, 'db.json'), 'utf8')).users.a.handle, 'a');
});

test('an existing db.json is loaded and keeps its data', async t => {
  const dir = await tempDir(t);
  await writeFile(path.join(dir, 'db.json'), JSON.stringify({ version: 1, users: { a: { handle: 'a' } } }));
  const db = await openDatabase({ directory: dir });
  assert.equal(db.data.users.a.handle, 'a');
  assert.deepEqual(db.data.projects, [], 'missing keys are filled in');
});

for (const [name, content] of [['broken JSON', '{"users": {"a": '], ['an empty file', ''], ['null', 'null'], ['an array', '[]']]) {
  test(`a db.json with ${name} stops the start and is left as it was`, async t => {
    const dir = await tempDir(t);
    const file = path.join(dir, 'db.json');
    await writeFile(file, content);
    await assert.rejects(openDatabase({ directory: dir }), /not starting, so it is not overwritten/);
    await new Promise(resolve => setTimeout(resolve, 400));   // longer than the save debounce
    assert.equal(await readFile(file, 'utf8'), content, 'the file is untouched');
  });
}

test('explicit writes report a failure and later snapshots still persist', async t => {
  const dir = await tempDir(t);
  const db = await openDatabase({ directory: dir });
  const file = path.join(dir, 'db.json');
  const { mkdir, rmdir } = await import('node:fs/promises');
  await mkdir(file);
  db.data.users.one = { sparks: 25 };
  await assert.rejects(db.flush());
  await rmdir(file);
  db.data.users.one.sparks = 15;
  await db.flush();
  assert.equal((await openDatabase({ directory: dir })).data.users.one.sparks, 15);
});
