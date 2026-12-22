// A phone or tablet as a computer of its own: the page itself is the agent. It links the browser as a device
// (POST /api/devices/phone), keeps the agent's channel to the site open while the page is open, keeps the
// projects' files in the browser (IndexedDB) and runs the AI's loop here — the model is reached through the
// dotop cloud (Claude, GPT, DeepSeek, Gemini or the person's own key), the code the AI writes runs in a sandbox
// (runner.html: JavaScript, Python through Pyodide). The site sees it as any other computer: tasks, chats,
// files, questions, previews of the folder as a site.
//
// It works while the page is open and the screen is on: Safari puts a hidden page to sleep. The lock screen
// (lock.js) keeps the screen on and the page safe from a pocket; the mini window (mini.js) keeps the page running
// when the person leaves Safari, and what a task waits on counts its time on a worker (clock.js), as Safari slows
// a hidden page's own timers. Files stay as long as the browser keeps the site's storage: on an iPhone that is for
// good when dotop is on the Home Screen.

import { clockLater, clockEvery, clockCancel, clockSleep, clockNote, clockSpan } from './clock.js';
import { metaGet, metaSet, cleanPath, scanProject, getRecord, putRecord, deleteRecord, isFileRecord, hiddenPath, projectRange, idb, forgetProject, projectsChanged, projectFolder, mountedRoot, startCheckpoint, finishCheckpoint, revertCheckpoint, forgetCheckpoints } from './phone-files.js';

export const PHONE_KEY = 'dotop-phone';
const PHONE_VERSION_FALLBACK = '0.23.0';
const PHONE_STEPS = 120;
const PHONE_OUTPUT = 60000;
const PHONE_TEXT_LIMIT = 2 * 1024 * 1024;
const PHONE_HISTORY = 320000;
const PHONE_TYPES = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', wasm: 'application/wasm', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf' };
const PHONE_CHAT_NAMES = { deepseek: 'DeepSeek', gemini: 'Gemini', custom: 'Своя модель' };

const phone = { linked: false, running: false, online: false, owner: '', deviceId: '', token: '', error: '', version: '', cloud: null, workspaces: [], abort: null, wake: null, heardAt: 0, listeners: new Set(), tasks: new Map(), queues: new Map(), name: '', gen: 0 };

const phoneStore = () => globalThis.localStorage;
// The links of this browser, one per account: a phone shared by two accounts keeps their projects apart.
function phoneLinks() {
  try { const links = JSON.parse(phoneStore()?.getItem(PHONE_KEY) || '{}'); return links && typeof links === 'object' && !Array.isArray(links) ? links : {}; } catch { return {}; }
}
function phoneSaveLink(owner, link) {
  const links = phoneLinks();
  if (link) links[owner] = link; else delete links[owner];
  try { phoneStore()?.setItem(PHONE_KEY, JSON.stringify(links)); } catch {}
}
const phoneSleep = ms => new Promise(resolve => { phone.wake = resolve; clockLater(resolve, ms); });
const phoneClip = (text, limit) => { const value = String(text ?? ''); return value.length > limit ? `${value.slice(0, limit)}…` : value; };
const phoneAuth = () => ({ Authorization: `Bearer ${phone.token}` });

export function phoneState() {
  return { linked: phone.linked, online: phone.online, deviceId: phone.deviceId, error: phone.error, workspaces: phone.workspaces.map(item => ({ ...item })), busy: phone.tasks.size };
}

export function onPhoneChange(listener) {
  phone.listeners.add(listener);
  return () => phone.listeners.delete(listener);
}

function phoneChanged() {
  for (const listener of phone.listeners) { try { listener(phoneState()); } catch {} }
}

// Where the Linux of this page has a project: the same files as a folder, not a copy.
export function phoneProjectPath(key) {
  const item = phone.workspaces.find(workspace => workspace.key === key);
  const root = mountedRoot(key);
  return root ? root.replace(/^\/home\/user/, '~') : item ? `~/dotop/${projectFolder(item.name)}` : '';
}

export const isThisPhone = deviceId => Boolean(deviceId && phone.linked && deviceId === phone.deviceId);
// The tasks this page runs (or holds in a queue) now.
export const phoneTaskIds = () => [...phone.tasks.keys()];
export const phoneSupported = () => typeof globalThis.indexedDB?.open === 'function' && typeof globalThis.ReadableStream === 'function';

/* Files: IndexedDB, one record per file, keyed «<project key>/<path>» (phone-files.js, which also gives each project
   to the Linux of this page as its folder ~/dotop/<name>: the same files, not a copy). */
const phoneMeta = key => metaGet(key);
const phoneSetMeta = (key, value) => metaSet(key, value);
export const phoneCleanPath = value => cleanPath(value);

// The project's files, without its folders and links and without the folders programs make for themselves.
async function phoneAll(key) {
  const files = [];
  for await (const record of scanProject(key)) if (isFileRecord(record) && !hiddenPath(record.path)) files.push(record);
  return files;
}

async function phoneGet(key, file) {
  const record = await getRecord(key, file);
  return isFileRecord(record) ? record : undefined;
}

const phonePut = (key, file, value) => putRecord(key, file, value);
// A project's git as last seen by linux-git.js («git:<key>»), or whether it has a .git at all.
async function phoneGitInfo(key) {
  const known = await phoneMeta(`git:${key}`).catch(() => null);
  if (known) return { isGit: Boolean(known.isGit), branch: known.branch || '', dirty: Number(known.dirty) || 0, remote: known.remote || '' };
  return { isGit: Boolean(await getRecord(key, '.git/HEAD').catch(() => null)), branch: '', dirty: 0, remote: '' };
}
const phoneDelete = (key, file) => deleteRecord(key, file);

async function phoneHash(text) {
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  }
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) value = Math.imul(value ^ text.charCodeAt(index), 16777619) >>> 0;
  return `${value.toString(16)}-${text.length}`;
}

// Names and sizes only: a big project's contents are not read for its list. A folder the Linux made shows empty.
async function phoneTree(key) {
  const files = [];
  const dirs = new Set();
  // The weight of the project: every file, also those the list hides (node_modules, .git…).
  const size = { bytes: 0, files: 0, partial: false, heavy: [] };
  const heavy = new Map();
  for await (const record of scanProject(key)) {
    if (!record.dir && record.link === undefined) {
      size.bytes += record.size || 0;
      size.files += 1;
      const group = record.path.split('/').find(part => hiddenPath(part));
      if (group) heavy.set(group, (heavy.get(group) || 0) + (record.size || 0));
    }
    if (record.link !== undefined || hiddenPath(record.path)) continue;
    const parts = record.path.split('/');
    for (let at = 1; at < parts.length; at += 1) dirs.add(parts.slice(0, at).join('/'));
    if (record.dir) dirs.add(record.path); else files.push({ path: record.path, size: record.size || 0 });
  }
  const entries = [...[...dirs].map(dir => ({ path: dir, dir: true })), ...files]
    .sort((left, right) => left.path.localeCompare(right.path));
  size.heavy = [...heavy].sort((left, right) => right[1] - left[1]).slice(0, 3);
  return { entries: entries.slice(0, 4000), truncated: entries.length > 4000, size };
}

async function phoneRead(key, file) {
  const clean = phoneCleanPath(file);
  const record = await phoneGet(key, clean);
  if (!record) throw new Error(`Нет файла ${clean}`);
  if (record.blob) return { path: clean, size: record.size, binary: true };
  if (record.size > 600 * 1024) return { path: clean, size: record.size, tooLarge: true };
  return { path: clean, size: record.size, content: record.text, hash: await phoneHash(record.text) };
}

async function phoneWrite(key, file, content, baseHash) {
  const clean = phoneCleanPath(file);
  if (!clean) throw new Error('Нужен путь файла');
  const current = await phoneGet(key, clean);
  if (current?.text !== undefined && baseHash && await phoneHash(current.text) !== baseHash) throw new Error('Файл изменился на телефоне. Открой его заново.');
  await phonePut(key, clean, String(content ?? ''));
  return { path: clean, hash: await phoneHash(String(content ?? '')) };
}

// Files picked on the phone (or shared to it) go into a project, folders kept.
export async function phoneAddFiles(key, files, folder = '') {
  let added = 0;
  for (const file of files) {
    const name = phoneCleanPath(`${folder}/${file.webkitRelativePath || file.name}`);
    if (!name) continue;
    const textual = /^text\/|json|javascript|xml|svg/.test(file.type) || /\.(md|txt|js|mjs|ts|tsx|jsx|css|html?|json|py|csv|ya?ml|toml|gd|cs|lua|sh)$/i.test(name);
    await phonePut(key, name, textual && file.size <= PHONE_TEXT_LIMIT ? await file.text() : file);
    added += 1;
  }
  return added;
}

/* A project as a ZIP (stored, no compression): the person takes the files off the phone. */
const phoneCrcTable = (() => { const table = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } return table; })();
function phoneCrc(bytes, previous = 0) { let crc = (previous ^ 0xFFFFFFFF) >>> 0; for (let index = 0; index < bytes.length; index += 1) crc = phoneCrcTable[(crc ^ bytes[index]) & 0xFF] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; }
async function phoneBlobCrc(blob) { let crc = 0; for (let at = 0; at < blob.size; at += 4194304) crc = phoneCrc(new Uint8Array(await blob.slice(at, at + 4194304).arrayBuffer()), crc); return crc; }

// A file at a time: a stored file goes into the ZIP as its blob, so a big project is not read into memory.
export async function phoneZip(key) {
  let zip = new Blob([]);
  let parts = [];
  let waiting = 0;
  const central = [];
  let offset = 0;
  let count = 0;
  const add = part => { parts.push(part); waiting += part.size ?? part.length; if (waiting > 16777216) { zip = new Blob([zip, ...parts]); parts = []; waiting = 0; } };
  for await (const file of scanProject(key)) {
    if (!isFileRecord(file) || hiddenPath(file.path)) continue;
    const name = new TextEncoder().encode(file.path);
    const data = file.blob || new TextEncoder().encode(file.text || '');
    const length = data.size ?? data.length;
    const crc = file.blob ? await phoneBlobCrc(file.blob) : phoneCrc(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint32(14, crc, true); local.setUint32(18, length, true); local.setUint32(22, length, true); local.setUint16(26, name.length, true);
    add(new Uint8Array(local.buffer)); add(name); add(data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); entry.setUint16(8, 0x0800, true); entry.setUint32(16, crc, true); entry.setUint32(20, length, true); entry.setUint32(24, length, true); entry.setUint16(28, name.length, true); entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + length;
    count += 1;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([zip, ...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

/* Projects of this phone. */
async function phoneLoadWorkspaces() {
  phone.workspaces = (await phoneMeta(`workspaces:${phone.owner}`).catch(() => null)) || [];
}

async function phoneSaveWorkspaces() {
  await phoneSetMeta(`workspaces:${phone.owner}`, phone.workspaces);
  projectsChanged(phone.owner);
}

const phoneWorkspace = key => phone.workspaces.find(item => item.key === key) || (() => { throw new Error('Этого проекта на телефоне нет'); })();

async function phoneCreate(command) {
  const title = String(command.title || command.name || 'Проект').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Проект';
  // A phone project has no folder on a disk, so it keeps the name the person typed («Тест Linux»), not the
  // Latin folder name the site makes for computers («Test-Linux»).
  const base = title.replace(/[\\/\p{Cc}]+/gu, ' ').trim().slice(0, 60) || 'Проект';
  let name = base;
  for (let index = 2; phone.workspaces.some(item => item.name === name); index += 1) name = `${base} ${index}`;
  const key = [...(globalThis.crypto?.getRandomValues?.(new Uint8Array(8)) || [])].map(byte => byte.toString(16).padStart(2, '0')).join('') || Date.now().toString(16);
  phone.workspaces.push({ key, name, createdAt: Date.now() });
  await phoneSaveWorkspaces();
  const idea = phoneClip(String(command.idea || '').trim(), 1200);
  await phonePut(key, 'README.md', `# ${title}\n\n${idea ? `${idea}\n\n` : ''}Проект создан в dotop на телефоне: файлы живут в этом браузере.\n`);
  phoneChanged();
  phoneHello().catch(() => {});
  return { key, name };
}

async function phoneForget(command) {
  const before = phone.workspaces.length;
  phone.workspaces = phone.workspaces.filter(item => item.key !== command.workspaceKey);
  if (phone.workspaces.length === before) return { ok: true, missing: true };
  await phoneSaveWorkspaces();
  // On a phone the files have no other home: a project taken off dotop takes its files with it, the Linux's
  // folder of it too.
  await forgetProject(command.workspaceKey);
  await idb('files', 'readwrite', store => store.delete(projectRange(command.workspaceKey)));
  await forgetCheckpoints(command.workspaceKey);
  await idb('meta', 'readwrite', store => store.delete(`git:${command.workspaceKey}`)).catch(() => {});
  phoneChanged();
  return { ok: true, deleted: true };
}

/* The channel to the site, as the agent of a computer has it. */
async function phoneApi(route, body) {
  const response = await fetch(route, { method: 'POST', headers: { ...phoneAuth(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (response.status === 401) { phoneLost(); throw new Error('Сайт не узнал этот телефон'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

// Claude Code and Codex in this browser's Linux (linux.js), once the person connected them there: what the Linux
// last said about them is kept per account (LINUX_ENGINES_KEY), so the phone offers them without starting it.
const PHONE_LINUX_ENGINES = [['claude', 'Claude Code'], ['codex', 'Codex']];
function phoneLinuxEngines() {
  let saved = null;
  try { saved = JSON.parse(phoneStore()?.getItem('dotop-linux-engines') || '{}')[phone.owner] || null; } catch {}
  return PHONE_LINUX_ENGINES.filter(([id]) => saved?.[id]?.installed).map(([id, title]) => {
    const item = saved[id];
    return { id, label: `${title} · Linux`, version: String(item.version || ''), ok: Boolean(item.signedIn), note: item.signedIn ? '' : `Войди в ${title} в Linux этого телефона`, ...(item.signedIn ? { models: Array.isArray(item.models) ? item.models : [], model: String(item.model || ''), effort: String(item.effort || ''), efforts: Array.isArray(item.efforts) ? item.efforts : [] } : {}) };
  });
}

function phoneEngines() {
  return [
    ...phoneLinuxEngines(),
    { id: 'cloud', label: 'Облако dotop · Claude', version: phone.version || PHONE_VERSION_FALLBACK, ok: true, note: '' },
    // On a computer GPT runs through Codex; here the page's own loop asks it (phoneGptTurn).
    { id: 'cloud-gpt', label: 'Облако dotop · GPT', version: phone.version || PHONE_VERSION_FALLBACK, ok: true, note: '' },
    ...Object.entries(PHONE_CHAT_NAMES).map(([provider, name]) => ({ id: `cloud-${provider}`, label: `Облако dotop · ${name}`, version: phone.version || PHONE_VERSION_FALLBACK, ok: true, note: '' }))
  ];
}

async function phoneHello(first = false) {
  if (!phone.token) return null;
  const workspaces = await Promise.all(phone.workspaces.map(async item => ({ key: item.key, name: item.name, ...(await phoneGitInfo(item.key)) })));
  const answer = await phoneApi('/api/agent/hello', { first, name: phone.name || 'Телефон', allow: 'edit', version: phone.version || PHONE_VERSION_FALLBACK, engines: phoneEngines(), workspaces, running: [...phone.tasks.keys()], screen: false });
  phone.cloud = answer?.cloud?.token ? answer.cloud : null;
  if (answer?.agent && answer.agent !== phone.version) { phone.version = answer.agent; if (!first) phoneHello().catch(() => {}); }
  if (Array.isArray(answer?.forget) && answer.forget.length) {
    for (const key of answer.forget) await phoneForget({ workspaceKey: key }).catch(() => {});
  }
  return answer;
}

function phoneLost() {
  phone.error = 'Сайт больше не знает этот телефон — включи его снова';
  phone.linked = false;
  phone.token = '';
  phoneSaveLink(phone.owner, null);
  phoneStop();
}

const PHONE_SILENT = 50000;

// A channel that has said nothing for `silent` ms is closed so the loop opens it again; a closed one is tried now.
export function phoneCheckChannel(silent = PHONE_SILENT) {
  if (!phone.running) return;
  if (!phone.online) { phone.wake?.(); return; }
  if (Date.now() - (phone.heardAt || 0) > silent) {
    clockNote(`channel silent for ${clockSpan(Date.now() - (phone.heardAt || 0))}; opening it again`);
    phone.abort?.abort();
  }
}

async function phoneListen(gen) {
  let delay = 1000;
  let beat = null;
  let watch = null;
  let since = 0;
  const live = () => phone.running && phone.gen === gen;
  while (live()) {
    let why = 'closed';
    try {
      await phoneHello(true);
      phone.abort = new AbortController();
      const response = await fetch('/api/agent/stream', { headers: phoneAuth(), signal: phone.abort.signal });
      if (response.status === 401) { phoneLost(); break; }
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      phone.online = true;
      phone.error = '';
      phoneChanged();
      if (delay > 1000 || !since) clockNote('channel to the site open');
      since = Date.now();
      delay = 1000;
      clockCancel(beat);
      beat = clockEvery(() => phoneHello().catch(() => {}), 25000);
      // The site says something at least every 20 s. A channel silent for longer is one the phone lost while it
      // slept (the browser keeps the request open, nothing comes through): it is opened again.
      phone.heardAt = Date.now();
      clockCancel(watch);
      watch = clockEvery(() => phoneCheckChannel(PHONE_SILENT), 15000);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        phone.heardAt = Date.now();
        buffer += decoder.decode(value, { stream: true });
        let index;
        while ((index = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          let event = 'message';
          let data = '';
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) data += line.slice(5).trim();
          }
          if (event === 'cmd' && data) { try { phoneCommand(JSON.parse(data)); } catch {} }
        }
      }
    } catch (error) { why = error?.message || String(error); }
    clockCancel(beat);
    clockCancel(watch);
    if (live()) clockNote(`channel to the site lost (${why})${since ? ` after ${clockSpan(Date.now() - since)}` : ''}; again in ${clockSpan(delay)}`);
    if (phone.online) { phone.online = false; phoneChanged(); }
    if (!live()) break;
    await phoneSleep(delay);
    delay = Math.min(30000, delay * 2);
  }
}

async function phoneCommand(command) {
  const reply = (ok, data, error) => phoneApi('/api/agent/reply', { id: command.id, ok, data, error }).catch(() => {});
  try {
    if (command.type === 'task') return phoneEnqueue(command);
    if (command.type === 'create') return reply(true, await phoneCreate(command));
    if (command.type === 'forget') { const done = await phoneForget(command); await reply(true, done); return phoneHello().catch(() => {}); }
    // A message added while the task works (Codex in the Linux answers whether its turn took it).
    if (command.type === 'say') return reply(true, { accepted: Boolean(await phone.tasks.get(command.taskId)?.say?.(String(command.text || '').slice(0, 8000))) });
    if (command.type === 'cancel') {
      const task = phone.tasks.get(command.taskId);
      if (task) task.cancel(); else await phoneApi('/api/agent/events', { taskId: command.taskId, status: 'cancelled', events: [{ kind: 'error', text: 'Задача остановлена', t: Date.now() }] });
      return reply(true, { ok: true });
    }
    const workspace = phoneWorkspace(command.workspaceKey);
    if (command.type === 'tree') return reply(true, await phoneTree(workspace.key));
    if (command.type === 'read') return reply(true, await phoneRead(workspace.key, command.path));
    if (command.type === 'write') return reply(true, await phoneWrite(workspace.key, command.path, command.content, command.baseHash));
    // Git runs in the Linux of this browser (linux-git.js, loaded on the first use).
    if (command.type === 'git') return reply(true, await (await import('./linux-git.js')).phoneGitReport({ workspace, accountId: phone.owner, workspaces: phone.workspaces, info: phoneGitInfo }));
    if (command.type === 'git-sync') {
      const done = await (await import('./linux-git.js')).phoneGitSync({ workspace, accountId: phone.owner, workspaces: phone.workspaces, command });
      phoneChanged();
      return reply(true, done);
    }
    if (command.type === 'preview') return reply(true, await phonePreview(workspace.key, command));
    // «Откатить» and «Вернуть» (phone-files.js keeps what each task changed): not while a task works there.
    if (command.type === 'revert') {
      if (phone.queues.has(workspace.key)) throw new Error('В папке идёт задача — дождись её конца или останови');
      const done = await revertCheckpoint(workspace.key, String(command.checkpoint || ''));
      phoneChanged();
      return reply(true, done);
    }
    return reply(false, null, 'На телефоне этого нет: нужен компьютер с агентом dotop');
  } catch (error) {
    return reply(false, null, error.message);
  }
}

// The folder as a site, for the preview: index.html for a folder, hidden files closed.
async function phonePreview(key, command) {
  if (Number(command.port)) throw new Error('На телефоне нет серверов — открой файлы папки как сайт');
  let pathname = '/';
  try { pathname = decodeURIComponent(new URL(String(command.path || '/'), 'http://preview').pathname); } catch {}
  const text = body => ({ status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' }, bytes: new TextEncoder().encode(body) });
  let answer;
  if (pathname.split('/').some(part => part.startsWith('.'))) answer = text(`Нет файла ${pathname}`);
  else {
    const clean = phoneCleanPath(pathname);
    let record = clean ? await phoneGet(key, clean) : null;
    if (!record) {
      const index = await phoneGet(key, clean ? `${clean}/index.html` : 'index.html');
      if (index && clean && !pathname.endsWith('/')) answer = { status: 301, headers: { location: `${pathname}/` }, bytes: new Uint8Array(0) };
      else record = index;
    }
    if (!answer && !record) answer = text(`Нет файла ${pathname}`);
    if (!answer) {
      const name = record.path.split('/').pop();
      const bytes = record.blob ? new Uint8Array(await record.blob.arrayBuffer()) : new TextEncoder().encode(record.text || '');
      answer = { status: 200, headers: { 'content-type': PHONE_TYPES[name.split('.').pop().toLowerCase()] || 'application/octet-stream' }, bytes };
    }
  }
  if (answer.bytes.length) {
    const sent = await fetch(`/api/agent/preview/${encodeURIComponent(String(command.requestId || ''))}`, { method: 'POST', headers: { ...phoneAuth(), 'Content-Type': 'application/octet-stream' }, body: answer.bytes }).catch(() => null);
    if (!sent?.ok) throw new Error('Не удалось передать ответ превью');
  }
  return { status: answer.status, headers: answer.headers, size: answer.bytes.length };
}

/* Steps of a task go to the site in batches, as the agent sends them. */
function phoneEmitter(taskId) {
  let buffer = [];
  let timer = null;
  let sending = Promise.resolve();
  let batch = 0;
  const deliver = async body => {
    for (let wait = 1000, until = Date.now() + 10 * 60 * 1000; ; wait = Math.min(15000, wait * 2)) {
      try {
        const response = await fetch('/api/agent/events', { method: 'POST', headers: { ...phoneAuth(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (response.ok || (response.status < 500 && response.status !== 429)) return;
      } catch {}
      clockNote(`steps of a task not delivered, again in ${clockSpan(wait)}`);
      if (Date.now() > until) return;
      await clockSleep(wait);
    }
  };
  const emitter = {
    cancelled: false,
    push(event) {
      if (event.kind === 'draft') buffer = buffer.filter(item => item.kind !== 'draft');
      buffer.push({ ...event, t: Date.now() });
      if (!timer) timer = clockLater(() => emitter.flush(), event.kind === 'draft' ? 250 : 350);
    },
    flush(status) {
      clockCancel(timer);
      timer = null;
      const events = buffer;
      buffer = [];
      if (!events.length && !status) return sending;
      const body = { taskId, events, status, batch: ++batch };
      sending = sending.then(() => deliver(body)).catch(() => {});
      return sending;
    },
    finish(status, events = []) { for (const event of events) emitter.push(event); return emitter.flush(status); }
  };
  return emitter;
}

function phoneEnqueue(command) {
  let workspace;
  try { workspace = phoneWorkspace(command.workspaceKey); } catch (error) { phoneEmitter(command.taskId).finish('error', [{ kind: 'error', text: error.message }]); return; }
  const emitter = phoneEmitter(command.taskId);
  phone.tasks.set(command.taskId, { cancel: () => { emitter.cancelled = true; } });
  phoneChanged();
  const began = Date.now();
  clockNote(`task ${String(command.taskId).slice(-6)} came (${command.engine || command.mode || 'task'})`);
  const lane = workspace.key;
  if (phone.queues.has(lane)) emitter.flush('queued');
  const next = (phone.queues.get(lane) || Promise.resolve())
    .then(() => emitter.cancelled ? emitter.finish('cancelled', [{ kind: 'error', text: 'Задача остановлена до запуска' }]) : phoneRun(command, workspace, emitter))
    .catch(error => emitter.finish('error', [{ kind: 'error', text: error.message }]))
    .finally(() => { clockNote(`task ${String(command.taskId).slice(-6)} ended after ${clockSpan(Date.now() - began)}`); phone.tasks.delete(command.taskId); if (phone.queues.get(lane) === next) phone.queues.delete(lane); phoneChanged(); });
  phone.queues.set(lane, next);
}

/* Files attached to a task on the site: saved into the project's .prostim/inbox (hidden in Files, like
   node_modules), where the phone's AI and Claude Code or Codex in Linux find them by path. Pictures also go to
   the model itself (phoneRun) and to Codex (-i): no bigger than 1568 px, as JPEG unless they are small PNG, JPEG,
   WebP or GIF already — an iPhone's HEIC gets a JPEG copy next to it. */
const PHONE_IMAGES_MAX = 4;
const PHONE_IMAGE_SIDE = 1568;
const PHONE_IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const phoneKinds = { image: 'изображение', video: 'видео: смотреть его ты не можешь — спроси человека, что там, если нужно', audio: 'аудио: слушать его ты не можешь — спроси человека, что там, если нужно', file: 'файл' };

export async function phoneViewable(key, file, blob) {
  const type = PHONE_IMAGE_TYPES[file.split('.').pop().toLowerCase()];
  let bitmap = null;
  try { bitmap = typeof createImageBitmap === 'function' ? await createImageBitmap(blob) : null; } catch {}
  const side = bitmap ? Math.max(bitmap.width, bitmap.height) : 0;
  if (type && (bitmap ? side <= PHONE_IMAGE_SIDE && blob.size <= 1536 * 1024 : blob.size <= 3840 * 1024)) { bitmap?.close?.(); return { file, blob, mime: type }; }
  if (!bitmap) return null;
  const scale = Math.min(1, PHONE_IMAGE_SIDE / side);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const jpeg = canvas.convertToBlob ? await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 }) : await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!jpeg) return null;
  const copy = `${file.replace(/\.[^./]+$/, '')}.view.jpg`;
  await phonePut(key, copy, jpeg);
  return { file: copy, blob: jpeg, mime: 'image/jpeg', copy: true };
}

export async function phoneDataUrl(blob, mime) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let at = 0; at < bytes.length; at += 32768) binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
  return `data:${mime};base64,${btoa(binary)}`;
}

export async function phoneAttachments(command, workspace, emitter) {
  const list = Array.isArray(command.attachments) ? command.attachments.slice(0, 8) : [];
  if (!list.length) return { prompt: command.prompt, images: [] };
  const saved = [];
  for (const item of list) {
    try {
      const response = await fetch(`/api/agent/files/${encodeURIComponent(item.id)}`, { headers: phoneAuth() });
      if (!response.ok) throw new Error(`код ${response.status}`);
      const blob = await response.blob();
      const safe = String(item.filename || item.id).split(/[\\/]/).pop().replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 100) || String(item.id);
      const name = `${Date.now().toString(36)}-${safe}`;
      await phoneAddFiles(workspace.key, [new File([blob], name, { type: blob.type })], '.prostim/inbox');
      const entry = { file: `.prostim/inbox/${name}`, kind: item.kind };
      if (item.kind === 'image') entry.view = await phoneViewable(workspace.key, entry.file, blob).catch(() => null);
      saved.push(entry);
    } catch (error) {
      emitter.push({ kind: 'error', text: `Не удалось скачать вложение ${item.filename || ''}: ${error.message}` });
    }
  }
  if (!saved.length) return { prompt: command.prompt, images: [] };
  emitter.push({ kind: 'notice', text: `Вложения сохранены в проект: ${saved.map(entry => entry.file).join(', ')}` });
  const images = saved.filter(entry => entry.view).slice(0, PHONE_IMAGES_MAX).map(entry => entry.view);
  const skipped = saved.filter(entry => entry.kind === 'image' && !images.includes(entry.view));
  if (skipped.length) emitter.push({ kind: 'notice', text: `ИИ получит только путь к картинке, не её саму: ${skipped.map(entry => entry.file).join(', ')}` });
  const line = entry => `- ${entry.file} (${phoneKinds[entry.kind] || 'файл'}${entry.view?.copy ? `; копия для просмотра: ${entry.view.file}` : ''})`;
  return { prompt: `${command.prompt}\n\nК задаче приложены файлы, они лежат в папке проекта:\n${saved.map(line).join('\n')}`, images };
}

/* The AI's tools on the phone. */
function phoneTools(mode) {
  const tool = (name, description, properties, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
  const write = mode !== 'read';
  return [
    tool('list_files', 'Список файлов проекта. path — папка внутри проекта, по умолчанию корень.', { path: { type: 'string' } }),
    tool('read_file', 'Прочитать текстовый файл проекта. offset и limit — строки (с 1).', { path: { type: 'string' }, offset: { type: 'number' }, limit: { type: 'number' } }, ['path']),
    tool('search', 'Найти текст (регулярное выражение) во всех текстовых файлах проекта: строки «путь:номер: текст».', { pattern: { type: 'string' }, path: { type: 'string' } }, ['pattern']),
    ...(write ? [
      tool('write_file', 'Создать файл или переписать его целиком.', { path: { type: 'string' }, content: { type: 'string' } }, ['path', 'content']),
      tool('edit_file', 'Заменить в файле точный кусок текста old_string на new_string. Кусок должен встречаться один раз, иначе replace_all.', { path: { type: 'string' }, old_string: { type: 'string' }, new_string: { type: 'string' }, replace_all: { type: 'boolean' } }, ['path', 'old_string', 'new_string']),
      tool('delete_file', 'Удалить файл проекта.', { path: { type: 'string' } }, ['path']),
      tool('run_js', 'Выполнить JavaScript в песочнице телефона (без сети и страницы, до 60 секунд). Есть console.log, await, readFile(path), writeFile(path, text), listFiles() — это файлы проекта; записанные файлы сохраняются в проекте. Вернувшееся значение тоже показывается.', { code: { type: 'string' } }, ['code']),
      tool('run_python', 'Выполнить Python 3 (Pyodide) в песочнице телефона, до 3 минут. Текущая папка — проект: open() читает и пишет его файлы, новые и изменённые файлы сохраняются. Пакеты Pyodide (numpy, pandas, matplotlib…) подгружаются сами по import; сети и pip нет. Первый запуск загружает Python (около 10 МБ).', { code: { type: 'string' } }, ['code'])
    ] : []),
    tool('ask_user', 'Спросить человека, когда без его решения не обойтись: вопрос и до 4 вариантов ответа. Ответ придёт текстом.', { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } } }, ['question']),
    tool('todo', 'План задачи, который человек видит в чате: весь список шагов со статусами pending, in_progress, completed.', { todos: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, status: { type: 'string' } }, required: ['text', 'status'] } } }, ['todos'])
  ];
}

function phoneSystem(workspace, mode) {
  return [
    'Ты — ИИ-агент dotop, работаешь на телефоне человека, прямо в браузере. Проект — набор файлов в этом браузере, не папка компьютера: терминала, git, npm и сети здесь нет.',
    `Проект «${workspace.name}». Режим: ${mode === 'read' ? '«Анализ» — только читаешь и отвечаешь, файлы не меняешь' : mode === 'full' ? '«Полный доступ»' : '«Правки» — меняешь файлы проекта'}.`,
    'Инструменты: list_files, read_file, search, write_file, edit_file, delete_file — файлы; run_js и run_python — запуск кода в песочнице (проверить расчёт, прогнать тест, обработать данные, сгенерировать файл); ask_user — вопрос человеку; todo — план, если шагов больше трёх.',
    'Сайт или игру из файлов человек откроет кнопкой «Превью» в dotop: index.html в корне или в папке, пути в коде — относительные.',
    'Пиши по-русски, если человек пишет по-русски. В конце — коротко, что сделано и что проверить.'
  ].join('\n');
}

function phoneLineDiff(before, after, limit = 60) {
  const lines = [...String(before || '').split('\n').map(text => ({ type: '-', text })), ...String(after || '').split('\n').map(text => ({ type: '+', text }))];
  return lines.slice(0, limit).map(line => ({ type: line.type, text: phoneClip(line.text, 300) }));
}

// The sandbox for code: a hidden frame with an origin of its own (runner.html), asked by postMessage.
let phoneRunner = null;
function phoneRunnerReady() {
  if (phoneRunner) return phoneRunner.ready;
  const frame = document.createElement('iframe');
  // A frame of a cross-origin isolated page (/app) must keep its rules too: the same runner, with its headers.
  frame.src = globalThis.crossOriginIsolated ? '/runner-isolated.html' : '/runner.html';
  frame.title = 'dotop runner';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:1px;height:1px;left:-9px;top:-9px;border:0;opacity:0;pointer-events:none';
  const waiting = new Map();
  let ready;
  const promise = new Promise(resolve => { ready = resolve; });
  addEventListener('message', event => {
    if (event.source !== frame.contentWindow) return;
    const data = event.data || {};
    if (data.ready) { ready(); return; }
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  });
  document.body.appendChild(frame);
  phoneRunner = { frame, waiting, ready: promise };
  return promise;
}

async function phoneRunCode(key, lang, code, limit) {
  await Promise.race([phoneRunnerReady(), new Promise((_, reject) => setTimeout(() => reject(new Error('Песочница для кода не открылась')), 15000))]);
  const files = {};
  let total = 0;
  for (const record of await phoneAll(key)) {
    if (record.text === undefined || record.path.startsWith('.prostim/')) continue;
    total += record.size || 0;
    if (total > 8 * 1024 * 1024) break;
    files[record.path] = record.text;
  }
  const id = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const answer = await new Promise(resolve => {
    phoneRunner.waiting.set(id, resolve);
    phoneRunner.frame.contentWindow.postMessage({ id, lang, code, files, timeout: limit }, '*');
    // No answer long after the limit: the frame hangs (a browser without workers in it) — a new one next time.
    setTimeout(() => { if (phoneRunner?.waiting.delete(id)) { phoneRunner.frame.remove(); phoneRunner = null; resolve({ ok: false, output: `Код шёл дольше ${Math.round(limit / 1000)} с и остановлен`, files: {} }); } }, limit + 15000);
  });
  const saved = [];
  for (const [file, value] of Object.entries(answer.files || {})) {
    let clean;
    try { clean = phoneCleanPath(file); } catch { continue; }
    if (!clean) continue;
    if (value?.text !== undefined) await phonePut(key, clean, value.text);
    else if (value?.base64) { const binary = atob(value.base64); const bytes = new Uint8Array(binary.length); for (let at = 0; at < binary.length; at += 1) bytes[at] = binary.charCodeAt(at); await phonePut(key, clean, new Blob([bytes])); }
    else continue;
    saved.push(clean);
  }
  return { ok: answer.ok !== false, output: `${answer.output || ''}${saved.length ? `\n[сохранены файлы: ${saved.join(', ')}]` : ''}` || '(нет вывода)', saved };
}

async function phoneAsk(taskId, emitter, questions) {
  await emitter.flush();
  const where = `/api/agent/tasks/${encodeURIComponent(taskId)}/asks`;
  const created = await phoneApi(where, { kind: 'question', questions }).catch(() => null);
  if (!created?.id) return { failed: true };
  while (!emitter.cancelled) {
    try {
      const response = await fetch(`${where}/${encodeURIComponent(created.id)}`, { headers: phoneAuth(), signal: AbortSignal.timeout?.(45000) });
      const data = await response.json().catch(() => ({}));
      if (data.answer) return data.answer;
      if (!response.ok || data.closed) return { failed: true };
    } catch { await clockSleep(2000); }
  }
  return { cancelled: true };
}

async function phoneTool(call, workspace, mode, emitter, command) {
  let args = {};
  try { args = JSON.parse(call.function.arguments || '{}') || {}; } catch { return { ok: false, output: 'Аргументы — не JSON' }; }
  const name = call.function.name;
  const key = workspace.key;
  const writes = ['write_file', 'edit_file', 'delete_file', 'run_js', 'run_python'];
  if (writes.includes(name) && mode === 'read') return { ok: false, output: 'Режим «Анализ»: файлы не меняются' };
  const show = event => emitter.push({ kind: 'tool', id: call.id, ...event });
  try {
    if (name === 'list_files') {
      const base = phoneCleanPath(args.path || '');
      show({ tool: 'read', path: base || '.' });
      const { entries } = await phoneTree(key);
      const inside = entries.filter(entry => !base || entry.path === base || entry.path.startsWith(`${base}/`));
      return { ok: true, output: inside.map(entry => entry.dir ? `${entry.path}/` : `${entry.path} (${entry.size} Б)`).join('\n') || '(пусто)' };
    }
    if (name === 'read_file') {
      const file = phoneCleanPath(args.path);
      show({ tool: 'read', path: file });
      const record = await phoneGet(key, file);
      if (!record) return { ok: false, output: `Нет файла ${file}` };
      if (record.blob) return { ok: false, output: `${file} — не текстовый файл (${record.size} Б)` };
      const lines = record.text.split('\n');
      const from = Math.max(1, Number(args.offset) || 1);
      const count = Math.min(Math.max(1, Number(args.limit) || 2000), 4000);
      const part = lines.slice(from - 1, from - 1 + count).map((line, index) => `${String(from + index).padStart(5)}\t${line}`).join('\n');
      return { ok: true, output: `${part}${from - 1 + count < lines.length ? `\n… ещё ${lines.length - (from - 1 + count)} строк` : ''}` };
    }
    if (name === 'search') {
      show({ tool: 'search', text: String(args.pattern || ''), path: args.path || '' });
      let pattern;
      try { pattern = new RegExp(String(args.pattern || ''), 'i'); } catch { pattern = new RegExp(String(args.pattern || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
      const base = phoneCleanPath(args.path || '');
      const found = [];
      for (const record of await phoneAll(key)) {
        if (record.text === undefined || (base && !record.path.startsWith(base))) continue;
        record.text.split('\n').forEach((line, index) => { if (found.length < 150 && pattern.test(line)) found.push(`${record.path}:${index + 1}: ${phoneClip(line.trim(), 200)}`); });
      }
      return { ok: true, output: found.join('\n') || 'Ничего не найдено' };
    }
    if (name === 'write_file') {
      const file = phoneCleanPath(args.path);
      if (!file) return { ok: false, output: 'Нужен путь файла' };
      const before = await phoneGet(key, file);
      show({ tool: before ? 'edit' : 'write', path: file, diff: String(args.content ?? '').split('\n').slice(0, 40).map(text => ({ type: '+', text: phoneClip(text, 300) })) });
      await phonePut(key, file, String(args.content ?? ''));
      return { ok: true, output: `Записан ${file}` };
    }
    if (name === 'edit_file') {
      const file = phoneCleanPath(args.path);
      const record = await phoneGet(key, file);
      show({ tool: 'edit', path: file, diff: phoneLineDiff(args.old_string, args.new_string) });
      if (!record || record.text === undefined) return { ok: false, output: `Нет текстового файла ${file}` };
      const old = String(args.old_string ?? '');
      const count = old ? record.text.split(old).length - 1 : 0;
      if (!count) return { ok: false, output: 'Такого куска в файле нет — прочитай файл и повтори точно' };
      if (count > 1 && !args.replace_all) return { ok: false, output: `Кусок встречается ${count} раз — дай больше текста вокруг или replace_all` };
      await phonePut(key, file, args.replace_all ? record.text.split(old).join(String(args.new_string ?? '')) : record.text.replace(old, () => String(args.new_string ?? '')));
      return { ok: true, output: `Изменён ${file}` };
    }
    if (name === 'delete_file') {
      const file = phoneCleanPath(args.path);
      show({ tool: 'delete', path: file });
      if (!await phoneGet(key, file)) return { ok: false, output: `Нет файла ${file}` };
      await phoneDelete(key, file);
      return { ok: true, output: `Удалён ${file}` };
    }
    if (name === 'run_js' || name === 'run_python') {
      const python = name === 'run_python';
      show({ tool: 'bash', command: phoneClip(String(args.code || ''), 1500), text: python ? 'Python на телефоне' : 'JavaScript на телефоне' });
      const result = await phoneRunCode(key, python ? 'python' : 'js', String(args.code || ''), python ? 180000 : 60000);
      return { ok: result.ok, output: result.output };
    }
    if (name === 'ask_user') {
      const question = String(args.question || '').trim();
      if (!question) return { ok: false, output: 'Пустой вопрос' };
      const options = (Array.isArray(args.options) ? args.options : []).map(String).filter(Boolean).slice(0, 4).map(label => ({ label: phoneClip(label, 120), description: '' }));
      const answer = await phoneAsk(command.taskId, emitter, [{ question: phoneClip(question, 600), header: '', multiSelect: false, options }]);
      if (answer.cancelled) return { ok: false, output: 'Задача остановлена' };
      const said = Object.values(answer.answers || {}).join('; ');
      return said ? { ok: true, output: `Ответ человека: ${said}` } : { ok: false, output: 'Человек не ответил — реши сам и скажи, что выбрал' };
    }
    if (name === 'todo') {
      const todos = (Array.isArray(args.todos) ? args.todos : []).slice(0, 30).map(item => ({ text: phoneClip(item?.text || item?.content || '', 300), status: ['pending', 'in_progress', 'completed'].includes(item?.status) ? item.status : 'pending' }));
      show({ tool: 'plan', todos });
      return { ok: true, output: 'План обновлён' };
    }
    return { ok: false, output: `Нет инструмента ${name}` };
  } catch (error) {
    return { ok: false, output: error.message || 'Ошибка инструмента' };
  }
}

/* The model: OpenAI-style chat (DeepSeek, Gemini, one's own), OpenAI's responses (GPT) or Anthropic's messages
   (Claude), streamed. */
async function phoneStream(response, onEvent) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try { onEvent(JSON.parse(data)); } catch {}
    }
  }
}

async function phoneFailed(response) {
  const raw = await response.text().catch(() => '');
  let message = raw;
  try { const data = JSON.parse(raw); message = data?.error?.message || data?.message || raw; } catch {}
  return Object.assign(new Error(phoneClip(message || `HTTP ${response.status}`, 2000)), { status: response.status });
}

async function phoneChatTurn(target, messages, tools, signal, onText) {
  const response = await fetch(target.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${target.key}` }, body: JSON.stringify({ messages, tools, tool_choice: 'auto', stream: true, ...(target.model ? { model: target.model } : {}) }), signal });
  if (!response.ok) throw await phoneFailed(response);
  const message = { role: 'assistant', content: '', tool_calls: [] };
  let reasoning = '';
  let usage = null;
  await phoneStream(response, chunk => {
    if (chunk.usage) usage = chunk.usage;
    const delta = chunk.choices?.[0]?.delta || chunk.choices?.[0]?.message || {};
    if (typeof delta.content === 'string') message.content += delta.content;
    if (typeof delta.reasoning_content === 'string') reasoning += delta.reasoning_content;
    if (delta.content || delta.reasoning_content) onText(message.content, reasoning);
    for (const part of delta.tool_calls || []) {
      const at = Number.isInteger(part.index) ? part.index : message.tool_calls.length;
      const call = message.tool_calls[at] ||= { id: '', type: 'function', function: { name: '', arguments: '' } };
      if (part.id) call.id = part.id;
      if (part.function?.name) call.function.name += part.function.name;
      if (part.function?.arguments) call.function.arguments += part.function.arguments;
      for (const [name, value] of Object.entries(part)) if (!['index', 'id', 'type', 'function'].includes(name)) call[name] = value;
    }
  });
  message.tool_calls = message.tool_calls.filter(call => call.function.name).map((call, index) => ({ ...call, id: call.id || `call_${Date.now().toString(36)}_${index}` }));
  if (!message.tool_calls.length) delete message.tool_calls;
  if (!message.content) message.content = message.tool_calls ? null : '';
  return { message, reasoning, tokens: (Number(usage?.prompt_tokens) || 0) + (Number(usage?.completion_tokens) || 0) };
}

// A part of a message with a picture, from the OpenAI shape (data: URL) to Anthropic's (base64 source).
function phoneAnthropicPart(part) {
  const picture = part?.type === 'image_url' ? /^data:([\w/+.-]+);base64,(.*)$/s.exec(String(part.image_url?.url || '')) : null;
  return picture ? { type: 'image', source: { type: 'base64', media_type: picture[1], data: picture[2] } } : { type: 'text', text: String(part?.text || ' ') };
}

// The conversation in Anthropic's shape: tool calls as tool_use blocks, their answers as tool_result blocks
// of the next user message; messages of one side in a row become one.
export function phoneToAnthropic(messages) {
  const system = messages.filter(item => item.role === 'system').map(item => item.content).join('\n\n');
  const out = [];
  const add = (role, blocks) => {
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(...blocks);
    else out.push({ role, content: [...blocks] });
  };
  for (const item of messages) {
    if (item.role === 'user') add('user', Array.isArray(item.content) ? item.content.map(phoneAnthropicPart) : [{ type: 'text', text: String(item.content || ' ') }]);
    else if (item.role === 'tool') add('user', [{ type: 'tool_result', tool_use_id: item.tool_call_id, content: String(item.content || '') }]);
    else if (item.role === 'assistant') {
      const blocks = [];
      if (item.content) blocks.push({ type: 'text', text: String(item.content) });
      for (const call of item.tool_calls || []) { let input = {}; try { input = JSON.parse(call.function.arguments || '{}') || {}; } catch {} blocks.push({ type: 'tool_use', id: call.id, name: call.function.name, input }); }
      if (blocks.length) add('assistant', blocks);
    }
  }
  return { system, messages: out };
}

// The conversation in the shape of OpenAI's Responses API: instructions, then messages, tool calls and their
// answers as items of one list. What GPT thought before a call goes back with it (sealed by OpenAI), so it does
// not think the same again at each step.
export function phoneToResponses(messages) {
  const input = [];
  for (const item of messages) {
    if (item.role === 'user') input.push({ role: 'user', content: (Array.isArray(item.content) ? item.content : [{ type: 'text', text: item.content }]).map(part => (part?.type === 'image_url' ? { type: 'input_image', image_url: part.image_url?.url || '' } : { type: 'input_text', text: String(part?.text || ' ') })) });
    else if (item.role === 'tool') input.push({ type: 'function_call_output', call_id: item.tool_call_id, output: String(item.content || '') });
    else if (item.role === 'assistant') {
      input.push(...(item.thoughts || []));
      if (item.content) input.push({ role: 'assistant', content: [{ type: 'output_text', text: String(item.content) }] });
      for (const call of item.tool_calls || []) input.push({ type: 'function_call', call_id: call.id, name: call.function.name, arguments: call.function.arguments || '{}' });
    }
  }
  return { instructions: messages.filter(item => item.role === 'system').map(item => item.content).join('\n\n'), input };
}

async function phoneGptTurn(target, messages, tools, signal, onText) {
  const body = { model: target.model, ...phoneToResponses(messages), tools: tools.map(item => ({ type: 'function', name: item.function.name, description: item.function.description, parameters: item.function.parameters, strict: false })), tool_choice: 'auto', store: false, stream: true, include: ['reasoning.encrypted_content'] };
  const response = await fetch(target.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${target.key}` }, body: JSON.stringify(body), signal });
  if (!response.ok) throw await phoneFailed(response);
  let text = '';
  let reasoning = '';
  let usage = null;
  let failed = '';
  const items = [];
  await phoneStream(response, event => {
    if (event.type === 'response.output_text.delta') { text += event.delta || ''; onText(text, reasoning); }
    else if (event.type === 'response.reasoning_summary_text.delta') { reasoning += event.delta || ''; onText(text, reasoning); }
    else if (event.type === 'response.output_item.done' && event.item) items.push(event.item);
    else if (event.type === 'response.completed' || event.type === 'response.incomplete') usage = event.response?.usage || usage;
    else if (event.type === 'response.failed') failed = event.response?.error?.message || 'Модель не ответила';
    else if (event.type === 'error') failed = event.message || event.error?.message || 'Модель не ответила';
  });
  if (failed) throw new Error(phoneClip(failed, 2000));
  const said = items.filter(item => item.type === 'message').flatMap(item => item.content || []).filter(part => part.type === 'output_text').map(part => part.text).join('');
  const calls = items.filter(item => item.type === 'function_call' && item.name).map((item, index) => ({ id: item.call_id || `call_${Date.now().toString(36)}_${index}`, type: 'function', function: { name: item.name, arguments: item.arguments || '{}' } }));
  const thoughts = items.filter(item => item.type === 'reasoning' && item.encrypted_content).map(item => ({ type: 'reasoning', summary: item.summary || [], encrypted_content: item.encrypted_content }));
  return { message: { role: 'assistant', content: said || text || (calls.length ? null : ''), ...(calls.length ? { tool_calls: calls } : {}), ...(thoughts.length ? { thoughts } : {}) }, reasoning, tokens: (Number(usage?.input_tokens) || 0) + (Number(usage?.output_tokens) || 0) };
}

async function phoneClaudeTurn(target, messages, tools, signal, onText) {
  const shaped = phoneToAnthropic(messages);
  const body = { model: target.model || 'claude-sonnet-5-5', max_tokens: 16000, system: shaped.system, messages: shaped.messages, tools: tools.map(item => ({ name: item.function.name, description: item.function.description, input_schema: item.function.parameters })), stream: true };
  const response = await fetch(target.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${target.key}`, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body), signal });
  if (!response.ok) throw await phoneFailed(response);
  const blocks = [];
  let text = '';
  let reasoning = '';
  let tokens = 0;
  let failure = '';
  await phoneStream(response, event => {
    if (event.type === 'message_start') tokens += Number(event.message?.usage?.input_tokens) || 0;
    else if (event.type === 'content_block_start') blocks[event.index] = { ...event.content_block, json: '' };
    else if (event.type === 'content_block_delta') {
      const block = blocks[event.index] ||= { type: 'text', text: '', json: '' };
      if (event.delta?.type === 'text_delta') { block.text = (block.text || '') + event.delta.text; text += event.delta.text; onText(text, reasoning); }
      else if (event.delta?.type === 'thinking_delta') { reasoning += event.delta.thinking; onText(text, reasoning); }
      else if (event.delta?.type === 'input_json_delta') block.json += event.delta.partial_json || '';
    } else if (event.type === 'message_delta') tokens += Number(event.usage?.output_tokens) || 0;
    else if (event.type === 'error') failure = event.error?.message || 'Ошибка модели';
  });
  if (failure) throw new Error(failure);
  const calls = blocks.filter(block => block?.type === 'tool_use').map(block => ({ id: block.id, type: 'function', function: { name: block.name, arguments: block.json || JSON.stringify(block.input || {}) } }));
  const content = blocks.filter(block => block?.type === 'text').map(block => block.text || '').join('');
  const message = { role: 'assistant', content: content || (calls.length ? null : ''), ...(calls.length ? { tool_calls: calls } : {}) };
  return { message, reasoning, tokens };
}

// The conversation kept for the chat: the oldest steps go first when it grows too long.
function phoneTrim(messages) {
  const kept = [...messages];
  while (JSON.stringify(kept).length > PHONE_HISTORY && kept.length > 4) {
    kept.shift();
    while (kept.length && kept[0].role !== 'user') kept.shift();
  }
  return kept;
}

// A task that may change files starts a checkpoint, as on a computer: the site offers «Откатить» after it, and
// what it changed goes with its end (the event «changes»), whichever way it ends.
async function phoneRun(command, workspace, emitter) {
  const mode = ['read', 'edit', 'full'].includes(command.mode) ? command.mode : 'edit';
  if (mode === 'read') return phoneRunTask(command, workspace, emitter, mode);
  const recording = startCheckpoint(workspace.key);
  emitter.push({ kind: 'checkpoint', id: recording.id });
  let closed = null;
  const close = () => (closed ||= finishCheckpoint(recording).then(files => { if (files.length) emitter.push({ kind: 'changes', files: files.slice(0, 100) }); }, () => {}));
  const finish = emitter.finish;
  emitter.finish = async (status, events = []) => { for (const event of events) emitter.push(event); await close(); return finish(status); };
  try { return await phoneRunTask(command, workspace, emitter, mode); } finally { await close(); }
}

async function phoneRunTask(command, workspace, emitter, mode) {
  const engine = String(command.engine || '');
  const attached = await phoneAttachments(command, workspace, emitter);
  command = { ...command, prompt: attached.prompt, images: attached.images };
  // Claude Code or Codex: the task goes to the Linux of this browser (linux-tasks.js, loaded on the first one).
  if (engine === 'claude' || engine === 'codex') {
    const { runLinuxTask } = await import('./linux-tasks.js');
    return runLinuxTask({ command, workspace, mode, engine, emitter, entry: phone.tasks.get(command.taskId), accountId: phone.owner, workspaces: phone.workspaces });
  }
  const provider = /^cloud-(deepseek|gemini|custom)$/.exec(engine)?.[1] || '';
  const gpt = engine === 'cloud-gpt';
  const claude = !gpt && !provider;
  const name = claude ? 'Claude' : gpt ? 'GPT' : PHONE_CHAT_NAMES[provider];
  emitter.flush('running');
  const open = () => Boolean(phone.cloud?.token && (claude ? phone.cloud.base : gpt ? phone.cloud.openai : phone.cloud.chat?.[provider]));
  // A key added a moment ago: the site tells the phone about it with its next hello, so it is asked for now.
  if (!open()) await phoneHello().catch(() => {});
  const cloud = phone.cloud;
  if (!open()) {
    await emitter.finish('error', [{ kind: 'error', text: claude || gpt ? `${name} через облако dotop сейчас недоступен для этого телефона` : `${name} сейчас недоступна для этого телефона`, hint: 'Пополни баланс облака или добавь свой ключ: «ИИ-мир → Подключить» → «Свой ключ API».' }]);
    return;
  }
  const key = `${cloud.token}~${command.taskId}`;
  const target = claude
    ? { url: `${cloud.base || '/llm/anthropic'}/v1/messages`, key, model: /^[\w.:-]{1,64}$/.test(command.model || '') ? command.model : cloud.model || '' }
    : gpt ? { url: `${cloud.openai.base || '/llm/openai/v1'}/responses`, key, model: cloud.openai.phone || cloud.openai.model || 'gpt' }
    : { url: `${cloud.chat?.base || '/llm/chat'}/${provider}/v1/chat/completions`, key, model: /^[\w.:/-]{1,80}$/.test(command.model || '') ? command.model : '' };
  const abort = new AbortController();
  const entry = phone.tasks.get(command.taskId);
  const heard = [];
  let over = false;
  if (entry) {
    entry.cancel = () => { emitter.cancelled = true; abort.abort(); };
    entry.say = text => { if (over) return false; heard.push(text); return true; };
  }
  const started = Date.now();
  const sessionId = /^phone-[\w-]+$/.test(command.sessionId || '') ? command.sessionId : `phone-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const saved = command.sessionId ? await phoneMeta(`chat:${sessionId}`).catch(() => null) : null;
  const messages = [{ role: 'system', content: phoneSystem(workspace, mode) }, ...(Array.isArray(saved) ? saved : []), { role: 'user', content: command.prompt }];
  const fresh = messages.length - 1;
  const tools = phoneTools(mode);
  emitter.push({ kind: 'start', engine, model: target.model || name, sessionId, version: phone.version || PHONE_VERSION_FALLBACK, mode });
  // Pictures go with the task's message in every request; the chat keeps only their paths. DeepSeek does not
  // see pictures, and a model that refuses them gets the task without them.
  const asked = messages[fresh];
  const deepseek = provider === 'deepseek' || /deepseek/i.test(target.model || '');
  if (deepseek && command.images?.length) emitter.push({ kind: 'notice', text: 'DeepSeek не видит картинки: он получил только пути к файлам' });
  let pictures = deepseek ? [] : await Promise.all((command.images || []).map(async image => ({ type: 'image_url', image_url: { url: await phoneDataUrl(image.blob, image.mime) } }))).catch(() => []);
  const withPictures = list => pictures.length ? list.map(item => item === asked ? { ...item, content: [{ type: 'text', text: String(item.content || '') }, ...pictures] } : item) : list;
  let last = '';
  let tokens = 0;
  let steps = 0;
  let status = 'done';
  let drafted = 0;
  const draft = (text, thinking) => {
    if (Date.now() - drafted < 200) return;
    drafted = Date.now();
    if (text.trim()) emitter.push({ kind: 'draft', text: phoneClip(text, 12000) });
    else if (thinking.trim()) emitter.push({ kind: 'draft', of: 'thinking', text: thinking.slice(-1500) });
  };
  const ask = claude ? phoneClaudeTurn : gpt ? phoneGptTurn : phoneChatTurn;
  try {
    for (; steps < PHONE_STEPS; steps += 1) {
      if (emitter.cancelled) break;
      while (heard.length) messages.push({ role: 'user', content: `Сообщение человека, пока ты работаешь: ${heard.shift()}` });
      const history = [messages[0], ...phoneTrim(messages.slice(1))];
      let turn;
      try {
        turn = await ask(target, withPictures(history), tools, abort.signal, draft);
      } catch (error) {
        if (!pictures.length || emitter.cancelled || ![400, 413, 415, 422].includes(error.status)) throw error;
        pictures = [];
        emitter.push({ kind: 'notice', text: 'Модель не приняла картинки — продолжаю без них: она видит только пути к файлам' });
        turn = await ask(target, history, tools, abort.signal, draft);
      }
      tokens += turn.tokens;
      if (turn.reasoning.trim()) emitter.push({ kind: 'thinking', text: phoneClip(turn.reasoning, 12000) });
      if (turn.message.content?.trim()) { last = turn.message.content; emitter.push({ kind: 'text', text: phoneClip(turn.message.content, 12000) }); }
      messages.push(turn.message);
      if (!turn.message.tool_calls && !heard.length) { over = true; break; }
      for (const call of turn.message.tool_calls || []) {
        const result = emitter.cancelled ? { ok: false, output: 'Задача остановлена' } : await phoneTool(call, workspace, mode, emitter, command);
        emitter.push({ kind: 'tool_result', id: call.id, ok: result.ok, output: phoneClip(result.output, 4000) });
        messages.push({ role: 'tool', tool_call_id: call.id, content: phoneClip(result.output, PHONE_OUTPUT) });
      }
    }
    if (steps >= PHONE_STEPS) emitter.push({ kind: 'notice', text: `Модель сделала ${PHONE_STEPS} шагов — задача остановлена, продолжи её следующим сообщением` });
  } catch (error) {
    if (emitter.cancelled || abort.signal.aborted) status = 'cancelled';
    else {
      status = 'error';
      const text = error.message || 'Модель не ответила';
      emitter.push({ kind: 'error', text: phoneClip(text, 3000), hint: error.status === 401 ? 'Облако не приняло телефон — открой «ИИ-мир → Подключить» и включи телефон снова.' : error.status === 402 || /balance|quota|credit|баланс/i.test(text) ? 'Пополни баланс облака dotop или добавь свой ключ.' : '' });
    }
  }
  over = true;
  // GPT's sealed thoughts serve the steps of one task: the next one does not need them.
  await phoneSetMeta(`chat:${sessionId}`, phoneTrim(messages.slice(1).map(({ thoughts, ...item }) => item))).catch(() => {});
  if (status === 'cancelled' || emitter.cancelled) { await emitter.finish('cancelled', [{ kind: 'error', text: 'Задача остановлена' }]); return; }
  if (status === 'error') { await emitter.finish('error'); return; }
  // A page the AI wrote: the chat offers to open the folder as a site (the button «Открыть превью»).
  const pages = messages.slice(fresh).flatMap(item => item.tool_calls || []).filter(call => ['write_file', 'edit_file'].includes(call.function.name)).map(call => { try { return phoneCleanPath(JSON.parse(call.function.arguments || '{}').path); } catch { return ''; } }).filter(file => /\.html?$/i.test(file));
  if (pages.length) emitter.push({ kind: 'preview', port: 0, path: pages.includes('index.html') ? '' : pages.find(file => file.endsWith('/index.html'))?.replace(/index\.html$/, '') ?? pages[0] });
  await emitter.finish('done', [{ kind: 'done', ok: true, text: phoneClip(last, 12000), durationMs: Date.now() - started, turns: steps + 1, tokens, sessionId }]);
}

/* Turning it on and off. One tab of this browser runs the agent; another one waits for it to close. */
let phoneSeen = false;
function phoneStop() {
  phone.running = false;
  phone.gen += 1;
  phone.abort?.abort();
  phone.wake?.();
  for (const task of phone.tasks.values()) task.cancel();
  phone.online = false;
  phoneChanged();
}

async function phoneBegin() {
  if (phone.running || !phone.token) return;
  phone.running = true;
  const gen = phone.gen;
  await phoneLoadWorkspaces().catch(() => {});
  if (!phone.running || phone.gen !== gen) return;
  phoneChanged();
  if (globalThis.navigator?.locks?.request) navigator.locks.request('dotop-phone-agent', () => phone.running && phone.gen === gen ? phoneListen(gen) : null).catch(() => {});
  else phoneListen(gen);
  if (!phoneSeen) {
    phoneSeen = true;
    // Claude Code or Codex connected or signed out in the Linux: the site learns what the phone runs now.
    globalThis.addEventListener?.('dotop-linux-engines', () => { if (phone.running && phone.token) phoneHello().catch(() => {}); });
    // Back from sleep, from the page cache or on the network again: a closed channel is tried at once instead of
    // after the pause, and one that went quiet while the phone slept (no ping in 25 s) is opened again.
    const back = () => phoneCheckChannel(25000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') back(); });
    globalThis.addEventListener?.('pageshow', event => { if (event.persisted) back(); });
    globalThis.addEventListener?.('online', back);
    globalThis.navigator?.storage?.persist?.()?.catch?.(() => {});
  }
}

// The page opened with an account: the phone works for it if it was turned on for it here.
export function startPhone(owner) {
  if (!phoneSupported() || !owner) return;
  if (phone.owner && phone.owner !== owner) phoneStop();
  const link = phoneLinks()[owner];
  if (!link?.token || !link?.deviceId) { Object.assign(phone, { owner, linked: false, token: '', deviceId: '' }); phoneChanged(); return; }
  Object.assign(phone, { owner, linked: true, token: link.token, deviceId: link.deviceId, name: link.name || '' });
  phoneBegin();
}

// Signed out or another account: this one's agent stops, its link and files stay for its return.
export function stopPhone() {
  phoneStop();
  Object.assign(phone, { owner: '', linked: false, token: '', deviceId: '', workspaces: [] });
}

// The person turns the phone into a computer: the site gives this browser a device of its own.
export async function linkPhone(apiCall, owner, name) {
  if (!phoneSupported()) throw new Error('Этот браузер не умеет хранить проекты');
  if (!owner) throw new Error('Войди в аккаунт');
  const answer = await apiCall('POST', '/api/devices/phone', { name, deviceId: phoneLinks()[owner]?.deviceId || '' });
  phoneSaveLink(owner, { token: answer.token, deviceId: answer.deviceId, name });
  if (phone.owner !== owner) phoneStop();
  phone.abort?.abort();
  Object.assign(phone, { owner, linked: true, token: answer.token, deviceId: answer.deviceId, name, error: '' });
  if (phone.running) phone.wake?.();
  else phoneBegin();
  phoneChanged();
  return answer.deviceId;
}

// Off on this phone: the agent stops; the projects' files stay in the browser for when it is on again.
export function unlinkPhone() {
  phoneSaveLink(phone.owner, null);
  phone.linked = false;
  phone.token = '';
  phoneStop();
}

// The person picked files on the phone for a project: they go in, and the site's list of files learns it.
export async function addPhoneFiles(key, files) {
  const added = await phoneAddFiles(key, files);
  phoneHello().catch(() => {});
  return added;
}
