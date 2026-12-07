/* Timers that keep their time while the page is hidden, and the journal of what happened while it was.
   Safari slows down the timers of a page it does not show (WebKit's hidden-page timer throttling: a second at
   least, then longer and longer while the page stays hidden), even when the mini window (mini.js) keeps the page
   and its Linux running; the timers of a worker are left alone. The work a task waits on — its steps on their way
   to the site, the disk pacer of the Linux that pauses and resumes the AI, saving the project's files, the mini
   window's picture — counts its time here, on a small worker that ticks for the page. With no worker (tests, an
   old browser, a worker that would not start) the page's own timers do it.

   The journal (clockNote, clockJournal) keeps the last few hundred lines of what a phone's page went through:
   hidden and back, how late the page's own timers came meanwhile, the channel to the site, the disk pauses. The
   Linux menu copies it, so a slow run in the background can be read afterwards. */

const CLOCK_SOURCE = `const timers = new Map();
onmessage = ({ data }) => {
  if (data.clear) { clearTimeout(timers.get(data.id)); clearInterval(timers.get(data.id)); timers.delete(data.id); return; }
  timers.set(data.id, data.every ? setInterval(() => postMessage(data.id), data.ms) : setTimeout(() => { timers.delete(data.id); postMessage(data.id); }, data.ms));
};`;
const CLOCK_LOG_KEY = 'dotop-background-log';
const CLOCK_LOG_MAX = 400;
const clockState = { worker: undefined, jobs: new Map(), next: 1, log: null, saving: 0, hiddenAt: 0, probe: null };

function clockFire(id) {
  const job = clockState.jobs.get(id);
  if (!job) return;
  if (!job.every) clockState.jobs.delete(id);
  try { job.fn(); } catch (error) { console.error(error); }
}

// The page's own timer for a job, when there is no worker (or it stopped).
function clockOnPage(id, job) {
  job.page = job.every ? setInterval(() => clockFire(id), job.ms) : setTimeout(() => clockFire(id), job.ms);
}

function clockWorker() {
  if (clockState.worker !== undefined) return clockState.worker;
  clockState.worker = null;
  if (typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL?.createObjectURL !== 'function' || typeof document === 'undefined') return null;
  try {
    const worker = new Worker(URL.createObjectURL(new Blob([CLOCK_SOURCE], { type: 'text/javascript' })));
    worker.onmessage = ({ data }) => clockFire(data);
    // A worker the browser would not run: its jobs go on the page's timers.
    worker.onerror = () => {
      if (clockState.worker !== worker) return;
      clockState.worker = null;
      worker.terminate();
      for (const [id, job] of clockState.jobs) if (!job.page) clockOnPage(id, job);
    };
    clockState.worker = worker;
  } catch {}
  return clockState.worker;
}

function clockSchedule(fn, ms, every) {
  const id = clockState.next++;
  const job = { fn, ms: Math.max(0, Number(ms) || 0), every };
  clockState.jobs.set(id, job);
  const worker = clockWorker();
  if (worker) worker.postMessage({ id, ms: job.ms, every });
  else clockOnPage(id, job);
  return id;
}

// setTimeout and setInterval that a hidden page does not slow down; clockCancel stops either.
export const clockLater = (fn, ms) => clockSchedule(fn, ms, false);
export const clockEvery = (fn, ms) => clockSchedule(fn, ms, true);
export function clockCancel(id) {
  const job = clockState.jobs.get(id);
  if (!job) return;
  clockState.jobs.delete(id);
  if (job.page) { clearTimeout(job.page); clearInterval(job.page); } else clockState.worker?.postMessage({ id, clear: true });
}
// A pause that ends on time in a hidden page too.
export const clockSleep = ms => new Promise(resolve => clockLater(resolve, ms));

const clockPad = value => String(value).padStart(2, '0');
const clockStamp = at => { const date = new Date(at); return `${clockPad(date.getHours())}:${clockPad(date.getMinutes())}:${clockPad(date.getSeconds())}`; };
export const clockSpan = ms => { const seconds = Math.round(ms / 1000); return seconds >= 60 ? `${Math.floor(seconds / 60)}m${clockPad(seconds % 60)}s` : `${seconds}s`; };

function clockLog() {
  if (!clockState.log) {
    try { clockState.log = JSON.parse(globalThis.localStorage?.getItem(CLOCK_LOG_KEY) || '[]'); } catch { clockState.log = []; }
    if (!Array.isArray(clockState.log)) clockState.log = [];
  }
  return clockState.log;
}

// One line of the journal: when, whether the page was hidden then, and what.
export function clockNote(text) {
  const log = clockLog();
  const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  log.push(`${clockStamp(Date.now())}${hidden ? ' [bg]' : ''} ${String(text).slice(0, 300)}`);
  if (log.length > CLOCK_LOG_MAX) log.splice(0, log.length - CLOCK_LOG_MAX);
  // Saved a moment later, a few lines at once: a page that Safari closes keeps what came before.
  if (!clockState.saving) clockState.saving = clockLater(() => {
    clockState.saving = 0;
    try { globalThis.localStorage?.setItem(CLOCK_LOG_KEY, JSON.stringify(clockState.log)); } catch {}
  }, 1000);
}

export function clockJournal() {
  return clockLog().join('\n');
}

/* While the page is hidden: how late the page's own one-second timer comes, and how late the worker's does (the
   first is what Safari's throttling does to the page, the second whether the phone itself slows down). Said in
   the journal when the page is back. */
function clockProbe() {
  const probe = { page: Date.now(), work: Date.now(), pageLate: 0, workLate: 0, timer: 0, job: 0 };
  probe.timer = setInterval(() => { const now = Date.now(); probe.pageLate = Math.max(probe.pageLate, now - probe.page - 1000); probe.page = now; }, 1000);
  probe.job = clockEvery(() => { const now = Date.now(); probe.workLate = Math.max(probe.workLate, now - probe.work - 1000); probe.work = now; }, 1000);
  return probe;
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (clockState.hiddenAt) return;
      clockState.hiddenAt = Date.now();
      clockState.probe = clockProbe();
      clockNote('page hidden');
      return;
    }
    if (!clockState.hiddenAt) return;
    const away = Date.now() - clockState.hiddenAt;
    const probe = clockState.probe;
    clockState.hiddenAt = 0;
    clockState.probe = null;
    if (probe) { clearInterval(probe.timer); clockCancel(probe.job); }
    clockNote(`page back after ${clockSpan(away)}${probe ? `; page timer late up to ${clockSpan(Math.max(probe.pageLate, Date.now() - probe.page - 1000, 0))}, worker timer late up to ${clockSpan(Math.max(probe.workLate, 0))}` : ''}`);
  });
}
