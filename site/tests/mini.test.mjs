import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeadHtml } from '../src/timeline.js';

// A Safari as far as the mini window needs one: a canvas that records what is written on it, a video whose
// picture-in-picture mode is set at once, and a document that tells when the page comes back.
const drawn = [];
const listeners = {};
const videos = [];
class FakeCanvas {
  constructor() { this.width = 0; this.height = 0; }
  getContext() {
    const g = { measureText: text => ({ width: String(text).length * 18 }), fillText: text => drawn.push(text) };
    for (const name of ['fillRect', 'beginPath', 'arc', 'moveTo', 'lineTo', 'stroke']) g[name] = () => {};
    return g;
  }
  captureStream(fps) { return { fps, getTracks: () => [] }; }
}
class FakeVideo {
  constructor() { this.webkitPresentationMode = 'inline'; this.events = {}; this.played = 0; this.attributes = {}; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, listener) { (this.events[name] ||= []).push(listener); }
  play() { this.played += 1; return Promise.resolve(); }
  webkitSupportsPresentationMode(mode) { return mode === 'picture-in-picture'; }
  webkitSetPresentationMode(mode) {
    this.webkitPresentationMode = mode;
    for (const listener of this.events.webkitpresentationmodechanged || []) listener();
  }
}
globalThis.HTMLCanvasElement = FakeCanvas;
globalThis.HTMLVideoElement = FakeVideo;
globalThis.document = {
  visibilityState: 'visible',
  body: { appendChild: element => videos.push(element) },
  createElement: name => (name === 'canvas' ? new FakeCanvas() : new FakeVideo()),
  addEventListener: (name, listener) => { (listeners[name] ||= []).push(listener); },
};
const { miniSupported, miniPrepare, miniToggle, miniUpdate, miniShown, onMiniChange, miniAuto } = await import('../src/mini.js');
const visibility = state => { document.visibilityState = state; for (const listener of listeners.visibilitychange || []) listener(); };

test('the mini window opens straight from the tap on a video that already plays, draws the task, and closes when dotop is back', () => {
  assert.equal(miniSupported(), true);
  miniPrepare();
  miniPrepare();
  assert.equal(videos.length, 1, 'one video, made ready once');
  const [video] = videos;
  assert.equal(video.muted, true);
  assert.equal(video.attributes.playsinline, '');
  assert.ok(video.srcObject?.fps > 0, 'the canvas streams into it');
  assert.ok(video.played >= 1, 'it plays before the tap');

  const told = [];
  onMiniChange(shown => told.push(shown));
  drawn.length = 0;
  const run = { name: 'Игра', prompt: 'Почини кнопку «Старт» на главном экране', status: 'running', line: '$ npm test', createdAt: Date.now() - 65000 };
  assert.equal(miniToggle('t1', run), 'opened', 'no promise to wait: the window opens inside the tap');
  assert.equal(video.webkitPresentationMode, 'picture-in-picture');
  assert.equal(miniShown(), 't1');
  assert.deepEqual(told, ['t1']);
  assert.ok(drawn.includes('dotop · Игра'), 'the project');
  assert.ok(drawn.some(text => text.startsWith('Почини кнопку')), 'the task');
  assert.ok(drawn.includes('$ npm test'), 'what the AI does now');
  assert.ok(drawn.includes('1:05'), 'how long');

  drawn.length = 0;
  miniUpdate('other', { ...run, line: 'не та задача' });
  assert.ok(!drawn.length, 'another task does not change the window');
  miniUpdate('t1', { ...run, status: 'done', line: 'Готово', finishedAt: run.createdAt + 90000 });
  assert.ok(drawn.includes('Готово') && drawn.includes('1:30'), 'the end, and the time stops');

  document.visibilityState = 'visible';
  for (const listener of listeners.visibilitychange || []) listener();
  assert.equal(video.webkitPresentationMode, 'inline', 'back in dotop: the window closes');
  assert.equal(miniShown(), '');
  assert.equal(told.at(-1), '');

  assert.equal(miniToggle('t1', run), 'opened');
  assert.equal(miniToggle('t1', run), 'closed', 'a second tap on the same task closes it');
  assert.equal(video.webkitPresentationMode, 'inline');
});

test('leaving Safari opens the window by itself for a task that works on this phone, and only then', () => {
  const [video] = videos;
  let working = null;
  miniAuto(() => working);
  visibility('hidden');
  assert.equal(video.webkitPresentationMode, 'inline', 'a Linux and an agent that only wait: no window');
  visibility('visible');

  working = { id: 't2', run: { name: 'Игра', prompt: 'Нарисуй жесты', status: 'running', line: 'Изменяет gestures.js', createdAt: Date.now() - 5000 } };
  drawn.length = 0;
  visibility('hidden');
  assert.equal(video.webkitPresentationMode, 'picture-in-picture', 'the window opens as the person leaves');
  assert.equal(miniShown(), 't2');
  assert.ok(drawn.includes('Изменяет gestures.js'));
  visibility('visible');
  assert.equal(miniShown(), '', 'and closes when dotop is back');
  miniAuto(null);
});

test('the run head has the mini window button only while a task of this phone works', () => {
  const task = { id: 'x"1', status: 'running', createdAt: Date.now(), events: [] };
  const off = runHeadHtml(task, { mini: 'off', canCancel: true });
  assert.match(off, /class="run-mini has-tip" data-action="mini-window" data-id="x&quot;1" aria-pressed="false"/);
  assert.ok(off.indexOf('mini-window') < off.indexOf('cancel-task'), 'beside «Остановить», before it');
  assert.match(runHeadHtml(task, { mini: 'on' }), /aria-pressed="true"/);
  assert.doesNotMatch(runHeadHtml(task), /mini-window/, 'a task of another computer');
  assert.doesNotMatch(runHeadHtml({ ...task, status: 'done' }, { mini: 'off' }), /mini-window/, 'a finished task');
});
