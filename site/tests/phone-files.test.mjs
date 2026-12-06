import test from 'node:test';
import assert from 'node:assert/strict';
import { ProjectFs, projectFolder, asText, hiddenPath } from '../src/phone-files.js';

// The records of one project as the browser's storage keeps them, in a Map.
function memoryStore(initial = {}) {
  const records = new Map(Object.entries(initial).map(([path, value]) => [path, typeof value === 'string' ? { path, text: value, size: Buffer.byteLength(value), mtime: 1000 } : { path, ...value }]));
  const parts = new Map();
  let puts = 0;
  return {
    records, parts, get puts() { return puts; },
    async *scan() { for (const record of [...records.values()]) yield record; },
    async get(path) { return records.get(path); },
    async put(path, record) { puts += 1; records.set(path, record); },
    async remove(path) { records.delete(path); },
    async putNow(path, record) { puts += 1; records.set(path, { ...record, blob: new Blob([await record.blob.arrayBuffer()]) }); return records.get(path); },
    async part(name, blob) { const id = `part:${name}`; parts.set(id, blob); return { id, blob }; },
    dropParts(ids) { for (const id of ids) parts.delete(id); },
    forget() {}, async flush() {}, drop() {}
  };
}

const bytes = text => new TextEncoder().encode(text);
const text = data => new TextDecoder().decode(data);
const flags = (more = {}) => ({ read: true, write: false, truncate: false, append: false, ...more });
async function readAll(fs, path) {
  const file = await fs.open(path, flags());
  const { size } = await file.getattr();
  const data = await file.read(0, size + 10);
  await file.close();
  return data;
}

test('the Linux sees the project\'s files, folders from their paths, and writes go back into the same records', async () => {
  const store = memoryStore({ 'README.md': '# Привет\n', 'src/a.js': 'export default 1;\n', 'img/logo.png': { blob: new Blob([new Uint8Array([137, 80, 0, 1])]), size: 4, mtime: 1000 } });
  const fs = new ProjectFs('p', store);
  assert.deepEqual((await fs.readdir('/')).map(entry => `${entry.name}:${entry.type}`).sort(), ['README.md:file', 'img:dir', 'src:dir']);
  assert.equal((await fs.getattr('/README.md')).size, Buffer.byteLength('# Привет\n'));
  assert.equal((await fs.getattr('/README.md')).version, undefined, 'a small file may stay in the Linux\'s cache');
  assert.equal(text(await readAll(fs, '/README.md')), '# Привет\n');
  assert.deepEqual([...await readAll(fs, '/img/logo.png')], [137, 80, 0, 1]);
  await assert.rejects(fs.getattr('/nope'), { code: 'ENOENT' });

  const file = await fs.open('/README.md', flags({ write: true }));
  await file.write(Buffer.byteLength('# Привет\n'), bytes('hi\n'));
  await file.close();
  assert.equal(store.records.get('README.md').text, '# Привет\nhi\n');

  // Opened and closed without a read (npm does it): the size stays.
  const glance = await fs.open('/src/a.js', flags());
  await glance.close();
  assert.equal((await fs.getattr('/src/a.js')).size, 18);

  const made = await fs.create('/src/b.bin', 0o644);
  await made.write(0, new Uint8Array([1, 0, 2]));
  await made.close();
  assert.ok(store.records.get('src/b.bin').blob, 'bytes that are not text are kept as a file');
  assert.equal(store.records.get('src/b.bin').size, 3);
  await assert.rejects(fs.create('/src/b.bin', 0o644), { code: 'EEXIST' });
});

test('folders, links, renames and removals keep the records in step', async () => {
  const store = memoryStore({ 'a/one.txt': '1', 'a/b/two.txt': '2' });
  const fs = new ProjectFs('p', store);
  await fs.mkdir('/empty', 0o755);
  assert.deepEqual(store.records.get('empty'), { path: 'empty', dir: true, mtime: store.records.get('empty').mtime });
  await fs.symlink('/link', 'a/one.txt');
  assert.equal(await fs.readlink('/link'), 'a/one.txt');
  assert.equal(store.records.get('link').link, 'a/one.txt');

  await assert.rejects(fs.remove('/a', true), { code: 'ENOTEMPTY' });
  await fs.rename('/a', '/moved');
  assert.deepEqual([...store.records.keys()].sort(), ['empty', 'link', 'moved/b/two.txt', 'moved/one.txt']);
  assert.equal(text(await readAll(fs, '/moved/b/two.txt')), '2');
  await assert.rejects(fs.getattr('/a'), { code: 'ENOENT' });

  // A file over a file; a file over a folder is refused.
  await fs.rename('/moved/one.txt', '/moved/b/two.txt');
  assert.equal(store.records.get('moved/b/two.txt').text, '1');
  await assert.rejects(fs.rename('/moved/b/two.txt', '/empty'), { code: 'EISDIR' });

  // The last file of a folder goes: the folder stays, with a record of its own.
  await fs.remove('/moved/b/two.txt', false);
  assert.equal(store.records.get('moved/b').dir, true);
  await fs.remove('/moved/b', true);
  assert.equal(store.records.has('moved/b'), false);

  // After a reload the list is the same.
  const again = new ProjectFs('p', store);
  assert.deepEqual((await again.readdir('/')).map(entry => entry.name).sort(), ['empty', 'link', 'moved']);
});

test('a big file is written in pieces to the storage, not kept whole in memory, and reads back the same', async () => {
  const store = memoryStore();
  const fs = new ProjectFs('p', store);
  const file = await fs.create('/big.bin', 0o644);
  const chunk = 128 * 1024;
  const total = 20 * 1024 * 1024 + 5000;
  const expected = new Uint8Array(total);
  for (let at = 0; at < total; at += chunk) {
    const piece = new Uint8Array(Math.min(chunk, total - at));
    for (let index = 0; index < piece.length; index += 4096) piece[index] = (at + index) / 4096 & 255;
    expected.set(piece, at);
    await file.write(at, piece);
    const body = fs.nodes.get('/big.bin').body;
    assert.ok(body.extents.reduce((sum, extent) => sum + extent.len, 0) <= 8 * 1024 * 1024 + chunk, 'unsaved pieces stay under the limit');
  }
  assert.ok(store.parts.size >= 2, 'the tail went to the storage as pieces');
  // An overwrite in the middle, read before and after saving.
  await file.write(1000, bytes('middle'));
  expected.set(bytes('middle'), 1000);
  assert.equal(text(await file.read(1000, 6)), 'middle');
  await file.close();
  assert.equal(store.parts.size, 0, 'the pieces go once the file is saved');
  const record = store.records.get('big.bin');
  assert.equal(record.size, total);
  assert.equal((await fs.getattr('/big.bin')).version, 0, 'a big file is read from the storage each time, not cached in the Linux');
  assert.deepEqual(new Uint8Array(await record.blob.arrayBuffer()), expected);

  // Opened again: read from the stored blob, a slice at a time.
  const reopened = await fs.open('/big.bin', flags({ write: true }));
  assert.deepEqual(await reopened.read(total - 10, 100), expected.subarray(total - 10));
  await reopened.setattr({ size: 10 });
  await reopened.close();
  assert.equal(store.records.get('big.bin').size, 10);
  assert.equal((await fs.getattr('/big.bin')).size, 10);
});

test('a task sees what it changed, a read-only task changes nothing, and the folders of programs are not counted', async () => {
  const store = memoryStore({ 'index.html': '<p>old</p>\n', 'gone.txt': 'bye', 'same.txt': 'same' });
  const fs = new ProjectFs('p', store);
  fs.begin({ readOnly: true });
  await assert.rejects(fs.create('/x.txt', 0o644), { code: 'EROFS' });
  await assert.rejects(fs.open('/index.html', flags({ write: true })), { code: 'EROFS' });
  assert.deepEqual(await fs.end(), []);

  fs.begin();
  const page = await fs.open('/index.html', flags({ write: true, truncate: true }));
  await page.write(0, bytes('<p>new</p>\n'));
  await page.close();
  const same = await fs.open('/same.txt', flags({ write: true, truncate: true }));
  await same.write(0, bytes('same'));
  await same.close();
  await fs.remove('/gone.txt', false);
  const added = await fs.create('/new.js', 0o644);
  await added.write(0, bytes('let a = 1;\n'));
  await added.close();
  await fs.mkdir('/node_modules', 0o755);
  const hidden = await fs.create('/node_modules/x.js', 0o644);
  await hidden.write(0, bytes('x'));
  await hidden.close();
  assert.equal(fs.before('index.html'), '<p>old</p>\n');
  const changes = await fs.end();
  assert.deepEqual(changes.map(change => `${change.kind} ${change.path}`).sort(), ['add new.js', 'delete gone.txt', 'edit index.html']);
  assert.deepEqual(changes.find(change => change.path === 'index.html'), { path: 'index.html', kind: 'edit', before: '<p>old</p>\n', after: '<p>new</p>\n' });
});

test('a write from the page reaches the Linux\'s list', async () => {
  const store = memoryStore({ 'a.txt': 'one' });
  const fs = new ProjectFs('p', store);
  await fs.readdir('/');
  store.records.set('a.txt', { path: 'a.txt', text: 'three', size: 5, mtime: 5000 });
  store.records.set('dir/b.txt', { path: 'dir/b.txt', text: 'b', size: 1, mtime: 5000 });
  fs.outside('a.txt');
  fs.outside('dir/b.txt');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal((await fs.getattr('/a.txt')).size, 5);
  assert.equal(text(await readAll(fs, '/dir/b.txt')), 'b');
  store.records.delete('a.txt');
  fs.outside('a.txt');
  await new Promise(resolve => setTimeout(resolve, 10));
  await assert.rejects(fs.getattr('/a.txt'), { code: 'ENOENT' });
});

test('a project\'s folder in the Linux is its name in Latin letters, as on a computer', () => {
  assert.equal(projectFolder('Тест Linux'), 'Test-Linux');
  assert.equal(projectFolder('Игра «Ровер» 2'), 'Igra-Rover-2');
  assert.equal(projectFolder('a/b\\c\n d'), 'a-b-c-d');
  assert.equal(projectFolder('..'), 'project');
  assert.equal(projectFolder('.secret'), 'secret');
  assert.equal(asText(bytes('текст')), 'текст');
  assert.equal(asText(new Uint8Array([0xff, 0xfe])), null);
  assert.equal(hiddenPath('a/node_modules/b.js'), true);
  assert.equal(hiddenPath('src/app.js'), false);
});

test('a project is mounted once as ~/dotop/<name>, the copy a task made before is moved aside, not deleted', async () => {
  const { mountProject, mountedRoot, ProjectFs: Fs } = await import('../src/phone-files.js');
  const calls = [];
  const mounted = [];
  const vm = {
    mounts: new Map(),
    exec: async (file, args, options) => { calls.push({ file, args, options }); return { exitCode: 0, stdout: '', stderr: '' }; },
    mount: async (where, fs) => { const handle = { path: where, mounted: true, unmount: async () => { handle.mounted = false; } }; mounted.push({ where, fs }); return handle; }
  };
  const workspace = { key: '0a1b2c3d4e5f6a7b', name: 'Тест Linux' };
  const [first, second] = await Promise.all([mountProject(vm, workspace, [workspace]), mountProject(vm, workspace, [workspace])]);
  assert.equal(first.root, '/home/user/dotop/Test-Linux');
  assert.equal(second.root, first.root);
  assert.equal(mounted.length, 1, 'the same project is not mounted twice');
  assert.ok(mounted[0].fs instanceof Fs);
  assert.equal(mountedRoot(workspace.key), '/home/user/dotop/Test-Linux');
  assert.deepEqual(calls[0].args.slice(-2), ['/home/user/dotop/Test-Linux', '/home/user/dotop/0a1b2c3d4e5f6a7b']);
  assert.equal(calls[0].options.user, 'root');
  assert.match(calls[0].args[1], /mv "\$old" "\/home\/user\/\.dotop-old/);
  assert.doesNotMatch(calls[0].args[1], /rm -rf/);
  // Two projects whose names make the same folder get different ones.
  const twin = { key: 'ffeeddccbbaa9988', name: 'Тест/Linux' };
  const other = await mountProject(vm, twin, [workspace, twin]);
  assert.equal(other.root, '/home/user/dotop/Test-Linux-ffee');
});
