// Git for the projects of this phone (phone.js): the git of this browser's Linux (linux.js), run in the project's
// folder ~/dotop/<name> (phone-files.js), so .git is kept with the project's files in the browser's storage and
// Claude Code or Codex in the Linux see the same repository. Debian in the Linux has no git: the first
// «Сохранить версию» installs it with apt, once (the Linux's disk keeps it). The site asks what it asks the agent
// of a computer (agent/prostim-agent.mjs: gitReport, gitSync) and gets the same answers.
//
// The token for GitHub comes in the command and goes to git as a header of this one call: never written to the
// disk or to the remote's address.
import { ensureLinux, linuxState } from './linux.js';
import { mountProject, metaGet, metaSet } from './phone-files.js';

// The last state seen of a project's git, for the hello of the phone (phone.js, phoneGitInfo) and the tab
// while the Linux is off.
const GIT_CACHE = key => `git:${key}`;
const gitClip = (text, limit) => { const value = String(text ?? ''); return value.length > limit ? `${value.slice(0, limit)}…` : value; };

const GIT_INSTALL = `command -v git >/dev/null 2>&1 && exit 0
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq >/dev/null && apt-get install -y -qq --no-install-recommends git ca-certificates >/dev/null`;
let gitInstalling = null;

async function gitInstalled(vm) {
  const found = await vm.exec('sh', ['-c', 'command -v git'], { timeout: 60000 }).catch(() => null);
  return found?.exitCode === 0;
}

// Installed now if it is not: about 11 Debian packages, a minute or two on a phone.
async function ensureGit(vm) {
  if (await gitInstalled(vm)) return;
  gitInstalling ||= vm.exec('sh', ['-c', GIT_INSTALL], { user: 'root', timeout: 120000, signal: AbortSignal.timeout(15 * 60 * 1000) })
    .then(result => { if (result.exitCode !== 0) throw new Error(`git не установился в Linux телефона: ${gitClip(String(result.stderr || result.stdout).trim(), 400)}`); })
    .finally(() => { gitInstalling = null; });
  return gitInstalling;
}

// One git call in the project's folder. The folder is mounted (its owner is not the Linux's user, hence
// safe.directory); git looks for a repository no higher than ~/dotop and never asks in a terminal.
function gitRun(vm, root, args, wait = 60000) {
  return vm.exec('git', ['-c', 'safe.directory=*', ...args], { cwd: root, env: { GIT_TERMINAL_PROMPT: '0', GIT_CEILING_DIRECTORIES: '/home/user/dotop', LANG: 'C.UTF-8' }, timeout: 60000, maxBuffer: 16 * 1024 * 1024, signal: AbortSignal.timeout(wait) })
    .then(result => ({ ok: result.exitCode === 0, stdout: String(result.stdout || ''), stderr: String(result.stderr || '') }), error => ({ ok: false, stdout: '', stderr: error.message || String(error) }));
}

// The repository as a public web address: only known code hosts, never a login or a token from the URL.
export function gitPublicRepo(url) {
  const text = String(url || '').trim();
  const match = /^(?:git@([\w.-]+):|ssh:\/\/(?:[^@/]+@)?([\w.-]+)(?::\d+)?\/|https?:\/\/(?:[^@/]+@)?([\w.-]+)\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(text);
  if (!match) return '';
  const host = (match[1] || match[2] || match[3]).toLowerCase();
  if (!['github.com', 'gitlab.com', 'codeberg.org', 'bitbucket.org'].includes(host)) return '';
  return `https://${host}/${match[4]}/${match[5]}`;
}

async function gitState(vm, root) {
  const status = await gitRun(vm, root, ['status', '--porcelain=v1', '-b']);
  if (!status.ok) return { isGit: false, branch: '', dirty: 0, remote: '' };
  const lines = status.stdout.split('\n').filter(Boolean);
  const head = lines[0]?.startsWith('##') ? lines.shift().slice(3) : '';
  const origin = await gitRun(vm, root, ['remote', 'get-url', 'origin']);
  return { isGit: true, branch: head.split('...')[0].replace(/^No commits yet on /, ''), dirty: lines.length, remote: origin.ok ? gitPublicRepo(origin.stdout.trim()) : '' };
}

// The last commits: `at` is the commit's time in seconds (the site picks the commits of a task by it).
async function gitLog(vm, root) {
  const log = await gitRun(vm, root, ['log', '-8', '--pretty=format:%h%x09%s%x09%cr%x09%ct']);
  return log.stdout.split('\n').filter(Boolean).map(line => { const [hash, subject, when, at] = line.split('\t'); return { hash, subject, when, at: Number(at) || 0 }; });
}

// How long ago, as git says it (%cr), for commits remembered from before.
export function gitAgo(at, now = Date.now()) {
  const seconds = Math.max(0, Math.round(now / 1000 - at));
  const [count, unit] = seconds < 90 ? [seconds, 'second'] : seconds < 5400 ? [Math.round(seconds / 60), 'minute'] : seconds < 129600 ? [Math.round(seconds / 3600), 'hour'] : seconds < 1209600 ? [Math.round(seconds / 86400), 'day'] : seconds < 5259600 ? [Math.round(seconds / 604800), 'week'] : [Math.round(seconds / 2629800), 'month'];
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

const gitRemember = (key, state, log) => metaSet(GIT_CACHE(key), { ...state, ...(log ? { log } : {}), at: Date.now() }).catch(() => {});

// The «Изменения» tab. With the Linux off (or no git in it yet) the list of changes is not known: `files` is
// null and the page says why; the Linux is not started just to look. `vm`: a Linux given (the tests).
export async function phoneGitReport({ workspace, accountId, workspaces, info, vm = null }) {
  const known = await metaGet(GIT_CACHE(workspace.key)).catch(() => null);
  const offline = async reason => { const state = await info(workspace.key); return state.isGit ? { isGit: true, branch: state.branch, remote: state.remote, files: null, diff: '', log: (known?.log || []).map(commit => commit.at ? { ...commit, when: gitAgo(commit.at) } : commit), phone: reason } : { isGit: false, phone: reason }; };
  if (!vm && linuxState().status !== 'running') return offline('linux-off');
  vm ||= await ensureLinux({ accountId });
  if (!(await gitInstalled(vm))) return offline('no-git');
  const { root } = await mountProject(vm, workspace, workspaces);
  const state = await gitState(vm, root);
  if (!state.isGit) { await gitRemember(workspace.key, state); return { isGit: false }; }
  const [status, diff, staged, commits] = await Promise.all([
    gitRun(vm, root, ['status', '--porcelain=v1']),
    gitRun(vm, root, ['diff', '--no-color', '--no-ext-diff']),
    gitRun(vm, root, ['diff', '--no-color', '--no-ext-diff', '--cached']),
    gitLog(vm, root)
  ]);
  await gitRemember(workspace.key, state, commits);
  return {
    isGit: true,
    branch: state.branch,
    remote: state.remote,
    files: status.stdout.split('\n').filter(Boolean).slice(0, 300).map(line => ({ status: line.slice(0, 2).trim() || '?', path: line.slice(3) })),
    diff: gitClip(staged.stdout + diff.stdout, 160000),
    log: commits
  };
}

// «Сохранить версию», «Отправить на GitHub», «Забрать» and the first push to a new repository, as on a computer.
export async function phoneGitSync({ workspace, accountId, workspaces, command, vm = null }) {
  const action = String(command.action || '');
  if (!['commit', 'push', 'pull', 'publish'].includes(action)) throw new Error('Неизвестное действие git');
  vm ||= await ensureLinux({ accountId });
  await ensureGit(vm);
  const { root } = await mountProject(vm, workspace, workspaces);
  const auth = command.token ? ['-c', `http.https://github.com/.extraheader=AUTHORIZATION: basic ${btoa(`x-access-token:${command.token}`)}`] : [];
  const git = (args, wait) => gitRun(vm, root, args, wait);
  const said = result => gitClip((result.stderr || result.stdout || '').replace(/x-access-token:[^@\s]+/g, 'x-access-token:***').trim(), 600);
  const refusedAccess = result => (/could not read Username|Authentication failed|Invalid username or (password|token)|Permission to \S+ denied|returned error: 40[13]/i.test(result.stderr || '')
    ? (command.token ? 'GitHub не принял доступ: подключи GitHub на dotop заново или проверь права на этот репозиторий' : 'GitHub просит войти: подключи свой GitHub на dotop (страница «Подключить» → GitHub)')
    : '');
  if (!(await gitState(vm, root)).isGit) {
    const made = await git(['init', '-b', 'main']);
    if (!made.ok && !(await git(['init'])).ok) throw new Error(`git init не получился: ${said(made)}`);
  }
  const identity = command.identity || {};
  for (const [name, value] of [['user.name', identity.name], ['user.email', identity.email]]) {
    if (value && !(await git(['config', name])).stdout.trim()) await git(['config', name, String(value).slice(0, 120)]);
  }
  // Never dotop's own folder (the files attached to tasks) or installed packages, even without a .gitignore.
  await vm.exec('sh', ['-c', 'mkdir -p .prostim && printf "*\\n" > .prostim/.gitignore; [ -e .gitignore ] || [ ! -d node_modules ] || printf "node_modules/\\n" > .gitignore'], { cwd: root, timeout: 60000 }).catch(() => {});
  let committed = false;
  if (action !== 'pull' && (await git(['status', '--porcelain'])).stdout.trim()) {
    await git(['add', '-A'], 180000);
    const commit = await git(['commit', '-m', String(command.message || 'Изменения из dotop').slice(0, 200)], 120000);
    if (!commit.ok) throw new Error(`Коммит не получился: ${said(commit)}`);
    committed = true;
  }
  const hasCommits = (await git(['rev-parse', '--verify', 'HEAD'])).ok;
  let branch = (await git(['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim() || 'main';
  const done = async (extra = {}) => {
    const state = await gitState(vm, root);
    await gitRemember(workspace.key, state, await gitLog(vm, root));
    return { ok: true, committed, branch: state.branch || branch, remote: state.remote, dirty: state.dirty, ...extra };
  };
  if (action === 'commit') return done();
  if (action === 'publish') {
    const url = String(command.url || '');
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(url)) throw new Error('Неверный адрес репозитория');
    if (!hasCommits) throw new Error('В проекте ещё нет файлов — нечего отправлять');
    if (branch === 'master') { await git(['branch', '-M', 'main']); branch = 'main'; }
    const had = (await git(['remote', 'get-url', 'origin'])).stdout.trim();
    if (had && had.replace(/\.git$/, '') !== url.replace(/\.git$/, '')) throw new Error('У папки уже есть свой удалённый репозиторий (origin) — новый не подключаю');
    if (!had) await git(['remote', 'add', 'origin', url]);
  }
  if (!(await git(['remote', 'get-url', 'origin'])).ok) throw new Error('У проекта нет удалённого репозитория (origin)');
  if (action === 'pull') {
    const pull = await git([...auth, 'pull', '--ff-only', 'origin', branch], 170000);
    if (!pull.ok) return done({ ok: false, error: refusedAccess(pull) || `Не получилось забрать изменения: ${said(pull)}` });
    return done({ pulled: true, output: said(pull) });
  }
  if (!hasCommits) throw new Error('В проекте ещё нет коммитов — нечего отправлять');
  const push = await git([...auth, 'push', '-u', 'origin', `HEAD:refs/heads/${branch}`], 170000);
  if (!push.ok) return done({ ok: false, error: /rejected|non-fast-forward|fetch first/i.test(push.stderr) ? 'На GitHub есть изменения, которых здесь нет: сначала «Забрать», потом отправь снова' : refusedAccess(push) || `Не получилось отправить: ${said(push)}` });
  return done({ pushed: true });
}
