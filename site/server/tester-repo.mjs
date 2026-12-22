// The code for testers. GitHub gives a collaborator of a personal repository the whole of it: every branch, the
// history and the right to push. So testers never enter the author's repository. They get a private copy of its
// main branch, without the history, and in the copy each tester has a branch of their own. The author's main
// stays out of reach, and taking the access back is one call.
//
// `api(method, path, body)` asks GitHub as the owner and answers { status, data }.

const COPY_FILES = 400;
const COPY_BYTES = 40 * 1024 * 1024;

const repoPath = fullName => `/repos/${String(fullName).split('/').map(encodeURIComponent).join('/')}`;
export const testerBranch = handle => `test/${String(handle || '').replace(/[^\w-]/g, '') || 'tester'}`;

// owner/name out of a GitHub link; what follows the name (a branch, a file) does not matter.
export function githubRepoName(link) {
  const match = /^https:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/.exec(String(link || ''));
  return match && !['orgs', 'topics', 'sponsors'].includes(match[1]) ? `${match[1]}/${match[2]}` : '';
}

const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };
const said = (answer, fallback) => (answer.data?.message ? `GitHub: ${answer.data.message}` : fallback);

// The copy, made by GitHub itself from a template: any size, in a moment, one commit. The author's repository is a
// template only while it is copied.
export async function makeTesterRepo(api, { source, login }) {
  const from = await api('GET', repoPath(source));
  if (from.status === 404) refuse(404, 'GitHub не нашёл репозиторий или у тебя нет прав на него');
  if (from.status >= 300) refuse(502, said(from, 'GitHub не ответил'));
  if (from.data.permissions && !from.data.permissions.admin) refuse(403, 'Копию для тестеров может сделать только владелец репозитория');
  const name = `${from.data.name || source.split('/')[1]}-testers`.slice(0, 100);
  const template = from.data.is_template === true;
  if (!template) {
    const marked = await api('PATCH', repoPath(source), { is_template: true });
    if (marked.status >= 300) refuse(502, said(marked, 'GitHub не разрешил копировать репозиторий'));
  }
  let made;
  try {
    made = await api('POST', `${repoPath(source)}/generate`, { owner: login, name, private: true, include_all_branches: false, description: 'Копия для тестеров, создана через dotop' });
  } finally {
    if (!template) await api('PATCH', repoPath(source), { is_template: false }).catch(() => {});
  }
  if (made.status === 422) {
    // A copy from an earlier test is used again — but only a private one of the same name in the same account.
    const old = await api('GET', `/repos/${encodeURIComponent(login)}/${encodeURIComponent(name)}`);
    if (old.status === 404) refuse(502, said(made, 'GitHub не создал копию'));
    if (old.status >= 300 || !old.data.private || old.data.template_repository?.full_name?.toLowerCase() !== source.toLowerCase()) refuse(409, `На GitHub уже есть ${login}/${name} — переименуй его или удали`);
    return copyView(old.data, source, from.data.default_branch);
  }
  if (made.status >= 300 || !made.data.full_name) refuse(502, said(made, 'GitHub не создал копию'));
  return copyView(made.data, source, from.data.default_branch);
}

const copyView = (data, source, branch) => ({ fullName: data.full_name, url: data.html_url || `https://github.com/${data.full_name}`, source, sourceBranch: branch || 'main', branch: data.default_branch || branch || 'main', at: Date.now() });

async function filesOf(api, fullName, branch) {
  const answer = await api('GET', `${repoPath(fullName)}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  if (answer.status >= 300) refuse(502, said(answer, 'GitHub не отдал список файлов'));
  if (answer.data.truncated) refuse(409, 'В проекте слишком много файлов, чтобы обновить копию');
  return { sha: answer.data.sha, files: new Map((answer.data.tree || []).filter(item => item.type === 'blob').map(item => [item.path, item])) };
}

// The author's new version goes into the copy as one commit. Git names a file by its contents, so only the files
// that differ travel.
export async function refreshTesterRepo(api, copy) {
  const [from, to] = await Promise.all([filesOf(api, copy.source, copy.sourceBranch), filesOf(api, copy.fullName, copy.branch)]);
  const changed = [...from.files.values()].filter(file => { const old = to.files.get(file.path); return !old || old.sha !== file.sha || old.mode !== file.mode; });
  const gone = [...to.files.values()].filter(file => !from.files.has(file.path));
  if (!changed.length && !gone.length) return { files: 0 };
  if (changed.length > COPY_FILES || changed.reduce((sum, file) => sum + (file.size || 0), 0) > COPY_BYTES) refuse(409, 'Изменений слишком много для обновления. Удали копию на GitHub и создай новую');
  const known = new Set([...to.files.values()].map(file => file.sha));
  const queue = changed.filter(file => !known.has(file.sha));
  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const blob = await api('GET', `${repoPath(copy.source)}/git/blobs/${file.sha}`);
      if (blob.status >= 300) refuse(502, said(blob, 'GitHub не отдал файл'));
      const put = await api('POST', `${repoPath(copy.fullName)}/git/blobs`, { content: blob.data.content, encoding: 'base64' });
      if (put.status >= 300) refuse(502, said(put, 'GitHub не принял файл'));
    }
  }));
  const head = await api('GET', `${repoPath(copy.fullName)}/git/ref/heads/${copy.branch}`);
  if (head.status >= 300) refuse(502, said(head, 'GitHub не нашёл ветку копии'));
  const parent = head.data.object.sha;
  const tree = await api('POST', `${repoPath(copy.fullName)}/git/trees`, { base_tree: to.sha, tree: [...changed.map(({ path, mode, sha }) => ({ path, mode, type: 'blob', sha })), ...gone.map(({ path, mode }) => ({ path, mode, type: 'blob', sha: null }))] });
  if (tree.status >= 300) refuse(502, said(tree, 'GitHub не собрал новую версию'));
  const commit = await api('POST', `${repoPath(copy.fullName)}/git/commits`, { message: 'Новая версия для тестеров', tree: tree.data.sha, parents: [parent] });
  if (commit.status >= 300) refuse(502, said(commit, 'GitHub не сохранил новую версию'));
  const moved = await api('PATCH', `${repoPath(copy.fullName)}/git/refs/heads/${copy.branch}`, { sha: commit.data.sha });
  if (moved.status >= 300) refuse(502, said(moved, 'GitHub не обновил ветку'));
  return { files: changed.length + gone.length };
}

// A tester comes in: a branch of their own from the copy as it is now, then the invitation. `accept` answers it with
// the tester's own GitHub when it is connected; without it GitHub's letter is what they accept.
export async function inviteTester(api, copy, { login, handle, accept }) {
  const invited = await api('PUT', `${repoPath(copy.fullName)}/collaborators/${encodeURIComponent(login)}`, { permission: 'push' });
  if (invited.status === 404) refuse(404, `GitHub не нашёл пользователя ${login}`);
  if (invited.status >= 300) refuse(502, said(invited, 'GitHub не отправил приглашение'));
  const branch = testerBranch(handle);
  const head = await api('GET', `${repoPath(copy.fullName)}/git/ref/heads/${copy.branch}`);
  // A copy GitHub is still filling has no main yet: the tester works in it without a branch of their own.
  const made = head.status < 300 ? await api('POST', `${repoPath(copy.fullName)}/git/refs`, { ref: `refs/heads/${branch}`, sha: head.data.object.sha }) : head;
  const own = made.status < 300 || made.status === 422 ? branch : '';
  // 204: they are in already.
  if (invited.status === 204 || !invited.data?.id) return { login, branch: own, state: 'in' };
  const answered = accept ? await accept(invited.data.id).catch(() => false) : false;
  return { login, branch: own, state: answered ? 'in' : 'invited', invitation: invited.data.id };
}

// The access goes; the branch with what the tester did stays with the author.
export async function removeTester(api, copy, access) {
  if (access.invitation && access.state !== 'in') await api('DELETE', `${repoPath(copy.fullName)}/invitations/${access.invitation}`);
  const gone = await api('DELETE', `${repoPath(copy.fullName)}/collaborators/${encodeURIComponent(access.login)}`);
  return gone.status < 300 || gone.status === 404;
}
