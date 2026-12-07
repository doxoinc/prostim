import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { fakeIndexedDb } from './fixtures/fake-indexeddb.mjs';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { once } from 'node:events';

// Tasks of the phone's dotop agent in its Linux (src/linux-tasks.js) and the sign-in screen's reading of what
// Claude Code and Codex print (src/linux.js). The modules are the page's: the little they touch of a browser is
// faked here.
const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) };
globalThis.document = { visibilityState: 'visible', addEventListener() {}, documentElement: { lang: 'ru' } };
globalThis.addEventListener = () => {};
globalThis.navigator ??= { userAgent: 'node' };
globalThis.indexedDB = fakeIndexedDb();
const tasks = await import('../src/linux-tasks.js');
const linux = await import('../src/linux.js');
const gitOnPhone = await import('../src/linux-git.js');
const run = promisify(execFile);
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));

test('cores: the choice, the move to /app it asks for, and one core after a start on several failed', () => {
  for (const key of ['dotop-linux-cpus', 'dotop-linux-cpus-failed', 'dotop-isolate']) memory.delete(key);
  assert.deepEqual(linux.cpuChoices(), [1, 2, 4], 'a computer');
  const threads = Number(navigator.hardwareConcurrency) || 2;
  assert.equal(linux.linuxCpus(), Math.max(1, Math.min(4, Math.floor(threads / 2))), 'half its threads, four at most');
  linux.setLinuxCpus(2);
  assert.equal(linux.linuxCpus(), 2);
  assert.equal(memory.get('dotop-isolate'), '1', 'the page goes to /app next time (src/isolate.js)');
  linux.setLinuxCpus(3);
  assert.equal(linux.linuxCpus(), 2, 'not a choice');
  memory.set('dotop-linux-cpus-failed', String(Date.now()));
  assert.equal(linux.linuxCpus(), 1, 'a start on several that failed: one');
  linux.setLinuxCpus(2);
  assert.equal(linux.linuxCpus(), 2, 'until the person chooses again');
  assert.equal(memory.get('dotop-linux-cpus-failed'), undefined);
  linux.setLinuxCpus(1);
  assert.equal(memory.get('dotop-isolate'), undefined, 'one core: the page stays at /');
  for (const key of ['dotop-linux-cpus', 'dotop-isolate']) memory.delete(key);
});

const until = async (check, label, tries = 100) => {
  for (let attempt = 0; attempt < tries; attempt += 1) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)); }
  throw new Error(`timed out: ${label}`);
};

// The page's Linux, as far as a task uses it: spawn() runs the made-up Claude Code or Codex of tests/fixtures on
// pipes, as web streams. `env` goes to the program.
function programsVm(env = {}) {
  return {
    async spawn(file, args) {
      const script = args[1];
      const name = /exec (claude|codex)/.exec(script)[1];
      const rest = script.includes('app-server') ? ['app-server'] : args.slice(3);
      const child = spawn(process.execPath, [path.join(fixtures, `fake-${name}.mjs`), ...rest], { stdio: 'pipe', env: { ...process.env, ...env } });
      const ended = new Promise(resolve => child.on('exit', (code, signal) => resolve(signal ? { type: 'signal', signal } : { type: 'exit', code })));
      return { stdin: Writable.toWeb(child.stdin), stdout: Readable.toWeb(child.stdout), stderr: Readable.toWeb(child.stderr), ended, kill: signal => child.kill(signal) };
    },
    async exec() { return { stdout: '', stderr: '', exitCode: 0 }; }
  };
}
const steps = () => {
  const events = [];
  return { events, emitter: { cancelled: false, push: event => events.push(event) } };
};
const picture = { file: '.prostim/inbox/a.png', mime: 'image/png', blob: new Blob([new Uint8Array([137, 80, 78, 71])]) };

test('lineDiff shows only the lines that changed', () => {
  assert.deepEqual(tasks.lineDiff('a\nb\nc\nd', 'a\nB\nc\nd'), [{ type: '-', text: 'b' }, { type: '+', text: 'B' }]);
  assert.deepEqual(tasks.lineDiff(null, 'new'), [{ type: '+', text: 'new' }]);
  assert.deepEqual(tasks.lineDiff('old', null), [{ type: '-', text: 'old' }]);
});

test('Claude Code\'s tools become the site\'s steps, with paths inside the project', () => {
  const root = '/home/user/dotop/proj';
  assert.deepEqual(tasks.claudeTool({ id: '1', name: 'Edit', input: { file_path: `${root}/src/a.js`, old_string: 'x\ny', new_string: 'x\nz' } }, root), { kind: 'tool', id: '1', name: 'Edit', tool: 'edit', path: 'src/a.js', diff: [{ type: '-', text: 'y' }, { type: '+', text: 'z' }] });
  assert.equal(tasks.claudeTool({ id: '2', name: 'Bash', input: { command: 'npm test', description: 'Tests' } }, root).command, 'npm test');
  assert.deepEqual(tasks.claudeTool({ id: '3', name: 'TodoWrite', input: { todos: [{ content: 'Шаг', status: 'pending' }] } }, root).todos, [{ text: 'Шаг', status: 'pending' }]);
});

test('a task for an agent that is not signed in in the Linux ends at once with the way to connect it', async () => {
  const events = [];
  let status = '';
  const emitter = { cancelled: false, push: event => events.push(event), flush: value => { if (value) status = value; return Promise.resolve(); }, finish: (value, more = []) => { events.push(...more); status = value; return Promise.resolve(); } };
  await tasks.runLinuxTask({ command: { taskId: 't', prompt: 'hi' }, workspace: { key: 'p', name: 'P' }, mode: 'edit', engine: 'codex', emitter, entry: {}, accountId: 'acc', files: {} });
  assert.equal(status, 'error');
  assert.match(events[0].text, /Codex не подключён/);
  assert.match(events[0].hint, /Подключить Claude Code или Codex/);
});

test('the sign-in screen finds the link and the one-time code in what the programs print', () => {
  // Claude Code: the link both as OSC 8 and as text; the OSC 8 one is whole even when the text wraps.
  const claude = 'Opening browser to sign in…\r\nIf the browser didn\'t open, visit:\r\n\x1b]8;;https://claude.ai/oauth/authorize?code=true&client_id=abc&state=xyz\x07\x1b[94mhttps://claude.ai/oauth/authorize?co\r\nde=true\x1b[39m\x1b]8;;\x07\r\nPaste code here if prompted > ';
  assert.equal(linux.lastLink(claude), 'https://claude.ai/oauth/authorize?code=true&client_id=abc&state=xyz');
  // Codex: a coloured link and a code.
  const codex = '1. Open this link in your browser and sign in to your account\r\n   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m\r\n\r\n2. Enter this one-time code \x1b[90m(expires in 15 minutes)\x1b[0m\r\n   \x1b[94mMVUF-S4JKO\x1b[0m\r\n';
  assert.equal(linux.lastLink(codex), 'https://auth.openai.com/codex/device');
  assert.equal(linux.lastCode(codex), 'MVUF-S4JKO');
  assert.equal(linux.lastCode(claude), '');
});

test('Codex\'s models come from its cache, in its order, without hidden ones', () => {
  const models = linux.codexModels({ models: [
    { slug: 'gpt-b', display_name: 'B', priority: 2, supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }, { effort: 'ultra' }, { effort: 'odd' }] },
    { slug: 'gpt-a', display_name: 'A', priority: 1, supported_reasoning_levels: [] },
    { slug: 'gpt-hidden', visibility: 'hide' },
    { slug: 'bad slug!' }
  ] });
  assert.deepEqual(models, [{ id: 'gpt-a', name: 'A', efforts: [], default: true }, { id: 'gpt-b', name: 'B', efforts: ['low', 'high', 'ultra'] }]);
});

test('what Codex runs by itself is read from the top of config.toml, a provider\'s «/» included', () => {
  assert.deepEqual(linux.codexSettings('model = "openai/gpt-6.2-sol"\nmodel_provider = "faceb"\nmodel_reasoning_effort = "ultra"\n\n[tui]\nmodel = "other"\n'), { model: 'openai/gpt-6.2-sol', effort: 'ultra' });
  assert.deepEqual(linux.codexSettings('[profile]\nmodel = "x"\n'), { model: '', effort: '' }, 'a [section] is not the program\'s own choice');
  assert.deepEqual(linux.codexSettings('model = "a b"\nmodel_reasoning_effort = "odd"'), { model: '', effort: '' });
});

test('a phone gets no more than 1024 MB of Linux memory, even when 2048 was chosen before', () => {
  const was = { navigator: globalThis.navigator, screen: globalThis.screen };
  try {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X)' }, configurable: true });
    globalThis.screen = { width: 393, height: 852 };
    assert.deepEqual(linux.memoryChoices(), [512, 1024]);
    localStorage.setItem('dotop-linux-memory', '2048');
    assert.equal(linux.linuxMemory(), 1024);
    linux.setLinuxMemory(2048);
    assert.equal(localStorage.getItem('dotop-linux-memory'), '2048', 'a choice the phone does not offer is not saved');
    localStorage.setItem('dotop-linux-memory', '512');
    assert.equal(linux.linuxMemory(), 512);
    // A tablet keeps every size.
    globalThis.screen = { width: 1024, height: 1366 };
    assert.deepEqual(linux.memoryChoices(), [512, 1024, 2048]);
  } finally {
    Object.defineProperty(globalThis, 'navigator', { value: was.navigator, configurable: true });
    globalThis.screen = was.screen;
    localStorage.removeItem('dotop-linux-memory');
  }
});

// The check of Claude Code and Codex reads files only (linux.js, ENGINES_SCRIPT): starting the 400 MB programs took
// tens of seconds on an iPhone. Here it runs in a real shell on a made-up home folder.
test('engines: found by their files, the image shim and empty keys do not count', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'engines-'));
  const look = async () => linux.readEngines((await run('sh', ['-c', linux.ENGINES_SCRIPT], { env: { ...process.env, HOME: home } })).stdout);
  try {
    assert.deepEqual(await look(), { claude: { installed: false, version: '', signedIn: false }, codex: { installed: false, version: '', signedIn: false } });
    // The image's shim at ~/.local/bin/claude is not Claude Code yet: it downloads it on the first start.
    await mkdir(path.join(home, '.local/bin'), { recursive: true });
    await writeFile(path.join(home, '.local/bin/claude'), '#!/bin/sh\n# kw-shim 3\nexit 1\n', { mode: 0o755 });
    assert.equal((await look()).claude.installed, false);
    // Installed Claude Code: a link to versions/<version>; a Console key with no value is no sign-in.
    await mkdir(path.join(home, '.local/share/claude/versions'), { recursive: true });
    await writeFile(path.join(home, '.local/share/claude/versions/2.1.337'), '#!/bin/sh\n', { mode: 0o755 });
    await rm(path.join(home, '.local/bin/claude'));
    await run('ln', ['-s', path.join(home, '.local/share/claude/versions/2.1.337'), path.join(home, '.local/bin/claude')]);
    await writeFile(path.join(home, '.claude.json'), '{ "primaryApiKey": "" }');
    assert.deepEqual((await look()).claude, { installed: true, version: '2.1.337', signedIn: false });
    await mkdir(path.join(home, '.claude'));
    await writeFile(path.join(home, '.claude/.credentials.json'), '{"claudeAiOauth":{"accessToken":"x","refreshToken":"y"}}');
    assert.equal((await look()).claude.signedIn, true);
    // Codex without its version file asks the program once and keeps the answer.
    await mkdir(path.join(home, '.local/share/codex/bin'), { recursive: true });
    await writeFile(path.join(home, '.local/share/codex/bin/codex'), '#!/bin/sh\necho "codex-cli 0.174.0"\n', { mode: 0o755 });
    assert.deepEqual((await look()).codex, { installed: true, version: '0.174.0', signedIn: false });
    assert.equal((await readFile(path.join(home, '.local/share/codex/version'), 'utf8')).trim(), '0.174.0');
    await mkdir(path.join(home, '.codex'));
    await writeFile(path.join(home, '.codex/auth.json'), '{ "OPENAI_API_KEY": null, "tokens": { "refresh_token": "z" } }');
    assert.equal((await look()).codex.signedIn, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('engines: a program that said it is signed in counts until its files show it', () => {
  assert.deepEqual(linux.readEngines('claude 2.1.337 0\ncodex - 0\n', new Set(['claude', 'codex'])), {
    claude: { installed: true, version: '2.1.337', signedIn: true },
    codex: { installed: false, version: '', signedIn: false }
  });
  assert.deepEqual(linux.readEngines('claude ? 1\n'), { claude: { installed: true, version: '', signedIn: true } });
  assert.deepEqual(linux.readEngines(''), {});
});

// Heavy work waits for the browser to save the disk (linux.js, PACE_SCRIPT): the registered process and every one
// under it are paused, then go on and finish as if nothing happened; a registration whose process is gone goes.
test('pace: heavy work and its children pause and go on; a stale registration is dropped', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'heavy-'));
  const { spawn } = await import('node:child_process');
  const pace = signal => run('sh', ['-c', linux.PACE_SCRIPT, 'pace', signal, dir]);
  const states = async () => (await run('ps', ['-o', 'stat=', '-g', String(child.pid)]).catch(() => ({ stdout: '' }))).stdout.trim().split(/\s+/).filter(Boolean);
  // A shell (its own process group, as the Linux's exec makes it) with a child that writes a line every 100 ms.
  const child = spawn('sh', ['-c', `${linux.HEAVY.replaceAll('/tmp/dotop-heavy', dir)}sh -c 'i=0; while [ $i -lt 25 ]; do i=$((i+1)); echo $i; sleep 0.1; done'`], { detached: true, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', chunk => { out += chunk; });
  try {
    await writeFile(path.join(dir, '999999'), '');
    for (let i = 0; i < 50 && !out; i += 1) await new Promise(resolve => setTimeout(resolve, 50));
    await pace('STOP');
    await new Promise(resolve => setTimeout(resolve, 300));
    const stopped = await states();
    assert.ok(stopped.length >= 2 && stopped.every(state => state.startsWith('T')), `all paused: ${stopped}`);
    const lines = out.split('\n').length;
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal(out.split('\n').length, lines, 'nothing runs while paused');
    await pace('CONT');
    const [code] = await once(child, 'exit');
    assert.equal(code, 0);
    assert.equal(out.trim().split('\n').at(-1), '25', 'it went on to the end');
    await assert.rejects(readFile(path.join(dir, '999999')), 'a process that is gone is forgotten');
  } finally {
    try { process.kill(-child.pid, 'SIGCONT'); process.kill(-child.pid, 'SIGKILL'); } catch {}
    await rm(dir, { recursive: true, force: true });
  }
});

// A pause the page does not end (Safari slows a hidden page's timers) is ended inside the Linux: the pacer notes
// when it began, and the keeper's loop (PACE_GUARD) sends «go on» once it is older than the limit.
test('pace: a pause the page forgets ends by itself in the Linux', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'heavy-'));
  const { spawn } = await import('node:child_process');
  const guard = max => run('sh', ['-c', `dir=$1 pace=$2 max=$3\n${linux.PACE_GUARD}`, 'guard', dir, linux.PACE_SCRIPT, String(max)]);
  const states = async () => (await run('ps', ['-o', 'stat=', '-g', String(child.pid)]).catch(() => ({ stdout: '' }))).stdout.trim().split(/\s+/).filter(Boolean);
  const child = spawn('sh', ['-c', `${linux.HEAVY.replaceAll('/tmp/dotop-heavy', dir)}sh -c 'i=0; while [ $i -lt 10 ]; do i=$((i+1)); echo $i; sleep 0.1; done'`], { detached: true, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', chunk => { out += chunk; });
  try {
    for (let i = 0; i < 50 && !out; i += 1) await new Promise(resolve => setTimeout(resolve, 50));
    await run('sh', ['-c', linux.PACE_SCRIPT, 'pace', 'STOP', dir]);
    assert.match(await readFile(path.join(dir, '.stopped'), 'utf8'), /^\d+\n$/, 'when the pause began');
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.ok((await states()).every(state => state.startsWith('T')), 'paused');
    await guard(30);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.ok((await states()).every(state => state.startsWith('T')), 'a young pause goes on');
    await guard(0);
    const [code] = await once(child, 'exit');
    assert.equal(code, 0, 'an old one ends, and the work finishes');
    assert.equal(out.trim().split('\n').at(-1), '10');
    await assert.rejects(readFile(path.join(dir, '.stopped')), 'and the mark is gone');
    await writeFile(path.join(dir, '.stopped'), 'nonsense');
    await guard(30);
    await assert.rejects(readFile(path.join(dir, '.stopped')), 'a mark that is not a time counts as long ago');
  } finally {
    try { process.kill(-child.pid, 'SIGCONT'); process.kill(-child.pid, 'SIGKILL'); } catch {}
    await rm(dir, { recursive: true, force: true });
  }
});

// «Дописать» while Claude Code works: the message goes on its input and is taken after the step it is on; the
// answer to it is the task's answer. Pictures go in the first message.
test('Claude Code in the Linux takes a message added while it works after the step it is on', async () => {
  const { events, emitter } = steps();
  const entry = {};
  const running = tasks.runClaude(programsVm(), '/home/user/dotop/P', { taskId: 't1', prompt: 'сделай игру', images: [picture] }, { name: 'P' }, 'edit', emitter, entry, '2.1.0');
  await until(() => events.some(event => event.kind === 'text'), 'the first step');
  assert.equal(entry.say('и добавь звук'), true);
  const final = await running;
  assert.equal(final.kind, 'done', JSON.stringify(final));
  assert.equal(final.text, 'Готово: и добавь звук');
  assert.deepEqual(events.filter(event => event.kind === 'text').map(event => event.text), ['Делаю: сделай игру (картинок: 1)', 'Делаю: и добавь звук']);
  assert.equal(entry.say, undefined, 'after the end nothing more is taken');
});

test('an old Claude Code gets the task as -p and takes nothing while it works', async () => {
  const { emitter } = steps();
  const entry = {};
  const final = await tasks.runClaude(programsVm(), '/home/user/dotop/P', { taskId: 't2', prompt: 'проверь код' }, { name: 'P' }, 'edit', emitter, entry, '1.0.0');
  assert.equal(final.text, 'Готово: проверь код');
  assert.equal(entry.say, undefined);
  assert.equal(tasks.claudeTakesInput('2.1.337'), true);
  assert.equal(tasks.claudeTakesInput(''), true, 'a version the check did not learn is a new one');
});

// Codex's app server: a message joins the running turn (turn/steer), «Стоп» interrupts it.
test('Codex in the Linux takes a message into the turn that runs, and stops gently', async () => {
  const { events, emitter } = steps();
  const entry = {};
  const before = { before: () => null };
  const running = tasks.runCodex(programsVm(), '/home/user/dotop/P', { taskId: 't3', prompt: 'сделай игру', images: [picture] }, { name: 'P' }, 'edit', emitter, entry, before, '0.174.0');
  await until(() => events.some(event => event.kind === 'tool'), 'the turn runs');
  assert.equal(await entry.say('и добавь звук'), true);
  const final = await running;
  assert.equal(final.kind, 'done', JSON.stringify(final));
  assert.equal(final.text, 'Сделано: сделай игру; картинки: /home/user/dotop/P/.prostim/inbox/a.png; учёл: и добавь звук');
  assert.equal(final.tokens, 120);
  assert.equal(final.sessionId, 'thread-1');
  assert.deepEqual(events.find(event => event.kind === 'start'), { kind: 'start', engine: 'codex', model: 'gpt-test', sessionId: 'thread-1', version: '0.174.0', mode: 'edit' });
  assert.equal(events.find(event => event.kind === 'tool').command, "'ls'");
  assert.equal(entry.say, undefined);

  const stop = steps();
  const stopping = {};
  const stopped = tasks.runCodex(programsVm(), '/home/user/dotop/P', { taskId: 't4', prompt: 'долгая задача' }, { name: 'P' }, 'edit', stop.emitter, stopping, before, '0.174.0');
  await until(() => stop.events.some(event => event.kind === 'tool'), 'the second turn runs');
  stopping.cancel();
  assert.deepEqual(await stopped, { kind: 'error', text: 'Задача остановлена' });
  assert.equal(stop.emitter.cancelled, true);
});

test('a Codex without the app server runs the task with exec', async () => {
  const { events, emitter } = steps();
  const entry = {};
  const final = await tasks.runCodex(programsVm({ FAKE_CODEX_OLD: '1' }), '/home/user/dotop/P', { taskId: 't5', prompt: 'проверь код' }, { name: 'P' }, 'edit', emitter, entry, { before: () => null }, '0.1.0-old');
  assert.equal(final.kind, 'done', JSON.stringify(final));
  assert.equal(final.text, 'Сделано через exec: проверь код');
  assert.equal(events.find(event => event.kind === 'start').sessionId, 'thread-exec');
});

// Git on the phone (src/linux-git.js) is the git of its Linux in the project's folder; here the real git of this
// machine in a temporary folder stands in for it.
test('git on the phone: the first version, the changes, a push and a pull, as on a computer', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'phone-git-'));
  const work = path.join(dir, 'work');
  const home = path.join(dir, 'home');
  await mkdir(path.join(work, '.prostim/inbox'), { recursive: true });
  await mkdir(path.join(work, 'node_modules/x'), { recursive: true });
  await mkdir(home);
  await writeFile(path.join(work, 'index.html'), '<h1>Ровер</h1>\n');
  await writeFile(path.join(work, '.prostim/inbox/a.png'), 'png');
  await writeFile(path.join(work, 'node_modules/x/index.js'), 'x');
  const env = { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (args, cwd = work) => run('git', args, { cwd, env }).then(result => result.stdout.trim());
  const vm = {
    mounts: new Map(),
    async exec(file, args, options = {}) {
      // The folder is made ready for the mount (phone-files.js, PREPARE): nothing to do here.
      if (file === 'sh' && String(args[1]).includes('/home/user/.dotop-old')) return { stdout: '', stderr: '', exitCode: 0 };
      const cwd = String(options.cwd || '').startsWith('/home/user/dotop/') ? work : dir;
      try {
        const { stdout, stderr } = await run(file, args, { cwd, env: { ...env, ...options.env, GIT_CEILING_DIRECTORIES: dir } });
        return { stdout, stderr, exitCode: 0 };
      } catch (error) { return { stdout: error.stdout || '', stderr: error.stderr || '', exitCode: typeof error.code === 'number' ? error.code : 1 }; }
    },
    async mount() { return { mounted: true, unmount: async () => {} }; }
  };
  const workspace = { key: 'phone-git', name: 'Ровер' };
  const sync = (action, more = {}) => gitOnPhone.phoneGitSync({ workspace, workspaces: [workspace], vm, command: { action, identity: { name: 'Карман', email: 'pocket@users.noreply.github.com' }, ...more } });
  const report = () => gitOnPhone.phoneGitReport({ workspace, workspaces: [workspace], vm, info: async () => ({ isGit: false }) });
  try {
    assert.deepEqual(await report(), { isGit: false });
    const first = await sync('commit', { message: 'Первая версия' });
    assert.deepEqual([first.ok, first.committed, first.branch, first.dirty], [true, true, 'main', 0]);
    assert.equal(await git(['log', '--format=%an|%s']), 'Карман|Первая версия');
    assert.deepEqual((await git(['ls-files'])).split('\n'), ['.gitignore', 'index.html'], 'dotop\'s folder and installed packages stay out');
    assert.equal((await report()).log[0].subject, 'Первая версия');

    await writeFile(path.join(work, 'index.html'), '<h1>Ровер 2</h1>\n');
    const changed = await report();
    assert.deepEqual(changed.files, [{ status: 'M', path: 'index.html' }]);
    assert.match(changed.diff, /\+<h1>Ровер 2<\/h1>/);

    // «Отправить»: the change is saved and goes to the remote.
    await git(['init', '--bare', '-q', '-b', 'main', path.join(dir, 'remote.git')], dir);
    await git(['remote', 'add', 'origin', path.join(dir, 'remote.git')]);
    const pushed = await sync('push', { token: 'not-for-this-remote' });
    assert.deepEqual([pushed.ok, pushed.pushed, pushed.committed], [true, true, true], JSON.stringify(pushed));
    assert.equal(await git(['--git-dir', path.join(dir, 'remote.git'), 'log', '-1', '--format=%s']), 'Изменения из dotop');

    // «Забрать»: a change made elsewhere comes to the phone.
    await git(['clone', '-q', path.join(dir, 'remote.git'), path.join(dir, 'other')], dir);
    await writeFile(path.join(dir, 'other/level.json'), '{}');
    await git(['add', '-A'], path.join(dir, 'other'));
    await git(['-c', 'user.name=Друг', '-c', 'user.email=friend@example.com', 'commit', '-qm', 'Уровень'], path.join(dir, 'other'));
    await git(['push', '-q', 'origin', 'main'], path.join(dir, 'other'));
    const pulled = await sync('pull');
    assert.deepEqual([pulled.ok, pulled.pulled], [true, true], JSON.stringify(pulled));
    assert.equal(await readFile(path.join(work, 'level.json'), 'utf8'), '{}');

    await assert.rejects(sync('publish', { url: 'https://example.com/me/game.git' }), /Неверный адрес репозитория/);
    assert.equal(gitOnPhone.gitPublicRepo('https://me:secret@github.com/me/game.git'), 'https://github.com/me/game');
    // With the Linux off the tab shows the commits remembered, their times counted again.
    const off = await gitOnPhone.phoneGitReport({ workspace, workspaces: [workspace], info: async () => ({ isGit: true, branch: 'main', remote: '' }) });
    assert.deepEqual([off.isGit, off.files, off.phone, off.log.length], [true, null, 'linux-off', 3]);
    assert.equal(gitOnPhone.gitAgo(1000, 1000 * 1000 + 3 * 3600 * 1000), '3 hours ago');
    assert.equal(gitOnPhone.gitAgo(1000, 1000 * 1000 + 1000), '1 second ago');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
