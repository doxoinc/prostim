// Recordings of games («Сломалось» in the player). What the recorder sent (src/replay.js) is checked here field by
// field: it comes from the page of somebody's game, not from dotop. The recording lies packed among the uploads,
// under a name /uploads/ never serves; what it is about stays in the state, by its key.
//
// The key is a long random word, and whoever has it can read the recording: a program of the author's that repeats
// it has no session on dotop. The page shows the key only to the author and to the person who sent the recording.
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { deviceName } from '../src/bugs.js';

const pack = promisify(gzip);
const unpack = promisify(gunzip);

export const RECORD_BYTES = 1600 * 1024;
export const REPLAY_KEEP = 120 * 864e5;
export const REPLAY_AFTER_CHECK = 14 * 864e5;
export const REPLAYS_PER_PROJECT = 200;
const SHOT_BYTES = 400 * 1024;

const number = (value, min, max, or = 0) => { const n = Number(value); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : or; };
const text = (value, max) => (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
const list = (value, max) => (Array.isArray(value) ? value.slice(0, max) : []);
const pairs = value => list(value, 400).filter(item => Array.isArray(item) && typeof item[0] === 'string' && typeof item[1] === 'string').map(item => [item[0].slice(0, 200), item[1].slice(0, 60000)]);
const pageUrl = value => { try { const url = new URL(String(value)); return /^https?:$/.test(url.protocol) ? url.href.slice(0, 800) : ''; } catch { return ''; } };

// A step is a frame (a number) or ['t'|'r'|'d'|'w'|'k'|'e', numbers…, data]. Anything else, and there is no replay.
function cleanLog(value) {
  if (!Array.isArray(value) || value.length > 250000) return null;
  const log = [];
  for (const step of value) {
    if (typeof step === 'number') { if (!(step >= 0 && step < 1e8)) return null; log.push(step); continue; }
    if (!Array.isArray(step) || !/^[trdwke]$/.test(step[0]) || step.length > 5) return null;
    const numbers = step.slice(1, 4);
    if (!numbers.length || !numbers.every(item => Number.isFinite(item) && item >= 0 && item < 1e9)) return null;
    if (step[0] === 'e' && (step.length !== 5 || !step[4] || typeof step[4] !== 'object' || Array.isArray(step[4]))) return null;
    log.push(step);
  }
  return log;
}

export function cleanRecord(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
  const url = pageUrl(raw.url);
  const log = cleanLog(raw.log);
  if (!url || !log) return null;
  const size = [number(raw.size?.[0], 50, 10000, 390), number(raw.size?.[1], 50, 10000, 800), number(raw.size?.[2], 0.5, 6, 1)];
  const cut = raw.cut === true || !log.length;
  const errors = list(raw.errors, 40).map(item => ({
    at: number(item?.at, 0, 1e9), kind: text(item?.kind, 12), text: text(item?.text, 300), ...(item?.where ? { where: text(item.where, 700) } : {}), ...(item?.times > 1 ? { times: number(item.times, 2, 1e6) } : {})
  })).filter(item => item.text);
  const trail = list(raw.trail, 60).map(item => ({
    at: number(item?.at, 0, 1e9), kind: text(item?.kind, 8), ...(item?.x !== undefined ? { x: number(item.x, -1e4, 1e5), y: number(item.y, -1e4, 1e5) } : {}), ...(item?.key ? { key: text(item.key, 24) } : {}), ...(item?.on ? { on: text(item.on, 40) } : {})
  }));
  const ms = number(raw.ms, 0, 24 * 36e5);
  const ua = text(raw.ua, 400);
  const touch = Math.round(number(raw.touch, 0, 20));
  const tape = {
    v: 1, url, base: number(raw.base, 0, 1e10), epoch: number(raw.epoch, 0, 1e14), seed: Math.round(number(raw.seed, 0, 4294967296)), ms, size,
    ua, platform: text(raw.platform, 40), languages: list(raw.languages, 6).map(item => text(item, 20)).filter(Boolean), touch,
    store: pairs(raw.store), session: pairs(raw.session), targets: list(raw.targets, 400).map(item => text(item, 600)), log: cut ? [] : log, cut, asked: number(raw.asked, 0, 1e6), errors, trail
  };
  if (!tape.languages.length) tape.languages = ['en'];
  const real = errors.filter(item => item.kind !== 'warning');
  const about = {
    ms, url, size, device: deviceName(ua, touch), version: text(raw.version, 40), title: text(raw.title, 120),
    fps: Math.round(number(raw.slow?.fps, 0, 500)), worst: Math.round(number(raw.slow?.worst, 0, 1e6)), exact: !cut,
    errorCount: real.length, errors: real.slice(0, 3).map(item => item.text)
  };
  return { tape, about, shot: cleanShot(raw.shot) };
}

function cleanShot(value) {
  const data = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(typeof value === 'string' && value.length < SHOT_BYTES * 1.4 ? value : '')?.[1];
  const bytes = data ? Buffer.from(data, 'base64') : null;
  return bytes && bytes.length > 100 && bytes.length <= SHOT_BYTES ? bytes : null;
}

// A bug sent without a recording: only what the player's own page knows about the device.
export function cleanDevice(raw) {
  return { device: deviceName(text(raw?.ua, 400), number(raw?.touch, 0, 20)), size: [number(raw?.width, 0, 10000), number(raw?.height, 0, 10000), 1] };
}

export function createReplays({ D, db, storeUpload }) {
  D.replays ||= {};

  async function keep(record, { projectId, userId, shot = '' }) {
    const key = randomBytes(18).toString('base64url').replace(/[_-]/g, 'x');
    const file = `r-${key}.gz`;
    await storeUpload(file, await pack(Buffer.from(JSON.stringify(record.tape))));
    D.replays[key] = { key, file, projectId, userId, at: Date.now(), shot, ...record.about };
    const mine = Object.values(D.replays).filter(item => item.projectId === projectId).sort((left, right) => left.at - right.at);
    await drop(mine.slice(0, Math.max(0, mine.length - REPLAYS_PER_PROJECT)).map(item => item.key));
    return D.replays[key];
  }

  async function read(key) {
    const about = Object.hasOwn(D.replays, key) ? D.replays[key] : null;
    const file = about ? await db.getUpload(about.file) : null;
    if (!file) return null;
    return { about, tape: JSON.parse(String(await unpack(file.bytes))) };
  }

  async function drop(keys) {
    const gone = keys.map(key => D.replays[key]).filter(Boolean);
    if (!gone.length) return 0;
    for (const item of gone) delete D.replays[item.key];
    await db.deleteUploads(gone.map(item => item.file)).catch(error => console.warn('replay files:', error.message));
    return gone.length;
  }

  // Old ones, those whose bug was checked two weeks ago, and those whose comment or task is no more.
  async function sweep(now = Date.now()) {
    const comments = new Map();
    for (const project of D.projects) for (const comment of project.comments || []) if (comment.replay) comments.set(comment.replay, comment);
    return drop(Object.values(D.replays).filter(item => {
      const comment = comments.get(item.key);
      if (now - item.at > REPLAY_KEEP) return true;
      if (comment) return comment.retest?.state === 'verified' && now - comment.retest.at > REPLAY_AFTER_CHECK;
      return !D.tasks[item.taskId] && now - item.at > 864e5;
    }).map(item => item.key));
  }

  // Everyone sees that a bug has a recording; what is in it, only the author of the game and who sent it.
  function view(comment, insider) {
    const item = D.replays[comment.replay];
    if (!item) return comment.device && insider ? { device: comment.device } : null;
    if (!insider) return { ms: item.ms };
    const { key, ms, size, device, version, fps, worst, exact, errorCount, errors, shot, url } = item;
    return { key, ms, size, device, version, fps, worst, exact, errorCount, errors, shot, url };
  }

  const get = key => (Object.hasOwn(D.replays, String(key || '')) ? D.replays[key] : null);
  return { keep, read, drop, sweep, view, get };
}
