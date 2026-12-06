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

const MEMORY_KEY = 'dotop-linux-memory';
export const LINUX_ENGINES_KEY = 'dotop-linux-engines';
export const LINUX_MEMORY = [512, 1024, 2048];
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
    login: 'codex login --device-auth', logout: 'codex logout', dirs: '"$HOME/.local/share/codex.part" "$HOME/.local/share/codex"',
    about: 'Агент OpenAI для кода. Вход — аккаунт ChatGPT: выбери «Sign in with Device Code».', start: 'Запустить Codex'
  }
};
const AGENTS = ['claude', 'codex'];

const state = { status: 'off', step: '', error: '', memory: 0 };
const listeners = new Set();
const sessions = new Map();
// The «Подключить» of each agent: where it is (idle, busy, code, error) and what it shows.
const flows = Object.fromEntries(AGENTS.map(id => [id, { step: 'idle', text: '', error: '', link: '', code: '', pty: null, abort: null, drawn: '' }]));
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

const t = text => translateText(text);
const isPhone = () => /iPhone|iPad|iPod|Android/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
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
  if (state.status === 'running') return t(`Работает · ${state.memory} МБ памяти`);
  if (state.status === 'loading') return state.step;
  if (state.status === 'error') return t('Не запустился');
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
    alert.querySelector('span').textContent = state.status === 'error' ? `${t('Linux не запустился')}: ${t(state.error)}` : '';
  }
  for (const id of Object.keys(TOOLS)) drawTab(id);
  for (const id of AGENTS) drawEngine(id);
}

// The memory the Linux gets: a phone's browser closes a tab that takes too much, so phones start smaller.
export function linuxMemory() {
  const saved = Number(localStorage.getItem(MEMORY_KEY));
  return LINUX_MEMORY.includes(saved) ? saved : isPhone() ? 1024 : 2048;
}
export function setLinuxMemory(mib) { if (LINUX_MEMORY.includes(mib)) localStorage.setItem(MEMORY_KEY, String(mib)); }

// Each account on this browser has a disk of its own: its files, its installed programs, its sign-ins.
const diskName = () => `dotop-linux-${options.accountId || 'guest'}`;

// Codex for this Linux. The first call downloads OpenAI's own build for linux-arm64, the npm package that
// `npm install -g @openai/codex` installs on such a machine, into ~/.local/share/codex; later calls run it.
// Deleting that folder fetches the newest one. (Claude Code has a shim of its own in the image.)
const CODEX_SHIM = `#!/bin/sh
# dotop: Codex for this Linux. The first call downloads OpenAI's build for linux-arm64 from the npm registry
# (@openai/codex) into ~/.local/share/codex; later calls run it. Delete that folder to get the newest one.
home="$HOME/.local/share/codex"
if [ ! -x "$home/bin/codex" ]; then
  echo "dotop: downloading Codex from OpenAI's npm package..." >&2
  meta=$(curl -fsSL https://registry.npmjs.org/@openai/codex/latest) || { echo "dotop: registry.npmjs.org is not reachable" >&2; exit 127; }
  ver=$(printf '%s' "$meta" | grep -o '@openai/codex@[0-9][0-9A-Za-z.+-]*-linux-arm64' | head -n 1 | sed 's/.*codex@//')
  [ -n "$ver" ] || { echo "dotop: no Codex build for linux-arm64" >&2; exit 127; }
  tmp="$home.part"
  rm -rf "$tmp" && mkdir -p "$tmp"
  curl -fL --progress-bar "https://registry.npmjs.org/@openai/codex/-/codex-$ver.tgz" | tar -xz -C "$tmp" --strip-components=3 package/vendor/aarch64-unknown-linux-musl
  [ -x "$tmp/bin/codex" ] || { rm -rf "$tmp"; echo "dotop: the download did not finish, try again" >&2; exit 127; }
  rm -rf "$home" && mv "$tmp" "$home"
  echo "dotop: Codex $ver is ready" >&2
fi
PATH="$home/codex-path:$PATH" exec "$home/bin/codex" "$@"
`;

// Whether Claude Code and Codex are installed and signed in, one line each: «claude <version|-> <1|0>».
// It never installs anything: a program that is not there yet is «-».
const ENGINES_SCRIPT = `c="$HOME/.local/bin/claude"; x="$HOME/.local/share/codex/bin/codex"
if [ -x "$c" ]; then v=$("$c" --version 2>/dev/null | head -n 1 | cut -d ' ' -f 1); s=$("$c" auth status 2>/dev/null | tr -d ' \\n'); case "$s" in *'"loggedIn":true'*) l=1 ;; *) l=0 ;; esac; echo "claude \${v:--} $l"; else echo "claude - 0"; fi
if [ -x "$x" ]; then v=$("$x" --version 2>/dev/null | awk '{print $NF}'); s=$("$x" login status 2>&1); case "$s" in *[Nn]'ot logged in'*) l=0 ;; *[Ll]'ogged in'*) l=1 ;; *) l=0 ;; esac; echo "codex \${v:--} $l"; else echo "codex - 0"; fi`;

// Models a task can ask Claude Code for: its aliases always mean the newest model of each kind.
const CLAUDE_MODELS = [
  { id: 'fable', name: 'Fable', note: 'самая сильная' },
  { id: 'opus', name: 'Opus', note: 'сильная, для сложных задач' },
  { id: 'sonnet', name: 'Sonnet', note: 'быстрее, для обычных задач' },
  { id: 'haiku', name: 'Haiku', note: 'быстрая, для простых задач' }
];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODEL_ID = /^[A-Za-z0-9][\w.:-]{0,63}$/;
// Codex keeps the models of the account in models_cache.json, with the levels of reasoning each one has.
export function codexModels(cache) {
  return (Array.isArray(cache?.models) ? cache.models : [])
    .filter(item => item && item.visibility !== 'hide' && MODEL_ID.test(String(item.slug || '')))
    .sort((left, right) => (left.priority ?? 99) - (right.priority ?? 99))
    .slice(0, 12)
    .map(item => ({ id: item.slug, name: String(item.display_name || item.slug).slice(0, 40), efforts: (item.supported_reasoning_levels || []).map(level => level?.effort).filter(level => EFFORTS.includes(level)) }));
}

// What the dotop agent of this phone may offer the site: kept per account in this browser (phone.js reads it).
export function linuxEngines(accountId) {
  try { return JSON.parse(localStorage.getItem(LINUX_ENGINES_KEY) || '{}')[accountId] || null; } catch { return null; }
}
function saveEngines(found) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(LINUX_ENGINES_KEY) || '{}'); } catch {}
  const before = JSON.stringify({ ...all[options.accountId], at: 0 });
  if (found) all[options.accountId] = found; else delete all[options.accountId];
  localStorage.setItem(LINUX_ENGINES_KEY, JSON.stringify(all));
  if (before !== JSON.stringify({ ...found, at: 0 })) dispatchEvent(new CustomEvent('dotop-linux-engines'));
}
export async function checkEngines() {
  if (!vm || state.status !== 'running' || !options.accountId) return linuxEngines(options.accountId);
  try {
    const { stdout } = await vm.exec('sh', ['-c', ENGINES_SCRIPT], { timeout: 60000 });
    const found = { at: Date.now() };
    for (const line of stdout.split('\n')) {
      const [name, version, signed] = line.trim().split(' ');
      if (name === 'claude' || name === 'codex') found[name] = { installed: version !== '-', version: version === '-' ? '' : version, signedIn: signed === '1' };
    }
    if (found.claude?.signedIn) Object.assign(found.claude, { models: CLAUDE_MODELS, efforts: EFFORTS });
    if (found.codex?.signedIn) {
      const cache = await vm.exec('sh', ['-c', 'cat "$HOME/.codex/models_cache.json" 2>/dev/null'], { timeout: 30000 }).catch(() => null);
      let parsed = null;
      try { parsed = JSON.parse(cache?.stdout || 'null'); } catch {}
      Object.assign(found.codex, { models: codexModels(parsed), efforts: ['low', 'medium', 'high'] });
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
    + `<div class="linux-menu" hidden><p class="linux-menu-title">Память Linux</p><div class="linux-memory">${LINUX_MEMORY.map(mib => `<button data-linux="memory" data-mib="${mib}">${mib} МБ</button>`).join('')}</div><p class="linux-menu-hint">Больше памяти — быстрее большие программы, но телефон может закрыть вкладку. Действует после перезапуска.</p><button data-linux="copy">${icon('file')} Скопировать экран</button><button data-linux="restart">${icon('refresh')} Перезапустить</button><button data-linux="stop">${icon('pause')} Выключить</button><button class="danger" data-linux="wipe">${icon('trash')} Стереть диск Linux</button></div></header>`
    + `<div class="linux-home"><div class="linux-hero"><h2>Claude Code и Codex на этом телефоне</h2><p>Настоящие агенты для кода работают в Linux прямо в этом браузере. Подключи свой аккаунт — и задачи из ИИ-мира пойдут через них.</p></div><p class="linux-alert" hidden>${icon('flag')}<span></span><button class="linux-chip" data-linux="retry">Ещё раз</button></p>${AGENTS.map(engineCard).join('')}<p class="linux-home-foot">${icon('lock')} Вход и файлы остаются в этом браузере — dotop их не видит.</p></div>`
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
  if (flow.step === 'code' && id === 'claude') {
    return { key: `code|${flow.link}`, html: `<ol class="linux-steps"><li><b>1</b><span>Войди в аккаунт Claude на странице Anthropic.</span></li><li><b>2</b><span>Скопируй код, который покажет страница, и вставь сюда.</span></li></ol><button class="btn btn-ghost btn-block" data-linux="open-login" data-engine="${id}">${icon('external')} Открыть вход Claude</button><form class="linux-code-form" data-engine="${id}"><input name="code" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" translate="no" placeholder="Код со страницы Claude" aria-label="Код со страницы Claude" required><button class="btn btn-primary">Готово</button></form><button class="linux-chip" data-linux="cancel" data-engine="${id}">Отмена</button>` };
  }
  if (flow.step === 'code') {
    return { key: `code|${flow.link}|${flow.code}`, html: `<p class="linux-hint">Открой страницу OpenAI, войди в ChatGPT и введи этот код:</p><p class="linux-devcode" translate="no">${escapeHtml(flow.code)}</p><button class="btn btn-primary btn-block" data-linux="open-login" data-engine="${id}" data-copy="1">${icon('external')} Скопировать код и открыть</button><p class="linux-progress"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span>Жду, пока ты войдёшь. Код действует 15 минут.</span></p><button class="linux-chip" data-linux="cancel" data-engine="${id}">Отмена</button>` };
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
  setFlow(id, { step: 'busy', text: t('Запускаю Linux…'), error: '' });
  try {
    await ensureLinux();
    let status = (await checkEngines())?.[id];
    if (!status?.installed && !flow.cancelled) {
      setFlow(id, { text: t(`Скачиваю ${tool.title}…`) });
      await install(id);
      status = (await checkEngines())?.[id];
      if (!status?.installed) throw new Error(t(`${tool.title} не скачался — попробуй ещё раз`));
    }
    if (!status.signedIn && !flow.cancelled) {
      setFlow(id, { text: t('Открываю вход…') });
      const ended = await signIn(id);
      status = (await checkEngines())?.[id];
      if (!status?.signedIn && !flow.cancelled) throw new Error(ended ? `${t('Вход не завершился')}: ${ended}` : t('Вход не завершился — попробуй ещё раз'));
    }
    setFlow(id, { step: 'idle' });
  } catch (error) {
    setFlow(id, flow.cancelled ? { step: 'idle' } : { step: 'error', error: error.message || String(error) });
  } finally {
    flow.running = false;
    flow.pty = null;
    flow.abort = null;
    drawEngine(id);
  }
}

// The download: the first call of the program installs it (the image's shim for Claude Code, ours for Codex).
// Its folder grows as it downloads, which is the progress.
async function install(id) {
  const tool = TOOLS[id];
  const flow = flows[id];
  flow.abort = new AbortController();
  const watch = setInterval(async () => {
    const size = await vm?.exec('sh', ['-c', `du -smc ${tool.dirs} 2>/dev/null | tail -n 1 | cut -f 1`], { timeout: 20000 }).catch(() => null);
    const mb = Number(size?.stdout.trim()) || 0;
    if (mb && flow.step === 'busy' && flow.running) setFlow(id, { text: `${t(`Скачиваю ${tool.title}`)} · ${mb} ${t('МБ')}` });
  }, 3000);
  try {
    const result = await vm.exec('bash', ['-lc', `${tool.command} --version`], { timeout: INSTALL_TIMEOUT, signal: flow.abort.signal, env: ENV });
    if (result.exitCode !== 0) throw new Error(`${t('Не получилось скачать')}: ${lastLine(result.stderr || result.stdout) || result.exitCode}`);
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
  await checkEngines();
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
  if (action !== 'menu' && action !== 'memory') closeMenu();
  if (action === 'hide') hideLinux();
  else if (action === 'view') setView(view === 'home' ? 'terminal' : 'home');
  else if (action === 'menu') {
    menu.hidden = !menu.hidden;
    layer.querySelector('[data-linux="menu"]').setAttribute('aria-expanded', String(!menu.hidden));
    markMemory();
  } else if (action === 'memory') { setLinuxMemory(Number(button.dataset.mib)); markMemory(); }
  else if (action === 'connect') connect(engine);
  else if (action === 'cancel') cancelFlow(engine);
  else if (action === 'logout') logout(engine);
  else if (action === 'open-login') {
    const flow = flows[engine];
    if (button.dataset.copy && flow.code) navigator.clipboard?.writeText(flow.code).catch(() => {});
    if (flow.link) window.open(flow.link, '_blank', 'noopener');
  } else if (action === 'open-tool') { active = engine; await setView('terminal'); launch(engine); }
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
  else if (action === 'open-link') { const link = sessions.get(active)?.link; if (link) window.open(link, '_blank', 'noopener'); }
  else if (action === 'copy-link') copyText(sessions.get(active)?.link, 'Ссылка скопирована');
  else if (action === 'copy-code') copyText(sessions.get(active)?.code, 'Код скопирован');
  else if (action === 'restart') { await stopLinux(); await startLinux(); }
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

function screenText() {
  const term = sessions.get(active)?.term;
  if (!term) return '';
  const buffer = term.buffer.active;
  const lines = [];
  for (let row = Math.max(0, buffer.length - 400); row < buffer.length; row += 1) lines.push(buffer.getLine(row)?.translateToString(true) ?? '');
  return lines.join('\n').replace(/\n+$/, '');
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
    theme: { background: '#0b0d12', foreground: '#e6e8ee', cursor: '#c9b8ff', selectionBackground: '#3b3366' },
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
  await setView(wanted || view);
  layer.place();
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
  setState({ status: 'loading', step: t('Готовлю Linux…'), error: '' });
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
    vm = await sdk.createKernel({
      worker: true,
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
      onDiskError: (index, error) => write(`${t('Диск Linux не сохранил изменения')}: ${error?.message || error}`, '33'),
      log: message => console.debug('[linux]', message)
    });
    const machine = vm;
    const consoleDecoder = new TextDecoder();
    machine.onOutput(bytes => { consoleTail = (consoleTail + consoleDecoder.decode(bytes, { stream: true })).slice(-4000); });
    machine.exited.then(result => {
      if (vm !== machine) return;
      vm = null;
      for (const session of sessions.values()) { if (session.pty) session.ended = true; session.pty = null; }
      write(`${t('Linux выключился')} (${result.kind}${result.reason ? `: ${result.reason}` : ''})`, '33');
      setState({ status: 'off' });
    });
    setState({ step: t('Загружается…'), memory: machine.memoryMiB || memory });
    await machine.exec('sh', ['-c', 'mkdir -p "$HOME/.local/bin" && cat > "$HOME/.local/bin/codex" && chmod +x "$HOME/.local/bin/codex"'], { input: CODEX_SHIM, timeout: SHELL_TIMEOUT });
    setState({ status: 'running', step: '' });
    checkEngines();
    // What the layer shows or was asked to start while Linux was loading.
    if (layer && !layer.hidden && view === 'terminal' && active === 'shell') openSession('shell').catch(error => write(error.message, '31'));
    for (const session of sessions.values()) if (session.pendingLaunch) { session.pendingLaunch = false; openSession(session.id).catch(error => write(error.message, '31', session.id)); }
  } catch (error) {
    const message = error?.message || String(error);
    write(`${t('Linux не запустился')}: ${t(message)}`, '31');
    if (consoleTail) sessions.get('shell')?.term?.write(`\r\n\x1b[2m${consoleTail.slice(-1500).replace(/\r?\n/g, '\r\n')}\x1b[0m\r\n`);
    const broken = vm;
    vm = null;
    try { broken?.stop(); } catch {}
    if (/другой вкладке/.test(message)) releaseLock = null;
    setState({ status: 'error', error: message });
  }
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
      checkEngines();
    });
  } finally {
    session.opening = false;
  }
}

export async function stopLinux() {
  const running = vm;
  vm = null;
  for (const session of sessions.values()) { session.pty = null; session.pendingLaunch = false; }
  for (const id of AGENTS) if (flows[id].running) cancelFlow(id);
  if (running) {
    setState({ status: 'loading', step: t('Сохраняю диск…') });
    await running.sync().catch(() => {});
    try { running.stop(); } catch {}
    write(t('Linux выключен.'));
  }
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

// Leaving the page: the disk's last writes are saved.
addEventListener('pagehide', () => { vm?.sync?.().catch(() => {}); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') vm?.sync?.().catch(() => {}); });
