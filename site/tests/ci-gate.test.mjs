import test from 'node:test';
import assert from 'node:assert/strict';
import { passed } from '../../deploy/check-ci.mjs';

test('deploy requires a completed successful push for the exact main SHA', async () => {
  const sha = 'a'.repeat(40);
  const good = { head_sha: sha, event: 'push', head_branch: 'main', conclusion: 'success', status: 'completed' };
  const mock = run => async url => {
    assert.equal(url.searchParams.get('head_sha'), sha);
    return { ok: true, json: async () => ({ workflow_runs: [run] }) };
  };
  assert.equal(await passed(sha, mock(good)), true);
  for (const patch of [{ status: 'queued' }, { conclusion: 'failure' }, { head_sha: 'b'.repeat(40) }, { event: 'pull_request' }, { head_branch: 'other' }]) {
    assert.equal(await passed(sha, mock({ ...good, ...patch })), false);
  }
  assert.equal(await passed(sha, mock(null)), false);
  assert.equal(await passed(sha, async () => ({ ok: false })), false);
});
