import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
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
const tasks = await import('../src/linux-tasks.js');
const linux = await import('../src/linux.js');
const run = promisify(execFile);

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
