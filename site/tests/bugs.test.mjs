// «Сломалось»: a bug with the recording of the game. The recorder's own log is checked field by field, the recording
// is read only by its key, and the bug goes to the author, to the AI and back to the player.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanRecord, createReplays, REPLAY_AFTER_CHECK, REPLAY_KEEP } from '../server/replays.mjs';
import { bugPath, clockText, deviceName, hasRecorder, recorderTag, replayTask, replayText } from '../src/bugs.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = 6650 + Math.floor(Math.random() * 50); // apart from every other suite (4600–6649)
const base = `http://127.0.0.1:${port}`;
let server;
let dataDir;

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const record = (extra = {}) => ({
  v: 1, url: 'https://game.example/play/', base: 0, epoch: 1.7e12, seed: 7, ms: 42000, size: [390, 718, 3], ua: IPHONE, platform: 'iPhone', languages: ['ru'], touch: 5,
  store: [['best', '4']], session: [], targets: ['#game'], log: [167, 166, ['e', 40, 0, 0, { x: 10, y: 20 }], ['t', 5, 3], ['k', 120, 4]], cut: false, asked: 1,
  errors: [{ at: 41000, kind: 'error', text: 'TypeError: hero is undefined', where: 'at /play/main.js:14:2' }, { at: 1, kind: 'warning', text: 'old call' }],
  trail: [{ at: 40000, kind: 'tap', x: 10, y: 20, on: 'button Play' }], shot: '', version: '1.4', title: 'Blob', slow: { fps: 58, worst: 20 }, ...extra
});

test('a record is taken field by field, and a strange one is not taken at all', () => {
  const { tape, about } = cleanRecord({ ...record(), evil: 'x', errors: [...record().errors, { at: 1, kind: 'error', text: '' }] });
  assert.equal(tape.evil, undefined);
  assert.equal(tape.log.length, 5);
  assert.deepEqual([about.device, about.errorCount, about.version, about.exact, about.fps], ['iPhone · Safari 18', 1, '1.4', true, 58]);
  assert.equal(cleanRecord(record({ url: 'javascript:alert(1)' })), null);
  assert.equal(cleanRecord(record({ log: [['x', 1]] })), null);
  assert.equal(cleanRecord(record({ log: [-5] })), null);
  assert.equal(cleanRecord(record({ v: 2 })), null);
  assert.equal(cleanRecord('text'), null);
  assert.equal(cleanRecord(record({ cut: true })).about.exact, false, 'a run too long to repeat keeps its steps and errors');
  assert.deepEqual(cleanRecord(record({ cut: true })).tape.log, []);
});

test('the words around a recording', () => {
  assert.equal(clockText(62400), '1:02');
  assert.equal(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', 5), 'iPad · Safari 18');
  assert.equal(deviceName('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', 5), 'Pixel 8 · Chrome 131');
  const { tape, about } = cleanRecord(record());
  const text = replayText(about, tape);
  assert.match(text, /0:40 {2}tap 10,20 on "button Play"/);
  assert.match(text, /TypeError: hero is undefined\n {6}at \/play\/main\.js:14:2/);
  assert.ok(hasRecorder(`<head>${recorderTag('https://dotop.app')}</head>`));
  assert.ok(!hasRecorder('<head><script src="/main.js"></script></head>'));
  assert.equal(replayTask([], 'https://dotop.app'), '');
  const steps = bugPath({ tasked: true, resolved: 'u1', retest: 'repeated' });
  assert.deepEqual([steps.work, steps.fixed, steps.checked, steps.again], [true, false, false, true], 'it happened again: not fixed');
});

test('recordings go away with time, with the check and with their comment', async () => {
  const files = new Map();
  const D = { projects: [{ id: 'p', comments: [] }], tasks: {} };
  const db = { getUpload: async name => files.get(name) || null, deleteUploads: async names => names.forEach(name => files.delete(name)) };
  const replays = createReplays({ D, db, storeUpload: async (name, bytes) => files.set(name, { bytes }) });
  const keep = async comment => { const item = await replays.keep(cleanRecord(record()), { projectId: 'p', userId: 'u' }); D.projects[0].comments.push({ replay: item.key, ...comment }); return item.key; };
  const now = Date.now();
  const fresh = await keep({});
  const checked = await keep({ retest: { state: 'verified', at: now - REPLAY_AFTER_CHECK - 1 } });
  const orphan = (await replays.keep(cleanRecord(record()), { projectId: 'p', userId: 'u' })).key;
  assert.equal(await replays.sweep(now), 1, 'an orphan has a day');
  assert.equal(replays.get(checked), null);
  assert.equal(await replays.sweep(now + 2 * 864e5), 1);
  assert.equal(replays.get(orphan), null);
  assert.equal((await replays.read(fresh)).tape.seed, 7);
  assert.equal(await replays.sweep(now + REPLAY_KEEP + 1000), 1);
  assert.equal(files.size, 0);
  assert.equal(replays.get('constructor'), null);
});

/* On the server */

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-bugs-'));
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', ADMIN_HANDLES: 'boss5', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0' };
  for (const name of ['GOOGLE_CLIENT_ID', 'YANDEX_CLIENT_ID', 'GITHUB_CLIENT_ID', 'APPLE_CLIENT_ID', 'BOX_RUNNER', 'TELEGRAM_BOT_TOKEN']) delete env[name];
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try { if ((await fetch(`${base}/healthz`)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('server did not start');
});

test.after(async () => {
  if (server && server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); }
  await rm(dataDir, { recursive: true, force: true });
});

let count = 0;
async function person(handle) {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = response.headers.getSetCookie?.()[0];
    if (set && !cookie) cookie = set.split(';')[0];
    const text = await response.text();
    let parsed = {};
    try { parsed = JSON.parse(text); } catch {}
    return { status: response.status, body: parsed, text, headers: response.headers };
  };
  count += 1;
  assert.equal((await call('POST', '/api/auth/register', { handle, name: handle, password: 'secret12' }, { 'X-Forwarded-For': `10.75.${count}.1` })).status, 200);
  return call;
}

test('a player sends a bug with a recording: the author and the player see it, others only that it exists', async () => {
  const owner = await person('owner5');
  const ann = await person('ann5');
  const bob = await person('bob5');
  const { project } = (await owner('POST', '/api/projects', { title: 'Капля', summary: 'Игра', category: 'games' })).body;
  const at = `/api/projects/${project.id}`;
  assert.equal((await ann('POST', `${at}/bugs`, {})).status, 400, 'an empty bug is not a bug');
  const sent = await ann('POST', `${at}/bugs`, { kind: 'crash', text: 'После пятого прыжка', record: record() });
  assert.equal(sent.status, 200, sent.text);
  const see = async who => (await who('GET', at)).body.project.comments.find(comment => comment.id === sent.body.comment);
  const mine = await see(ann);
  assert.equal(mine.text, 'Вылетело. После пятого прыжка');
  assert.equal(mine.label, 'bug');
  assert.ok(mine.replay.key.length >= 24);
  assert.equal((await see(owner)).replay.key, mine.replay.key);
  assert.deepEqual((await see(bob)).replay, { ms: 42000 });
  const notice = (await owner('GET', '/api/bootstrap')).body.notifications?.find?.(item => item.type === 'bug-replay');
  if (notice) assert.match(notice.text, /с записью/);

  const tape = await fetch(`${base}/api/replays/${mine.replay.key}`);
  assert.equal(tape.headers.get('access-control-allow-origin'), '*');
  assert.equal((await tape.json()).seed, 7);
  assert.match(await (await fetch(`${base}/api/replays/${mine.replay.key}?text`)).text(), /hero is undefined/);
  assert.equal((await fetch(`${base}/api/replays/nothing`)).status, 404);
  assert.equal((await fetch(`${base}/uploads/r-${mine.replay.key}.gz`)).status, 404, 'the file itself is not served');

  assert.equal((await ann('DELETE', `${at}/comments/${sent.body.comment}`)).status, 200);
  assert.equal((await fetch(`${base}/api/replays/${mine.replay.key}`)).status, 404, 'the recording goes with the comment');
  assert.ok(!(await readdir(path.join(dataDir, 'uploads')).catch(() => [])).some(name => name.startsWith('r-')));
});

test('the task for the AI tells how to repeat the bug and to check the fix with it', async () => {
  const owner = await person('maker5');
  const ann = await person('player5');
  const { project } = (await owner('POST', '/api/projects', { title: 'Прыгун', summary: 'Игра', category: 'games' })).body;
  const at = `/api/projects/${project.id}`;
  const phone = await owner('POST', '/api/devices/phone', { name: 'Mac' });
  const hello = await owner('POST', '/api/agent/hello', { name: 'Mac', allow: 'edit', version: '0.24.0', engines: [{ id: 'codex', label: 'Codex', version: '1', ok: true, note: '' }], workspaces: [{ key: 'game', name: 'game', isGit: true, branch: 'main', dirty: 0 }] }, { Authorization: `Bearer ${phone.body.token}` });
  const workspaceId = hello.body.workspaces.game;
  assert.equal((await owner('POST', `${at}/link`, { workspaceId })).status, 200);
  const sent = await ann('POST', `${at}/bugs`, { kind: 'stuck', record: record() });
  const key = sent.body.project.comments.find(comment => comment.id === sent.body.comment).replay.key;
  const { task } = (await owner('POST', `${at}/comments/${sent.body.comment}/task`, {})).body;
  assert.ok(task.prompt.includes(key));
  assert.ok(task.prompt.includes('/replay-run.mjs'));
  assert.match(task.prompt, /Прогони ту же запись ещё раз/);
  // The author's own find goes to the AI without a comment under the post.
  const own = await owner('POST', `${at}/bugs`, { kind: 'look', text: 'Кнопка уехала', task: true, record: record() });
  assert.equal(own.status, 200, own.text);
  assert.match(own.body.task.prompt, /Криво выглядит\. Кнопка уехала/);
  assert.equal(own.body.project.comments.length, 1);
  const add = await owner('POST', `${at}/recorder-task`, {});
  assert.equal(add.status, 400, 'no web version yet, nothing to record');
});

test('the recorder is served to other addresses', async () => {
  for (const name of ['replay.js', 'replay-run.mjs']) {
    const response = await fetch(`${base}/${name}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'cross-origin');
  }
});
