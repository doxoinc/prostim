// Linux in this browser: a real Linux kernel compiled to WebAssembly (unkernel), whose aarch64 programs run in its
// emulator. The page boots it in a worker, keeps its disk in IndexedDB and reaches the network through the dotop
// server (server/wisp.mjs), which carries the connections to the AI providers, git hosts and package registries.
// The person gets a terminal, and Claude Code and Codex run in it as they are: the Linux downloads them from
// Anthropic and OpenAI, and the person signs in to their own account there. TLS ends inside the Linux, so the
// sign-in never passes the server in the clear and never leaves this browser.
//
// The SDK, kernel and image come from the dotop server (server/linux.mjs, GET /api/linux); the file is loaded
// only when someone opens Linux.
import { icon } from './icons.js';
import { translateText } from './i18n.js';

const MEMORY_KEY = 'dotop-linux-memory';
export const LINUX_MEMORY = [512, 1024, 2048];
// The disk grows as it is written, up to this size; only the blocks written are stored.
const DISK_SIZE = 8 * 1024 * 1024 * 1024;
const DISK_VERSION = 'v1';
// Boot ends when the guest's terminal server answers; a phone takes longer than a computer.
const SHELL_TIMEOUT = 180000;

const state = { status: 'off', step: '', error: '', memory: 0 };
const listeners = new Set();
let options = null;
let info = null;
let sdk = null;
let vm = null;
let shell = null;
let term = null;
let fit = null;
let layer = null;
let releaseLock = null;
let ctrl = false;
let queued = '';
let consoleTail = '';
let lastLink = '';

const t = text => translateText(text);
const isPhone = () => /iPhone|iPad|iPod|Android/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function linuxState() { return { ...state }; }
export function onLinuxChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }
function setState(change) {
  Object.assign(state, change);
  const status = layer?.querySelector('.linux-status');
  if (status) status.textContent = statusText();
  layer?.classList.toggle('running', state.status === 'running');
  for (const listener of listeners) { try { listener(linuxState()); } catch {} }
}
function statusText() {
  if (state.status === 'running') return t(`Работает · ${state.memory} МБ памяти`);
  if (state.status === 'loading') return state.step;
  if (state.status === 'error') return t('Не запустился');
  return t('Выключен');
}

// The memory the Linux gets: a phone's browser closes a tab that takes too much, so phones start smaller.
export function linuxMemory() {
  const saved = Number(localStorage.getItem(MEMORY_KEY));
  return LINUX_MEMORY.includes(saved) ? saved : isPhone() ? 1024 : 2048;
}
export function setLinuxMemory(mib) { if (LINUX_MEMORY.includes(mib)) localStorage.setItem(MEMORY_KEY, String(mib)); }

// Each account on this browser has a disk of its own: its files, its installed programs, its sign-ins.
const diskName = () => `dotop-linux-${options?.accountId || 'guest'}`;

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

/* The layer */

function keySequence(name) {
  const app = term?.modes?.applicationCursorKeysMode;
  const arrows = { up: 'A', down: 'B', right: 'C', left: 'D' };
  if (arrows[name]) return `\x1b${app ? 'O' : '['}${arrows[name]}`;
  return { esc: '\x1b', tab: '\t' }[name] ?? name;
}

function buildLayer() {
  layer = document.createElement('div');
  layer.className = 'linux-layer';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-label', 'Linux');
  const keys = [['esc', 'Esc'], ['tab', 'Tab'], ['ctrl', 'Ctrl'], ['up', '↑'], ['down', '↓'], ['left', '←'], ['right', '→'], ['|', '|'], ['/', '/'], ['-', '-'], ['~', '~']];
  layer.innerHTML = `<div class="linux-bar"><button class="linux-icon" data-linux="hide" aria-label="Свернуть">${icon('chevronDown')}</button><span class="linux-title"><b>Linux</b><small class="linux-status"></small></span><button class="linux-btn" data-linux="claude">Claude Code</button><button class="linux-btn" data-linux="codex">Codex</button><button class="linux-icon" data-linux="menu" aria-label="Ещё" aria-expanded="false">${icon('more')}</button></div>`
    + `<div class="linux-menu" hidden><p class="linux-menu-title">Память Linux</p><div class="linux-memory">${LINUX_MEMORY.map(mib => `<button data-linux="memory" data-mib="${mib}">${mib} МБ</button>`).join('')}</div><p class="linux-menu-hint">Больше памяти — быстрее большие программы, но телефон может закрыть вкладку. Действует после перезапуска.</p><button data-linux="paste">${icon('doc')} Вставить</button><button data-linux="copy">${icon('file')} Скопировать экран</button><button data-linux="restart">${icon('refresh')} Перезапустить</button><button data-linux="stop">${icon('pause')} Выключить</button><button class="danger" data-linux="wipe">${icon('trash')} Стереть диск Linux</button></div>`
    + `<div class="linux-term" translate="no"></div><div class="linux-link" hidden><span></span><button class="linux-btn" data-linux="open-link">Открыть</button><button class="linux-btn" data-linux="copy-link">Скопировать</button></div>`
    + `<div class="linux-keys">${keys.map(([name, label]) => `<button data-key="${name}" aria-label="${label}">${label}</button>`).join('')}<button data-linux="paste">Вставить</button></div>`;
  document.body.append(layer);
  // The keys of the bar and its buttons never take the focus from the terminal, so the keyboard stays open.
  layer.addEventListener('pointerdown', event => { if (event.target.closest('.linux-keys button, .linux-bar button')) event.preventDefault(); });
  layer.addEventListener('click', onClick);
  // The site's own shortcuts stay out of the terminal.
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
  setState({});
}

function refit() {
  if (!term || !fit || layer?.hidden) return;
  try { fit.fit(); } catch { return; }
  shell?.resize?.(term.cols, term.rows);
  vm?.resize?.(term.cols, term.rows);
}

async function onClick(event) {
  const key = event.target.closest('[data-key]');
  if (key) {
    if (key.dataset.key === 'ctrl') { ctrl = !ctrl; key.classList.toggle('on', ctrl); return; }
    send(keySequence(key.dataset.key));
    return;
  }
  const button = event.target.closest('[data-linux]');
  if (!button) return;
  const action = button.dataset.linux;
  const menu = layer.querySelector('.linux-menu');
  if (action !== 'menu' && action !== 'memory') closeMenu();
  if (action === 'hide') hideLinux();
  else if (action === 'menu') {
    menu.hidden = !menu.hidden;
    layer.querySelector('[data-linux="menu"]').setAttribute('aria-expanded', String(!menu.hidden));
    markMemory();
  } else if (action === 'memory') { setLinuxMemory(Number(button.dataset.mib)); markMemory(); }
  else if (action === 'claude') run('claude');
  else if (action === 'codex') run('codex');
  else if (action === 'paste') {
    try { const text = await navigator.clipboard.readText(); if (text) term?.paste(text); } catch { write(t('Браузер не дал прочитать буфер обмена: удержи палец на терминале и выбери «Вставить».')); }
    term?.focus();
  } else if (action === 'copy') copyText(screenText(), 'Экран скопирован');
  else if (action === 'open-link') { if (lastLink) window.open(lastLink, '_blank', 'noopener'); }
  else if (action === 'copy-link') copyText(lastLink, 'Ссылка скопирована');
  else if (action === 'restart') { await stopLinux(); await startLinux(); }
  else if (action === 'stop') await stopLinux();
  else if (action === 'wipe') await wipeLinux();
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
  const status = layer?.querySelector('.linux-status');
  if (!status) return;
  status.textContent = text;
  clearTimeout(note.timer);
  note.timer = setTimeout(() => setState({}), 2500);
}

// A line from dotop in the terminal, dimmed, not the guest's.
function write(text, tone = '2') {
  term?.write(`\r\n\x1b[${tone}m${text}\x1b[0m\r\n`);
}

function send(data) {
  if (!data) return;
  if (ctrl && data.length === 1) {
    const code = data.toUpperCase().charCodeAt(0);
    if (code >= 64 && code <= 95) data = String.fromCharCode(code - 64);
    ctrl = false;
    layer?.querySelector('[data-key="ctrl"]')?.classList.remove('on');
  }
  if (shell) shell.write(data).catch(() => {});
}

// Claude Code or Codex: typed into the shell, so the person sees what runs.
function run(command) {
  term?.focus();
  if (shell && state.status === 'running') send(`${command}\r`);
  else { queued = `${command}\r`; if (state.status !== 'loading') startLinux(); }
}

// Links in what the programs print (a sign-in page, a device code page): a phone cannot select them in a
// terminal, so the last one is offered as a button. OSC 8 links carry the whole address even when the text wraps.
const decoder = new TextDecoder();
let pending = '';
function watchLinks(bytes) {
  pending = (pending + decoder.decode(bytes, { stream: true })).slice(-8192);
  // Full-screen programs place text with cursor moves instead of spaces: each escape is a gap between words.
  const plain = pending
    .replace(/\x1b\]8;[^;\x07\x1b]*;([^\x07\x1b]*)(?:\x07|\x1b\\)/g, ' $1 ')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, ' ')
    .replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, ' ');
  let found = '';
  for (const match of plain.matchAll(/https:\/\/[^\s"'<>\x00-\x1f]{8,}/g)) found = match[0].replace(/[.,;:!?)\]}]+$/, '');
  if (found && found !== lastLink) {
    lastLink = found;
    const row = layer?.querySelector('.linux-link');
    if (row) { row.hidden = false; row.querySelector('span').textContent = found.replace(/^https:\/\//, ''); layer.place?.(); }
  }
}

async function makeTerminal() {
  if (term) return;
  if (!document.querySelector('link[data-linux-css]')) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = info.terminal.css;
    css.dataset.linuxCss = '';
    document.head.append(css);
  }
  const [{ Terminal }, { FitAddon }] = await Promise.all([import(info.terminal.module), import(info.terminal.fit)]);
  term = new Terminal({
    cursorBlink: true,
    fontSize: isPhone() ? 12 : 14,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    scrollback: 5000,
    theme: { background: '#0b0d12', foreground: '#e6e8ee', cursor: '#c9b8ff', selectionBackground: '#3b3366' },
    // Links (OSC 8 from Claude Code and Codex) open in a new tab, without the default confirm.
    linkHandler: { activate: (event, text) => window.open(text, '_blank', 'noopener'), allowNonHttpProtocols: false }
  });
  fit = new FitAddon();
  term.loadAddon(fit);
  term.open(layer.querySelector('.linux-term'));
  term.onData(data => send(data));
  term.onBinary(data => { if (shell) shell.write(Uint8Array.from(data, char => char.charCodeAt(0) & 255)).catch(() => {}); });
  layer.place();
}

/* The machine */

// Open the layer and start Linux if it is not running. `api(method, path)` is the site's fetch helper.
export async function openLinux(settings) {
  options = { ...options, ...settings };
  if (!layer) buildLayer();
  layer.hidden = false;
  document.documentElement.classList.add('linux-open');
  layer.place();
  try {
    info ||= await options.api('GET', '/api/linux');
    await makeTerminal();
  } catch (error) {
    setState({ status: 'error', error: error.message });
    layer.querySelector('.linux-term').textContent = t(error.message || 'Не получилось загрузить терминал');
    return;
  }
  refit();
  term.focus();
  if (state.status === 'off' || state.status === 'error') startLinux();
}

export function hideLinux() {
  if (!layer) return;
  layer.hidden = true;
  closeMenu();
  document.documentElement.classList.remove('linux-open');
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

export async function startLinux() {
  if (state.status === 'loading' || state.status === 'running') return;
  setState({ status: 'loading', step: t('Готовлю Linux…'), error: '' });
  consoleTail = '';
  try {
    info ||= await options.api('GET', '/api/linux');
    sdk ||= await import(info.sdk);
    const support = await sdk.checkSupport();
    if (!support.ok) throw new Error(`${t('Этот браузер не запускает Linux: нужен Safari 27, свежий Chrome или Firefox.')} (${support.problems.join('; ')})`);
    releaseLock ||= await takeDisk();
    navigator.storage?.persist?.().catch(() => {});
    const memory = linuxMemory();
    const size = term ? { cols: term.cols, rows: term.rows } : { cols: 80, rows: 24 };
    write(t('Запускаю Linux в этом браузере…'));
    vm = await sdk.createKernel({
      worker: true,
      distro: new URL(info.image, location.href).href,
      memoryMiB: memory,
      memoryFallbackMiB: LINUX_MEMORY.filter(mib => mib < memory).reverse(),
      disks: [{ kind: 'data', template: 'bundled', backend: 'idb', name: diskName(), version: DISK_VERSION, size: DISK_SIZE }],
      net: { kind: 'net', backend: { kind: 'wisp', servers: `${location.origin.replace(/^http/, 'ws')}${info.wisp}` } },
      consoleSize: size,
      onProgress: progress => {
        if (progress.stage === 'download' && progress.total) setState({ step: `${t('Ядро')} ${Math.round(progress.loaded / 1048576)} / ${Math.round(progress.total / 1048576)} ${t('МБ')}` });
        else if (progress.stage === 'compile') setState({ step: t('Собираю ядро…') });
        else if (progress.stage === 'memory') setState({ step: t('Выделяю память…') });
        else if (progress.stage === 'start') setState({ step: t('Загружается…') });
      },
      onDiskError: (index, error) => write(`${t('Диск Linux не сохранил изменения')}: ${error?.message || error}`, '33'),
      log: message => console.debug('[linux]', message)
    });
    const consoleDecoder = new TextDecoder();
    vm.onOutput(bytes => { consoleTail = (consoleTail + consoleDecoder.decode(bytes, { stream: true })).slice(-4000); });
    vm.exited.then(result => {
      if (!vm) return;
      vm = null;
      shell = null;
      write(`${t('Linux выключился')} (${result.kind}${result.reason ? `: ${result.reason}` : ''})`, '33');
      setState({ status: 'off' });
    });
    setState({ step: t('Загружается…'), memory: vm.memoryMiB || memory });
    await vm.exec('sh', ['-c', 'mkdir -p "$HOME/.local/bin" && cat > "$HOME/.local/bin/codex" && chmod +x "$HOME/.local/bin/codex"'], { input: CODEX_SHIM, timeout: SHELL_TIMEOUT });
    await openShell();
    setState({ status: 'running', step: '' });
    if (queued) { send(queued); queued = ''; }
  } catch (error) {
    const message = error?.message || String(error);
    write(`${t('Linux не запустился')}: ${t(message)}`, '31');
    if (consoleTail) term?.write(`\r\n\x1b[2m${consoleTail.slice(-1500).replace(/\r?\n/g, '\r\n')}\x1b[0m\r\n`);
    const broken = vm;
    vm = null;
    shell = null;
    try { broken?.stop(); } catch {}
    if (/другой вкладке/.test(message)) releaseLock = null;
    setState({ status: 'error', error: message });
  }
}

// A login shell on its own terminal; when it ends, Enter opens a new one.
async function openShell() {
  const current = await vm.spawn(undefined, [], { cols: term?.cols || 80, rows: term?.rows || 24, timeout: SHELL_TIMEOUT, env: { LANG: 'C.UTF-8', COLORTERM: 'truecolor' } });
  shell = current;
  current.output.pipeTo(new WritableStream({ write: bytes => { term?.write(bytes); watchLinks(bytes); } })).catch(() => {});
  current.ended.then(() => {
    if (shell !== current || !vm) return;
    shell = null;
    write(t('Сеанс закончен. Нажми Enter, чтобы открыть новый.'));
    const again = term?.onData(() => { again.dispose(); if (vm && !shell) openShell().catch(error => write(error.message, '31')); });
  });
}

export async function stopLinux() {
  const running = vm;
  vm = null;
  shell = null;
  queued = '';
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
    sdk ||= await import(info.sdk);
    await sdk.resetDataDisk({ name: diskName(), version: DISK_VERSION, backend: 'idb' });
    write(t('Диск Linux стёрт.'));
  } catch (error) { write(`${t('Не получилось стереть диск')}: ${error.message}`, '31'); }
}

// Leaving the page: the disk's last writes are saved.
addEventListener('pagehide', () => { vm?.sync?.().catch(() => {}); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') vm?.sync?.().catch(() => {}); });
