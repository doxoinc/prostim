// GitHub in ИИ-мир: the account's GitHub with access to repositories, a new repository and the first push from the
// computer, commit, push and pull from the site, GitHub Pages, and the cloud computer's credential helper.
// GitHub itself is a stand-in here (sign-in and API); the agent is a stand-in that answers on its channel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = 5300 + Math.floor(Math.random() * 300);
const base = `http://127.0.0.1:${port}`;
let server;
let dataDir;
let mock;
// What the stand-in for GitHub's API received.
const githubCalls = [];

function startMock() {
  mock = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let body = '';
    for await (const chunk of request) body += chunk;
    const json = (data, status = 200) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(data)); };
    // Sign-in: «gh-repo» comes back with access to repositories, «gh-login» with the sign-in's scopes only.
    if (url.pathname === '/oauth/github/token') {
      const code = new URLSearchParams(body).get('code');
      if (code === 'gh-repo') return json({ access_token: 'gho_secret_repo', scope: 'read:user,repo,user:email', token_type: 'bearer' });
      if (code === 'gh-login') return json({ access_token: 'gho_secret_login', scope: 'read:user,user:email', token_type: 'bearer' });
      return json({ error: 'bad_verification_code' }, 400);
    }
    if (url.pathname === '/oauth/github/user') return json({ id: 4242, login: 'octo', name: 'Octo Cat' });
    if (url.pathname === '/oauth/github/emails') return json([{ email: 'octo@example.test', primary: true, verified: true }]);
    if (url.pathname.startsWith('/api/')) {
      const call = { method: request.method, path: url.pathname.slice(4), auth: request.headers.authorization || '', body: body ? JSON.parse(body) : null };
      githubCalls.push(call);
      if (call.auth === 'Bearer gho_revoked') return json({ message: 'Bad credentials' }, 401);
      if (call.method === 'POST' && call.path === '/user/repos') {
        if (call.body.name === 'taken') return json({ message: 'Repository creation failed.', errors: [{ message: 'name already exists on this account' }] }, 422);
        const full = `octo/${call.body.name}`;
        return json({ full_name: full, html_url: `https://github.com/${full}`, clone_url: `https://github.com/${full}.git`, private: call.body.private }, 201);
      }
      if (call.method === 'POST' && call.path === '/repos/octo/igra/pages') return json({ html_url: 'https://octo.github.io/igra/', source: call.body.source }, 201);
      return json({ message: 'Not Found' }, 404);
    }
    response.writeHead(404);
    response.end();
  });
  return new Promise(resolve => mock.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${mock.address().port}`)));
}

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'prostim-github-'));
  const mockUrl = await startMock();
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', AUTH_LIMIT: '500', CLOUD_VAULT_KEY: 'test-vault', GITHUB_CLIENT_ID: 'ghid', GITHUB_CLIENT_SECRET: 'ghsecret', OAUTH_MOCK_URL: `${mockUrl}/oauth`, GITHUB_API_URL: `${mockUrl}/api` };
  for (const name of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'YANDEX_CLIENT_ID', 'YANDEX_CLIENT_SECRET', 'APPLE_CLIENT_ID', 'BOX_RUNNER', 'TELEGRAM_BOT_TOKEN']) delete env[name];
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try { if ((await fetch(`${base}/healthz`)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('server did not start');
});

test.after(async () => {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  mock?.close();
  await rm(dataDir, { recursive: true, force: true });
});

// A cookie jar (the session and the sign-in's state); redirects are not followed, so their address can be read.
function client() {
  const jar = {};
  const call = async (method, url, body, headers = {}) => {
    const cookie = Object.entries(jar).map(([name, value]) => `${name}=${value}`).join('; ');
    const response = await fetch(`${base}${url}`, { method, redirect: 'manual', headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    for (const line of response.headers.getSetCookie?.() || []) {
      const [pair] = line.split(';');
      const index = pair.indexOf('=');
      jar[pair.slice(0, index)] = pair.slice(index + 1);
    }
    const text = await response.text();
    let parsed = {};
    try { parsed = JSON.parse(text); } catch {}
    return { status: response.status, body: parsed, text, location: response.headers.get('location') || '' };
  };
  return call;
}

let people = 0;
async function person(handle) {
  const call = client();
  people += 1;
  const made = await call('POST', '/api/auth/register', { handle, name: handle, password: 'secret12' }, { 'X-Forwarded-For': `10.61.${people}.1` });
  assert.equal(made.status, 200, made.text);
  return call;
}

// GitHub's page says yes (or no): the connect link, then the callback with the code.
async function connectGithub(call, code, workspace = '') {
  const start = await call('GET', `/api/github/connect${workspace ? `?w=${workspace}` : ''}`);
  assert.equal(start.status, 302);
  const asked = new URL(start.location);
  assert.equal(asked.searchParams.get('scope'), 'read:user user:email repo', 'GitHub is asked for access to repositories');
  const state = asked.searchParams.get('state');
  return call('GET', `/api/auth/oauth/github/callback?${code ? `code=${code}` : 'error=access_denied'}&state=${state}`);
}

// A computer with one folder, and a stand-in agent that answers git-sync on its channel.
async function computer(owner, version, answer) {
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  people += 1;
  const claim = await fetch(`${base}/api/agent/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.62.${people}.9` }, body: JSON.stringify({ code, name: 'Mac', allow: 'edit' }) }).then(response => response.json());
  const agent = (url, body) => fetch(`${base}${url}`, { method: 'POST', headers: { Authorization: `Bearer ${claim.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(response => response.json());
  const hello = which => agent('/api/agent/hello', { version: which, engines: [], workspaces: [{ key: 'game', name: 'Игра' }], allow: 'edit' });
  await hello(version);
  const commands = [];
  const stream = await fetch(`${base}/api/agent/stream`, { headers: { Authorization: `Bearer ${claim.token}` } });
  const reader = stream.body.getReader();
  (async () => {
    let text = '';
    for (;;) {
      const { value, done } = await reader.read().catch(() => ({ done: true }));
      if (done) return;
      text += new TextDecoder().decode(value);
      let match;
      while ((match = /event: cmd\ndata: (.+)\n/.exec(text))) {
        text = text.slice(match.index + match[0].length);
        const command = JSON.parse(match[1]);
        commands.push(command);
        if (command.type === 'git-sync') await agent('/api/agent/reply', { id: command.id, ok: true, data: answer(command) });
      }
    }
  })();
  const workspace = (await owner('GET', '/api/workspaces')).body.workspaces.find(item => item.name === 'Игра');
  return { token: claim.token, workspace, commands, hello, close: () => reader.cancel().catch(() => {}) };
}

test('GitHub is connected on the account with access to repositories; the token never leaves the server', async () => {
  const owner = await person('ghowner');
  assert.deepEqual((await owner('GET', '/api/github')).body, { github: null, available: true });

  // A «no» on GitHub's page: back to the project's «Изменения» with nothing connected.
  const refused = await connectGithub(owner, '', 'w-abc');
  assert.equal(refused.location, '/?github=cancelled#/ai/w/w-abc/changes');
  // Only the sign-in's scopes: connected, but not for repositories.
  assert.equal((await connectGithub(owner, 'gh-login')).location, '/?github=connected#/ai/connect/github');
  assert.deepEqual((await owner('GET', '/api/github')).body.github, { login: 'octo', repo: false });
  // Again, with access to repositories.
  assert.equal((await connectGithub(owner, 'gh-repo', 'w-abc')).location, '/?github=connected#/ai/w/w-abc/changes');
  const boot = await owner('GET', '/api/bootstrap');
  assert.deepEqual(boot.body.account.github, { login: 'octo', repo: true });
  assert.ok(boot.body.account.providers.includes('github'), 'the same GitHub signs in to this account too');
  assert.doesNotMatch(boot.text, /gho_secret/, 'the token is never sent to the page');

  // A state that does not match is refused, and a stranger without an account is sent to sign in.
  const stranger = client();
  assert.match((await stranger('GET', '/api/github/connect')).location, /auth_error/);

  assert.deepEqual((await owner('POST', '/api/github/disconnect')).body, { github: null });
  assert.equal((await owner('GET', '/api/github')).body.github, null);
});

test('a project goes to a new GitHub repository, gets Pages, and commits, pushes and pulls from the site', async () => {
  const owner = await person('ghmaker');
  const pc = await computer(owner, '0.17.0', command => {
    if (command.action === 'publish') return { ok: true, committed: true, branch: 'main', remote: 'https://github.com/octo/igra', dirty: 0, pushed: true };
    if (command.action === 'pull') return { ok: false, error: 'Не получилось забрать изменения: fatal: Not possible to fast-forward', branch: 'main', remote: 'https://github.com/octo/igra', dirty: 0 };
    return { ok: true, committed: command.action !== 'pull', branch: 'main', remote: command.action === 'commit' ? '' : 'https://github.com/octo/igra', dirty: 0, pushed: command.action === 'push' };
  });
  const id = pc.workspace.id;
  try {
    // Nothing on GitHub before it is connected.
    assert.equal((await owner('POST', `/api/workspaces/${id}/github/create`, { name: 'igra' })).status, 409);
    await connectGithub(owner, 'gh-repo');

    // An agent older than 0.18.0 cannot do it: it is told to update.
    const old = await owner('POST', `/api/workspaces/${id}/git/commit`, { message: 'x' });
    assert.equal(old.status, 409);
    assert.match(old.body.error, /0\.18\.0/);
    await pc.hello('0.18.0');

    // A plain commit, signed with GitHub's private address since GitHub is connected.
    const commit = await owner('POST', `/api/workspaces/${id}/git/commit`, { message: 'Первый уровень' });
    assert.equal(commit.status, 200, commit.text);
    const sent = pc.commands.find(command => command.type === 'git-sync' && command.action === 'commit');
    assert.deepEqual([sent.message, sent.identity.email, sent.token], ['Первый уровень', '4242+octo@users.noreply.github.com', undefined], 'no token for a folder that is not on GitHub');

    // A name GitHub already has.
    const taken = await owner('POST', `/api/workspaces/${id}/github/create`, { name: 'taken' });
    assert.equal(taken.status, 409);
    assert.match(taken.body.error, /octo\/taken/);

    // The new repository, public by default, and the first push with the token in that one command.
    const made = await owner('POST', `/api/workspaces/${id}/github/create`, { name: 'igra', description: 'Игра' });
    assert.equal(made.status, 200, made.text);
    assert.deepEqual(made.body.repo, { url: 'https://github.com/octo/igra', fullName: 'octo/igra', private: false });
    const repoCall = githubCalls.find(call => call.path === '/user/repos' && call.body.name === 'igra');
    assert.deepEqual([repoCall.auth, repoCall.body.private, repoCall.body.auto_init], ['Bearer gho_secret_repo', false, false]);
    const publish = pc.commands.find(command => command.action === 'publish');
    assert.deepEqual([publish.url, publish.token, publish.message], ['https://github.com/octo/igra.git', 'gho_secret_repo', 'Первая версия из dotop']);
    const listed = (await owner('GET', '/api/workspaces')).body.workspaces.find(item => item.id === id);
    assert.equal(listed.remote, 'https://github.com/octo/igra');
    assert.equal((await owner('POST', `/api/workspaces/${id}/github/create`, { name: 'igra2' })).status, 409, 'already on GitHub');

    // Pages from the branch root, and the address kept on the project.
    const pages = await owner('POST', `/api/workspaces/${id}/github/pages`);
    assert.equal(pages.status, 200, pages.text);
    assert.equal(pages.body.url, 'https://octo.github.io/igra/');
    assert.deepEqual(githubCalls.find(call => call.path === '/repos/octo/igra/pages').body, { source: { branch: 'main', path: '/' } });
    assert.equal((await owner('GET', `/api/workspaces/${id}`)).body.workspace.pages, 'https://octo.github.io/igra/');

    // Push sends the token; a pull GitHub refuses comes back as text, not as a failure of the request.
    assert.equal((await owner('POST', `/api/workspaces/${id}/git/push`)).status, 200);
    assert.equal(pc.commands.filter(command => command.action === 'push').at(-1).token, 'gho_secret_repo');
    const pull = await owner('POST', `/api/workspaces/${id}/git/pull`);
    assert.equal(pull.status, 200);
    assert.deepEqual([pull.body.git.ok, /fast-forward/.test(pull.body.git.error)], [false, true]);
    assert.equal((await owner('POST', `/api/workspaces/${id}/git/rebase`)).status, 404);

    // Somebody else cannot touch the project's git.
    const other = await person('ghother');
    assert.equal((await other('POST', `/api/workspaces/${id}/git/push`)).status, 404);

    // The credential helper is for cloud computers only: a computer of a person gets nothing.
    const credential = await fetch(`${base}/api/agent/github/credential`, { headers: { Authorization: `Bearer ${pc.token}` } });
    assert.equal(credential.status, 403);
    assert.equal((await fetch(`${base}/api/agent/github/credential`)).status, 401);
    const identity = await fetch(`${base}/api/agent/box/git`, { headers: { Authorization: `Bearer ${pc.token}` } }).then(response => response.json());
    assert.deepEqual(identity, { name: 'ghmaker', email: '4242+octo@users.noreply.github.com' });
  } finally {
    pc.close();
  }
});

// The real agent and real git: «Сохранить версию» in a folder without Git, then push and pull through a remote
// (a bare repository on disk stands in for GitHub), and a push GitHub would refuse.
test('the agent saves a version in a folder without Git, pushes, pulls, and explains a refused push', async t => {
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); } catch { t.skip('git is not installed'); return; }
  const home = await mkdtemp(path.join(os.tmpdir(), 'prostim-gitsync-'));
  const dir = path.join(home, 'igra');
  const bare = path.join(home, 'remote.git');
  const other = path.join(home, 'other');
  await mkdir(dir);
  await writeFile(path.join(dir, 'index.html'), '<h1>Игра</h1>\n');
  await mkdir(path.join(dir, 'node_modules', 'x'), { recursive: true });
  await writeFile(path.join(dir, 'node_modules', 'x', 'index.js'), '');
  execFileSync('git', ['init', '-q', '--bare', bare]);
  const isolated = { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Друг', '-c', 'user.email=friend@example.test', ...args], { cwd, env: isolated, encoding: 'utf8' }).trim();
  const owner = await person('ghreal');
  const { code } = (await owner('POST', '/api/devices/pair-code')).body;
  const agent = spawn(process.execPath, [path.join(root, 'agent/prostim-agent.mjs'), '--server', base, '--code', code, '--dir', dir, '--allow', 'edit', '--name', 'Тест'], { env: { ...isolated, PROSTIM_AGENT_CONFIG: path.join(home, '.prostim', 'agent.json') }, stdio: 'ignore' });
  const until = async (check, label) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const value = await check();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error(`timed out: ${label}`);
  };
  try {
    const folder = await until(async () => (await owner('GET', '/api/workspaces')).body.workspaces?.find(item => item.device?.online && item.name === 'igra'), 'agent online');
    assert.equal(folder.isGit, false);
    const step = async (action, body = {}) => {
      const result = await owner('POST', `/api/workspaces/${folder.id}/git/${action}`, body);
      assert.equal(result.status, 200, result.text);
      return result.body.git;
    };

    // The first version turns Git on: «main», the person's name, dotop's private address, no node_modules.
    const first = await step('commit', { message: 'Первая версия' });
    assert.deepEqual([first.ok, first.committed, first.branch, first.dirty], [true, true, 'main', 0]);
    assert.equal(git(dir, 'log', '-1', '--format=%an <%ae>|%s'), 'ghreal <ghreal@users.noreply.dotop.app>|Первая версия');
    assert.equal(git(dir, 'ls-files'), '.gitignore\nindex.html');
    assert.equal((await owner('GET', '/api/workspaces')).body.workspaces.find(item => item.id === folder.id).isGit, true);
    assert.equal((await step('commit')).committed, false, 'nothing new: nothing to save');

    // Push to the remote: what is not committed yet goes in a version first.
    git(dir, 'remote', 'add', 'origin', bare);
    await writeFile(path.join(dir, 'game.js'), 'console.log(1)\n');
    const pushed = await step('push', { message: 'Движение' });
    assert.deepEqual([pushed.ok, pushed.committed, pushed.pushed], [true, true, true]);
    assert.equal(git(bare, 'log', '-1', '--format=%s', 'main'), 'Движение');

    // A friend pushes; «Забрать» brings it here.
    git(home, 'clone', '-q', '-b', 'main', bare, other);
    await writeFile(path.join(other, 'level.json'), '{"n":1}\n');
    git(other, 'add', '-A');
    git(other, 'commit', '-q', '-m', 'Уровень от друга');
    git(other, 'push', '-q', 'origin', 'main');
    const pulled = await step('pull');
    assert.deepEqual([pulled.ok, pulled.pulled], [true, true]);
    assert.equal(await readFile(path.join(dir, 'level.json'), 'utf8'), '{"n":1}\n');

    // The friend pushes again while there is a new version here: the push is refused with what to do.
    await writeFile(path.join(other, 'level.json'), '{"n":2}\n');
    git(other, 'commit', '-q', '-am', 'Второй уровень');
    git(other, 'push', '-q', 'origin', 'main');
    await writeFile(path.join(dir, 'menu.js'), 'menu()\n');
    const refused = await step('push', { message: 'Меню' });
    assert.equal(refused.ok, false);
    assert.match(refused.error, /сначала «Забрать»/);
    assert.equal(refused.committed, true, 'the version is saved here all the same');
  } finally {
    agent.kill('SIGTERM');
    await rm(home, { recursive: true, force: true });
  }
});
