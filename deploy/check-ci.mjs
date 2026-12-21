// Read only the public GitHub workflow for this exact main commit. Pending, unavailable
// and failed results all leave the currently deployed version running.
import { pathToFileURL } from 'node:url';

export async function passed(sha, request = fetch) {
  if (!/^[0-9a-f]{40}$/.test(sha || '')) return false;
  const url = new URL('https://api.github.com/repos/doxoinc/prostim/actions/workflows/test.yml/runs');
  url.search = new URLSearchParams({ branch: 'main', event: 'push', head_sha: sha, per_page: 1 });
  const response = await request(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) return false;
  const run = (await response.json()).workflow_runs?.[0];
  return run?.head_sha === sha && run.head_branch === 'main' && run.event === 'push'
    && run.status === 'completed' && run.conclusion === 'success';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!await passed(process.argv[2])) process.exitCode = 1;
  } catch (error) {
    console.error('CI status unavailable:', error.message);
    process.exitCode = 1;
  }
}
