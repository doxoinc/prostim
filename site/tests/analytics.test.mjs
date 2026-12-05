import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalytics, viewerPlace, statPeriod, cleanSource, RETURN_GAP_MS } from '../server/analytics.mjs';

const DAY = 864e5;
const start = Date.UTC(2026, 11, 1, 10, 0, 0);

function setup() {
  let time = start;
  const D = {};
  const stats = createAnalytics({ D, now: () => time });
  return { D, stats, at: value => { time = value; }, later: ms => { time += ms; } };
}

const post = { id: 'p1', ownerId: 'author', createdAt: start - DAY };
const ru = { viewer: 'u:ann', country: 'RU', device: 'phone' };
const de = { viewer: 'v:visitor-0000000000000001', country: 'DE', device: 'desktop' };

test('a viewer is new once, comes back after half an hour, and a second open is a reopen', () => {
  const { stats, later } = setup();
  stats.record(post, { type: 'view', dwell: 5000, expected: 4000, source: 'feed' }, ru);
  stats.record(post, { type: 'open', source: 'feed' }, ru);
  later(10 * 60000);
  stats.record(post, { type: 'view', dwell: 2000, expected: 4000, source: 'feed' }, ru);
  later(RETURN_GAP_MS);
  stats.record(post, { type: 'open', source: 'profile' }, ru);
  stats.record(post, { type: 'view', dwell: 600, expected: 4000, source: 'feed' }, de);
  const report = stats.postReport(post, 7);
  const { total } = report;
  assert.deepEqual([total.impressions, total.views, total.skips, total.completes], [3, 2, 1, 1]);
  assert.deepEqual([total.viewers, total.returns, total.opens, total.reopens], [1, 1, 2, 1], 'a quick skip makes nobody a viewer');
  assert.equal(total.watchMs, 7000);
  assert.deepEqual(report.sources, [{ key: 'feed', count: 1 }, { key: 'profile', count: 1 }], 'one source a session');
  assert.deepEqual(report.regions, [{ key: 'RU', count: 2 }]);
  assert.deepEqual(report.devices, [{ key: 'phone', count: 2 }]);
  assert.equal(report.hours[10], 2, "both sessions began at 10 UTC");
  // 5 s of an expected 4 s is a complete view, 2 s is half of it: everyone at the start, half past 50%.
  assert.deepEqual(report.retention.slice(0, 6), [100, 100, 100, 100, 100, 100]);
  assert.equal(report.retention[6], 50);
  assert.equal(report.retention[10], 50);
});

test('days add up into the period and the period before it, from the day the post came out', () => {
  const { stats, at } = setup();
  at(start - 10 * DAY);
  stats.record({ ...post, createdAt: start - 20 * DAY }, { type: 'view', dwell: 3000, expected: 4000 }, ru);
  at(start - 2 * DAY);
  stats.record(post, { type: 'view', dwell: 3000, expected: 4000 }, de);
  at(start);
  stats.bump(post.id, 'likes');
  stats.bump(post.id, 'likes');
  stats.bump(post.id, 'likes', -1);
  stats.bump(post.id, 'saves', -1);
  const old = stats.postReport({ ...post, createdAt: start - 20 * DAY }, 7);
  assert.equal(old.series.length, 7);
  assert.deepEqual([old.total.views, old.prev.views, old.total.likes, old.total.saves], [1, 1, 1, 0], 'never below zero');
  const fresh = stats.postReport(post, 28);
  assert.equal(fresh.series.length, 2, 'a post a day old has two days');
  assert.equal(fresh.series.at(-1).day, '2026-12-01');
});

test('marks are passed once each, the biggest one is told', () => {
  const { stats } = setup();
  assert.equal(stats.viewMilestone('p1', 99), null);
  assert.equal(stats.viewMilestone('p1', 620), 500);
  assert.equal(stats.viewMilestone('p1', 700), null);
  assert.equal(stats.viewMilestone('p1', 1000), 1000);
  assert.equal(stats.followerMilestone('author', 12), 10);
  assert.equal(stats.followerMilestone('author', 12), null);
});

test('the account sums its posts, counts its own viewers, profile views and the followers curve', () => {
  const { stats, at } = setup();
  const other = { id: 'p2', ownerId: 'author', createdAt: start - DAY };
  at(start - DAY);
  stats.follow('author', 'p1', true);
  stats.follow('author', '', true);
  at(start);
  stats.record(post, { type: 'view', dwell: 5000, expected: 4000 }, ru);
  stats.record(other, { type: 'view', dwell: 5000, expected: 4000 }, ru);
  stats.profileView('author', de);
  stats.follow('author', '', false);
  const report = stats.accountReport('author', [post, other], 7, 5);
  assert.deepEqual([report.total.views, report.total.viewers, report.total.profileViews], [2, 1, 1], 'one person over two posts is one viewer of the account');
  assert.deepEqual([report.total.followersGained, report.total.followersLost, report.total.followers], [2, 1, 5]);
  assert.deepEqual(report.series.slice(-3).map(item => item.followers), [4, 6, 5]);
  assert.equal(report.prev.followers, 4);
  assert.equal(report.posts.find(item => item.id === 'p1').follows, 1, 'the follow from the post counts for it');
});

test('old days and the longest-gone viewers are forgotten', () => {
  const { D, stats, at } = setup();
  at(start - 100 * DAY);
  stats.record(post, { type: 'view', dwell: 3000, expected: 4000 }, ru);
  at(start);
  stats.record(post, { type: 'view', dwell: 3000, expected: 4000 }, de);
  assert.deepEqual(Object.keys(D.analytics.posts.p1.days), ['2026-12-01']);
  for (let index = 0; index < 4500; index += 1) stats.record(post, { type: 'view', dwell: 3000, expected: 4000 }, { viewer: `v:${index}` });
  assert.ok(Object.keys(D.analytics.posts.p1.viewers).length <= 4400);
  // The raw id, colon included: a base64url hash has no colon, while "ann" turns up in thousands of hashes by chance.
  assert.ok(!JSON.stringify(D.analytics).includes('u:ann'), 'viewers are kept as salted hashes');
});

test('the place comes from CloudFront, the device from its headers or the browser', () => {
  assert.deepEqual(viewerPlace({ 'cloudfront-viewer-country': 'de', 'cloudfront-is-mobile-viewer': 'true' }), { country: 'DE', device: 'phone' });
  assert.deepEqual(viewerPlace({ 'user-agent': 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)' }, 'RU'), { country: 'RU', device: 'tablet' });
  assert.deepEqual(viewerPlace({ 'cloudfront-viewer-country': 'XXX', 'user-agent': 'Mozilla/5.0 (Macintosh)' }), { country: '', device: 'desktop' });
  assert.deepEqual([statPeriod('7'), statPeriod('365'), cleanSource('feed'), cleanSource('<x>')], [7, 28, 'feed', 'other']);
});
