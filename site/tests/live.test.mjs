import test from 'node:test';
import assert from 'node:assert/strict';
import { createLive, tabId } from '../server/live.mjs';

// Two people with open pages: ann in two tabs, ben in one with a post open.
function setup() {
  const sent = [];
  const stream = (userId, tab, watching = '') => ({ userId, tab, watching });
  const map = new Map([
    ['ann', new Set([stream('ann', 'ann-1'), stream('ann', 'ann-2')])],
    ['ben', new Set([stream('ben', 'ben-1', 'p1')])]
  ]);
  const live = createLive({
    streams: () => map,
    send: (target, data) => sent.push({ to: `${target.userId}:${target.tab}`, data }),
    projectFor: (id, userId) => (id === 'hidden' ? null : { id, for: userId }),
    userFor: id => ({ handle: id }),
    mineFor: userId => ({ votes: [`${userId}-vote`] }),
    delay: 10_000
  });
  return { live, sent, map };
}

test('a changed post reaches its author, the other tabs of whoever acted and every page that has it open, once', () => {
  const { live, sent } = setup();
  live.project('p1', ['ann'], 'ann-1');
  live.project('p1', ['ann'], 'ann-1'); // a second change within the delay goes out with the first
  live.flush();
  assert.deepEqual(sent.map(item => item.to).sort(), ['ann:ann-2', 'ben:ben-1'], 'the tab that acted is skipped; ben has the post open');
  assert.deepEqual(sent.find(item => item.to === 'ben:ben-1').data, { project: { id: 'p1', for: 'ben' } }, 'each person gets the post as they see it');
});

test('a tab is skipped only when every change asked for it to be', () => {
  const { live, sent } = setup();
  live.project('p2', ['ann'], 'ann-1');
  live.project('p2', ['ann']); // a like from someone else: all of ann's tabs
  live.flush();
  assert.deepEqual(sent.map(item => item.to).sort(), ['ann:ann-1', 'ann:ann-2']);
});

test('a post someone may not see is not sent, a deleted one leaves every page at once', () => {
  const { live, sent } = setup();
  live.project('hidden', ['ann', 'ben']);
  live.flush();
  assert.equal(sent.length, 0);
  live.removed('p1');
  assert.deepEqual(sent.map(item => [item.to, item.data.removed]).sort(), [['ann:ann-1', 'p1'], ['ann:ann-2', 'p1'], ['ben:ben-1', 'p1']]);
});

test('a person, own lists and the account: to whom they concern', () => {
  const { live, sent } = setup();
  live.user('ben', { to: ['ben'] }); // a new follower: ben's count
  live.user('ann', { to: ['ann'], all: true, except: 'ann-1' }); // ann's new picture: everyone, not the tab that saved it
  live.mine('ann', 'ann-1');
  live.account('ann', 'ann-1');
  live.flush();
  const got = to => sent.filter(item => item.to === to).map(item => item.data);
  assert.deepEqual(got('ben:ben-1'), [{ user: { handle: 'ben' } }, { user: { handle: 'ann' } }]);
  assert.deepEqual(got('ann:ann-1'), []);
  assert.deepEqual(got('ann:ann-2'), [{ user: { handle: 'ann' } }, { mine: { votes: ['ann-vote'] } }, { account: true }]);
});

test('the post a tab opens is the one it watches; a tab id is checked', () => {
  const { live, sent, map } = setup();
  live.watch('ann', 'ann-2', 'p9');
  assert.equal([...map.get('ann')].find(stream => stream.tab === 'ann-2').watching, 'p9');
  live.project('p9', ['ben']);
  live.flush();
  assert.deepEqual(sent.map(item => item.to).sort(), ['ann:ann-2', 'ben:ben-1']);
  assert.equal(tabId('t1abc2def'), 't1abc2def');
  assert.equal(tabId('<script>'), '');
  assert.equal(tabId('a'), '');
});
