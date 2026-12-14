import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// A page as far as the lock screen needs one: an element for its panel, the root's classes, listeners on the window
// and the document, and the quiet time on mocked timers. Each test loads its own copy of the module.
function fakePage() {
  const element = () => ({
    className: '', hidden: false, innerHTML: '', style: { setProperty() {} },
    classList: { add() {}, remove() {}, contains: () => false },
    setAttribute() {}, addEventListener() {}, querySelector: () => null
  });
  const windowListeners = {};
  const documentListeners = {};
  const rootClasses = new Set();
  const page = {
    windowListeners, documentListeners, rootClasses,
    document: {
      visibilityState: 'visible',
      activeElement: null,
      body: { appendChild() {} },
      documentElement: { classList: { add: name => rootClasses.add(name), remove: name => rootClasses.delete(name) } },
      createElement: element,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: (name, listener) => { (documentListeners[name] ||= []).push(listener); }
    },
    window: { addEventListener: (name, listener) => { (windowListeners[name] ||= []).push(listener); } }
  };
  globalThis.document = page.document;
  globalThis.window = page.window;
  return page;
}

// The clock starts at a real moment: at 0 the page would look as if it had never been hidden.
const NOW = Date.UTC(2026, 11, 14, 12);
let copies = 0;
async function lockWith({ after = 30, tasks = [] } = {}) {
  const page = fakePage();
  const saved = { 'dotop-lock': JSON.stringify({ after }) };
  const store = { getItem: key => saved[key] ?? null, setItem: (key, value) => { saved[key] = value; } };
  const lock = await import(`../src/lock.js?copy=${copies += 1}`);
  lock.initLock({ tasks: () => tasks, store });
  return { ...page, lock, tasks, locked: () => page.rootClasses.has('locked') };
}

// Each test owns its task, so one that fails leaves nothing behind for the next.
const working = () => ({ name: 'Игра', prompt: 'Сделай уровень', status: 'running' });

test('with no AI task running the page never locks by itself, however long it stays quiet', async t => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });
  const page = await lockWith({ after: 30, tasks: [{ name: 'Старая', status: 'done', finishedAt: 1 }] });
  mock.timers.tick(30_000);
  assert.equal(page.locked(), false, 'reading the feed with nothing at work stays open');
  mock.timers.tick(10 * 60_000);
  assert.equal(page.locked(), false);
});

test('while a task runs the quiet time locks the page as before', async t => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });
  const page = await lockWith({ after: 30, tasks: [working()] });
  mock.timers.tick(29_000);
  assert.equal(page.locked(), false);
  mock.timers.tick(1_000);
  assert.equal(page.locked(), true);
});

test('a task that waits for a computer which is off does not count as the AI working', async t => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });
  const page = await lockWith({ after: 30, tasks: [{ ...working(), status: 'waiting' }] });
  mock.timers.tick(10 * 60_000);
  assert.equal(page.locked(), false);
  page.tasks[0].status = 'running';
  page.lock.lockTasksChanged();
  mock.timers.tick(30_000);
  assert.equal(page.locked(), true, 'once the computer takes it, the quiet time locks again');
});

test('a task that starts after the quiet time ran out locks the page once it stays quiet that long again', async t => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });
  const page = await lockWith({ after: 30 });
  mock.timers.tick(60_000);
  assert.equal(page.locked(), false);
  page.tasks.push(working());
  page.lock.lockTasksChanged();
  mock.timers.tick(29_000);
  assert.equal(page.locked(), false, 'not at once: the quiet time counts from the task');
  mock.timers.tick(1_000);
  assert.equal(page.locked(), true);
});

test('a touch starts the quiet time again, and a task that ended stops the lock from coming', async t => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });
  const task = working();
  const page = await lockWith({ after: 30, tasks: [task] });
  mock.timers.tick(20_000);
  for (const listener of page.windowListeners.pointerdown) listener({ type: 'pointerdown' });
  mock.timers.tick(20_000);
  assert.equal(page.locked(), false, 'the touch reset the quiet time');
  task.status = 'done';
  page.lock.lockTasksChanged();
  mock.timers.tick(60_000);
  assert.equal(page.locked(), false, 'the task finished before the quiet time ran out');
});

test('back from another app after the quiet time: locked only if a task still runs', async t => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });
  const idle = await lockWith({ after: 30 });
  const back = page => {
    page.document.visibilityState = 'hidden';
    for (const listener of page.documentListeners.visibilitychange) listener();
    mock.timers.tick(5 * 60_000);
    page.document.visibilityState = 'visible';
    for (const listener of page.documentListeners.visibilitychange) listener();
  };
  back(idle);
  assert.equal(idle.locked(), false);
  const busy = await lockWith({ after: 30, tasks: [working()] });
  back(busy);
  assert.equal(busy.locked(), true);
});

test('back from sleep it locks on what it knew, and opens when the fresh list says the task ended meanwhile', async t => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });
  const page = await lockWith({ after: 30, tasks: [working()] });
  const visibility = state => { page.document.visibilityState = state; for (const listener of page.documentListeners.visibilitychange) listener(); };
  visibility('hidden');
  mock.timers.tick(5 * 60_000);
  visibility('visible');
  assert.equal(page.locked(), true, 'it still thinks the task runs');
  mock.timers.tick(2_000);
  page.tasks[0].status = 'done';
  page.lock.lockTasksChanged();
  assert.equal(page.locked(), false, 'the task had ended while the phone slept');
});

test('a task that ends while the phone lies locked in a pocket opens nothing', async t => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });
  const page = await lockWith({ after: 30, tasks: [working()] });
  mock.timers.tick(30_000);
  assert.equal(page.locked(), true);
  mock.timers.tick(5 * 60_000);
  page.tasks[0].status = 'done';
  page.lock.lockTasksChanged();
  assert.equal(page.locked(), true);
});

test('«Заблокировать сейчас» locks at once even with no task', async t => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW });
  const page = await lockWith({ after: 0 });
  page.lock.lockNow();
  assert.equal(page.locked(), true);
});
