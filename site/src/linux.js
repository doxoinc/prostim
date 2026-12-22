// Linux in this browser: a real Linux kernel compiled to WebAssembly (unkernel), whose aarch64 programs run in its
// emulator. The page boots it in a worker, keeps its disk in IndexedDB and reaches the network through the dotop
// server (server/wisp.mjs), which carries the connections to the AI providers, git hosts and package registries.
// Claude Code and Codex run in it as they are: the Linux downloads them from Anthropic and OpenAI, and the person
// signs in to their own account there. TLS ends inside the Linux, so the sign-in never passes the server in the
// clear and never leaves this browser.
//
// The layer opens on a plain screen: one card per agent with one button, «Подключить», which starts Linux,
// downloads the agent and walks through its sign-in (a page of Anthropic or OpenAI, a code), with no terminal.
// A connected agent is offered to the site by the dotop agent of this phone (phone.js), which runs the site's
// tasks in this Linux (linux-tasks.js). The terminal is one button away: a shell, Claude Code and Codex, each
// in a session of its own.
//
// The SDK, kernel and image come from the dotop server (server/linux.mjs, GET /api/linux); the file is loaded
// only when someone opens Linux or a task needs it.
import { icon } from './icons.js';
import { translateText } from './i18n.js';
import { attachLinux, flushProjects } from './phone-files.js';
import { clockEvery, clockCancel, clockNote, clockJournal, clockSpan } from './clock.js';

const MEMORY_KEY = 'dotop-linux-memory';
const CPUS_KEY = 'dotop-linux-cpus';
// Set when a Linux on several CPUs failed: the next start takes one, until the person chooses again.
const CPUS_FAILED_KEY = 'dotop-linux-cpus-failed';
// Read by src/isolate.js: this browser's page goes to /app, where several CPUs can run.
export const ISOLATE_KEY = 'dotop-isolate';
const CPU_NAMES = { 1: '1 ядро', 2: '2 ядра', 4: '4 ядра' };
export const LINUX_ENGINES_KEY = 'dotop-linux-engines';
// Kept while Linux runs in a page of this browser (markAlive): a page that Safari closes leaves it behind.
export const LINUX_ALIVE_KEY = 'dotop-linux-alive';
export const LINUX_MEMORY = [512, 1024, 2048];
// A phone's Safari closes a tab that takes much more than a gigabyte, and the Linux's memory is most of what the
// tab takes: when a download fills it, the page is gone. A phone gets no more than this.
const PHONE_MEMORY_MAX = 1024;
// Asked before a download or a sign-in: a network that is down says so at once, not after a silent wait.
const NET_PROBE = { claude: 'https://downloads.claude.ai/', codex: 'https://registry.npmjs.org/-/ping' };
const NETWORK_FAILURE = /reach|resolve|network|timed? ?out|connection|broke off|unavailable|refused/i;
// The disk grows as it is written, up to this size; only the blocks written are stored.
const DISK_SIZE = 8 * 1024 * 1024 * 1024;
const DISK_VERSION = 'v1';
// Boot ends when the guest's terminal server answers; a phone takes longer than a computer.
const SHELL_TIMEOUT = 180000;
// A download of an agent on a slow phone network.
const INSTALL_TIMEOUT = 40 * 60000;
const ENV = { LANG: 'C.UTF-8', COLORTERM: 'truecolor' };

// The agents, and the shell of the terminal.
const TOOLS = {
  shell: { title: 'Терминал', icon: 'terminal' },
  claude: {
    title: 'Claude Code', icon: 'sparkle', command: 'claude', maker: 'Anthropic', account: 'Подписка Claude или ключ Anthropic Console',
    login: 'claude auth login', logout: 'claude auth logout', dirs: '"$HOME/.local/share/claude"',
    about: 'Агент Anthropic для кода. Вход — подписка Claude или ключ Anthropic Console.', start: 'Запустить Claude Code'
  },
  codex: {
    title: 'Codex', icon: 'code', command: 'codex', maker: 'OpenAI', account: 'Аккаунт ChatGPT',
    login: 'codex login --device-auth', logout: 'codex logout', dirs: '"$HOME/.local/share/codex.part" "$HOME/.local/share/codex" "$HOME/.local/share/"codex-*.tgz',
    about: 'Агент OpenAI для кода. Вход — аккаунт ChatGPT: выбери «Sign in with Device Code».', start: 'Запустить Codex'
  }
};
const AGENTS = ['claude', 'codex'];

const state = { status: 'off', step: '', error: '', memory: 0, crashed: false, cpus: 1 };
const listeners = new Set();
// The disk's queue and the pausing of heavy work (paceDisk).
const pace = { timer: null, paused: false, since: 0, busy: false, queued: 0, peak: 0, marked: 0 };
const sessions = new Map();
// The «Подключить» of each agent: where it is (idle, busy, code, error), what it shows, and which part of the
// way it is on (`phase`: start, download, signin).
const flows = Object.fromEntries(AGENTS.map(id => [id, { step: 'idle', text: '', error: '', link: '', code: '', pty: null, abort: null, drawn: '', phase: '' }]));
let options = { api: null, accountId: '' };
let info = null;
let sdk = null;
let vm = null;
let booting = null;
let layer = null;
let view = 'home';
let active = 'shell';
let releaseLock = null;
let ctrl = false;
let consoleTail = '';
let Terminal = null;
let FitAddon = null;
// This page set the mark of a running Linux (markAlive), and the mark an earlier page left (read once, below).
let marked = false;
// The person is leaving the page (pagehide): no mark is written after that, the hidden page's included.
let leaving = false;
// The account whose disk the running Linux has: what it learns is kept for that account, whatever asks later.
let bootedFor = '';
let leftBehind = readMark();
// The screen kept on while an agent downloads or signs in (keepAwake).
let awake = null;

const t = text => translateText(text);
const isPhone = () => /iPhone|iPad|iPod|Android/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Opened from the Home Screen: Safari keeps such a site's data even when it is not visited for long.
const isStandalone = () => Boolean(globalThis.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
// A phone, not a tablet: the short side of its screen.
const isSmallPhone = () => isPhone() && Math.min(globalThis.screen?.width || 0, globalThis.screen?.height || 0) < 700;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const api = async (method, path) => {
  if (options.api) return options.api(method, path);
  const response = await fetch(path, { method, credentials: 'same-origin' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
};

export function linuxState() { return { ...state }; }
export function onLinuxChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }
function setState(change) {
  Object.assign(state, change);
  drawStatus();
  for (const listener of listeners) { try { listener(linuxState()); } catch {} }
}
function statusText() {
  // The CPUs too, when there are several: the fast mode of the page (/app) is on.
  if (state.status === 'running') return `${t(`Работает · ${state.memory} МБ памяти`)}${state.cpus > 1 && CPU_NAMES[state.cpus] ? ` · ${t(CPU_NAMES[state.cpus])}` : ''}`;
  if (state.status === 'loading') return state.step;
  if (state.status === 'error') return t(state.crashed ? 'Остановился' : 'Не запустился');
  return t('Выключен');
}
function drawStatus() {
  if (!layer) return;
  layer.dataset.status = state.status;
  const text = layer.querySelector('.linux-status small');
  if (text) text.textContent = statusText();
  const alert = layer.querySelector('.linux-alert');
  if (alert) {
    alert.hidden = state.status !== 'error';
    alert.querySelector('span').textContent = state.status !== 'error' ? '' : state.crashed ? t(state.error) : `${t('Linux не запустился')}: ${t(state.error)}`;
  }
  for (const id of Object.keys(TOOLS)) drawTab(id);
  // A card waiting for Linux to start says how far the start is.
  for (const id of AGENTS) if (flows[id].phase === 'start' && flows[id].step === 'busy' && state.status === 'loading' && state.step) flows[id].text = `${t('Запускаю Linux')} · ${state.step}`;
  for (const id of AGENTS) drawEngine(id);
}

// The memory the Linux gets: a phone's browser closes a tab that takes too much, so phones start smaller and a
// phone (not a tablet) never gets more than PHONE_MEMORY_MAX, even when more was chosen before.
export function memoryChoices() { return isSmallPhone() ? LINUX_MEMORY.filter(mib => mib <= PHONE_MEMORY_MAX) : LINUX_MEMORY; }
export function linuxMemory() {
  const choices = memoryChoices();
  const saved = Number(localStorage.getItem(MEMORY_KEY));
  if (choices.includes(saved)) return saved;
  if (saved > choices.at(-1)) return choices.at(-1);
  return isPhone() ? 1024 : 2048;
}
export function setLinuxMemory(mib) { if (memoryChoices().includes(mib)) localStorage.setItem(MEMORY_KEY, String(mib)); }

/* The CPUs the Linux runs on (an SMP kernel, unkernel: each CPU a thread of its own on one shared memory): two on
   a phone, up to four on a computer, half its threads. Threads share memory only in a cross-origin isolated page
   (/app, src/isolate.js): elsewhere the Linux runs on one, and the browser goes to /app the next time. Each CPU
   takes 9 MB of the Linux's memory and a little boot time. A Linux on several CPUs that failed (did not start, or
   stopped by itself) makes the next start take one, until the person chooses again. */
export function cpuChoices() { return isPhone() ? [1, 2] : [1, 2, 4]; }
export function linuxCpus() {
  if (globalThis.localStorage?.getItem(CPUS_FAILED_KEY)) return 1;
  const choices = cpuChoices();
  const saved = Number(globalThis.localStorage?.getItem(CPUS_KEY));
  if (choices.includes(saved)) return saved;
  if (isPhone()) return 2;
  const threads = Number(navigator.hardwareConcurrency) || 2;
  return Math.max(1, Math.min(choices.at(-1), Math.floor(threads / 2)));
}
export function setLinuxCpus(count) {
  if (!cpuChoices().includes(count)) return;
  localStorage.setItem(CPUS_KEY, String(count));
  localStorage.removeItem(CPUS_FAILED_KEY);
  isolateNext(count);
}
function isolateNext(count) {
  try {
    if (count > 1) localStorage.setItem(ISOLATE_KEY, '1');
    else localStorage.removeItem(ISOLATE_KEY);
  } catch {}
  // The service worker answers / with the isolated page by this mark (src/sw.js).
  globalThis.caches?.open('dotop-flags').then(flags => (count > 1 ? flags.put('/isolate-pages', new Response('1')) : flags.delete('/isolate-pages'))).catch(() => {});
}
function cpusFailed(why) {
  try { localStorage.setItem(CPUS_FAILED_KEY, String(Date.now())); } catch {}
  isolateNext(1);
  clockNote(`Linux on ${state.cpus} CPUs failed (${why}): the next start takes 1`);
  write(t('Следующий запуск Linux — на одном ядре.'), '33');
}

// The mark of a running Linux: who, how much memory, whether the page was in front, and what each «Подключить»
// was doing. A page closed by its person (pagehide) takes it away; a page that Safari closes (out of memory, or
// unloaded while the person was in another app) cannot, and the next page tells what happened (showCut).
function readMark() {
  try { return JSON.parse(globalThis.localStorage?.getItem(LINUX_ALIVE_KEY) || 'null'); } catch { return null; }
}
function markAlive(starting = false) {
  if (leaving || (!starting && !(vm && state.status === 'running'))) return;
  const doing = {};
  for (const id of AGENTS) if (flows[id].running && flows[id].phase) doing[id] = flows[id].phase;
  // What each one said last («Распаковываю Codex · 410 МБ») and how much waited to be saved, in MB.
  const said = {};
  for (const id of Object.keys(doing)) if (flows[id].text) said[id] = flows[id].text;
  const disk = pace.timer ? { queue: Math.round(pace.queued / 1048576), peak: Math.round(pace.peak / 1048576) } : {};
  try {
    localStorage.setItem(LINUX_ALIVE_KEY, JSON.stringify({ account: bootedFor || options.accountId, memory: state.memory || linuxMemory(), at: Date.now(), hidden: document.visibilityState === 'hidden', booting: starting, doing, said, ...disk }));
    marked = true;
  } catch {}
}
function clearAlive() {
  if (!marked) return;
  marked = false;
  try { localStorage.removeItem(LINUX_ALIVE_KEY); } catch {}
}

// Each account on this browser has a disk of its own: its files, its installed programs, its sign-ins.
const diskName = () => `dotop-linux-${options.accountId || 'guest'}`;

// Codex for this Linux. The first call downloads OpenAI's own build for linux-arm64, the npm package that
// `npm install -g @openai/codex` installs on such a machine, into ~/.local/share/codex; later calls run it.
// Deleting that folder fetches the newest one. (Claude Code has a shim of its own in the image.)
// The archive is kept until it is unpacked and a broken download goes on where it stopped: on a phone the page
// may be closed halfway, and the connection to the dotop server may be coming back after the phone slept. A whole
// archive is saved to the disk (sync) and marked (.ok) before it is unpacked, so a page closed while unpacking
// does not download it again; a broken one fails tar and goes with its mark.
const CODEX_SHIM = `#!/bin/sh
# dotop: Codex for this Linux. The first call downloads OpenAI's build for linux-arm64 from the npm registry
# (@openai/codex) into ~/.local/share/codex; later calls run it. Delete that folder to get the newest one.
home="$HOME/.local/share/codex"
if [ ! -x "$home/bin/codex" ]; then
  echo "dotop: installing Codex from OpenAI's npm package..." >&2
  get="curl -fL --connect-timeout 20 --retry 4 --retry-delay 6 --retry-all-errors"
  meta=$($get -sS https://registry.npmjs.org/@openai/codex/latest) || { echo "dotop: registry.npmjs.org is not reachable" >&2; exit 127; }
  ver=$(printf '%s' "$meta" | grep -o '@openai/codex@[0-9][0-9A-Za-z.+-]*-linux-arm64' | head -n 1 | sed 's/.*codex@//')
  [ -n "$ver" ] || { echo "dotop: no Codex build for linux-arm64" >&2; exit 127; }
  tgz="$home-$ver.tgz"
  mkdir -p "$HOME/.local/share"
  for old in "$home"-*.tgz; do [ "$old" = "$tgz" ] || rm -f "$old" "$old.ok"; done
  if [ ! -e "$tgz.ok" ]; then
    # 33: the server would not go on from the middle, so the next try starts over.
    $get -C - --progress-bar -o "$tgz" "https://registry.npmjs.org/@openai/codex/-/codex-$ver.tgz" || { code=$?; [ "$code" = 33 ] && rm -f "$tgz"; echo "dotop: the download from registry.npmjs.org broke off, try again" >&2; exit 127; }
    sync; : > "$tgz.ok"
  fi
  tmp="$home.part"
  rm -rf "$tmp" && mkdir -p "$tmp"
  # Voice (a microphone through GStreamer, 53 MB) is left out: this Linux has no microphone.
  tar -xzf "$tgz" -C "$tmp" --strip-components=3 --exclude=package/vendor/aarch64-unknown-linux-musl/codex-resources/voice package/vendor/aarch64-unknown-linux-musl || { rm -rf "$tmp" "$tgz" "$tgz.ok"; echo "dotop: the download was broken, try again" >&2; exit 127; }
  [ -x "$tmp/bin/codex" ] || { rm -rf "$tmp" "$tgz" "$tgz.ok"; echo "dotop: the download did not finish, try again" >&2; exit 127; }
  printf '%s\\n' "\${ver%-linux-arm64}" > "$tmp/version"
  rm -rf "$home" && mv "$tmp" "$home" && rm -f "$tgz" "$tgz.ok"
  echo "dotop: Codex $ver is ready" >&2
fi
PATH="$home/codex-path:$PATH" exec "$home/bin/codex" "$@"
`;

// Whether Claude Code and Codex are installed and signed in, one line each: «claude <version|?|-> <1|0>».
// It reads files and starts neither program: Claude Code is a 400 MB program, and starting it only to ask took
// tens of seconds on an iPhone and some 300 MB of the tab's memory. Installed: the program is on the disk (the
// version is the name of the file Claude Code's ~/.local/bin/claude links to, and the file Codex's shim writes);
// signed in: the sign-in the program keeps (~/.claude/.credentials.json or a Console key in ~/.claude.json;
// ~/.codex/auth.json), only looked for, never read out. Never installs anything: a program not there yet is «-».
export const ENGINES_SCRIPT = `c="$HOME/.local/bin/claude"; x="$HOME/.local/share/codex"
if [ -x "$c" ] && ! head -n 2 "$c" 2>/dev/null | grep -q '^# kw-shim'; then
  v=$(basename "$(readlink -f "$c")"); case "$v" in [0-9]*.[0-9]*) ;; *) v='?' ;; esac
  l=0; grep -qs '"refreshToken"' "$HOME/.claude/.credentials.json" && l=1; grep -qsE '"primaryApiKey": *"[^"]' "$HOME/.claude.json" && l=1
  echo "claude $v $l"
else echo "claude - 0"; fi
if [ -x "$x/bin/codex" ]; then
  v=$(cat "$x/version" 2>/dev/null)
  [ -n "$v" ] || { v=$("$x/bin/codex" --version 2>/dev/null | awk '{print $NF}'); [ -n "$v" ] && printf '%s\\n' "$v" > "$x/version"; }
  l=0; grep -qsE '"refresh_token"|"OPENAI_API_KEY": *"[^"]' "$HOME/.codex/auth.json" && l=1
  echo "codex \${v:-?} $l"
else echo "codex - 0"; fi`;
// What the program itself says about its sign-in, when the files say no right after a sign-in (a program may
// keep it elsewhere one day): slow, so only then.
const SIGNED_IN_SCRIPT = {
  claude: `"$HOME/.local/bin/claude" auth status 2>/dev/null | tr -d ' \\n' | grep -q '"loggedIn":true'`,
  codex: `s=$("$HOME/.local/share/codex/bin/codex" login status 2>&1); case "$s" in *[Nn]'ot logged in'*) exit 1 ;; *[Ll]'ogged in'*) exit 0 ;; *) exit 1 ;; esac`
};

// The file cache of the Linux, kept small on phones and tablets. Memory the Linux has once used stays with the
// tab even after Linux frees it (a WebAssembly memory does not give pages back), and Safari closes a tab that
// takes too much; files read or written once (a download, an unpacked archive) would fill all of it. Freed
// cache is used again first, so the tab stops growing. Measured on the Codex install at 1024 MB: the tab grew
// by 690 MB without it, by 130 MB with it. Runs as root (dropping the cache needs it); $1 is the limit in KiB
// of cache that no program has mapped. Data waiting to be written is kept small too (16 MB, instead of a fifth of
// the memory): what a program writes goes on to the disk at once, and the pages it took are free again.
// The same loop ends a pause of heavy work (paceDisk, below) older than $3 seconds, $2 being the pacer: the page
// that ends a pause on time may be hidden, and Safari slows a hidden page's timers down (PACE_GUARD).
// PACE_GUARD: a pause older than $max seconds ends ($pace, the pacer, with CONT). $dir holds when it began
// (PACE_SCRIPT); a start that is not a number counts as long ago.
export const PACE_GUARD = `if [ -e "$dir/.stopped" ]; then
  at=; read -r at < "$dir/.stopped" 2>/dev/null; case $at in ''|*[!0-9]*) at=0 ;; esac
  if [ $(( $(date +%s) - at )) -ge "$max" ]; then sh -c "$pace" pace CONT "$dir"; fi
fi`;
const CACHE_KEEPER = `limit=$1 pace=$2 max=\${3:-30} dir=/tmp/dotop-heavy
echo 16777216 > /proc/sys/vm/dirty_bytes; echo 4194304 > /proc/sys/vm/dirty_background_bytes
while :; do
  if [ -n "$pace" ]; then
${PACE_GUARD}
  fi
  c=0 s=0 m=0
  while read -r k v _; do case $k in Cached:) c=$v ;; Shmem:) s=$v ;; Mapped:) m=$v ;; esac; done < /proc/meminfo
  if [ $((c - s - m)) -gt "$limit" ]; then sync; echo 1 > /proc/sys/vm/drop_caches; fi
  sleep 1
done`;
const KEEPER_LIMIT_KIB = 96 * 1024;

// The disk of the Linux keeps every block written in the tab's memory until the browser has saved it (IndexedDB,
// at each flush), and nothing slows the Linux down meanwhile. A phone's Safari saves slower than an unpacking
// program writes, so the blocks waiting pile up: the Codex install (500 MB written) closed the tab on an iPhone
// at the same place every time. Work that writes a lot registers itself (HEAVY: its pid in /tmp/dotop-heavy) and
// is paused, SIGSTOP to it and every process under it, while more than QUEUE_HIGH waits to be saved, until less
// than QUEUE_LOW does (PACE_SCRIPT, as root; never longer than PAUSE_MAX, so a save that hangs stops nothing).
// A paused program only waits: its parent sees nothing, its output goes on after. On Mac Chromium up to 124 MB
// waited during the Codex install.
export const HEAVY = 'mkdir -p /tmp/dotop-heavy 2>/dev/null; : > /tmp/dotop-heavy/$$ 2>/dev/null; ';
export const PACE_SCRIPT = `roots= dir=\${2:-/tmp/dotop-heavy}
# When the pause began, for the Linux to end it by itself (PACE_GUARD); gone once the work goes on.
if [ "$1" = STOP ]; then date +%s > "$dir/.stopped" 2>/dev/null; else rm -f "$dir/.stopped"; fi
for f in "$dir"/*; do
  [ -e "$f" ] || continue
  r=\${f##*/}
  if kill -0 "$r" 2>/dev/null; then roots="$roots $r"; else rm -f "$f"; fi
done
[ -n "$roots" ] || exit 0
ps -eo pid=,ppid= | awk -v roots="$roots" '{ kids[$2] = kids[$2] " " $1 }
  END { n = split(roots, todo, " "); for (i = 1; i <= n; i++) { p = todo[i]; if (p in seen) continue; seen[p] = 1; print p; m = split(kids[p], c, " "); for (j = 1; j <= m; j++) todo[++n] = c[j] } }' | xargs -r kill -s "$1" 2>/dev/null
exit 0`;
const QUEUE_HIGH = 32 * 1048576;
const QUEUE_LOW = 8 * 1048576;
const PAUSE_MAX = 30000;

// Models a task can ask Claude Code for: its aliases always mean the newest model of each kind.
const CLAUDE_MODELS = [
  { id: 'fable', name: 'Fable', note: 'самая сильная' },
  { id: 'opus', name: 'Opus', note: 'сильная, для сложных задач' },
  { id: 'sonnet', name: 'Sonnet', note: 'быстрее, для обычных задач' },
  { id: 'haiku', name: 'Haiku', note: 'быстрая, для простых задач' }
];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODEL_ID = /^[A-Za-z0-9][\w.:\/@-]{0,99}$/;
const CODEX_EFFORTS = [...EFFORTS, 'ultra'];
// Codex keeps the models of the account in models_cache.json, with the levels of reasoning each one has.
export function codexModels(cache) {
  return (Array.isArray(cache?.models) ? cache.models : [])
    .filter(item => item && item.visibility !== 'hide' && MODEL_ID.test(String(item.slug || '')))
    .sort((left, right) => (left.priority ?? 99) - (right.priority ?? 99))
    .slice(0, 12)
    .map((item, index) => ({ id: item.slug, name: String(item.display_name || item.slug).slice(0, 40), efforts: (item.supported_reasoning_levels || []).map(level => level?.effort).filter(level => CODEX_EFFORTS.includes(level)), ...(index === 0 ? { default: true } : {}) }));
}

// What Codex runs by itself: the model and the level set at the top of config.toml.
export function codexSettings(toml) {
  const head = String(toml || '').split(/^\s*\[/m)[0];
  const setting = key => (new RegExp(`^\\s*${key}\\s*=\\s*"([^"\\n]*)"`, 'm').exec(head) || [])[1] || '';
  return { model: MODEL_ID.test(setting('model')) ? setting('model') : '', effort: CODEX_EFFORTS.includes(setting('model_reasoning_effort')) ? setting('model_reasoning_effort') : '' };
}

// What the dotop agent of this phone may offer the site: kept per account in this browser (phone.js reads it).
export function linuxEngines(accountId) {
  try { return JSON.parse(localStorage.getItem(LINUX_ENGINES_KEY) || '{}')[accountId] || null; } catch { return null; }
}
function saveEngines(found) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(LINUX_ENGINES_KEY) || '{}'); } catch {}
  const account = vm ? bootedFor : options.accountId;
  const before = JSON.stringify({ ...all[account], at: 0 });
  if (found) all[account] = found; else delete all[account];
  localStorage.setItem(LINUX_ENGINES_KEY, JSON.stringify(all));
  if (before !== JSON.stringify({ ...found, at: 0 })) dispatchEvent(new CustomEvent('dotop-linux-engines'));
}
// One look at a time: the screen, the agent of this phone and a sign-in that ended may all ask at once.
// `fresh`: a look that starts after now, not one already under way.
let checking = null;
// Agents whose program said it is signed in when its files did not (programSignedIn).
const signedByProgram = new Set();
export async function checkEngines(fresh = false) {
  if (!vm || state.status !== 'running' || !bootedFor) return linuxEngines(options.accountId);
  if (fresh && checking) await checking.catch(() => {});
  checking ||= lookAtEngines().finally(() => { checking = null; });
  return checking;
}
// Asks the program itself whether it is signed in (slow: it starts the program).
async function programSignedIn(id) {
  const result = await vm?.exec('sh', ['-c', SIGNED_IN_SCRIPT[id]], { timeout: 60000, env: ENV }).catch(() => null);
  return result?.exitCode === 0;
}
// ENGINES_SCRIPT's lines («claude 2.1.337 1», «codex - 0»): what is installed, its version, whether it is signed in.
// `trusted` holds the programs that said they are signed in although their files did not show it.
export function readEngines(stdout, trusted = new Set()) {
  const found = {};
  for (const line of String(stdout || '').split('\n')) {
    const [name, version, signed] = line.trim().split(' ');
    if (name !== 'claude' && name !== 'codex') continue;
    const installed = Boolean(version) && version !== '-';
    found[name] = { installed, version: installed && version !== '?' ? version : '', signedIn: installed && (signed === '1' || trusted.has(name)) };
  }
  return found;
}

async function lookAtEngines() {
  try {
    const { stdout } = await vm.exec('sh', ['-c', ENGINES_SCRIPT], { timeout: 60000 });
    const found = { at: Date.now(), ...readEngines(stdout, signedByProgram) };
    if (found.claude?.signedIn) Object.assign(found.claude, { models: CLAUDE_MODELS, efforts: EFFORTS });
    if (found.codex?.signedIn) {
      const cache = await vm.exec('sh', ['-c', 'cat "$HOME/.codex/models_cache.json" 2>/dev/null'], { timeout: 30000 }).catch(() => null);
      const config = await vm.exec('sh', ['-c', 'cat "$HOME/.codex/config.toml" 2>/dev/null'], { timeout: 30000 }).catch(() => null);
      let parsed = null;
      try { parsed = JSON.parse(cache?.stdout || 'null'); } catch {}
      const models = codexModels(parsed);
      const { model, effort } = codexSettings(config?.stdout);
      if (model && !models.some(item => item.id === model)) models.unshift({ id: model, name: model, note: 'из config.toml', efforts: [] });
      Object.assign(found.codex, { models, model, effort, efforts: ['low', 'medium', 'high'] });
    }
    saveEngines(found);
    for (const id of AGENTS) drawEngine(id);
    return found;
  } catch { return linuxEngines(options.accountId); }
}

/* The layer */

function keySequence(name) {
  const app = sessions.get(active)?.term?.modes?.applicationCursorKeysMode;
  const arrows = { up: 'A', down: 'B', right: 'C', left: 'D' };
  if (arrows[name]) return `\x1b${app ? 'O' : '['}${arrows[name]}`;
  return { esc: '\x1b', tab: '\t' }[name] ?? name;
}

function launchCard(id) {
  const tool = TOOLS[id];
  return `<div class="linux-launch" data-launch="${id}"><span class="linux-mark ${id}">${icon(tool.icon)}</span><h3>${tool.title}</h3><p>${tool.about}</p><button class="linux-go" data-linux="launch" data-tool="${id}">${icon('play')} <span>${tool.start}</span></button><small class="linux-launch-note"></small></div>`;
}

function engineCard(id) {
  const tool = TOOLS[id];
  return `<section class="linux-engine" data-engine="${id}"><div class="linux-engine-head"><span class="linux-mark ${id}">${icon(tool.icon)}</span><span class="linux-engine-name"><b>${tool.title}</b><small>${tool.maker} · ${tool.account}</small></span><i class="linux-engine-state" aria-hidden="true">${icon('check')}</i></div><div class="linux-engine-body"></div></section>`;
}

function buildLayer() {
  layer = document.createElement('div');
  layer.className = 'linux-layer';
  layer.dataset.view = view;
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-label', 'Linux');
  const keys = [['esc', 'Esc'], ['tab', 'Tab'], ['ctrl', 'Ctrl'], ['up', '↑'], ['down', '↓'], ['left', '←'], ['right', '→'], ['|', '|'], ['/', '/'], ['-', '-'], ['~', '~']];
  layer.innerHTML = `<header class="linux-head"><button class="linux-icon" data-linux="hide" aria-label="Свернуть">${icon('chevronDown')}</button><div class="linux-title"><b>Linux</b><span class="linux-status"><i></i><small></small></span></div><button class="linux-switch" data-linux="view">${icon('terminal')}<span>Терминал</span></button><button class="linux-icon" data-linux="menu" aria-label="Ещё" aria-expanded="false">${icon('more')}</button>`
    + `<div class="linux-menu" hidden><p class="linux-menu-title">Память Linux</p><div class="linux-memory">${memoryChoices().map(mib => `<button data-linux="memory" data-mib="${mib}">${mib} МБ</button>`).join('')}</div><p class="linux-menu-hint">${isSmallPhone() ? 'На телефоне — не больше 1024 МБ: с большим Safari закрывает вкладку. Действует после перезапуска.' : 'Больше памяти — быстрее большие программы, но телефон может закрыть вкладку. Действует после перезапуска.'}</p><p class="linux-menu-title">Ядра Linux</p><div class="linux-memory linux-cpus">${cpuChoices().map(count => `<button data-linux="cpus" data-cpus="${count}">${CPU_NAMES[count]}</button>`).join('')}</div><p class="linux-menu-hint linux-cpu-hint"></p><button data-linux="cpu-move" hidden>${icon('refresh')} Включить сейчас</button><p class="linux-menu-hint linux-usage" hidden></p><button data-linux="copy">${icon('file')} Скопировать экран</button><button data-linux="journal">${icon('clock')} Скопировать журнал фона</button><button data-linux="restart">${icon('refresh')} Перезапустить</button><button data-linux="stop">${icon('pause')} Выключить</button><button class="danger" data-linux="wipe">${icon('trash')} Стереть диск Linux</button></div></header>`
    + `<div class="linux-home"><div class="linux-hero"><h2>Claude Code и Codex на этом телефоне</h2><p>Настоящие агенты для кода работают в Linux прямо в этом браузере. Подключи свой аккаунт — и задачи из ИИ-мира пойдут через них.</p></div><p class="linux-alert" hidden>${icon('flag')}<span></span><button class="linux-chip" data-linux="retry">Ещё раз</button></p><div class="linux-notice" hidden><p></p><div class="linux-notice-actions"><button class="linux-chip" data-linux="notice-start">Запустить Linux</button><button class="linux-chip" data-linux="notice-ok">Понятно</button></div></div>${AGENTS.map(engineCard).join('')}<p class="linux-home-foot">${icon('lock')} Вход и файлы остаются в этом браузере — dotop их не видит.</p>${isIos() && !isStandalone() ? `<p class="linux-tip">${icon('home')}<span>Добавь dotop на экран «Домой» (Поделиться → «На экран «Домой»»): тогда Safari не сотрёт диск Linux и входы, даже если долго не заходить.</span></p>` : ''}</div>`
    + `<div class="linux-console"><nav class="linux-tabs" role="tablist">${Object.entries(TOOLS).map(([id, tool]) => `<button class="linux-tab" role="tab" data-tab="${id}" aria-selected="false"><span class="linux-tab-mark ${id}">${icon(tool.icon)}</span><span>${tool.title}</span><i class="linux-live" aria-hidden="true"></i></button>`).join('')}</nav>`
    + `<div class="linux-panes">${Object.keys(TOOLS).map(id => `<section class="linux-pane" data-pane="${id}" hidden><div class="linux-term" translate="no"></div>${id === 'shell' ? '' : launchCard(id)}</section>`).join('')}</div>`
    + `<div class="linux-link" hidden>${icon('link')}<span></span><button class="linux-chip" data-linux="open-link">Открыть</button><button class="linux-chip" data-linux="copy-link">Скопировать</button><button class="linux-chip" data-linux="copy-code" hidden></button></div>`
    + `<div class="linux-keys">${keys.map(([name, label]) => `<button data-key="${name}" aria-label="${label}">${label}</button>`).join('')}<button class="linux-key-wide" data-linux="paste">${icon('doc')} Вставить</button></div></div>`
    + `<div class="linux-paste" hidden><div class="linux-paste-card"><b>Вставить в терминал</b><p>Удержи палец в поле и выбери «Вставить» — или напиши текст.</p><textarea rows="4" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" translate="no"></textarea><div class="linux-paste-actions"><button class="linux-chip" data-linux="paste-cancel">Отмена</button><button class="linux-go" data-linux="paste-send">Отправить</button></div></div></div>`;
  document.body.append(layer);
  // In the terminal the keys and buttons never take the focus from it, so the keyboard stays open.
  layer.addEventListener('pointerdown', event => { if (event.target.closest('.linux-keys button, .linux-tab, .linux-link button')) event.preventDefault(); });
  layer.addEventListener('click', onClick);
  layer.addEventListener('submit', onSubmit);
  // The site's own shortcuts stay out of the layer.
  layer.addEventListener('keydown', event => event.stopPropagation());
  const viewport = window.visualViewport;
  const place = () => {
    if (!layer || layer.hidden) return;
    // Above the on-screen keyboard: the layer is as tall as what is visible.
    if (viewport) { layer.style.height = `${viewport.height}px`; layer.style.top = `${viewport.offsetTop}px`; }
    refit();
  };
  viewport?.addEventListener('resize', place);
  viewport?.addEventListener('scroll', place);
  window.addEventListener('resize', place);
  layer.place = place;
  drawStatus();
}

/* «Подключить»: the screen of the agents */

function engineStatus(id) { return linuxEngines(options.accountId)?.[id] || null; }

function engineBody(id) {
  const tool = TOOLS[id];
  const flow = flows[id];
  const known = engineStatus(id);
  if (flow.step === 'busy') {
    return { key: `busy|${flow.text}`, html: `<p class="linux-progress"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span>${escapeHtml(flow.text)}</span></p><button class="linux-chip" data-linux="cancel" data-engine="${id}">Отмена</button>` };
  }
  // The page of the sign-in is a real link: a tap opens it (on an iPhone with the Claude app, in the app), and a
  // long press offers to open it in Safari instead. The link can also be copied into the address bar, which
  // never hands it to an app.
  const loginLink = (label, copy) => `<a class="btn ${copy ? 'btn-primary' : 'btn-ghost'} btn-block" href="${escapeHtml(flow.link)}" target="_blank" rel="noopener" data-linux="open-login" data-engine="${id}"${copy ? ' data-copy="1"' : ''}>${icon('external')} ${label}</a>`;
  if (flow.step === 'code' && id === 'claude') {
    return { key: `code|${flow.link}`, html: `<ol class="linux-steps"><li><b>1</b><span>Открой вход и войди в аккаунт Claude. Может открыться приложение Claude — так тоже можно.</span></li><li><b>2</b><span>Нажми «Authorize». Кнопка иногда думает 10–20 секунд — подожди.</span></li><li><b>3</b><span>Скопируй код, вернись на эту страницу и вставь его сюда.</span></li></ol>${loginLink('Открыть вход Claude')}<form class="linux-code-form" data-engine="${id}"><input name="code" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" translate="no" placeholder="Код со страницы Claude" aria-label="Код со страницы Claude" required><button type="button" class="btn btn-ghost" data-linux="paste-code">Вставить</button><button class="btn btn-primary">Готово</button></form><p class="linux-fallback">Код не появляется или кнопка крутится долго? <button class="linux-inline" data-linux="copy-login" data-engine="${id}">Скопируй ссылку</button> и вставь её в адресную строку браузера — вход пройдёт там, без приложения.</p><button class="linux-chip" data-linux="cancel" data-engine="${id}">Отмена</button>` };
  }
  if (flow.step === 'code') {
    return { key: `code|${flow.link}|${flow.code}`, html: `<p class="linux-hint">Открой страницу OpenAI, войди в ChatGPT и введи этот код:</p><p class="linux-devcode" translate="no">${escapeHtml(flow.code)}</p>${loginLink('Скопировать код и открыть', true)}<p class="linux-progress"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span>Жду, пока ты войдёшь, — потом вернись сюда, Codex подключится сам. Код действует 15 минут.</span></p><p class="linux-fallback">Страница не открылась? <button class="linux-inline" data-linux="copy-login" data-engine="${id}">Скопируй ссылку</button> и вставь её в адресную строку браузера.</p><button class="linux-chip" data-linux="cancel" data-engine="${id}">Отмена</button>` };
  }
  if (flow.step === 'error') {
    return { key: `error|${flow.error}`, html: `<p class="linux-error">${escapeHtml(flow.error)}</p><button class="btn btn-primary btn-block" data-linux="connect" data-engine="${id}">Попробовать снова</button>` };
  }
  if (known?.signedIn) {
    return { key: `done|${known.version}`, html: `<p class="linux-done">Подключён${known.version ? ` · ${escapeHtml(known.version)}` : ''}. Задачи из ИИ-мира на этом телефоне можно отдавать ${tool.title}.</p><div class="linux-engine-actions"><button class="btn btn-ghost btn-sm" data-linux="open-tool" data-engine="${id}">${icon('terminal')} Открыть в терминале</button><button class="linux-chip" data-linux="logout" data-engine="${id}">Выйти</button></div>` };
  }
  const note = known?.installed ? t('Уже скачан — осталось войти в аккаунт.') : t(`Первый раз Linux скачает ${tool.title} с сайта ${tool.maker} — около 400 МБ.`);
  return { key: `idle|${note}`, html: `<button class="btn btn-primary btn-block" data-linux="connect" data-engine="${id}">Подключить</button><small class="linux-note">${escapeHtml(note)}</small>` };
}

function drawEngine(id) {
  const card = layer?.querySelector(`.linux-engine[data-engine="${id}"]`);
  if (!card) return;
  const { key, html } = engineBody(id);
  card.classList.toggle('ready', key.startsWith('done|'));
  // The same state is not drawn again: a code being typed stays in its field.
  if (flows[id].drawn === key) return;
  flows[id].drawn = key;
  card.querySelector('.linux-engine-body').innerHTML = html;
}

function setFlow(id, change) {
  Object.assign(flows[id], change);
  drawEngine(id);
  markAlive();
}

// While an agent downloads or signs in, the screen stays on: a phone that goes to sleep stops the page, and the
// Linux with it. The system drops the lock when the page hides; it is taken again when the page comes back.
function keepAwake() {
  const want = AGENTS.some(id => flows[id].running) && document.visibilityState === 'visible';
  if (!want) {
    const held = awake;
    awake = null;
    Promise.resolve(held).then(sentinel => sentinel?.release?.()).catch(() => {});
    return;
  }
  if (awake || typeof navigator.wakeLock?.request !== 'function') return;
  const asking = navigator.wakeLock.request('screen').then(sentinel => {
    if (awake !== asking) { sentinel.release().catch(() => {}); return null; }
    awake = sentinel;
    sentinel.addEventListener?.('release', () => { if (awake === sentinel) awake = null; });
    return sentinel;
  }, () => { if (awake === asking) awake = null; return null; });
  awake = asking;
}

// Whether the Linux reaches the internet, asked of the host the agent comes from: three times, a few seconds
// apart, since the page's connection to the dotop server may be coming back after the phone slept (the Linux's
// network client waits 5 s after a failed connection before it tries again).
async function checkNetwork(machine, id) {
  let said = '';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt) await wait(6000);
    if (flows[id].cancelled || vm !== machine) return;
    const result = await machine.exec('curl', ['-sS', '-o', '/dev/null', '--connect-timeout', '15', '-m', '30', NET_PROBE[id]], { timeout: 60000, env: ENV }).catch(error => ({ exitCode: -1, stderr: error.message }));
    if (result.exitCode === 0) return;
    said = lastLine(result.stderr || '');
  }
  throw new Error(`${t('Linux не выходит в интернет')}${said ? ` (${said})` : ''}. ${t('Проверь связь телефона и нажми «Попробовать снова». Не помогает — «…» → «Перезапустить».')}`);
}

// What a failed download said, in words a person can act on.
function installError(said, code) {
  if (/read-only file system|input\/output error/i.test(said)) return t('Диск Linux повреждён — скорее всего, страница закрылась посреди записи. Сотри его: «…» → «Стереть диск Linux» — и подключи заново.');
  if (/no space left/i.test(said)) return t('На диске Linux кончилось место. Сотри его: «…» → «Стереть диск Linux» — и подключи заново.');
  if (NETWORK_FAILURE.test(said)) return `${t('Загрузка оборвалась: Linux потерял связь')} (${said}). ${t('Нажми «Попробовать снова» — Codex продолжит с того места, Claude Code начнёт заново.')}`;
  return `${t('Не получилось скачать')}: ${said || code}`;
}

// Plain text of what a program printed: links of OSC 8 kept, other escapes become spaces (full-screen programs
// place words with cursor moves instead of spaces).
function plainOf(text) {
  return text
    .replace(/\x1b\]8;[^;\x07\x1b]*;([^\x07\x1b]*)(?:\x07|\x1b\\)/g, ' $1 ')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, ' ')
    .replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, ' ')
    .replace(/\x1b./g, ' ');
}
// The last link a program printed. A link of OSC 8 is whole even when the line around it wraps, so it wins.
export function lastLink(text) {
  const tagged = [...text.matchAll(/\x1b\]8;[^;\x07\x1b]*;(https:\/\/[^\x07\x1b]+)(?:\x07|\x1b\\)/g)].pop()?.[1];
  if (tagged) return tagged;
  let found = '';
  for (const match of plainOf(text).matchAll(/https:\/\/[^\s"'<>\x00-\x1f]{8,}/g)) found = match[0].replace(/[.,;:!?)\]}]+$/, '');
  return found;
}
// A one-time code a program asks to type on a page (Codex: «MVUF-S4JKO»).
export const lastCode = text => [...plainOf(text).matchAll(/\b([A-Z0-9]{4}-[A-Z0-9]{4,6})\b/g)].pop()?.[1] || '';
const lastLine = text => plainOf(text).split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).pop() || '';

// One button: Linux, the download, the sign-in.
async function connect(id) {
  const flow = flows[id];
  if (flow.running) return;
  const tool = TOOLS[id];
  flow.running = true;
  flow.cancelled = false;
  keepAwake();
  setFlow(id, { step: 'busy', text: t('Запускаю Linux…'), error: '', phase: 'start' });
  let started = false;
  try {
    const machine = await ensureLinux();
    started = true;
    setFlow(id, { text: t(`Проверяю ${tool.title}…`) });
    let status = (await checkEngines())?.[id];
    if (!status?.signedIn && !flow.cancelled) {
      setFlow(id, { text: t('Проверяю интернет в Linux…') });
      await checkNetwork(machine, id);
    }
    if (!status?.installed && !flow.cancelled) {
      await oneDownloadAtATime(id, async () => {
        setFlow(id, { text: t(`Скачиваю ${tool.title}…`), phase: 'download' });
        await install(id);
      });
      if (flow.cancelled) throw new Error('cancelled');
      status = (await checkEngines(true))?.[id];
      if (!status?.installed) throw new Error(t(`${tool.title} не скачался — попробуй ещё раз`));
    }
    if (!status.signedIn && !flow.cancelled) {
      setFlow(id, { text: t('Открываю вход…'), phase: 'signin' });
      const ended = await signIn(id);
      setFlow(id, { step: 'busy', text: t('Проверяю вход…') });
      status = (await checkEngines(true))?.[id];
      // The files say no: the program itself has the last word (slow, so only now).
      if (!status?.signedIn && !flow.cancelled && await programSignedIn(id)) { signedByProgram.add(id); status = (await checkEngines(true))?.[id]; }
      if (!status?.signedIn && !flow.cancelled) throw new Error(ended ? `${t('Вход не завершился')}: ${ended}` : t('Вход не завершился — попробуй ещё раз'));
    }
    setFlow(id, { step: 'idle' });
  } catch (error) {
    // Linux stopped under the flow: what it was waiting for will never come, and what it said is beside the point.
    const stopped = started && !(vm && state.status === 'running');
    setFlow(id, flow.cancelled ? { step: 'idle' } : { step: 'error', error: stopped ? t('Linux остановился, пока шло подключение. Нажми «Попробовать снова».') : error.message || String(error) });
  } finally {
    flow.running = false;
    flow.pty = null;
    flow.abort = null;
    flow.phase = '';
    drawEngine(id);
    markAlive();
    keepAwake();
  }
}

// One download at a time: two at once take twice the memory and disk writes of a phone. The second waits,
// saying for what.
let downloadTurn = Promise.resolve();
async function oneDownloadAtATime(id, work) {
  const previous = downloadTurn;
  let done;
  downloadTurn = new Promise(resolve => { done = resolve; });
  try {
    const other = AGENTS.find(name => name !== id && flows[name].phase === 'download');
    if (other) setFlow(id, { text: t(`Жду, пока скачается ${TOOLS[other].title}…`) });
    await previous;
    if (!flows[id].cancelled) await work();
  } finally {
    done();
  }
}

// The download: the first call of the program installs it (the image's shim for Claude Code, ours for Codex).
// Its folder grows as it downloads, which is the progress; Codex's archive is unpacked into codex.part after.
// It writes hundreds of MB, so it waits for the disk when the browser saves slowly (HEAVY, paceDisk).
async function install(id) {
  const tool = TOOLS[id];
  const flow = flows[id];
  flow.abort = new AbortController();
  const watch = setInterval(async () => {
    const size = await vm?.exec('sh', ['-c', `du -smc ${tool.dirs} 2>/dev/null | tail -n 1 | cut -f 1; [ -d "$HOME/.local/share/codex.part" ] && echo unpack`], { timeout: 20000 }).catch(() => null);
    const [total, phase] = (size?.stdout || '').trim().split('\n');
    const mb = Number(total) || 0;
    const doing = phase === 'unpack' && id === 'codex' ? t(`Распаковываю ${tool.title}`) : t(`Скачиваю ${tool.title}`);
    if (mb && flow.step === 'busy' && flow.running) setFlow(id, { text: `${doing} · ${mb} ${t('МБ')}${pace.paused ? ` · ${t('жду, пока браузер сохранит диск')}` : ''}` });
  }, 3000);
  try {
    // A download that lost the network is tried again a little later, twice: the connection to the dotop server
    // comes back by itself.
    for (let attempt = 1; ; attempt += 1) {
      const result = await vm.exec('bash', ['-lc', `${HEAVY}${tool.command} --version`], { timeout: INSTALL_TIMEOUT, signal: flow.abort.signal, env: ENV });
      if (result.exitCode === 0) return;
      const said = lastLine(result.stderr || result.stdout);
      if (attempt < 3 && NETWORK_FAILURE.test(said) && !flow.cancelled && vm) {
        setFlow(id, { text: t('Связь оборвалась — пробую ещё раз…') });
        await wait(6000);
        continue;
      }
      throw new Error(installError(said, result.exitCode));
    }
  } finally {
    clearInterval(watch);
  }
}

// The sign-in of the program, on a terminal of its own that nobody sees: its link (and Codex's one-time code)
// go on the card, the code from Claude's page goes back to it. Resolves with its last line when it ends.
async function signIn(id) {
  const flow = flows[id];
  const pty = await vm.spawn('bash', ['-lc', TOOLS[id].login], { cols: 400, rows: 50, timeout: SHELL_TIMEOUT, env: ENV });
  flow.pty = pty;
  flow.sent = false;
  const decoder = new TextDecoder();
  let text = '';
  pty.output.pipeTo(new WritableStream({
    write: bytes => {
      text = (text + decoder.decode(bytes, { stream: true })).slice(-32000);
      const link = lastLink(text);
      const code = id === 'codex' ? lastCode(text) : '';
      if (flow.step === 'busy' && link && (id === 'claude' || code) && !flow.sent) setFlow(id, { step: 'code', link, code });
    }
  })).catch(() => {});
  await pty.ended.catch(() => null);
  flow.sent = false;
  return lastLine(text);
}

function sendCode(id, code) {
  const flow = flows[id];
  if (!flow.pty || !code.trim()) return;
  flow.sent = true;
  setFlow(id, { step: 'busy', text: t('Проверяю код…') });
  flow.pty.write(`${code.trim()}\r`).catch(() => {});
}

function cancelFlow(id) {
  const flow = flows[id];
  flow.cancelled = true;
  flow.abort?.abort();
  try { flow.pty?.kill('SIGTERM'); } catch {}
  if (!flow.running) setFlow(id, { step: 'idle' });
}

async function logout(id) {
  if (!confirm(t(`Выйти из ${TOOLS[id].title} в этом Linux? Задачи через него пойдут снова, когда войдёшь.`))) return;
  setFlow(id, { step: 'busy', text: t('Выхожу…') });
  try {
    await ensureLinux();
    await vm.exec('bash', ['-lc', TOOLS[id].logout], { timeout: 60000, env: ENV });
  } catch {}
  signedByProgram.delete(id);
  await checkEngines(true);
  setFlow(id, { step: 'idle' });
}

function onSubmit(event) {
  const form = event.target.closest('.linux-code-form');
  if (!form) return;
  event.preventDefault();
  sendCode(form.dataset.engine, form.elements.code.value);
}

/* The terminal */

function drawTab(id) {
  const tab = layer?.querySelector(`[data-tab="${id}"]`);
  if (!tab) return;
  const session = sessions.get(id);
  tab.classList.toggle('on', id === active);
  tab.setAttribute('aria-selected', String(id === active));
  tab.classList.toggle('live', Boolean(session?.pty));
  const pane = layer.querySelector(`[data-pane="${id}"]`);
  pane.hidden = id !== active;
  const card = pane.querySelector('.linux-launch');
  if (card) {
    card.hidden = Boolean(session?.pty);
    const go = card.querySelector('.linux-go');
    const waiting = session?.pendingLaunch || state.status === 'loading';
    go.disabled = Boolean(waiting);
    go.querySelector('span').textContent = waiting ? t('Linux загружается…') : session?.ended ? t('Запустить снова') : t(TOOLS[id].start);
    const known = engineStatus(id);
    card.querySelector('.linux-launch-note').textContent = session?.ended ? t(`${TOOLS[id].title} закрылся. Вход и файлы сохранены в Linux.`) : known?.installed ? t(known.signedIn ? 'Скачан, вход выполнен.' : 'Скачан. Осталось войти в аккаунт.') : t(`Первый запуск скачает ${TOOLS[id].title} — около 400 МБ.`);
  }
}

function refit() {
  const session = sessions.get(active);
  if (view !== 'terminal' || !session?.term || !session.fit || layer?.hidden) return;
  try { session.fit.fit(); } catch { return; }
  session.pty?.resize?.(session.term.cols, session.term.rows);
}

async function onClick(event) {
  const key = event.target.closest('[data-key]');
  if (key) {
    if (key.dataset.key === 'ctrl') { ctrl = !ctrl; key.classList.toggle('on', ctrl); return; }
    send(keySequence(key.dataset.key));
    return;
  }
  const tab = event.target.closest('[data-tab]');
  if (tab) { showTab(tab.dataset.tab); return; }
  const button = event.target.closest('[data-linux]');
  if (!button) return;
  const action = button.dataset.linux;
  const engine = button.dataset.engine;
  const menu = layer.querySelector('.linux-menu');
  if (action !== 'menu' && action !== 'memory' && action !== 'cpus') closeMenu();
  if (action === 'hide') hideLinux();
  else if (action === 'view') setView(view === 'home' ? 'terminal' : 'home');
  else if (action === 'menu') {
    menu.hidden = !menu.hidden;
    layer.querySelector('[data-linux="menu"]').setAttribute('aria-expanded', String(!menu.hidden));
    markMemory();
    markCpus();
    if (!menu.hidden) drawUsage();
  } else if (action === 'memory') { setLinuxMemory(Number(button.dataset.mib)); markMemory(); }
  else if (action === 'cpus') { setLinuxCpus(Number(button.dataset.cpus)); markCpus(); }
  else if (action === 'cpu-move') await moveToIsolated();
  else if (action === 'connect') { hideNotice(); connect(engine); }
  else if (action === 'cancel') cancelFlow(engine);
  else if (action === 'logout') logout(engine);
  else if (action === 'open-login') {
    // The link itself opens the page; the one-time code goes to the clipboard on the way.
    const flow = flows[engine];
    if (button.dataset.copy && flow.code) navigator.clipboard?.writeText(flow.code).catch(() => {});
  } else if (action === 'copy-login') copyText(flows[engine]?.link, 'Ссылка скопирована');
  else if (action === 'paste-code') {
    // Safari shows its «Вставить» bubble for this; without it the field gets the focus, for a long press.
    const input = button.closest('form')?.elements.code;
    try { const text = (await navigator.clipboard.readText()).trim(); if (text && input) { input.value = text; return; } } catch {}
    input?.focus();
  } else if (action === 'open-tool') { active = engine; await setView('terminal'); launch(engine); }
  else if (action === 'notice-ok') hideNotice();
  else if (action === 'notice-start') { hideNotice(); startLinux(); }
  else if (action === 'retry') startLinux();
  else if (action === 'launch') launch(button.dataset.tool);
  else if (action === 'paste') paste();
  else if (action === 'paste-send') {
    const area = layer.querySelector('.linux-paste textarea');
    const text = area.value;
    layer.querySelector('.linux-paste').hidden = true;
    area.value = '';
    if (text) sessions.get(active)?.term?.paste(text);
    sessions.get(active)?.term?.focus();
  } else if (action === 'paste-cancel') { layer.querySelector('.linux-paste').hidden = true; sessions.get(active)?.term?.focus(); }
  else if (action === 'copy') copyText(screenText(), 'Экран скопирован');
  else if (action === 'journal') copyText(journalText(), 'Журнал скопирован');
  else if (action === 'open-link') { const link = sessions.get(active)?.link; if (link) window.open(link, '_blank', 'noopener'); }
  else if (action === 'copy-link') copyText(sessions.get(active)?.link, 'Ссылка скопирована');
  else if (action === 'copy-code') copyText(sessions.get(active)?.code, 'Код скопирован');
  else if (action === 'restart') { await stopLinux({ again: true }); await startLinux(); }
  else if (action === 'stop') await stopLinux();
  else if (action === 'wipe') await wipeLinux();
}

// The screen of the agents, or the terminal.
async function setView(next) {
  view = next === 'terminal' ? 'terminal' : 'home';
  layer.dataset.view = view;
  layer.querySelector('[data-linux="view"]').innerHTML = view === 'home' ? `${icon('terminal')}<span>${t('Терминал')}</span>` : `${icon('sparkle')}<span>${t('Агенты')}</span>`;
  if (view === 'terminal') {
    try { await loadTerminal(); } catch (error) { setState({ status: 'error', error: error.message }); return; }
    showTab(active);
  }
  layer.place?.();
}

// Pasting: a phone's browser asks before a page reads the clipboard, and Safari only through its own menu, so the
// phone gets a field of its own; a computer pastes at once.
async function paste() {
  if (!isPhone() && navigator.clipboard?.readText) {
    try { const text = await navigator.clipboard.readText(); if (text) { sessions.get(active)?.term?.paste(text); return; } } catch {}
  }
  const panel = layer.querySelector('.linux-paste');
  panel.hidden = false;
  panel.querySelector('textarea').focus();
}

function closeMenu() {
  const menu = layer?.querySelector('.linux-menu');
  if (menu) menu.hidden = true;
  layer?.querySelector('[data-linux="menu"]')?.setAttribute('aria-expanded', 'false');
}
function markMemory() {
  const current = linuxMemory();
  for (const button of layer.querySelectorAll('[data-linux="memory"]')) button.classList.toggle('on', Number(button.dataset.mib) === current);
}
// The CPUs chosen, and what they need: a page that cannot run several says so, and moves to /app on a tap.
function markCpus() {
  const current = linuxCpus();
  for (const button of layer.querySelectorAll('[data-linux="cpus"]')) button.classList.toggle('on', Number(button.dataset.cpus) === current);
  const hint = layer.querySelector('.linux-cpu-hint');
  const move = layer.querySelector('[data-linux="cpu-move"]');
  if (!hint || !move) return;
  const isolated = globalThis.crossOriginIsolated === true;
  move.hidden = true;
  if (globalThis.localStorage?.getItem(CPUS_FAILED_KEY)) hint.textContent = t('Linux на нескольких ядрах остановился с ошибкой — пока он работает на одном. Выбери «2 ядра», чтобы попробовать снова.');
  else if (current > 1 && !isolated && location.pathname === '/app') hint.textContent = t('Этот браузер не дал странице быстрый режим — Linux работает на одном ядре.');
  else if (current > 1 && !isolated) {
    hint.textContent = t('Несколько ядер работают в быстром режиме страницы: он включится при следующем открытии dotop. Можно и сейчас — Linux перезапустится.');
    move.hidden = false;
  } else hint.textContent = t('Больше ядер — быстрее установка и сборка, но больше расход батареи. Действует после перезапуска.');
}
// The page again, at /app (src/isolate.js); the disk saved first, as when the Linux is turned off. The page there
// opens the Linux again, and so starts it (LINUX_REOPEN_KEY, read by app.js).
export const LINUX_REOPEN_KEY = 'dotop-linux-reopen';
async function moveToIsolated() {
  if (vm && !confirm(t('Linux перезапустится, а задачи на этом телефоне прервутся. Продолжить?'))) return;
  isolateNext(linuxCpus());
  if (vm) await stopLinux({ again: true });
  try { localStorage.setItem(LINUX_REOPEN_KEY, String(Date.now())); } catch {}
  location.replace(`/app${location.search}${location.hash}`);
}

// How much this site keeps in the browser: the Linux's disk is most of it.
function drawUsage() {
  const line = layer?.querySelector('.linux-usage');
  if (!line || !navigator.storage?.estimate) return;
  navigator.storage.estimate().then(({ usage }) => {
    if (!usage) return;
    const gb = usage / 1073741824;
    line.textContent = `${t('Диск Linux и файлы в браузере')}: ${gb >= 1 ? `${gb.toFixed(1)} ${t('ГБ')}` : `${Math.round(usage / 1048576)} ${t('МБ')}`}`;
    line.hidden = false;
  }).catch(() => {});
}

// A note over the cards: what happened to the last Linux, or to its disk.
function showNotice(text, { start = false } = {}) {
  const box = layer?.querySelector('.linux-notice');
  if (!box) return;
  box.querySelector('p').textContent = text;
  box.querySelector('[data-linux="notice-start"]').hidden = !start;
  box.hidden = false;
}
function hideNotice() { const box = layer?.querySelector('.linux-notice'); if (box) box.hidden = true; }

// The mark an earlier page of this browser left (markAlive): Safari closed it while Linux ran. Says what happened,
// marks the «Подключить» that were cut off, and takes a phone's Linux down to 1024 MB when the page was in
// front (it ran out of memory then). True when there was something to say: Linux then waits for the person,
// since started at once it could be closed the same way.
function showCut() {
  const mark = leftBehind;
  leftBehind = null;
  if (!mark || mark.account !== options.accountId || !(Date.now() - mark.at < 86400000)) return false;
  const doing = Object.entries(mark.doing || {});
  // Unloaded while the person was in another app, with nothing under way: what Safari does, nothing to tell.
  if (mark.hidden && !doing.length) return false;
  clearStaleMark();
  let text = mark.hidden
    ? t('Браузер выгрузил страницу, пока она была не на экране (другое приложение или погасший экран), и Linux остановился вместе с ней.')
    : mark.booting
      ? t('Браузер закрыл страницу, пока запускался Linux, — похоже, не хватило памяти.')
      : t('Браузер закрыл страницу, пока работал Linux, — похоже, не хватило памяти.');
  if (!mark.hidden && mark.memory > PHONE_MEMORY_MAX && memoryChoices().includes(PHONE_MEMORY_MAX)) {
    setLinuxMemory(PHONE_MEMORY_MAX);
    text += ` ${t('Память Linux теперь 1024 МБ.')}`;
  }
  if (doing.some(([, phase]) => phase === 'signin')) text += ` ${t('Пока идёт вход, возвращайся в браузер сразу, как скопируешь код.')}`;
  // What it was doing and how much waited for the browser to save it: what to look at when it happens again.
  const last = Object.values(mark.said || {}).filter(Boolean).join('; ');
  const disk = Number.isFinite(mark.queue) ? t(`ждало сохранения на диск ${mark.queue} МБ, больше всего ${mark.peak} МБ`) : '';
  if (last || disk) text += ` ${t('Последнее перед закрытием')}: ${[last, disk].filter(Boolean).join('; ')}.`;
  showNotice(text, { start: true });
  for (const [id, phase] of doing) {
    if (!flows[id] || flows[id].running) continue;
    setFlow(id, { step: 'error', error: phase === 'signin'
      ? t('Вход прервался вместе со страницей, и старый код уже не подойдёт. Нажми «Попробовать снова» — откроется новый вход.')
      : phase === 'download'
        ? t('Загрузка прервалась вместе со страницей. Нажми «Попробовать снова» — она продолжится с того, что успело сохраниться.')
        : t('Подключение прервалось вместе со страницей. Нажми «Попробовать снова».') });
  }
  return true;
}
// The mark itself: read already, and gone from the browser unless a Linux of this page wrote it.
function clearStaleMark() { if (!marked) { try { localStorage.removeItem(LINUX_ALIVE_KEY); } catch {} } }

function screenText() {
  const term = sessions.get(active)?.term;
  if (!term) return '';
  const buffer = term.buffer.active;
  const lines = [];
  for (let row = Math.max(0, buffer.length - 400); row < buffer.length; row += 1) lines.push(buffer.getLine(row)?.translateToString(true) ?? '');
  return lines.join('\n').replace(/\n+$/, '');
}
// The Linux as it runs (CPUs, JIT, disk) and the journal of the page (clock.js): what a slow run in the background
// went through, to send to whoever looks into it.
function linuxStats() {
  let stats = null;
  try { stats = vm?.stats?.(); } catch {}
  if (!stats) return 'Linux: off';
  const jit = stats.jit || {};
  const limit = stats.cpuLimit ? ` (asked ${stats.cpuLimit.requested}: ${stats.cpuLimit.reason})` : state.asked > (stats.cpus || 1) ? ` (asked ${state.asked}: page not isolated)` : '';
  return `Linux: ${state.memory} MB, ${stats.cpus || 1} CPU${limit}, up ${clockSpan(stats.uptimeMs || 0)}; JIT ${jit.enabled ? 'on' : 'off'}, ${jit.compiled || 0} blocks, ${jit.refused || 0} refused, ${jit.failed || 0} failed; disk queue ${Math.round(pace.queued / 1048576)} MB, peak ${Math.round(pace.peak / 1048576)} MB`;
}
function journalText() {
  const where = `${navigator.userAgent || ''}${isStandalone() ? ' · Home Screen' : ''} · isolated ${globalThis.crossOriginIsolated === true}`;
  return `dotop ${new Date().toISOString()}\n${where}\n${linuxStats()}\n\n${clockJournal() || '(empty)'}`;
}
function copyText(text, done) {
  if (!text) return;
  navigator.clipboard?.writeText(text).then(() => note(t(done)), () => note(t('Не получилось скопировать')));
}
function note(text) {
  const status = layer?.querySelector('.linux-status small');
  if (!status) return;
  status.textContent = text;
  clearTimeout(note.timer);
  note.timer = setTimeout(drawStatus, 2500);
}

// A line from dotop in a terminal, dimmed, not the guest's.
function write(text, tone = '2', id = 'shell') {
  sessions.get(id)?.term?.write(`\r\n\x1b[${tone}m${text}\x1b[0m\r\n`);
}

function send(data) {
  const session = sessions.get(active);
  // A switched-off Linux: Enter starts it again (the terminal says so), other keys have nowhere to go.
  if (data && !vm && !booting && /[\r\n]/.test(data) && (state.status === 'off' || state.status === 'error')) { startLinux().catch(() => {}); return; }
  if (!data || !session?.pty) return;
  if (ctrl && data.length === 1) {
    const code = data.toUpperCase().charCodeAt(0);
    if (code >= 64 && code <= 95) data = String.fromCharCode(code - 64);
    ctrl = false;
    layer?.querySelector('[data-key="ctrl"]')?.classList.remove('on');
  }
  session.pty.write(data).catch(() => {});
}

// Links in what a program prints (a sign-in page, a device code page): a phone cannot select them in a terminal,
// so the last one is offered as a button, with a one-time code next to it when there is one.
function watchLinks(session, bytes) {
  session.printed = (session.printed + session.decoder.decode(bytes, { stream: true })).slice(-8192);
  const found = lastLink(session.printed);
  const code = lastCode(session.printed);
  if ((found && found !== session.link) || code !== session.code) {
    if (found) session.link = found;
    session.code = code;
    if (session.id === active) drawLink();
  }
}
function drawLink() {
  const row = layer?.querySelector('.linux-link');
  if (!row) return;
  const session = sessions.get(active);
  row.hidden = !session?.link;
  if (!session?.link) return;
  row.querySelector('span').textContent = session.link.replace(/^https:\/\//, '');
  const code = row.querySelector('[data-linux="copy-code"]');
  code.hidden = !session.code;
  code.textContent = session.code ? `${t('Код')} ${session.code}` : '';
  layer.place?.();
}

async function loadTerminal() {
  if (Terminal) return;
  info ||= await api('GET', '/api/linux');
  if (!document.querySelector('link[data-linux-css]')) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = info.terminal.css;
    css.dataset.linuxCss = '';
    document.head.append(css);
  }
  const [terminal, fit] = await Promise.all([import(info.terminal.module), import(info.terminal.fit)]);
  Terminal = terminal.Terminal;
  FitAddon = fit.FitAddon;
}

function sessionOf(id) {
  if (!sessions.has(id)) sessions.set(id, { id, term: null, fit: null, pty: null, link: '', code: '', printed: '', decoder: new TextDecoder(), ended: false, pendingLaunch: false });
  return sessions.get(id);
}

function makeTerm(session) {
  if (session.term || !Terminal || !layer) return;
  const term = new Terminal({
    cursorBlink: true,
    fontSize: isPhone() ? 12 : 14,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    scrollback: 5000,
    theme: { background: '#0b0d12', foreground: '#e6e8ee', cursor: '#cdd6e4', selectionBackground: '#36425a' },
    // Links (OSC 8 from Claude Code and Codex) open in a new tab, without the default confirm.
    linkHandler: { activate: (event, text) => window.open(text, '_blank', 'noopener'), allowNonHttpProtocols: false }
  });
  session.fit = new FitAddon();
  term.loadAddon(session.fit);
  term.open(layer.querySelector(`[data-pane="${session.id}"] .linux-term`));
  term.onData(data => { if (session.id === active) send(data); });
  term.onBinary(data => { session.pty?.write(Uint8Array.from(data, char => char.charCodeAt(0) & 255)).catch(() => {}); });
  session.term = term;
}

function showTab(id) {
  if (!TOOLS[id]) return;
  active = id;
  const session = sessionOf(id);
  for (const key of Object.keys(TOOLS)) drawTab(key);
  if (view !== 'terminal') return;
  makeTerm(session);
  drawLink();
  layer.place?.();
  if (id === 'shell' && vm && state.status === 'running' && !session.pty) openSession('shell').catch(error => write(error.message, '31'));
  if (session.pty) session.term?.focus();
}

/* The machine */

// Open the layer and start Linux if it is not running. `api(method, path)` is the site's fetch helper; `view`
// «terminal» opens the terminal instead of the screen of the agents.
export async function openLinux(settings = {}) {
  const { view: wanted, tab, ...rest } = settings;
  options = { ...options, ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value)) };
  if (!layer) buildLayer();
  layer.hidden = false;
  document.documentElement.classList.add('linux-open');
  if (tab && TOOLS[tab]) active = tab;
  for (const id of AGENTS) { flows[id].drawn = ''; drawEngine(id); }
  const cut = !vm && !booting && state.status !== 'running' && showCut();
  await setView(cut ? 'home' : wanted || view);
  layer.place();
  if (cut) return;
  if (state.status === 'off' || state.status === 'error') startLinux().catch(() => {});
  else checkEngines();
}

export function hideLinux() {
  if (!layer) return;
  layer.hidden = true;
  closeMenu();
  document.documentElement.classList.remove('linux-open');
  checkEngines();
}

// One tab at a time owns the disk; another tab opening Linux is told so instead of breaking it.
function takeDisk() {
  if (!navigator.locks?.request) return Promise.resolve(() => {});
  return new Promise((resolve, reject) => {
    navigator.locks.request(diskName(), { ifAvailable: true }, lock => {
      if (!lock) { reject(new Error('Linux уже открыт в другой вкладке dotop — закрой её или открой Linux там.')); return null; }
      return new Promise(release => resolve(release));
    }).catch(reject);
  });
}

// Linux running, with or without the layer (a task of the dotop agent needs no screen). Resolves with the machine.
export async function ensureLinux(settings = {}) {
  // A Linux running for one account is not lent to another: its disk holds the other's sign-ins and files.
  if (settings.accountId && (vm || booting) && bootedFor && settings.accountId !== bootedFor) throw new Error(t('Linux сейчас открыт для другого аккаунта этого браузера — выключи его в меню «…» и попробуй снова.'));
  options = { ...options, ...Object.fromEntries(Object.entries(settings).filter(([, value]) => value)) };
  if (vm && state.status === 'running') return vm;
  await (booting || startLinux());
  if (!vm || state.status !== 'running') throw new Error(state.error || 'Linux не запустился');
  return vm;
}

export function startLinux() {
  if (booting) return booting;
  if (state.status === 'running') return Promise.resolve();
  booting = boot().finally(() => { booting = null; });
  return booting;
}

async function boot() {
  bootedFor = options.accountId || '';
  setState({ status: 'loading', step: t('Готовлю Linux…'), error: '', crashed: false });
  consoleTail = '';
  try {
    info ||= await api('GET', '/api/linux');
    sdk ||= await import(info.sdk);
    const support = await sdk.checkSupport();
    if (!support.ok) throw new Error(`${t('Этот браузер не запускает Linux: нужен Safari 27, свежий Chrome или Firefox.')} (${support.problems.join('; ')})`);
    releaseLock ||= await takeDisk();
    navigator.storage?.persist?.().catch(() => {});
    const memory = linuxMemory();
    write(t('Запускаю Linux в этом браузере…'));
    // From here on a page that the browser closes leaves the mark behind; an older mark is read already.
    leftBehind = null;
    state.memory = memory;
    // Several CPUs only where threads may share memory; the page at / runs one and goes to /app next time.
    const asked = linuxCpus();
    const cpus = asked > 1 && globalThis.crossOriginIsolated === true ? asked : 1;
    state.asked = asked;
    state.cpus = cpus;
    isolateNext(asked);
    markAlive(true);
    vm = await sdk.createKernel({
      worker: true,
      ...(cpus > 1 ? { cpus } : {}),
      distro: new URL(info.image, location.href).href,
      memoryMiB: memory,
      memoryFallbackMiB: LINUX_MEMORY.filter(mib => mib < memory).reverse(),
      disks: [{ kind: 'data', template: 'bundled', backend: 'idb', name: diskName(), version: DISK_VERSION, size: DISK_SIZE }],
      // The network: the server's Wisp proxy, with this person's key in the address (the CDN passes no cookie
      // to a WebSocket outside /api/, and the worker's socket may carry none at all).
      net: { kind: 'net', backend: { kind: 'wisp', servers: new URL(info.net, location.href).href.replace(/^http/, 'ws') } },
      consoleSize: { cols: 80, rows: 24 },
      onProgress: progress => {
        if (progress.stage === 'download' && progress.total) setState({ step: `${t('Ядро')} ${Math.round(progress.loaded / 1048576)} / ${Math.round(progress.total / 1048576)} ${t('МБ')}` });
        else if (progress.stage === 'compile') setState({ step: t('Собираю ядро…') });
        else if (progress.stage === 'memory') setState({ step: t('Выделяю память…') });
        else if (progress.stage === 'start') setState({ step: t('Загружается…') });
      },
      onDiskError: (index, error) => {
        const message = `${t('Диск Linux не сохранил изменения')}: ${error?.message || error}`;
        write(message, '33');
        // A full browser storage: the person sees it on the screen of the agents too.
        showNotice(/quota/i.test(`${error?.name} ${error?.message}`) ? `${message}. ${t('Браузеру не хватает места — освободи память телефона.')}` : message);
      },
      log: message => console.debug('[linux]', message)
    });
    const machine = vm;
    const consoleDecoder = new TextDecoder();
    machine.onOutput(bytes => { consoleTail = (consoleTail + consoleDecoder.decode(bytes, { stream: true })).slice(-4000); });
    machine.exited.then(result => {
      if (vm !== machine) return;
      vm = null;
      attachLinux(null);
      clearAlive();
      for (const session of sessions.values()) { if (session.pty) session.ended = true; session.pty = null; }
      const why = `${result.kind}${result.reason ? `: ${result.reason}` : ''}`;
      clockNote(`Linux stopped (${why})`);
      if (state.cpus > 1) cpusFailed(why);
      write(`${t('Linux выключился')} (${why})`, '33');
      // Not asked to stop: the screen says so, with a button to start again.
      setState({ status: 'error', crashed: true, error: `${t('Linux остановился сам')} (${why}). ${t('Нажми «Ещё раз», чтобы запустить его снова.')}` });
    });
    try { state.cpus = machine.stats?.().cpus || cpus; } catch {}
    setState({ step: t('Загружается…'), memory: machine.memoryMiB || memory });
    await machine.exec('sh', ['-c', 'mkdir -p "$HOME/.local/bin" && cat > "$HOME/.local/bin/codex" && chmod +x "$HOME/.local/bin/codex"'], { input: CODEX_SHIM, timeout: SHELL_TIMEOUT });
    setState({ status: 'running', step: '' });
    clockNote(linuxStats());
    markAlive();
    keepCacheSmall(machine);
    checkEngines();
    // The account's projects on this phone, each as its folder ~/dotop/<name> (phone-files.js).
    attachLinux(machine, bootedFor);
    // What the layer shows or was asked to start while Linux was loading.
    if (layer && !layer.hidden && view === 'terminal' && active === 'shell') openSession('shell').catch(error => write(error.message, '31'));
    for (const session of sessions.values()) if (session.pendingLaunch) { session.pendingLaunch = false; openSession(session.id).catch(error => write(error.message, '31', session.id)); }
  } catch (error) {
    const message = error?.message || String(error);
    write(`${t('Linux не запустился')}: ${t(message)}`, '31');
    if (consoleTail) sessions.get('shell')?.term?.write(`\r\n\x1b[2m${consoleTail.slice(-1500).replace(/\r?\n/g, '\r\n')}\x1b[0m\r\n`);
    const broken = vm;
    vm = null;
    clearAlive();
    if (state.cpus > 1 && !/другой вкладке/.test(message)) cpusFailed(message);
    try { broken?.stop(); } catch {}
    if (/другой вкладке/.test(message)) releaseLock = null;
    setState({ status: 'error', crashed: false, error: message });
  }
}

// On a phone or a tablet the file cache stays small for as long as the Linux runs (CACHE_KEEPER), and heavy
// writers wait for the disk (paceDisk).
function keepCacheSmall(machine) {
  if (!isPhone()) return;
  machine.exec('sh', ['-c', CACHE_KEEPER, 'keeper', String(KEEPER_LIMIT_KIB), PACE_SCRIPT, String(PAUSE_MAX / 1000)], { user: 'root', timeout: SHELL_TIMEOUT }).catch(() => {});
  paceDisk(machine);
}

// What waits to be saved: read four times a second (the worker reports the disks every 500 ms), on a worker's
// timer (clock.js): a hidden page's own would end a pause late. `peak` and the last value go into the mark of a
// running Linux, so the page after a closed one can tell what it was doing. Each pause goes into the journal.
function paceDisk(machine) {
  clockCancel(pace.timer);
  Object.assign(pace, { paused: false, since: 0, busy: false, queued: 0, peak: 0, marked: 0 });
  pace.timer = clockEvery(() => {
    if (vm !== machine) { clockCancel(pace.timer); pace.timer = null; return; }
    pace.queued = machine.disks?.[0]?.memBytes || 0;
    pace.peak = Math.max(pace.peak, pace.queued);
    if (AGENTS.some(id => flows[id].running) && Date.now() - pace.marked > 2000) { pace.marked = Date.now(); markAlive(); }
    if (pace.busy) return;
    const stop = !pace.paused && pace.queued > QUEUE_HIGH;
    const go = pace.paused && (pace.queued < QUEUE_LOW || Date.now() - pace.since > PAUSE_MAX);
    if (!stop && !go) return;
    pace.busy = true;
    pace.paused = stop;
    if (stop) { pace.since = Date.now(); clockNote(`AI paused: ${Math.round(pace.queued / 1048576)} MB wait to be saved`); }
    else clockNote(`AI goes on after ${clockSpan(Date.now() - pace.since)} (${pace.queued < QUEUE_LOW ? 'disk saved' : 'pause too long'})`);
    machine.exec('sh', ['-c', PACE_SCRIPT, 'pace', stop ? 'STOP' : 'CONT'], { user: 'root', timeout: 20000 })
      // A «go on» that did not get through is sent again: a paused program must not stay paused.
      .catch(() => { if (!stop) pace.paused = true; })
      .finally(() => { pace.busy = false; });
  }, 250);
}

// Claude Code or Codex in its tab: its own terminal session, so whatever the shell holds does not matter.
function launch(id) {
  const session = sessionOf(id);
  if (session.pty) { session.term?.focus(); return; }
  session.ended = false;
  if (vm && state.status === 'running') openSession(id).catch(error => write(error.message, '31', id));
  else { session.pendingLaunch = true; drawTab(id); startLinux(); }
}

// A session on its own pty: a login shell, or a program through one (its profile, its PATH).
async function openSession(id) {
  const session = sessionOf(id);
  if (session.pty || session.opening || !vm) return;
  session.opening = true;
  try {
    makeTerm(session);
    if (id === active) refit();
    const size = { cols: session.term?.cols || 80, rows: session.term?.rows || 24 };
    const pty = TOOLS[id].command
      ? await vm.spawn('bash', ['-lc', TOOLS[id].command], { ...size, timeout: SHELL_TIMEOUT, env: ENV })
      : await vm.spawn(undefined, [], { ...size, timeout: SHELL_TIMEOUT, env: ENV });
    session.pty = pty;
    session.ended = false;
    drawTab(id);
    if (id === active) session.term?.focus();
    pty.output.pipeTo(new WritableStream({ write: bytes => { session.term?.write(bytes); watchLinks(session, bytes); } })).catch(() => {});
    pty.ended.catch(() => ({ type: 'lost' })).then(() => {
      if (session.pty !== pty) return;
      session.pty = null;
      session.ended = true;
      if (id === 'shell' && vm) write(t('Сеанс закончен. Нажми Enter, чтобы открыть новый.'));
      if (id === 'shell') { const again = session.term?.onData(() => { again.dispose(); if (vm && !session.pty) openSession('shell').catch(error => write(error.message, '31')); }); }
      drawTab(id);
      // A sign-in may have happened: the dotop agent learns what it can run now.
      checkEngines(true);
    });
  } finally {
    session.opening = false;
  }
}

export async function stopLinux({ again = false } = {}) {
  const running = vm;
  vm = null;
  attachLinux(null);
  for (const session of sessions.values()) { session.pty = null; session.pendingLaunch = false; }
  for (const id of AGENTS) if (flows[id].running) cancelFlow(id);
  if (running) {
    setState({ status: 'loading', step: t('Сохраняю диск…') });
    await flushProjects();
    await running.sync().catch(() => {});
    try { running.stop(); } catch {}
    write(again ? t('Linux выключен.') : t('Linux выключен. Нажми Enter, чтобы включить.'));
  }
  clearAlive();
  releaseLock?.();
  releaseLock = null;
  setState({ status: 'off', step: '' });
}

async function wipeLinux() {
  if (!confirm(t('Стереть диск Linux в этом браузере? Пропадут файлы, установленные программы и входы в Claude Code и Codex. Проекты dotop останутся.'))) return;
  await stopLinux();
  try {
    info ||= await api('GET', '/api/linux');
    sdk ||= await import(info.sdk);
    await sdk.resetDataDisk({ name: diskName(), version: DISK_VERSION, backend: 'idb' });
    saveEngines(null);
    for (const id of AGENTS) setFlow(id, { step: 'idle' });
    write(t('Диск Linux стёрт.'));
  } catch (error) { write(`${t('Не получилось стереть диск')}: ${error.message}`, '31'); }
}

// Leaving the page: the disk's last writes are saved, and the person closed it, so its mark goes. Hidden (another
// app, the screen off): the disk is saved and the mark says the page was not in front. Back: the screen is kept
// on again while an agent connects.
addEventListener('pagehide', () => { flushProjects(); vm?.sync?.().catch(() => {}); leaving = true; clearAlive(); });
addEventListener('pageshow', event => { if (event.persisted) { leaving = false; markAlive(); } });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { flushProjects(); vm?.sync?.().catch(() => {}); }
  markAlive();
  keepAwake();
});
