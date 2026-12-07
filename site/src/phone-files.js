// The files of the projects of a phone (phone.js): one home, the browser's storage (IndexedDB) on the phone.
// The Files page, the phone's own AI, the preview and the ZIP read and write them there, and the Linux of the page
// (linux.js) gets each project as its folder ~/dotop/<name>: a file system over the same records (ProjectFs),
// mounted over 9p, so Claude Code and Codex work on the project itself, not on a copy, and a file is read from
// the storage only when a program asks for it. The browser keeps the files on the phone's disk; the tab's memory
// holds only the list of names and the files open in the Linux.
//
// A record per file, keyed «<project key>/<path>»: { path, text | blob, size, mtime, mode? }. A folder the Linux
// made is { path, dir: true }, a link { path, link }; other folders are what the paths say.
// Saves wait on timers of a worker (clock.js): Safari slows the page's own while it is hidden.

import { clockLater, clockCancel } from './clock.js';

export const TEXT_LIMIT = 2 * 1024 * 1024;
// Folders the programs make for themselves: kept in the project, not shown in Files, not put in the ZIP.
export const HIDDEN = ['node_modules', '.git', '.venv', 'venv', '__pycache__', '.cache', '.claude', '.codex', '.next', '.prostim'];
export const hiddenPath = path => String(path).split('/').some(part => HIDDEN.includes(part));
export const isFileRecord = record => Boolean(record) && !record.dir && record.link === undefined;

/* The storage */

let db = null;
function openDb() {
  db ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('dotop-phone', 1);
    request.onupgradeneeded = () => { const base = request.result; if (!base.objectStoreNames.contains('files')) base.createObjectStore('files'); if (!base.objectStoreNames.contains('meta')) base.createObjectStore('meta'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return db;
}

export async function idb(store, mode, act) {
  const base = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = base.transaction(store, mode);
    const request = act(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error('Хранилище браузера не ответило'));
  });
}

export const metaGet = key => idb('meta', 'readonly', store => store.get(key));
export const metaSet = (key, value) => idb('meta', 'readwrite', store => store.put(value, key));
export const projectRange = key => IDBKeyRange.bound(`${key}/`, `${key}/\uffff`);

export function cleanPath(value) {
  const parts = String(value || '').replace(/\\/g, '/').split('/').filter(part => part && part !== '.');
  if (parts.some(part => part === '..' || part.length > 120)) throw new Error('Путь выходит за папку проекта');
  const clean = parts.join('/');
  if (clean.length > 400) throw new Error('Слишком длинный путь');
  return clean;
}

// Every record of a project, a few at a time: a big project is never in memory at once.
export async function* scanProject(key, batch = 200) {
  const base = await openDb();
  let after = null;
  for (;;) {
    const range = after === null ? projectRange(key) : IDBKeyRange.bound(after, `${key}/\uffff`, true);
    const [keys, values] = await new Promise((resolve, reject) => {
      const transaction = base.transaction('files', 'readonly');
      const store = transaction.objectStore('files');
      const names = store.getAllKeys(range, batch);
      const records = store.getAll(range, batch);
      transaction.oncomplete = () => resolve([names.result, records.result]);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error('Хранилище браузера не ответило'));
    });
    for (const value of values || []) yield value;
    if (!keys || keys.length < batch) return;
    after = keys[keys.length - 1];
  }
}

export const getRecord = (key, file) => idb('files', 'readonly', store => store.get(`${key}/${file}`));

export function makeRecord(file, value, mtime = Date.now()) {
  return typeof value === 'string' ? { path: file, text: value, size: new Blob([value]).size, mtime } : { path: file, blob: value, size: value.size, mtime };
}

// A write from the page (Files, the phone's AI, an upload): the Linux sees it within a second.
export async function putRecord(key, file, value) {
  await keepBefore(key, file, () => currentRecord(key, file));
  const record = makeRecord(file, value);
  live().get(key)?.outside(file, 'put');
  await idb('files', 'readwrite', store => store.put(record, `${key}/${file}`));
  live().get(key)?.outside(file);
  return record;
}

export async function deleteRecord(key, file) {
  await keepBefore(key, file, () => currentRecord(key, file));
  live().get(key)?.outside(file, 'delete');
  await idb('files', 'readwrite', store => store.delete(`${key}/${file}`));
  live().get(key)?.outside(file);
}

// A path's record as the project has it now: a write of the Linux that has not reached the storage counts.
function currentRecord(key, file) {
  const fs = live().get(key);
  return fs && !fs.closed ? fs.store.get(file) : getRecord(key, file);
}

/* Undo of a task («Откатить» on the site, phone.js). From the start of a task that may change files to its end,
   each path it changes is kept as it was before, in the meta store («undo:<key>/<id>/<path>»), whoever writes it:
   the phone's own AI, Claude Code or Codex in the Linux, an upload. «Откатить» puts back what the task and the
   tasks after it changed, and keeps what it replaces under an id of its own, which «Вернуть» puts back. The last
   UNDO_KEPT tasks of a project are kept; the hidden folders (node_modules, .git…) are not. */
const UNDO_FILES = 5000;
const UNDO_KEPT = 30;
const undoRecordings = new Map();
const undoListKey = key => `undos:${key}`;
const undoEntryKey = (key, id, file) => `undo:${key}/${id}/${file}`;
const undoRange = (key, id) => IDBKeyRange.bound(`undo:${key}/${id}/`, `undo:${key}/${id}/\uffff`);
const newUndoId = () => `ph${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
let undoQueue = Promise.resolve();
const undoLocked = act => { const next = undoQueue.catch(() => {}).then(act); undoQueue = next; return next; };

// Before the first change of a path during a task: the path as it was goes into the task's record. `read` is
// called now, before the write it comes with, so the copy is never of the task's own version; the write need
// not wait for the copy to be saved (finishCheckpoint does).
function keepBefore(key, file, read) {
  const recordings = undoRecordings.get(key);
  if (!recordings?.size || hiddenPath(file)) return null;
  let original = null;
  const waits = [];
  for (const recording of recordings) {
    let wait = recording.files.get(file);
    if (!wait) {
      if (recording.files.size >= UNDO_FILES) { recording.partial = true; continue; }
      if (!original) { try { original = Promise.resolve(read()); } catch (error) { original = Promise.reject(error); } }
      wait = original.then(record => metaSet(undoEntryKey(key, recording.id, file), { file, record: record || null }))
        .catch(() => { recording.partial = true; recording.lost.add(file); });
      recording.files.set(file, wait);
    }
    waits.push(wait);
  }
  return waits.length ? Promise.all(waits) : null;
}

// Two records with the same content (a blob by its size and time).
function sameRecord(left, right) {
  if (!left || !right) return !left && !right;
  if (left.dir || right.dir) return Boolean(left.dir && right.dir);
  if (left.link !== undefined || right.link !== undefined) return left.link === right.link;
  if (left.text !== undefined || right.text !== undefined) return left.text === right.text;
  return Boolean(left.blob && right.blob && left.size === right.size && left.mtime === right.mtime);
}

const recordStatus = (before, after) => !before ? '??' : !after ? 'D' : 'M';

export function startCheckpoint(key) {
  const recording = { id: newUndoId(), key, at: Date.now(), files: new Map(), lost: new Set(), partial: false };
  if (!undoRecordings.has(key)) undoRecordings.set(key, new Set());
  undoRecordings.get(key).add(recording);
  return recording;
}

// The task is over: its record is kept if it changed something. Returns what changed, as the agent of a
// computer says it: [{ path, status: «??» new, «M» changed, «D» deleted }].
export async function finishCheckpoint(recording) {
  const { key, id } = recording;
  undoRecordings.get(key)?.delete(recording);
  if (!undoRecordings.get(key)?.size) undoRecordings.delete(key);
  await Promise.all(recording.files.values());
  const changes = [];
  for (const file of recording.files.keys()) {
    if (recording.lost.has(file)) continue;
    const entry = await metaGet(undoEntryKey(key, id, file)).catch(() => null);
    if (!entry) continue;
    const now = await currentRecord(key, file).catch(() => undefined);
    if (!sameRecord(entry.record, now) && !now?.dir && !entry.record?.dir) changes.push({ path: file, status: recordStatus(entry.record, now) });
  }
  await undoLocked(async () => {
    if (!changes.length) { await idb('meta', 'readwrite', store => store.delete(undoRange(key, id))).catch(() => {}); return; }
    await saveUndoList(key, [...((await metaGet(undoListKey(key)).catch(() => null)) || []), { id, at: recording.at, ...(recording.partial ? { partial: true } : {}) }]);
  });
  return changes;
}

// The list of a project's undo records, the oldest ones gone with their copies.
async function saveUndoList(key, list) {
  const tasks = list.filter(item => !item.undo);
  const undos = list.filter(item => item.undo);
  const drop = new Set([...tasks.slice(0, Math.max(0, tasks.length - UNDO_KEPT)), ...undos.slice(0, Math.max(0, undos.length - 10))].map(item => item.id));
  if (drop.size) await idb('meta', 'readwrite', store => { for (const id of drop) store.delete(undoRange(key, id)); }).catch(() => {});
  await metaSet(undoListKey(key), list.filter(item => !drop.has(item.id)));
}

// «Откатить» (id of a task's record): each path the task or a later one changed, back to how it was before the
// first of them changed it. «Вернуть» (id a revert gave): the paths back to how they were before that revert.
// Returns { undo: the id that takes this back, files: how many paths changed }.
export function revertCheckpoint(key, id) {
  return undoLocked(async () => {
    const list = (await metaGet(undoListKey(key))) || [];
    const at = list.findIndex(item => item.id === id);
    if (at < 0) throw new Error(`Точки отката этой задачи на телефоне уже нет: он хранит последние ${UNDO_KEPT} задач проекта`);
    const chain = list[at].undo ? [list[at]] : list.slice(at).filter(item => !item.undo);
    const originals = new Map();
    for (const item of chain) {
      const entries = await idb('meta', 'readonly', store => store.getAll(undoRange(key, item.id)));
      for (const entry of entries || []) if (!originals.has(entry.file)) originals.set(entry.file, entry.record || null);
    }
    const changed = [];
    for (const [file, record] of originals) {
      const now = await currentRecord(key, file);
      if (!sameRecord(now, record)) changed.push({ file, record, now: now || null });
    }
    // What is there now is kept first, under the id «Вернуть» gets.
    const undo = { id: newUndoId(), at: Date.now(), undo: true };
    if (changed.length) await idb('meta', 'readwrite', store => { for (const item of changed) store.put({ file: item.file, record: item.now }, undoEntryKey(key, undo.id, item.file)); });
    // The files back, with the time of now: a watcher or a build sees they changed.
    const fs = live().get(key);
    for (const item of changed) fs?.store.forget(item.file);
    const time = Date.now();
    if (changed.length) await idb('files', 'readwrite', store => { for (const item of changed) item.record ? store.put(item.record.dir || item.record.link !== undefined ? item.record : { ...item.record, mtime: time }, `${key}/${item.file}`) : store.delete(`${key}/${item.file}`); });
    for (const item of changed) await fs?.settle(item.file).catch(() => {});
    await saveUndoList(key, [...list, undo]);
    return { undo: undo.id, files: changed.filter(item => !item.record?.dir && !item.now?.dir).length };
  });
}

// A project taken off the phone: its undo records go with it.
export async function forgetCheckpoints(key) {
  const list = (await metaGet(undoListKey(key)).catch(() => null)) || [];
  await idb('meta', 'readwrite', store => { for (const item of list) store.delete(undoRange(key, item.id)); store.delete(undoListKey(key)); }).catch(() => {});
}

/* The project as a file system of the Linux */

const MIB = 1048576;
const SMALL = 8 * MIB;       // a file up to this size is worked on in memory while it is open
const SPILL = 8 * MIB;       // unsaved bytes of a bigger file that go to the storage before more come
const IDLE_FLUSH = 3000;     // a file left open is saved this long after its last write
const DIRECT_SIZE = MIB;     // a bigger file is not kept in the Linux's file cache
const TRACK_LIMIT = 3000;
const encoder = new TextEncoder();

const fail = code => Object.assign(new Error(code), { code });
const parentOf = path => path.slice(0, path.lastIndexOf('/')) || '/';
const join = (dir, name) => dir === '/' ? `/${name}` : `${dir}/${name}`;
const rel = path => path.slice(1);
// A path as the guest or a record gives it, «/» first; «..» never leaves the project.
const normal = path => `/${String(path || '').split('/').filter(part => part && part !== '.' && part !== '..').join('/')}`;
const live = () => (globalThis.__dotopProjectFs ||= new Map());

// Text the phone keeps as text: UTF-8, no NUL, not too big. Anything else is kept as a file.
export function asText(bytes) {
  if (bytes.length > TEXT_LIMIT || bytes.includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
}

// The records of one project: writes wait in memory a moment and go in one transaction, as the Linux makes many
// small files at once (an npm install), and a read sees a write that has not gone yet.
export function idbStore(key) {
  const pending = new Map();
  const flying = new Map();
  let bytes = 0;
  let timer = null;
  let committing = null;
  let error = null;
  const full = file => `${key}/${file}`;
  const weight = record => record ? (record.text?.length || 0) * 2 + (record.blob?.size || 0) : 0;
  async function commit() {
    clockCancel(timer);
    timer = null;
    while (committing) await committing;
    if (!pending.size) { if (error) throw error; return; }
    const batch = new Map(pending);
    pending.clear();
    bytes = 0;
    for (const [file, record] of batch) flying.set(file, record);
    committing = idb('files', 'readwrite', store => { for (const [file, record] of batch) record ? store.put(record, full(file)) : store.delete(full(file)); })
      .then(() => { error = null; }, reason => { error = /quota/i.test(`${reason?.name} ${reason?.message}`) ? fail('ENOSPC') : fail('EIO'); console.warn('[dotop] project files not saved', reason); })
      .finally(() => { for (const file of batch.keys()) if (flying.get(file) === batch.get(file)) flying.delete(file); committing = null; });
    await committing;
    if (error) throw error;
  }
  const later = () => { if (!timer) timer = clockLater(() => commit().catch(() => {}), 40); };
  return {
    async *scan() {
      // Pieces of a big file left by a page that closed while writing it.
      await idb('meta', 'readwrite', store => store.delete(IDBKeyRange.bound(`part:${key}/`, `part:${key}/\uffff`))).catch(() => {});
      yield* scanProject(key);
    },
    async get(file) {
      if (pending.has(file)) return pending.get(file) || undefined;
      if (flying.has(file)) return flying.get(file) || undefined;
      return idb('files', 'readonly', store => store.get(full(file)));
    },
    async put(file, record) {
      keepBefore(key, file, () => this.get(file));
      bytes += weight(record) - weight(pending.get(file));
      pending.set(file, record);
      if (bytes > 4 * MIB || pending.size >= 400) await commit(); else later();
    },
    async remove(file) {
      keepBefore(key, file, () => this.get(file));
      bytes -= weight(pending.get(file));
      pending.set(file, null);
      later();
    },
    // The record saved now, as the storage has it: its blob is then read from the disk, not kept in memory.
    async putNow(file, record) {
      await this.put(file, record);
      await commit();
      return idb('files', 'readonly', store => store.get(full(file)));
    },
    async part(name, blob) {
      const id = `part:${key}/${name}`;
      await idb('meta', 'readwrite', store => store.put(blob, id));
      return { id, blob: await idb('meta', 'readonly', store => store.get(id)) };
    },
    dropParts(ids) { if (ids.length) idb('meta', 'readwrite', store => { for (const id of ids) store.delete(id); }).catch(() => {}); },
    // A write from the page: it wins over one of the Linux that has not gone yet.
    forget(file) { if (pending.has(file)) { bytes -= weight(pending.get(file)); pending.delete(file); } },
    flush: () => commit(),
    drop() { clockCancel(timer); timer = null; pending.clear(); bytes = 0; }
  };
}

// The content of an open file, shared by all who have it open. Up to SMALL it is bytes in memory; a bigger file
// is its blob in the storage («base») with the written pieces over it («extents»), and when those grow past
// SPILL they go to the storage first.
class Body {
  constructor(node) {
    this.node = node;
    this.kind = 'mem';
    this.bytes = new Uint8Array(0);
    this.size = 0;
    this.base = null;
    this.extents = [];
    this.parts = [];
    this.dirty = false;
    this.loaded = null;
    this.ready = false;
    this.chain = Promise.resolve();
    this.timer = null;
  }

  run(act) {
    const next = this.chain.then(act);
    this.chain = next.catch(() => {});
    return next;
  }

  async load(store) {
    this.loaded ||= (async () => {
      const record = this.node.stored === false ? null : await store.get(rel(this.node.path));
      if (record?.text !== undefined) { this.bytes = encoder.encode(record.text); this.size = this.bytes.length; }
      else if (record?.blob && record.blob.size > SMALL) { this.kind = 'big'; this.base = record.blob; this.size = record.blob.size; }
      else if (record?.blob) { this.bytes = new Uint8Array(await record.blob.arrayBuffer()); this.size = this.bytes.length; }
      this.ready = true;
    })();
    return this.loaded;
  }

  async read(offset, length) {
    const end = Math.min(offset + length, this.size);
    if (end <= offset) return new Uint8Array(0);
    if (this.kind === 'mem') return this.bytes.slice(offset, end);
    const out = new Uint8Array(end - offset);
    const baseEnd = Math.min(end, this.base.size);
    if (offset < baseEnd) out.set(new Uint8Array(await this.base.slice(offset, baseEnd).arrayBuffer()), 0);
    for (const extent of this.extents) {
      const from = Math.max(offset, extent.off);
      const to = Math.min(end, extent.off + extent.len);
      if (from < to) out.set(extent.buf.subarray(from - extent.off, to - extent.off), from - offset);
    }
    return out;
  }

  async write(offset, data, store) {
    const end = offset + data.length;
    if (this.kind === 'mem' && end > SMALL) {
      // Too big for memory: what it has becomes the first piece over an empty base.
      this.kind = 'big';
      this.base = new Blob([]);
      this.extents = this.size ? [{ off: 0, buf: this.bytes.slice(0, this.size), len: this.size }] : [];
      this.bytes = new Uint8Array(0);
    }
    if (this.kind === 'mem') {
      if (end > this.bytes.length) {
        const grown = new Uint8Array(Math.max(end, Math.min(SMALL, this.bytes.length * 2 + 4096)));
        grown.set(this.bytes.subarray(0, this.size));
        this.bytes = grown;
      }
      if (offset > this.size) this.bytes.fill(0, this.size, offset);
      this.bytes.set(data, offset);
      this.size = Math.max(this.size, end);
    } else {
      this.overlay(offset, data);
      this.size = Math.max(this.size, end);
      if (this.extents.reduce((sum, extent) => sum + extent.len, 0) > SPILL) await this.spill(store);
    }
    this.dirty = true;
    return data.length;
  }

  overlay(offset, data) {
    const last = this.extents[this.extents.length - 1];
    // Most writes go on where the last one ended: that piece grows.
    if (last && last.off + last.len === offset && this.extents.every(extent => extent.off <= offset)) {
      if (last.len + data.length > last.buf.length) {
        const grown = new Uint8Array(Math.max(last.len + data.length, Math.min(SPILL + data.length, last.buf.length * 2)));
        grown.set(last.buf.subarray(0, last.len));
        last.buf = grown;
      }
      last.buf.set(data, last.len);
      last.len += data.length;
      return;
    }
    const end = offset + data.length;
    const kept = [];
    for (const extent of this.extents) {
      const extentEnd = extent.off + extent.len;
      if (extentEnd <= offset || extent.off >= end) { kept.push(extent); continue; }
      if (extent.off < offset) kept.push({ off: extent.off, buf: extent.buf.slice(0, offset - extent.off), len: offset - extent.off });
      if (extentEnd > end) kept.push({ off: end, buf: extent.buf.slice(end - extent.off, extent.len), len: extentEnd - end });
    }
    kept.push({ off: offset, buf: data.slice(), len: data.length });
    this.extents = kept.sort((left, right) => left.off - right.off);
  }

  // The file as pieces for a Blob: the base where nothing was written over it, the written pieces, zeros in gaps.
  pieces() {
    const out = [];
    let at = 0;
    const fill = upto => {
      if (upto <= at) return;
      const fromBase = Math.min(upto, this.base.size);
      if (at < fromBase) out.push(this.base.slice(at, fromBase));
      if (upto > Math.max(at, this.base.size)) out.push(new Uint8Array(upto - Math.max(at, this.base.size)));
      at = upto;
    };
    for (const extent of this.extents) {
      if (extent.off >= this.size) break;
      fill(extent.off);
      const len = Math.min(extent.len, this.size - extent.off);
      out.push(extent.buf.slice(0, len));
      at = extent.off + len;
    }
    fill(this.size);
    return out;
  }

  // Unsaved pieces of a big file to the storage, so the tab's memory does not grow with the file.
  async spill(store) {
    const first = this.extents[0];
    if (first && first.off >= this.base.size) {
      // Written on past the end, as a download or a copy does: the new tail is a piece of its own.
      const tail = new Blob(this.pieces().slice(this.base.size ? 1 : 0));
      const part = await store.part(`${rel(this.node.path)}#${Date.now().toString(36)}${this.parts.length}`, tail);
      this.parts.push(part.id);
      this.base = new Blob([this.base, part.blob || tail]);
      this.extents = [];
      return;
    }
    await this.save(store);
  }

  setSize(size) {
    if (size === this.size) return;
    if (size === 0) {
      this.kind = 'mem';
      this.bytes = new Uint8Array(0);
      this.base = null;
      this.extents = [];
      this.size = 0;
      this.dirty = true;
      return;
    }
    if (this.kind === 'mem' && size <= SMALL) {
      if (size > this.bytes.length) { const grown = new Uint8Array(size); grown.set(this.bytes.subarray(0, this.size)); this.bytes = grown; }
      else if (size > this.size) this.bytes.fill(0, this.size, size);
    } else if (this.kind === 'mem') {
      this.kind = 'big';
      this.base = new Blob([this.bytes.subarray(0, this.size)]);
      this.bytes = new Uint8Array(0);
    } else {
      if (size < this.base.size) this.base = this.base.slice(0, size);
      this.extents = this.extents.filter(extent => extent.off < size).map(extent => extent.off + extent.len > size ? { ...extent, len: size - extent.off } : extent);
    }
    this.size = size;
    this.dirty = true;
  }

  // The file into its record.
  async save(store) {
    clockCancel(this.timer);
    this.timer = null;
    const node = this.node;
    if (node.gone) { this.dirty = false; return; }
    const record = { path: rel(node.path), size: this.size, mtime: Math.round(node.mtimeMs) };
    if (node.mode !== undefined) record.mode = node.mode;
    if (this.kind === 'mem') {
      const bytes = this.bytes.subarray(0, this.size);
      const text = asText(bytes);
      if (text !== null) record.text = text; else record.blob = new Blob([bytes]);
      this.dirty = false;
      node.stored = true;
      await store.put(record.path, record);
      return;
    }
    record.blob = new Blob(this.pieces());
    this.dirty = false;
    const saved = await store.putNow(record.path, record);
    node.stored = true;
    store.dropParts(this.parts);
    this.parts = [];
    this.extents = [];
    this.base = saved?.blob || record.blob;
  }
}

export class ProjectFs {
  constructor(key, store) {
    this.key = key;
    this.store = store;
    this.nodes = null;
    this.kids = null;
    this.ready = null;
    this.locked = false;
    this.track = null;
    this.closed = false;
    this.estimate = null;
  }

  async load() {
    if (this.closed) throw fail('ENOENT');
    this.ready ||= (async () => {
      this.nodes = new Map([['/', { type: 'dir', path: '/', mtimeMs: Date.now(), explicit: true }]]);
      this.kids = new Map([['/', new Set()]]);
      for await (const record of this.store.scan()) {
        const path = normal(record.path);
        if (path === '/' || this.nodes.has(path)) continue;
        if (record.dir) this.attach(path, { type: 'dir', mtimeMs: record.mtime || Date.now(), mode: record.mode, explicit: true });
        else if (record.link !== undefined) this.attach(path, { type: 'symlink', target: String(record.link), mtimeMs: record.mtime || Date.now() });
        else this.attach(path, { type: 'file', size: record.size || 0, mtimeMs: record.mtime || Date.now(), mode: record.mode, stored: true });
      }
    })();
    try { await this.ready; } catch (error) { this.ready = null; throw error; }
  }

  // A path into the list, with the folders above it.
  attach(path, node) {
    const parent = parentOf(path);
    if (!this.nodes.has(parent)) this.attach(parent, { type: 'dir', mtimeMs: node.mtimeMs, explicit: false });
    const above = this.nodes.get(parent);
    if (above.type !== 'dir') return;
    node.path = path;
    this.nodes.set(path, node);
    this.kids.get(parent).add(path.slice(path.lastIndexOf('/') + 1));
    if (node.type === 'dir' && !this.kids.has(path)) this.kids.set(path, new Set());
  }

  detach(path) {
    const node = this.nodes.get(path);
    this.nodes.delete(path);
    this.kids.get(parentOf(path))?.delete(path.slice(path.lastIndexOf('/') + 1));
    if (node?.type === 'dir') this.kids.delete(path);
    return node;
  }

  async node(path) {
    await this.load();
    const node = this.nodes.get(path);
    if (!node) throw fail('ENOENT');
    return node;
  }

  async parentDir(path) {
    await this.load();
    const parent = this.nodes.get(parentOf(path));
    if (!parent) throw fail('ENOENT');
    if (parent.type !== 'dir') throw fail('ENOTDIR');
    if (this.nodes.has(path)) throw fail('EEXIST');
  }

  writable() {
    if (this.closed) throw fail('ENOENT');
    if (this.locked) throw fail('EROFS');
  }

  // A folder emptied by the Linux stays a folder after a reload: it gets a record of its own.
  keepParent(path) {
    const parent = this.nodes.get(parentOf(path));
    if (parent && parent.path !== '/' && !parent.explicit && !this.kids.get(parent.path)?.size) {
      parent.explicit = true;
      this.store.put(rel(parent.path), { path: rel(parent.path), dir: true, mtime: Math.round(parent.mtimeMs) }).catch(() => {});
    }
  }

  /* What a task changed (linux-tasks.js): each path as it was when the task first touched it. */

  begin({ readOnly = false } = {}) {
    this.track = new Map();
    this.locked = readOnly;
  }

  async touch(path) {
    if (!this.track || this.track.has(path) || hiddenPath(path) || this.track.size >= TRACK_LIMIT) return;
    const node = this.nodes.get(path);
    const entry = { existed: node?.type === 'file', before: null };
    this.track.set(path, entry);
    if (entry.existed && (node.body?.size ?? node.size ?? 0) <= TEXT_LIMIT) entry.before = await this.text(node).catch(() => null);
  }

  before(path) { return this.track?.get(normal(path))?.before ?? null; }

  async text(node) {
    if (node.body && !node.body.dirty && node.body.kind === 'mem' && node.body.loaded) { await node.body.loaded; return asText(node.body.bytes.subarray(0, node.body.size)); }
    if (node.body?.dirty) return null;
    const record = await this.store.get(rel(node.path));
    return record?.text ?? null;
  }

  // The task's changes, saved: [{ path, kind: add | edit | delete, before, after }].
  async end() {
    const track = this.track;
    this.track = null;
    this.locked = false;
    await this.flush().catch(() => {});
    const changes = [];
    for (const [path, entry] of track || []) {
      const node = this.nodes?.get(path);
      const exists = node?.type === 'file';
      if (!entry.existed && !exists) continue;
      const after = exists ? await this.text(node).catch(() => null) : null;
      if (entry.existed && exists && after !== null && after === entry.before) continue;
      changes.push({ path: rel(path), kind: !entry.existed ? 'add' : exists ? 'edit' : 'delete', before: entry.before, after });
    }
    return changes;
  }

  // Everything the Linux wrote, into the storage.
  async flush() {
    if (!this.nodes) return;
    for (const node of this.nodes.values()) if (node.body?.dirty) await node.body.run(() => node.body.dirty ? node.body.save(this.store) : null);
    await this.store.flush();
  }

  // The page changed a file (Files, the phone's AI, an upload): the list follows; the Linux sees it within a second.
  outside(file, phase) {
    if (!this.nodes) return;
    let path;
    try { path = `/${cleanPath(file)}`; } catch { return; }
    if (phase) { this.store.forget(rel(path)); return; }
    return this.store.get(rel(path)).then(record => {
      const node = this.nodes.get(path);
      if (!record) { if (node && node.type !== 'dir' && !node.body?.dirty) { node.gone = !node.opens; this.detach(path); } return; }
      if (node && node.type !== 'file') return;
      if (node) {
        node.size = record.size || 0;
        node.mtimeMs = record.mtime || Date.now();
        node.stored = true;
        if (node.body && !node.body.dirty) { const body = new Body(node); node.body = node.opens ? body : null; }
      } else this.attach(path, { type: 'file', size: record.size || 0, mtimeMs: record.mtime || Date.now(), stored: true });
    }).catch(() => {});
  }

  // A record the page put back (a revert): the list follows, a folder or a link too, and folders left empty
  // without a record of their own go, as after a reload.
  async settle(file) {
    if (!this.nodes) return;
    let path;
    try { path = `/${cleanPath(file)}`; } catch { return; }
    if (path === '/') return;
    const record = await this.store.get(rel(path));
    const node = this.nodes.get(path);
    if (isFileRecord(record)) {
      if (node && node.type !== 'file') { if (this.kids.get(path)?.size) return; this.detach(path); }
      return this.outside(file);
    }
    if (record?.dir) {
      if (!node) this.attach(path, { type: 'dir', mtimeMs: record.mtime || Date.now(), mode: record.mode, explicit: true });
      else if (node.type === 'dir') node.explicit = true;
      return;
    }
    if (record) {
      if (!node) this.attach(path, { type: 'symlink', target: String(record.link), mtimeMs: record.mtime || Date.now() });
      else if (node.type === 'symlink') node.target = String(record.link);
      return;
    }
    if (node?.type === 'dir') { if (this.kids.get(path)?.size) { node.explicit = false; return; } this.detach(path); }
    else if (node && !node.body?.dirty) { node.gone = !node.opens; this.detach(path); }
    for (let up = parentOf(path); up !== '/'; up = parentOf(up)) {
      const dir = this.nodes.get(up);
      if (!dir || dir.type !== 'dir' || dir.explicit || this.kids.get(up)?.size) break;
      this.detach(up);
    }
  }

  // unkernel: the last mount of it is gone (unmounted, or the Linux stopped). What was written is saved; the
  // list stays for the next mount.
  async close() {
    await this.flush().catch(() => {});
    for (const node of this.nodes?.values() || []) {
      node.opens = 0;
      if (node.body && !node.body.dirty) { clockCancel(node.body.timer); if (node.body.ready) node.size = node.body.size; node.body = null; }
    }
  }

  // The project is gone from the phone: nothing more is written for it.
  dispose() {
    this.closed = true;
    this.store.drop();
    for (const node of this.nodes?.values() || []) { node.gone = true; if (node.body) clockCancel(node.body.timer); }
  }

  attr(node) {
    const size = node.type === 'file' ? (node.body?.ready ? node.body.size : node.size || 0) : node.type === 'symlink' ? encoder.encode(node.target).length : 4096;
    const mode = node.mode ?? (node.type === 'dir' ? 0o755 : node.type === 'symlink' ? 0o777 : 0o644);
    // A big file is read from the storage each time, not kept in the Linux's file cache: reading a project's
    // assets would fill the Linux's memory, and the tab's with it, faster than the cache keeper empties it.
    return { type: node.type, mode, size, mtimeMs: node.mtimeMs, ctimeMs: node.mtimeMs, atimeMs: node.mtimeMs, ...(node.type === 'file' && size > DIRECT_SIZE ? { version: 0 } : {}) };
  }

  /* Fs (unkernel's mount): paths absolute, «/» the project's folder. */

  async getattr(path) { return this.attr(await this.node(path)); }

  async readdir(path) {
    const node = await this.node(path);
    if (node.type !== 'dir') throw fail('ENOTDIR');
    return [...this.kids.get(path)].map(name => ({ name, type: this.nodes.get(join(path, name)).type }));
  }

  async open(path, flags) {
    const node = await this.node(path);
    if (node.type === 'dir') throw fail('EISDIR');
    if (node.type !== 'file') throw fail('EINVAL');
    if (flags.write) this.writable();
    const handle = this.handle(node, flags);
    if (flags.truncate) await handle.setattr({ size: 0 });
    return handle;
  }

  async create(path, mode) {
    this.writable();
    await this.parentDir(path);
    await this.touch(path);
    const node = { type: 'file', size: 0, mtimeMs: Date.now(), mode: mode && (mode & 0o7777) !== 0o644 ? mode & 0o7777 : undefined, stored: false };
    this.attach(path, node);
    const handle = this.handle(node, { read: true, write: true, append: false });
    node.body.loaded = Promise.resolve();
    node.body.ready = true;
    node.body.dirty = true;
    return handle;
  }

  handle(node, flags) {
    node.opens = (node.opens || 0) + 1;
    node.body ||= new Body(node);
    const fs = this;
    let open = true;
    const body = () => node.body || (node.body = new Body(node));
    const idle = current => { clockCancel(current.timer); current.timer = clockLater(() => { current.run(() => current.dirty ? current.save(fs.store) : null).catch(() => {}); }, IDLE_FLUSH); };
    return {
      async read(offset, length) {
        const current = body();
        await current.load(fs.store);
        return current.run(() => current.read(offset, length));
      },
      async write(offset, data) {
        fs.writable();
        const current = body();
        await current.load(fs.store);
        await fs.touch(node.path);
        const written = await current.run(() => current.write(flags.append ? current.size : offset, data, fs.store));
        node.mtimeMs = Date.now();
        idle(current);
        return written;
      },
      async getattr() { return fs.attr(node); },
      async setattr(attr) {
        if (attr.size !== undefined) {
          fs.writable();
          const current = body();
          await current.load(fs.store);
          await fs.touch(node.path);
          await current.run(() => current.setSize(attr.size));
          node.mtimeMs = Date.now();
          idle(current);
        }
        if (attr.mode !== undefined || attr.mtimeMs !== undefined) await fs.setattr(node.path, { mode: attr.mode, mtimeMs: attr.mtimeMs }, node);
      },
      async fsync() {
        const current = node.body;
        if (current?.dirty) await current.run(() => current.dirty ? current.save(fs.store) : null);
      },
      async close() {
        if (!open) return;
        open = false;
        node.opens -= 1;
        const current = node.body;
        if (!current) return;
        try {
          if (current.dirty) await current.run(() => current.dirty ? current.save(fs.store) : null);
        } finally {
          // Opened and closed unread, the body never loaded: the list keeps the size it has.
          if (!node.opens && node.body === current && !current.dirty) { clockCancel(current.timer); if (current.ready) node.size = current.size; node.body = null; }
        }
      }
    };
  }

  async mkdir(path, mode) {
    this.writable();
    await this.parentDir(path);
    const node = { type: 'dir', mtimeMs: Date.now(), mode: mode && (mode & 0o7777) !== 0o755 ? mode & 0o7777 : undefined, explicit: true };
    this.attach(path, node);
    await this.store.put(rel(path), { path: rel(path), dir: true, mtime: Math.round(node.mtimeMs), ...(node.mode !== undefined ? { mode: node.mode } : {}) });
  }

  async symlink(path, target) {
    this.writable();
    await this.parentDir(path);
    this.attach(path, { type: 'symlink', target, mtimeMs: Date.now() });
    await this.store.put(rel(path), { path: rel(path), link: target, mtime: Date.now() });
  }

  async readlink(path) {
    const node = await this.node(path);
    if (node.type !== 'symlink') throw fail('EINVAL');
    return node.target;
  }

  async remove(path, dir) {
    this.writable();
    const node = await this.node(path);
    if (dir) {
      if (node.type !== 'dir') throw fail('ENOTDIR');
      if (this.kids.get(path)?.size) throw fail('ENOTEMPTY');
    } else if (node.type === 'dir') throw fail('EISDIR');
    if (node.type === 'file') await this.touch(path);
    node.gone = true;
    this.detach(path);
    if (node.type !== 'dir' || node.explicit) await this.store.remove(rel(path));
    this.keepParent(path);
  }

  async rename(from, to) {
    this.writable();
    if (from === to) return;
    if (to.startsWith(`${from}/`)) throw fail('EINVAL');
    const node = await this.node(from);
    const parent = this.nodes.get(parentOf(to));
    if (!parent) throw fail('ENOENT');
    if (parent.type !== 'dir') throw fail('ENOTDIR');
    const there = this.nodes.get(to);
    if (there) {
      if (node.type === 'dir') {
        if (there.type !== 'dir') throw fail('ENOTDIR');
        if (this.kids.get(to)?.size) throw fail('ENOTEMPTY');
      } else if (there.type === 'dir') throw fail('EISDIR');
      if (there.type === 'file') await this.touch(to);
      there.gone = true;
      this.detach(to);
      if (there.type !== 'dir' || there.explicit) await this.store.remove(rel(to));
    }
    // The path and everything under it, deepest last, each record under its new name.
    const moving = [from, ...[...this.nodes.keys()].filter(path => path.startsWith(`${from}/`))].sort((left, right) => left.length - right.length);
    for (const path of moving) if (this.nodes.get(path).type === 'file') { await this.touch(path); await this.touch(to + path.slice(from.length)); }
    const nodes = moving.map(path => [path, this.nodes.get(path)]);
    for (const [path] of [...nodes].reverse()) this.detach(path);
    for (const [path, moved] of nodes) {
      const next = to + path.slice(from.length);
      this.attach(next, moved);
      if (moved.type === 'dir' && !moved.explicit) continue;
      if (moved.type === 'file' && moved.stored === false) continue;
      const record = await this.store.get(rel(path));
      await this.store.remove(rel(path));
      if (record) await this.store.put(rel(next), { ...record, path: rel(next) });
    }
    this.keepParent(from);
  }

  // `open`: the node of an open file, which keeps working after its path is renamed or removed.
  async setattr(path, attr, open = null) {
    const node = open || await this.node(path);
    if (attr.size !== undefined) {
      if (node.type !== 'file') throw fail('EISDIR');
      const handle = this.handle(node, { read: true, write: true, append: false });
      try { await handle.setattr({ size: attr.size }); } finally { await handle.close(); }
    }
    if (attr.mode === undefined && attr.mtimeMs === undefined) return;
    this.writable();
    if (attr.mode !== undefined) node.mode = attr.mode & 0o7777;
    if (attr.mtimeMs !== undefined) node.mtimeMs = attr.mtimeMs;
    if (node.type === 'dir') {
      if (attr.mode === undefined && !node.explicit) return;
      node.explicit = true;
      await this.store.put(rel(path), { path: rel(path), dir: true, mtime: Math.round(node.mtimeMs), ...(node.mode !== undefined ? { mode: node.mode } : {}) });
      return;
    }
    if (node.type !== 'file' || node.body?.dirty || node.gone) return;
    // A new time alone is not worth saving a big file again: its record keeps the old one.
    const record = node.stored === false ? null : await this.store.get(rel(path));
    if (!record || (attr.mode === undefined && record.blob && record.size > MIB)) return;
    await this.store.put(rel(path), { ...record, mtime: Math.round(node.mtimeMs), ...(node.mode !== undefined ? { mode: node.mode } : {}) });
  }

  statfs() {
    const now = Date.now();
    if (!this.estimate || now - this.estimate.at > 30000) {
      this.estimate = { at: now, quota: this.estimate?.quota || 64 * 1024 * MIB, usage: this.estimate?.usage || 0 };
      globalThis.navigator?.storage?.estimate?.().then(value => { this.estimate = { at: now, quota: value.quota || this.estimate.quota, usage: value.usage || 0 }; }).catch(() => {});
    }
    const blocks = Math.floor(this.estimate.quota / 4096);
    const free = Math.max(0, Math.floor((this.estimate.quota - this.estimate.usage) / 4096));
    return { bsize: 4096, blocks, bfree: free, bavail: free, files: 1 << 24, ffree: (1 << 24) - (this.nodes?.size || 0) };
  }
}

/* The projects of an account in its Linux: ~/dotop/<name> */

const mounts = new Map();
let linux = { vm: null, accountId: '' };

// The folder's name in Latin letters, as the site names a project's folder on a computer (server/index.mjs,
// folderName): «Проба папки» → Proba-papki. npm, make and the rest take such a name; the project keeps its own.
const PROJECT_TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
export function projectFolder(name) {
  const latin = [...String(name || '')].map(char => {
    const lower = char.toLowerCase();
    if (!(lower in PROJECT_TRANSLIT)) return char;
    const value = PROJECT_TRANSLIT[lower];
    return char !== lower && value ? value[0].toUpperCase() + value.slice(1) : value;
  }).join('');
  return latin.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|-+$/g, '').slice(0, 48) || 'project';
}

export const projectRoot = name => `/home/user/dotop/${projectFolder(name)}`;

// The folder a task worked in before the projects were mounted (a copy, ~/dotop/<key>), moved aside, not deleted.
const PREPARE = `set -e; root="$1"; old="$2"
mkdir -p /home/user/dotop
if [ -n "$old" ] && [ "$old" != "$root" ] && [ -d "$old" ] && ! grep -q " $old " /proc/mounts; then
  mkdir -p /home/user/.dotop-old && mv "$old" "/home/user/.dotop-old/\${old##*/}-$(date +%s)" && chown -R user:user /home/user/.dotop-old 2>/dev/null || true
fi
# Empty folders left by projects mounted under another name before (a mounted one answers EBUSY and stays).
for d in /home/user/dotop/*/; do d="\${d%/}"; [ "$d" = "$root" ] || rmdir "$d" 2>/dev/null || true; done
mkdir -p "$root"
chown user:user /home/user/dotop "$root"`;

const oldCopy = key => `/home/user/dotop/${String(key || 'project').replace(/[^\w.-]+/g, '_').replace(/^\.+/, '_').slice(0, 80) || 'project'}`;

export function projectFs(key) {
  let fs = live().get(key);
  if (!fs || fs.closed) { fs = new ProjectFs(key, idbStore(key)); live().set(key, fs); }
  return fs;
}

// The project mounted in the Linux, mounted now if it is not: { root, fs }. One mount at a time, of any project:
// PREPARE tidies ~/dotop and must not take a folder another mount is about to use.
let mounting = Promise.resolve();
export function mountProject(vm, workspace, others = []) {
  const next = mounting.catch(() => {}).then(() => mountNow(vm, workspace, others));
  mounting = next;
  return next;
}

async function mountNow(vm, workspace, others) {
  const fs = projectFs(workspace.key);
  const taken = new Set(others.filter(item => item.key !== workspace.key).map(item => projectFolder(item.name)));
  let folder = projectFolder(workspace.name);
  if (taken.has(folder)) folder = `${folder}-${String(workspace.key).replace(/\W+/g, '').slice(0, 4)}`;
  const root = `/home/user/dotop/${folder}`;
  const known = mounts.get(workspace.key);
  if (known?.vm === vm && known.root === root && known.mount.mounted) return { root, fs };
  if (known?.vm === vm && known.mount.mounted) await known.mount.unmount().catch(() => {});
  const ready = vm.mounts?.get?.(root);
  if (ready?.mounted) await ready.unmount().catch(() => {});
  const prepared = await vm.exec('sh', ['-c', PREPARE, 'sh', root, oldCopy(workspace.key)], { user: 'root', timeout: 60000 });
  if (prepared.exitCode !== 0) throw new Error(`Папка проекта не готова в Linux: ${String(prepared.stderr || '').slice(-300)}`);
  const mount = await vm.mount(root, fs, { requestTimeout: 120000 });
  mounts.set(workspace.key, { vm, root, mount });
  return { root, fs };
}

// Every project of the account mounted, the ones taken off the phone unmounted.
export async function mountProjects(vm = linux.vm, accountId = linux.accountId) {
  if (!vm || !accountId) return;
  const list = (await metaGet(`workspaces:${accountId}`).catch(() => null)) || [];
  for (const workspace of list) await mountProject(vm, workspace, list).catch(error => console.warn('[dotop] project not mounted', workspace.name, error));
  for (const [key, known] of mounts) {
    if (known.vm !== vm || list.some(item => item.key === key)) continue;
    await known.mount.unmount().catch(() => {});
    mounts.delete(key);
  }
}

// linux.js: the Linux that runs now, for the account; null once it stopped.
export function attachLinux(vm, accountId) {
  linux = { vm: vm || null, accountId: vm ? accountId || '' : '' };
  for (const [key, known] of mounts) if (known.vm !== linux.vm) mounts.delete(key);
  if (vm && accountId) mountProjects(vm, accountId).catch(() => {});
}

// phone.js: the list of projects changed.
export function projectsChanged(accountId) {
  if (linux.vm && accountId && accountId === linux.accountId) mountProjects().catch(() => {});
}

export const mountedRoot = key => mounts.get(key)?.root || '';

// The page is going away: what the Linux wrote goes into the storage now.
export function flushProjects() {
  return Promise.all([...live().values()].map(fs => fs.flush().catch(() => {})));
}

// A project taken off the phone: the Linux lets go of it before its records go.
export async function forgetProject(key) {
  const fs = live().get(key);
  fs?.dispose();
  live().delete(key);
  const known = mounts.get(key);
  mounts.delete(key);
  await known?.mount.unmount().catch(() => {});
}
