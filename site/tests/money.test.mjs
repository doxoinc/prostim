// Real money: the author's fund, pay for accepted work, taking it out and shares in a game. After every move what
// people hold, the fees and what was sent must add up to what came in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMoney } from '../server/money.mjs';
import { cashHeldFor, heldFor, sparkWallet } from '../server/bounties.mjs';
import { centsText, costOf, payCents, payoutOk, SHARES_MAX, sharesTaken, splitIncome } from '../src/money.js';
import { cleanPlaytest } from '../src/ecosystem.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = 6700 + Math.floor(Math.random() * 50); // apart from every other suite (4600–6699)
const base = `http://127.0.0.1:${port}`;
let server;
let dataDir;

const TON = `UQ${'a'.repeat(46)}`;
const adds = totals => assert.equal(totals.fund + totals.earned + totals.out + totals.fees + totals.sent, totals.in, JSON.stringify(totals));

test('sums, addresses and shares', () => {
  assert.deepEqual([costOf(10), costOf(49), costOf(50), costOf(300), costOf(1000)], [10, 49, 51, 306, 1020], '2% on top, down to a cent: none under 50 cents');
  assert.deepEqual([payCents(10), payCents(15), payCents(9), payCents(10.5), payCents(10001)], [10, 15, 0, 0, 0]);
  assert.deepEqual([centsText(300), centsText(1250), centsText(-330)], ['$3', '$12.50', '−$3.30']);
  assert.ok(payoutOk('usdt-ton', TON) && payoutOk('paypal', 'a@b.co') && payoutOk('other', '@nick_1'));
  assert.ok(!payoutOk('usdt-ton', '4111 1111 1111 1111') && !payoutOk('card', '4111111111111111') && !payoutOk('other', '4111 1111 1111 1111'));
  const { parts, rest } = splitIncome(9999, [{ userId: 'a', percent: 5, state: 'agreed' }, { userId: 'b', percent: 3, state: 'agreed' }, { userId: 'c', percent: 10, state: 'offered' }]);
  assert.deepEqual(parts.map(part => part.cents), [499, 299], 'an offer not agreed yet takes nothing');
  assert.equal(rest, 9201);
  assert.deepEqual([cleanPlaytest({ bounty: 300, money: true }).bounty, cleanPlaytest({ bounty: 300 }).bounty, cleanPlaytest({ bounty: 15, money: true }).bounty, cleanPlaytest({ bounty: 5, money: true }).bounty], [300, 0, 15, 0]);
});

test('the wallet: the fund goes first, a reserve cannot be taken out, a payment is made once', () => {
  const D = { users: { a: { id: 'a', handle: 'a', sparks: 100 }, b: { id: 'b', handle: 'b' } }, projects: [], testCases: {} };
  const money = createMoney({ D });
  const { a, b } = D.users;
  const project = { id: 'p', title: 'Игра', ownerId: 'a', comments: [], playtest: { id: 'r', open: true, funded: true, money: true, bounty: 300, slots: 4, testers: [] } };
  assert.ok(money.deposit(a, 2500, 'pay-1'));
  assert.equal(money.deposit(a, 2500, 'pay-1'), null, 'a repeated webhook puts nothing in');
  D.projects.push(project);
  assert.deepEqual([cashHeldFor(project), heldFor(project)], [1224, 0]);
  assert.equal(sparkWallet(a, D.projects).sparks, 100, 'a money round holds no sparks');
  assert.equal(money.wallet(a).free, 1276);
  assert.equal(money.wallet(a).canOut, 0, 'the fund itself is not earned');
  assert.ok(money.pay(a, b, 300, { kind: 'task', project, ref: 'c1' }));
  assert.equal(money.pay(a, b, 300, { kind: 'task', project, ref: 'c1' }), null);
  assert.deepEqual([a.money.fund, b.money.earned], [2194, 300]);
  assert.equal(money.pay(b, a, 300, { kind: 'bug', project, ref: 'c2' }), null, 'the fee must be there too');
  assert.ok(money.pay(a, b, 10, { kind: 'bug', project, ref: 'c3' }), 'ten cents is a payment too');
  assert.ok(money.pay(b, a, 10, { kind: 'bug', project, ref: 'c4' }));
  adds(money.totals());
  // What is earned can pay others, and then it cannot be taken out.
  money.income({ id: 'q', title: 'Другая', ownerId: 'b', shares: [] }, 5000, 'Steam', 'a');
  D.projects.push({ id: 'q', title: 'Другая', ownerId: 'b', comments: [], playtest: { id: 'r2', open: true, funded: true, money: true, bounty: 1000, slots: 4, testers: [] } });
  assert.equal(money.wallet(b).canOut, 300 + 5000 - 4080);
  assert.equal(money.askOut(b, 1300, 'paypal', {}, ''), null);
  assert.equal(money.askOut(b, 99, 'paypal', {}, ''), null, 'from a dollar');
  D.projects.pop();
  const request = money.askOut(b, 5000, 'paypal', { data: 'x' }, 'b.co');
  assert.deepEqual([b.money.earned, b.money.out], [300, 5000]);
  adds(money.totals());
  assert.ok(money.settle(request, 'declined', 'Адрес не тот', 'a'));
  assert.ok(!money.settle(request, 'paid', '', 'a'), 'a closed request stays closed');
  assert.deepEqual([b.money.earned, b.money.out, request.to], [5300, 0, undefined]);
  assert.ok(money.settle(money.askOut(b, 5300, 'paypal', { data: 'x' }, 'b.co'), 'paid', 'tx', 'a'));
  adds(money.totals());
  assert.equal(money.totals().sent, 5300);
});

/* On the server */

test.before(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), 'dotop-money-'));
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DATABASE_URL: '', ADMIN_HANDLES: 'boss6', STEAM_SYNC: '0', MAIL_TRANSPORT: 'outbox', REQUIRE_EMAIL: '0' };
  for (const name of ['GOOGLE_CLIENT_ID', 'YANDEX_CLIENT_ID', 'GITHUB_CLIENT_ID', 'APPLE_CLIENT_ID', 'BOX_RUNNER', 'TELEGRAM_BOT_TOKEN', 'CLOUD_TEST_TOPUP', 'MONEY_OPEN']) delete env[name];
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

const people = {};
let count = 0;
async function person(handle) {
  if (people[handle]) return people[handle];
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const response = await fetch(`${base}${url}`, { method, headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = response.headers.getSetCookie?.()[0];
    if (set && !cookie) cookie = set.split(';')[0];
    const text = await response.text();
    let parsed = {};
    try { parsed = JSON.parse(text); } catch {}
    return { status: response.status, body: parsed, text };
  };
  count += 1;
  assert.equal((await call('POST', '/api/auth/register', { handle, name: handle, password: 'secret12' }, { 'X-Forwarded-For': `10.76.${count}.1` })).status, 200);
  return people[handle] = call;
}
const task = { title: 'Первый уровень', steps: 'Открой игру\nПройди уровень', slots: 4, bounty: 300, money: true };
const newPost = async (call, title) => (await call('POST', '/api/projects', { title, summary: 'Игра', category: 'games' })).body.project;

test('until the switch is on only an admin may pay; test payments put nothing into the fund', async () => {
  const boss = await person('boss6');
  const owner = await person('owner6');
  const project = await newPost(owner, 'Капля');
  assert.equal((await owner('GET', '/api/money')).body.money.open, false);
  assert.equal((await boss('GET', '/api/money')).body.money.open, true);
  assert.equal((await owner('POST', '/api/money/fund', { amount: 10 })).status, 403);
  assert.equal((await owner('POST', `/api/projects/${project.id}/playtest`, task)).status, 403);
  assert.equal((await owner('POST', `/api/projects/${project.id}/shares`, { handle: 'boss6', percent: 5, role: 'Музыка' })).status, 403);
  assert.equal((await owner('GET', '/api/admin/money')).status, 403);
  assert.equal((await boss('POST', '/api/money/fund', { amount: 10 })).status, 503, 'no real payments here');
  assert.equal((await boss('POST', '/api/admin/features', { id: 'money', on: true })).status, 200);
  assert.equal((await owner('GET', '/api/money')).body.money.open, true);
});

test('a paid test: reserve, accepted report, money out by hand', async () => {
  const boss = await person('boss6');
  const owner = await person('owner6');
  const ann = await person('ann6');
  const project = await newPost(owner, 'Прыгун');
  const at = `/api/projects/${project.id}`;
  assert.equal((await owner('POST', `${at}/playtest`, task)).status, 402, 'the fund is empty');
  assert.equal((await boss('POST', '/api/admin/money/deposit', { handle: 'owner6', cents: 5000 })).status, 200);
  assert.equal((await owner('POST', `${at}/playtest`, { ...task, bounty: 5 })).status, 400, 'from ten cents');
  const small = await owner('POST', `${at}/playtest`, { ...task, bounty: 10, slots: 1 });
  assert.deepEqual([small.status, small.body.money.reserved], [200, 10], 'one seat for ten cents, no fee');
  const opened = await owner('POST', `${at}/playtest`, task);
  assert.equal(opened.status, 200, opened.text);
  assert.deepEqual([opened.body.money.reserved, opened.body.money.free, opened.body.project.playtest.reserved], [1224, 3776, 1224]);
  assert.equal((await ann('POST', `${at}/playtest/join`, {})).status, 200);
  const report = await ann('POST', `${at}/playtest/report`, { results: [{ ok: true }, { ok: false, note: 'Упал в стену' }], text: '' });
  assert.equal(report.status, 200, report.text);
  const comment = (await owner('GET', at)).body.project.comments.find(item => item.id === report.body.comment);
  const done = await owner('POST', `${at}/playtest/review`, { comment: comment.id, version: comment.reportVersion, decision: 'accept' });
  assert.equal(done.status, 200, done.text);
  assert.deepEqual([done.body.money.fund, done.body.money.reserved], [4694, 918]);
  const mine = (await ann('GET', '/api/money')).body;
  assert.deepEqual([mine.money.earned, mine.money.canOut, mine.history[0].cents, mine.history[0].handle], [300, 300, 300, 'owner6']);
  assert.equal((await ann('POST', '/api/money/out', { cents: 99, way: 'usdt-ton', to: TON })).status, 400, 'from $1');

  // A useful bug outside the test is paid from the same fund, once.
  const bug = await ann('POST', `${at}/bugs`, { kind: 'crash', text: 'Падает' });
  const paid = await owner('POST', `${at}/comments/${bug.body.comment}/tip`, { amount: 1000, money: true });
  assert.equal(paid.status, 200, paid.text);
  assert.equal(paid.body.project.comments.find(item => item.id === bug.body.comment).tipCash, true);
  assert.equal((await owner('POST', `${at}/comments/${bug.body.comment}/tip`, { amount: 1000, money: true })).status, 409);
  assert.equal((await owner('POST', `${at}/comments/${bug.body.comment}/tip`, { amount: 9, money: true })).status, 400);

  const asked = await ann('POST', '/api/money/out', { cents: 1300, way: 'usdt-ton', to: TON });
  assert.equal(asked.status, 200, asked.text);
  assert.deepEqual([asked.body.money.earned, asked.body.money.out], [0, 1300]);
  assert.ok(!(await readFile(path.join(dataDir, 'db.json'), 'utf8')).includes(TON), 'the address is not kept in the open');
  const desk = (await boss('GET', '/api/admin/money')).body;
  assert.deepEqual([desk.waiting[0].to, desk.waiting[0].handle, desk.waiting[0].sources[0].handle], [TON, 'ann6', 'owner6']);
  assert.equal((await boss('POST', `/api/admin/money/out/${desk.waiting[0].id}`, { paid: false })).status, 400, 'a refusal needs a reason');
  const sent = await boss('POST', `/api/admin/money/out/${desk.waiting[0].id}`, { paid: true, note: 'tx 1' });
  assert.equal(sent.body.totals.sent, 1300);
  adds(sent.body.totals);
  assert.equal((await ann('DELETE', `/api/money/out/${desk.waiting[0].id}`)).status, 409);
  // Closing the test gives the unused seats back to the fund.
  assert.equal((await owner('POST', `${at}/playtest`, { open: false })).body.money.reserved, 0);
});

test('a share: offered, agreed, paid from the income; the post cannot be deleted over it', async () => {
  const boss = await person('boss6');
  const owner = await person('owner6');
  const bob = await person('bob6');
  const eve = await person('eve6');
  const project = await newPost(owner, 'Музыкальная');
  const at = `/api/projects/${project.id}`;
  assert.equal((await owner('POST', `${at}/shares`, { handle: 'bob6', percent: 50, role: 'Музыка' })).status, 400, 'the author keeps 51%');
  assert.equal((await owner('POST', `${at}/shares`, { handle: 'bob6', percent: 5, role: '' })).status, 400);
  const offer = await owner('POST', `${at}/shares`, { handle: '@bob6', percent: 5, role: 'Музыка' });
  assert.equal(offer.status, 200, offer.text);
  const id = offer.body.project.shares[0].id;
  assert.deepEqual((await eve('GET', at)).body.project.shares, [], 'an offer is between two people');
  assert.equal((await owner('POST', `${at}/shares/${id}`, { accept: true })).status, 409, 'nobody agrees for another');
  assert.equal((await eve('POST', `${at}/shares/${id}`, { accept: true })).status, 404);
  assert.equal((await owner('POST', `${at}/shares-pay`, { cents: 10000 })).status, 400);
  assert.equal((await bob('POST', `${at}/shares/${id}`, { accept: true })).body.project.shares[0].state, 'agreed');
  const seen = (await eve('GET', at)).body.project.shares[0];
  assert.deepEqual([seen.handle, seen.role, seen.percent], ['bob6', 'Музыка', undefined], 'the per cent is their own matter');
  assert.equal((await owner('POST', `${at}/shares/${id}`, { accept: false })).status, 409, 'the author cannot take an agreed share back');
  assert.equal((await owner('DELETE', at)).status, 409);

  assert.equal((await owner('POST', `${at}/shares-pay`, { cents: 10000, note: 'Декабрь' })).body.total, 510);
  assert.equal((await owner('POST', `${at}/shares-pay`, { cents: 1e8 })).status, 402);
  const income = await boss('POST', '/api/admin/money/income', { project: project.id, cents: 20000, note: 'Steam' });
  assert.equal(income.status, 200, income.text);
  adds(income.body.totals);
  assert.deepEqual([(await bob('GET', '/api/money')).body.money.earned, (await owner('GET', '/api/money')).body.money.earned], [1500, 19000]);
  assert.equal((await owner('POST', `${at}/shares`, { handle: 'eve6', percent: SHARES_MAX - 4, role: 'Уровни' })).status, 400, 'together no more than 49%');
  const last = await owner('POST', `${at}/shares`, { handle: 'eve6', percent: SHARES_MAX - 5, role: 'Уровни' });
  assert.equal(100 - sharesTaken(last.body.project.shares), 51);
  assert.equal((await eve('POST', `${at}/shares/${last.body.project.shares[1].id}`, { accept: false })).status, 200);
  assert.equal((await bob('POST', `${at}/shares/${id}`, { accept: false })).status, 200, 'the holder may leave');
  assert.equal((await owner('DELETE', at)).status, 200);
});

test('a dispute over a paid report ends in money too', async () => {
  const boss = await person('boss6');
  const owner = await person('owner6');
  const ann = await person('ann6');
  const project = await newPost(owner, 'Спорная');
  const at = `/api/projects/${project.id}`;
  await owner('POST', `${at}/playtest`, task);
  await ann('POST', `${at}/playtest/join`, {});
  const report = await ann('POST', `${at}/playtest/report`, { results: [{ ok: true }, { ok: true }], text: '' });
  const comment = (await owner('GET', at)).body.project.comments.find(item => item.id === report.body.comment);
  assert.equal((await owner('POST', `${at}/playtest/review`, { comment: comment.id, version: comment.reportVersion, decision: 'decline', reason: 'Мало' })).status, 200);
  const row = (await ann('GET', '/api/test-cases?role=tester')).body.rows.find(item => item.id === comment.id);
  assert.equal(row.money, true);
  assert.equal((await ann('POST', `/api/test-cases/${row.id}/appeal`, { version: row.version, reason: 'Всё пройдено' })).status, 200);
  // The author closes the round: the disputed seat stays in reserve.
  assert.equal((await owner('POST', `${at}/playtest`, { open: false })).body.money.reserved, 306);
  const before = (await ann('GET', '/api/money')).body.money.earned;
  const open = (await boss('GET', '/api/test-cases?role=admin')).body.rows.find(item => item.id === row.id);
  assert.equal((await boss('POST', `/api/test-cases/${row.id}/decision`, { version: open.version, decision: 'award', reason: 'Шаги выполнены' })).status, 200);
  assert.equal((await ann('GET', '/api/money')).body.money.earned, before + 300);
  assert.equal((await owner('GET', '/api/money')).body.money.reserved, 0);
  adds((await boss('GET', '/api/admin/money')).body.totals);
});
