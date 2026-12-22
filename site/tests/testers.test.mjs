// Testers and comment rewards: a request the author answers, a private copy of the code on the author's GitHub with
// a branch for each tester, and sparks set aside for comments that help. GitHub is a stand-in with real git
// objects (names by contents), so the copy's refresh is checked for sending only what changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = 6500 + Math.floor(Math.random() * 50); // apart from every other suite (4600–6499)
const base = `http://127.0.0.1:${port}`;
let server;
let dataDir;
let mock;

/* A small GitHub: repositories with files, branches, collaborators and invitations */

const sha = text => createHash('sha1').update(text).digest('hex');
const repos = new Map();
const trees = new Map();
const calls = [];
let ids = 100;
const treeOf = files => { const id = sha(JSON.stringify([...files].sort())); trees.set(id, new Map(files)); return id; };
function addRepo(fullName, files, extra = {}) {
  const blobs = new Map();
  const list = new Map(Object.entries(files).map(([name, text]) => { const id = sha(text); blobs.set(id, Buffer.from(text).toString('base64')); return [name, id]; }));
  const commits = new Map([['c1', { tree: treeOf(list), parents: [] }]]);
  const repo = { full_name: fullName, name: fullName.split('/')[1], private: true, default_branch: 'main', is_template: false, blobs, commits, refs: new Map([['heads/main', 'c1']]), people: new Set(), invites: new Map(), ...extra };
  repos.set(fullName.toLowerCase(), repo);
  return repo;
}
const filesIn = (repo, branch = 'main') => trees.get(repo.commits.get(repo.refs.get(`heads/${branch}`)).tree);

const people = { gho_owner: { id: 1, login: 'octo' }, gho_tester: { id: 2, login: 'testy' } };

function answer(call) {
  const who = people[call.auth.replace('Bearer ', '')];
  if (!who) return [{ message: 'Bad credentials' }, 401];
  const accept = /^\/user\/repository_invitations\/(\d+)$/.exec(call.path);
  if (accept && call.method === 'PATCH') {
    for (const repo of repos.values()) if (repo.invites.get(Number(accept[1])) === who.login) { repo.invites.delete(Number(accept[1])); repo.people.add(who.login); return [{}, 204]; }
    return [{ message: 'Not Found' }, 404];
  }
  const match = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(call.path);
  const repo = match && repos.get(match[1].toLowerCase());
  if (!repo) return [{ message: 'Not Found' }, 404];
  const rest = (match[2] || '').split('?')[0];
  if (!rest && call.method === 'GET') return [{ full_name: repo.full_name, name: repo.name, html_url: `https://github.com/${repo.full_name}`, private: repo.private, default_branch: repo.default_branch, is_template: repo.is_template, permissions: { admin: repo.full_name.startsWith(`${who.login}/`) }, ...(repo.from ? { template_repository: { full_name: repo.from } } : {}) }, 200];
  if (!rest && call.method === 'PATCH') { Object.assign(repo, call.body); return [{}, 200]; }
  if (rest === '/generate') {
    if (!repo.is_template) return [{ message: 'Not a template' }, 404];
    const full = `${call.body.owner}/${call.body.name}`;
    if (repos.has(full.toLowerCase())) return [{ message: 'name already exists' }, 422];
    const copy = addRepo(full, {}, { private: call.body.private, from: repo.full_name });
    copy.blobs = new Map(repo.blobs);
    copy.commits = new Map([['c1', { tree: treeOf(filesIn(repo)), parents: [] }]]);
    return [{ full_name: full, html_url: `https://github.com/${full}`, private: true, default_branch: 'main' }, 201];
  }
  let part;
  if ((part = /^\/git\/trees\/(.+)$/.exec(rest)) && call.method === 'GET') return [{ sha: repo.commits.get(repo.refs.get(`heads/${part[1]}`)).tree, truncated: false, tree: [...filesIn(repo, part[1])].map(([name, id]) => ({ path: name, mode: '100644', type: 'blob', sha: id, size: 10 })) }, 200];
  if ((part = /^\/git\/blobs\/(.+)$/.exec(rest))) return repo.blobs.has(part[1]) ? [{ content: repo.blobs.get(part[1]), encoding: 'base64' }, 200] : [{ message: 'Not Found' }, 404];
  if (rest === '/git/blobs') { const id = sha(Buffer.from(call.body.content, 'base64').toString()); repo.blobs.set(id, call.body.content); return [{ sha: id }, 201]; }
  if (rest === '/git/trees') {
    const next = new Map(trees.get(call.body.base_tree));
    for (const item of call.body.tree) {
      if (item.sha === null) next.delete(item.path);
      else if (!repo.blobs.has(item.sha)) return [{ message: `tree.sha ${item.sha} is not a valid blob` }, 422];
      else next.set(item.path, item.sha);
    }
    return [{ sha: treeOf(next) }, 201];
  }
  if (rest === '/git/commits') { const id = `c${repo.commits.size + 1}`; repo.commits.set(id, { tree: call.body.tree, parents: call.body.parents }); return [{ sha: id }, 201]; }
  if ((part = /^\/git\/ref\/(.+)$/.exec(rest))) return repo.refs.has(part[1]) ? [{ object: { sha: repo.refs.get(part[1]) } }, 200] : [{ message: 'Not Found' }, 404];
  if (rest === '/git/refs') { const name = call.body.ref.replace('refs/', ''); if (repo.refs.has(name)) return [{ message: 'Reference already exists' }, 422]; repo.refs.set(name, call.body.sha); return [{}, 201]; }
  if ((part = /^\/git\/refs\/(.+)$/.exec(rest))) { repo.refs.set(part[1], call.body.sha); return [{}, 200]; }
  if ((part = /^\/collaborators\/(.+)$/.exec(rest))) {
    if (call.method === 'DELETE') { repo.people.delete(part[1]); return [{}, 204]; }
    if (part[1] === 'nobody') return [{ message: 'Not Found' }, 404];
    if (repo.people.has(part[1])) return [{}, 204];
    ids += 1;
    repo.invites.set(ids, part[1]);
    return [{ id: ids }, 201];
  }
  if ((part = /^\/invitations\/(\d+)$/.exec(rest))) { repo.invites.delete(Number(part[1])); return [{}, 204]; }
  return [{ message: 'Not Found' }, 404];
}

function startMock() {
  mock = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let body = '';
    for await (const chunk of request) body += chunk;
    const json = (data, status = 200) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(status === 204 ? undefined : JSON.stringify(data)); };
    if (url.pathname === '/oauth/github/token') return json({ access_token: `gho_${new URLSearchParams(body).get('code')}`, scope: 'read:user,repo,user:email', token_type: 'bearer' });
    const who = people[(request.headers.authorization || '').replace('Bearer ', '')];
    if (url.pathname === '/oauth/github/user') return json({ ...who, name: who.login });
    if (url.pathname === '/oauth/github/emails') return json([{ email: `${who.login}@example.test`, primary: true, verified: true }]);
    const call = { method: request.method, path: `${url.pathname.slice(4)}${url.search}`, auth: request.headers.authorization || '', body: body ? JSON.parse(body) : null };
    calls.push(call);
    return json(...answer(call));
  });
  return new Promise(resolve => mock.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${mock.address().port}`)));
}

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-testers-'));
  const url = await startMock();
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', ADMIN_HANDLES: 'boss3', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0', AUTH_LIMIT: '500', CLOUD_VAULT_KEY: 'test-vault', GITHUB_CLIENT_ID: 'ghid', GITHUB_CLIENT_SECRET: 'ghsecret', OAUTH_MOCK_URL: `${url}/oauth`, GITHUB_API_URL: `${url}/api` };
  for (const name of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'YANDEX_CLIENT_ID', 'YANDEX_CLIENT_SECRET', 'APPLE_CLIENT_ID', 'BOX_RUNNER', 'TELEGRAM_BOT_TOKEN']) delete env[name];
  server = spawn(process.execPath, [path.join(root, 'server/index.mjs')], { env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try { if ((await fetch(`${base}/healthz`)).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('server did not start');
});

test.after(async () => {
  if (server && server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); }
  mock?.close();
  await rm(dataDir, { recursive: true, force: true });
});

let count = 0;
async function person(handle) {
  const jar = {};
  const call = async (method, url, body, headers = {}) => {
    const cookie = Object.entries(jar).map(([name, value]) => `${name}=${value}`).join('; ');
    const response = await fetch(`${base}${url}`, { method, redirect: 'manual', headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    for (const line of response.headers.getSetCookie?.() || []) { const [pair] = line.split(';'); jar[pair.slice(0, pair.indexOf('='))] = pair.slice(pair.indexOf('=') + 1); }
    const text = await response.text();
    let parsed = {};
    try { parsed = JSON.parse(text); } catch {}
    return { status: response.status, body: parsed, text, location: response.headers.get('location') || '' };
  };
  count += 1;
  assert.equal((await call('POST', '/api/auth/register', { handle, name: handle, password: 'secret12' }, { 'X-Forwarded-For': `10.71.${count}.1` })).status, 200);
  return call;
}

async function connect(call, code) {
  const start = await call('GET', '/api/github/connect');
  await call('GET', `/api/auth/oauth/github/callback?code=${code}&state=${new URL(start.location).searchParams.get('state')}`);
}

const task = { title: 'Первый уровень', steps: 'Открой игру\nПройди уровень', slots: 5, bounty: 0 };

test('the author picks testers: a request waits, a yes gives the seat, a no takes the request away', async () => {
  const owner = await person('author1');
  const ann = await person('ann1');
  const bob = await person('bob1');
  const { project } = (await owner('POST', '/api/projects', { title: 'Аврора', summary: 'Игра', category: 'games' })).body;
  const at = `/api/projects/${project.id}`;
  await owner('POST', `${at}/playtest`, { ...task, approve: true });
  const asked = await ann('POST', `${at}/playtest/join`, { text: 'Играю на Android' });
  assert.equal(asked.body.project.playtest.requested, true);
  assert.equal(asked.body.project.playtest.joined, false);
  assert.equal(asked.body.project.playtest.requests, undefined, 'other people do not see who asked');
  await bob('POST', `${at}/playtest/join`);
  const waiting = (await owner('GET', '/api/bootstrap')).body.projects.find(item => item.id === project.id).playtest;
  assert.deepEqual(waiting.requests.map(item => [item.handle, item.text]), [['ann1', 'Играю на Android'], ['bob1', '']]);
  assert.equal((await ann('POST', `${at}/playtest/requests/ann1`, { accept: true })).status, 403, 'nobody lets themselves in');

  const after = (await owner('POST', `${at}/playtest/requests/ann1`, { accept: true })).body.project.playtest;
  assert.deepEqual([after.taken, after.requests.map(item => item.handle)], [1, ['bob1']]);
  const no = (await owner('POST', `${at}/playtest/requests/bob1`, { accept: false })).body.project.playtest;
  assert.deepEqual([no.taken, no.requests.length], [1, 0]);
  assert.equal((await owner('POST', `${at}/playtest/requests/bob1`, { accept: true })).status, 404);
  const mine = (await ann('GET', '/api/bootstrap')).body;
  assert.equal(mine.projects.find(item => item.id === project.id).playtest.joined, true);
});

test('testers get a private copy of the code with a branch each, never the author\'s repository', async () => {
  const owner = await person('author2');
  const ann = await person('ann2');
  const bob = await person('bob2');
  const { project } = (await owner('POST', '/api/projects', { title: 'Космос', summary: 'Игра', category: 'games', links: ['https://github.com/octo/space'] })).body;
  const at = `/api/projects/${project.id}`;
  const source = addRepo('octo/space', { 'game.js': 'one', 'readme.md': 'hello', 'old.txt': 'old' });

  assert.equal((await owner('POST', `${at}/playtest`, { ...task, access: 'repo' })).status, 409, 'without GitHub there is nothing to copy');
  await connect(owner, 'owner');
  const opened = await owner('POST', `${at}/playtest`, { ...task, access: 'repo' });
  assert.equal(opened.status, 200, opened.text);
  assert.equal(opened.body.project.playtest.approve, true, 'the code is never opened without a yes from the author');
  assert.equal(opened.body.project.playtest.repo.fullName, 'octo/space-testers');
  const copy = repos.get('octo/space-testers');
  assert.equal(copy.private, true);
  assert.equal(source.is_template, false, 'the template mark is taken off again');

  // Without GitHub the login is asked for; with it the invitation is accepted at once.
  assert.equal((await bob('POST', `${at}/playtest/join`)).status, 400);
  await bob('POST', `${at}/playtest/join`, { github: '@bobby' });
  await connect(ann, 'tester');
  await ann('POST', `${at}/playtest/join`);
  await owner('POST', `${at}/playtest/requests/bob2`, { accept: true });
  const seated = (await owner('POST', `${at}/playtest/requests/ann2`, { accept: true })).body.project.playtest;
  assert.deepEqual(seated.testers.map(item => [item.handle, item.repo.state, item.repo.branch]), [['bob2', 'invited', 'test/bob2'], ['ann2', 'in', 'test/ann2']]);
  assert.deepEqual([...copy.people], ['testy']);
  assert.deepEqual([...copy.refs.keys()], ['heads/main', 'heads/test/bob2', 'heads/test/ann2']);
  assert.equal(source.people.size + source.invites.size, 0, 'nobody is invited to the author\'s repository');
  const mine = (await ann('GET', '/api/bootstrap')).body.projects.find(item => item.id === project.id).playtest.repo;
  assert.deepEqual([mine.url, mine.mine, mine.state, mine.source], ['https://github.com/octo/space-testers', 'test/ann2', 'in', undefined]);
  const guest = await fetch(`${base}/api/bootstrap`).then(response => response.text());
  assert.doesNotMatch(guest, /space-testers/, 'the copy is not shown to anyone else');

  // A new version: one changed, one new and one deleted file; only the two new contents travel.
  const next = new Map(filesIn(source));
  for (const [name, text] of [['game.js', 'two'], ['level.js', 'level']]) { source.blobs.set(sha(text), Buffer.from(text).toString('base64')); next.set(name, sha(text)); }
  next.delete('old.txt');
  source.commits.set('c2', { tree: treeOf(next), parents: ['c1'] });
  source.refs.set('heads/main', 'c2');
  calls.length = 0;
  const fresh = await owner('POST', `${at}/tester-repo`);
  assert.deepEqual([fresh.status, fresh.body.files, fresh.body.created], [200, 3, false]);
  assert.deepEqual([...filesIn(copy)].sort(), [...next].sort());
  assert.equal(calls.filter(call => call.path.endsWith('/git/blobs') && call.method === 'POST').length, 2);
  assert.equal(calls.some(call => call.method !== 'GET' && call.path.startsWith('/repos/octo/space/')), false, 'the author\'s repository is only read');
  assert.equal((await owner('POST', `${at}/tester-repo`)).body.files, 0);

  // Leaving and closing take the access back; the work on the branches stays with the author.
  await bob('POST', `${at}/playtest/leave`);
  assert.equal(copy.invites.size, 0);
  await owner('POST', `${at}/playtest`, { open: false });
  assert.equal(copy.people.size, 0);
  assert.ok(copy.refs.has('heads/test/ann2'));
});

test('sparks set aside for comments are shown to everyone and given out by hand, once per comment', async () => {
  const owner = await person('author3');
  const ann = await person('ann3');
  const { project } = (await owner('POST', '/api/projects', { title: 'Луна', summary: 'Игра', category: 'games' })).body;
  const at = `/api/projects/${project.id}`;
  const boss = await person('boss3');
  assert.equal((await boss('POST', '/api/admin/grant', { handle: 'author3', kind: 'sparks', amount: 50 })).status, 200);
  const had = (await owner('GET', '/api/bootstrap')).body.account.sparks;
  assert.equal(had, 50);
  assert.equal((await owner('POST', `${at}/pot`, { amount: had + 1 })).status, 409);
  assert.equal((await ann('POST', `${at}/pot`, { amount: 5 })).status, 403);
  const set = (await owner('POST', `${at}/pot`, { amount: 20 })).body;
  assert.deepEqual([set.project.pot, set.sparks, set.reserved], [{ left: 20, paid: 0, people: 0 }, had - 20, 20]);

  const said = (await ann('POST', `${at}/comments`, { text: 'На видео кнопка уезжает за край' })).body;
  const comment = (said.project?.comments || said.comments || [said.comment]).at(-1);
  const own = (await owner('POST', `${at}/comments`, { text: 'Спасибо' })).body;
  const mine = (own.project?.comments || own.comments || [own.comment]).at(-1);
  assert.equal((await owner('POST', `${at}/comments/${mine.id}/tip`, { amount: 5 })).status, 400, 'not to oneself');
  assert.equal((await ann('POST', `${at}/comments/${comment.id}/tip`, { amount: 5 })).status, 403);
  const before = (await ann('GET', '/api/bootstrap')).body.account.sparks;
  const paid = (await owner('POST', `${at}/comments/${comment.id}/tip`, { amount: 10 })).body;
  assert.deepEqual([paid.project.pot, paid.sparks, paid.reserved], [{ left: 10, paid: 10, people: 1 }, had - 20, 10]);
  assert.equal((await owner('POST', `${at}/comments/${comment.id}/tip`, { amount: 10 })).status, 409, 'once');
  const after = (await ann('GET', '/api/bootstrap')).body;
  assert.ok(after.account.sparks >= before + 10);
  assert.equal(after.projects.find(item => item.id === project.id).comments.find(item => item.id === comment.id).tip, 10);
  // What is left goes back.
  const back = (await owner('POST', `${at}/pot`, { amount: 0 })).body;
  assert.deepEqual([back.sparks, back.reserved, back.project.pot.left], [had - 10, 0, 0]);
});
