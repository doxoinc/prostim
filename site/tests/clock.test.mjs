import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext, runInContext } from 'node:vm';

// A browser as far as the clock needs one: a Blob and an object URL that keep the worker's source, and a Worker
// that runs that source as it is, on Node's timers, posting back to the page.
const sources = new Map();
const workers = [];
globalThis.Blob = class { constructor(parts) { this.text = parts.join(''); } };
URL.createObjectURL = blob => { const url = `blob:clock-${sources.size}`; sources.set(url, blob.text); return url; };
globalThis.Worker = class {
  constructor(url) {
    const context = createContext({ setTimeout, setInterval, clearTimeout, clearInterval, Map, postMessage: data => this.onmessage?.({ data }) });
    runInContext(sources.get(url), context);
    this.context = context;
    this.sent = 0;
    workers.push(this);
  }
  postMessage(data) { this.sent += 1; this.context.onmessage({ data }); }
  terminate() {}
};
const listeners = {};
const saved = {};
globalThis.localStorage = { getItem: key => saved[key] ?? null, setItem: (key, value) => { saved[key] = value; } };
globalThis.document = { visibilityState: 'visible', addEventListener: (name, listener) => { (listeners[name] ||= []).push(listener); } };
const { clockLater, clockEvery, clockCancel, clockSleep, clockNote, clockJournal, clockSpan } = await import('../src/clock.js');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('the clock keeps its timers on a worker: once, again and again, and stopped', async () => {
  const fired = [];
  clockLater(() => fired.push('once'), 20);
  const stopped = clockLater(() => fired.push('never'), 20);
  clockCancel(stopped);
  let ticks = 0;
  const every = clockEvery(() => { ticks += 1; }, 15);
  await clockSleep(80);
  clockCancel(every);
  const after = ticks;
  await wait(60);
  assert.equal(workers.length, 1, 'one worker for all of them');
  assert.ok(workers[0].sent >= 5, 'the page asked the worker');
  assert.deepEqual(fired, ['once'], 'a cancelled one does not fire');
  assert.ok(after >= 3, `it ticks: ${after}`);
  assert.equal(ticks, after, 'and stops when cancelled');
  clockCancel(12345);
});

test('a worker that will not run hands its timers to the page', async () => {
  const [worker] = workers;
  let fired = false;
  // The worker's own timer is lost with it: the job must still come.
  worker.context.onmessage = () => {};
  clockLater(() => { fired = true; }, 10);
  worker.onerror();
  await wait(40);
  assert.ok(fired);
});

test('the journal says what happened while the page was hidden, and is kept', async () => {
  clockNote('task abc123 came (codex)');
  document.visibilityState = 'hidden';
  for (const listener of listeners.visibilitychange) listener();
  clockNote('AI paused: 40 MB wait to be saved');
  await wait(30);
  document.visibilityState = 'visible';
  for (const listener of listeners.visibilitychange) listener();
  const lines = clockJournal().split('\n');
  assert.match(lines[0], /^\d\d:\d\d:\d\d task abc123 came \(codex\)$/);
  assert.match(lines[1], /\[bg\] page hidden$/);
  assert.match(lines[2], /\[bg\] AI paused/, 'a line from the hidden page is marked');
  assert.match(lines[3], /page back after 0s; page timer late up to 0s, worker timer late up to 0s/);
  await wait(1100);
  assert.equal(JSON.parse(saved['dotop-background-log']).length, 4, 'saved for a page that Safari closes');
  assert.equal(clockSpan(65000), '1m05s');
  assert.equal(clockSpan(4000), '4s');
});
