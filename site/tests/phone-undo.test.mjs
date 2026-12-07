import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeIndexedDb } from './fixtures/fake-indexeddb.mjs';

// «Откатить» and «Вернуть» on a phone (src/phone-files.js): each task keeps the files it changed as they were,
// whoever wrote them — the page (the phone's own AI, an upload) or the Linux (Claude Code, Codex).
globalThis.indexedDB = fakeIndexedDb();
const files = await import('../src/phone-files.js');
const { putRecord, deleteRecord, getRecord, metaGet, startCheckpoint, finishCheckpoint, revertCheckpoint, forgetCheckpoints, projectFs } = files;

const textOf = async (key, path) => (await getRecord(key, path))?.text ?? null;
const bytes = text => new TextEncoder().encode(text);

test('a task is undone and done again; undoing an older task takes the later ones back too', async () => {
  const key = 'undo-page';
  await putRecord(key, 'README.md', '# Проект\n');
  await putRecord(key, 'style.css', 'h1{}');

  const first = startCheckpoint(key);
  await putRecord(key, 'README.md', '# Игра\n');
  await putRecord(key, 'README.md', '# Игра 2\n');
  await putRecord(key, 'game.js', 'go()');
  await putRecord(key, 'node_modules/x/index.js', 'x');
  assert.deepEqual(await finishCheckpoint(first), [{ path: 'README.md', status: 'M' }, { path: 'game.js', status: '??' }], 'what changed, as git says it; installed packages are not kept');

  const second = startCheckpoint(key);
  await deleteRecord(key, 'style.css');
  await putRecord(key, 'game.js', 'go(2)');
  assert.deepEqual(await finishCheckpoint(second), [{ path: 'style.css', status: 'D' }, { path: 'game.js', status: 'M' }]);

  // A task that changed nothing keeps nothing.
  const idle = startCheckpoint(key);
  await putRecord(key, 'README.md', '# Игра 2\n');
  assert.deepEqual(await finishCheckpoint(idle), []);
  await assert.rejects(revertCheckpoint(key, idle.id), /Точки отката этой задачи на телефоне уже нет/);

  // The second task undone: the first one's work stays.
  const back = await revertCheckpoint(key, second.id);
  assert.equal(back.files, 2);
  assert.equal(await textOf(key, 'style.css'), 'h1{}');
  assert.equal(await textOf(key, 'game.js'), 'go()');
  assert.equal(await textOf(key, 'README.md'), '# Игра 2\n');

  // «Вернуть»: the second task's files are back.
  assert.equal((await revertCheckpoint(key, back.undo)).files, 2);
  assert.equal(await getRecord(key, 'style.css'), undefined);
  assert.equal(await textOf(key, 'game.js'), 'go(2)');

  // The first task undone: the folder is as it was before it, the second task's changes gone too.
  const all = await revertCheckpoint(key, first.id);
  assert.equal(all.files, 3);
  assert.equal(await textOf(key, 'README.md'), '# Проект\n');
  assert.equal(await textOf(key, 'style.css'), 'h1{}');
  assert.equal(await getRecord(key, 'game.js'), undefined);
  assert.equal(await textOf(key, 'node_modules/x/index.js'), 'x', 'hidden folders stay as they are');

  // A project taken off the phone takes its undo records with it.
  await forgetCheckpoints(key);
  assert.equal(await metaGet(`undos:${key}`), undefined);
  await assert.rejects(revertCheckpoint(key, first.id), /уже нет/);
});

test('what the Linux writes is kept too, and the Linux sees the files put back', async () => {
  const key = 'undo-linux';
  await putRecord(key, 'a.txt', 'one');
  const fs = projectFs(key);
  await fs.load();
  const task = startCheckpoint(key);
  const changed = await fs.open('/a.txt', { read: true, write: true, truncate: true, append: false });
  await changed.write(0, bytes('two'));
  await changed.close();
  await fs.mkdir('/out');
  const made = await fs.create('/out/b.txt');
  await made.write(0, bytes('bee'));
  await made.close();
  await fs.flush();
  assert.deepEqual((await finishCheckpoint(task)).map(change => `${change.status} ${change.path}`), ['M a.txt', '?? out/b.txt'], 'a folder alone is no change');
  assert.equal(await textOf(key, 'a.txt'), 'two');

  const back = await revertCheckpoint(key, task.id);
  assert.equal(back.files, 2);
  assert.equal(await textOf(key, 'a.txt'), 'one');
  assert.equal(await getRecord(key, 'out/b.txt'), undefined);
  assert.equal(await getRecord(key, 'out'), undefined, 'the folder the task made goes too');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual((await fs.readdir('/')).map(entry => entry.name), ['a.txt'], 'the Linux\'s list follows');
  const reread = await fs.open('/a.txt', { read: true, write: false, truncate: false, append: false });
  assert.equal(new TextDecoder().decode(await reread.read(0, 100)), 'one');
  await reread.close();
});
