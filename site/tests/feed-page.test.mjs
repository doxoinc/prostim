import test from 'node:test';
import assert from 'node:assert/strict';
import { guestFeedPage } from '../server/feed-page.mjs';

test('guest pages skip drafts, respect ties, and continue after a cursor post is removed', () => {
  const rows = Array.from({ length: 46 }, (_, id) => ({ id: String(id), createdAt: Math.floor(id / 3) }));
  rows[45].forkPending = true;
  const first = guestFeedPage(rows);
  assert.equal(first.projects.length, 20);
  assert.equal(first.projects[0].id, '44');
  const changed = rows.filter(item => item !== first.projects.at(-1));
  changed.push({ id: 'new', createdAt: 999 });
  const second = guestFeedPage(changed, first.next);
  const last = guestFeedPage(changed, second.next);
  assert.equal(second.projects.length, 20);
  assert.equal(last.projects.length, 5);
  assert.equal(last.next, '');
  const seen = [...first.projects, ...second.projects, ...last.projects].map(item => item.id);
  assert.deepEqual(new Set(seen), new Set(rows.slice(0, 45).map(item => item.id)));
});
