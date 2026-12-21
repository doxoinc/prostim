import test from 'node:test';
import assert from 'node:assert/strict';
import { REVIEW_MS, APPEAL_MS, canAppeal, casePage, clearExpiredReports, declineTest, detachRound, submittedCase } from '../server/test-cases.mjs';
import { sparkWallet } from '../server/bounties.mjs';

const start = 1700000000000;
function fixture() {
  const owner = { id: 'dev', sparks: 75 };
  const report = { id: 'report', text: 'Menu missing', userId: 'tester', createdAt: start };
  const project = { id: 'game', title: 'Island', ownerId: owner.id, comments: [report], playtest: {
    id: 'round1', title: 'Check controls', open: true, funded: true, slots: 3, bounty: 25,
    testers: [{ userId: report.userId, reportId: report.id }]
  } };
  const row = submittedCase(project, report, start);
  return { owner, project, row, cases: { report: row } };
}

test('silence allows escalation at 48 hours, closing retains exactly one 72-hour hold after refusal', () => {
  const { owner, project, row, cases } = fixture();
  assert.equal(REVIEW_MS, 48 * 3600000);
  assert.equal(APPEAL_MS, 72 * 3600000);
  assert.equal(canAppeal(row, start + REVIEW_MS - 1), false);
  assert.equal(canAppeal(row, start + REVIEW_MS), true);
  declineTest(row, 'Please specify version', start + 100);
  assert.equal(canAppeal(row, start + 101), true);
  assert.equal(sparkWallet(owner, [project], cases, start + 101).reserved, 75);
  detachRound(project, cases, start + 200);
  project.playtest.open = false;
  detachRound(project, cases, start + 500);
  assert.equal(row.appealBy, start + 100 + APPEAL_MS);
  assert.deepEqual(sparkWallet(owner, [project], cases, row.appealBy - 1), { sparks: 50, reserved: 25 });
  assert.equal(canAppeal(row, row.appealBy), false);
  assert.equal(casePage(cases, 'tester', 'tester', '', row.appealBy).rows[0].state, 'expired');
  assert.deepEqual(sparkWallet(owner, [], cases, row.appealBy), { sparks: 75, reserved: 0 });
  row.state = 'appealed';
  assert.equal(sparkWallet(owner, [], cases, row.appealBy + REVIEW_MS).reserved, 25);
});

test('removal with a pending report opens the appeal window and only the assigned account can see the receipt', () => {
  const { project, cases, row } = fixture();
  assert.equal(detachRound(project, cases, start + 10).length, 1);
  assert.equal(canAppeal(row, start + 11), true);
  assert.equal(casePage(cases, 'tester', 'tester', '', start + 11).rows[0].report, 'Menu missing');
  assert.equal(casePage(cases, 'dev', 'owner', '', start + 11).rows[0].report, undefined);
  assert.equal(casePage(cases, 'stranger', 'tester', '', start + 11).total, 0);
  assert.equal(casePage(cases, 'moderator', 'admin', '', start + 11).total, 0);
});

test('receipt pages have a stable tie break and do not expose evidence from settled cases', () => {
  const { row } = fixture();
  const many = Object.fromEntries(Array.from({ length: 41 }, (_, i) => [String(i), { ...row, id: String(i), state: 'paid' }]));
  const page = cursor => casePage(many, 'tester', 'tester', cursor, start);
  const a = page('');
  const b = page(a.next);
  const c = page(b.next);
  assert.deepEqual([a.rows.length, b.rows.length, c.rows.length, c.next], [20, 20, 1, '']);
  assert.equal(a.paid, 41 * 25);
  assert.equal(new Set([...a.rows, ...b.rows, ...c.rows].map(item => item.id)).size, 41);
  assert.equal(a.rows[0].report, undefined);
});

test('the sweep clears expired snapshots but keeps evidence during moderation', () => {
  const { row, cases } = fixture();
  declineTest(row, 'Missing steps', start);
  cases.active = { ...row, state: 'appealed', id: 'active' };
  assert.equal(clearExpiredReports(cases, row.appealBy - 1), 0);
  assert.equal(clearExpiredReports(cases, row.appealBy), 1);
  assert.equal(row.report, undefined);
  assert.equal(cases.active.report, 'Menu missing');
  assert.equal(row.reason, 'Missing steps');
  assert.equal(clearExpiredReports(cases, row.appealBy), 0);
});
