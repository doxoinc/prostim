import test from 'node:test';
import assert from 'node:assert/strict';
import { accountAge, contribPeriodStart, contribReport } from '../src/trust.js';

const now = new Date(2026, 11, 14, 12).getTime();
const at = (year, month, day) => new Date(year, month, day, 10).getTime();

const record = {
  since: at(2021, 2, 3),
  comments: [[at(2026, 11, 2), 3], [at(2026, 5, 1), 1], [at(2025, 0, 5), 0]],
  items: [
    { id: 'a', project: { id: 'p1', title: 'Маяк' }, kind: 'bug', createdAt: at(2026, 11, 1), events: [{ type: 'posted', at: at(2026, 11, 1), points: 2 }, { type: 'tasked', at: at(2026, 11, 2), points: 15 }, { type: 'fixed', at: at(2026, 11, 5), points: 25, sparks: 50 }] },
    { id: 'b', project: { id: 'p1', title: 'Маяк' }, kind: 'idea', createdAt: at(2026, 3, 10), events: [{ type: 'posted', at: at(2026, 3, 10), points: 0 }, { type: 'accepted', at: at(2026, 3, 11), points: 10 }] },
    { id: 'c', project: { id: 'p2', title: 'Гавань' }, kind: 'bug', test: true, createdAt: at(2025, 10, 20), events: [{ type: 'posted', at: at(2025, 10, 20), points: 1 }, { type: 'accepted', at: at(2025, 10, 21), points: 10 }, { type: 'bounty', at: at(2025, 10, 21), points: 0, sparks: 20 }] }
  ]
};

test('a period starts on the 1st of the month or of January, in local time', () => {
  assert.equal(contribPeriodStart('month', now), new Date(2026, 11, 1).getTime());
  assert.equal(contribPeriodStart('year', now), new Date(2026, 0, 1).getTime());
  assert.equal(contribPeriodStart('all', now), 0);
});

test('the account age in its biggest whole unit', () => {
  assert.deepEqual(accountAge(at(2021, 2, 3), now), { count: 5, unit: 'year' });
  assert.deepEqual(accountAge(at(2021, 11, 20), now), { count: 4, unit: 'year' }, 'the fifth year is not over yet');
  assert.deepEqual(accountAge(at(2026, 8, 1), now), { count: 3, unit: 'month' });
  assert.deepEqual(accountAge(at(2026, 11, 10), now), { count: 4, unit: 'day' });
});

test('the record by period: totals, projects, the chart and the share of comments that helped', () => {
  const month = contribReport(record, { period: 'month', now });
  assert.deepEqual([month.points, month.helped, month.fixed, month.tasked, month.sparks], [2 + 15 + 25 + 3, 1, 1, 1, 50]);
  assert.deepEqual(month.projects.map(project => [project.title, project.points]), [['Маяк', 42]]);
  assert.equal(month.chart.length, 14, 'one bar a day up to today');
  assert.equal(month.chart[4].points, 25);
  assert.equal(month.comments, 2);
  assert.equal(month.rate, 50);

  const year = contribReport(record, { period: 'year', now });
  assert.deepEqual([year.helped, year.accepted, year.projects.length, year.chart.length], [2, 1, 1, 12]);
  assert.deepEqual(year.history.map(item => item.id), ['a', 'b'], 'newest first');

  const all = contribReport(record, { period: 'all', now });
  assert.deepEqual([all.helped, all.sparks, all.projects.length, all.kinds.bug], [3, 70, 2, 2]);
  assert.equal(all.points, 2 + 15 + 25 + 10 + 1 + 10 + 3 + 1);
  assert.equal(all.best.title, 'Маяк');
});

test('awards count the whole record and remember when a grade was reached', () => {
  const awards = Object.fromEntries(contribReport(record, { period: 'month', now }).awards.map(award => [award.id, award]));
  assert.equal(awards.first.grade, 3, 'a one-step award is gold at once');
  assert.equal(awards.first.earnedAt, at(2025, 10, 21));
  assert.deepEqual([awards.bugs.grade, awards.bugs.value, awards.bugs.next], [1, 1, 10]);
  assert.equal(awards.tests.grade, 1);
  assert.equal(awards.ideas.grade, 1);
  assert.equal(awards.projects.grade, 0);
  assert.deepEqual([awards.veteran.grade, awards.veteran.value], [3, 5]);
  assert.equal(awards.veteran.earnedAt, new Date(2026, 2, 3, 10).getTime());
  assert.equal(awards.sparks.grade, 1);
});
