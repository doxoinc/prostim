// Fresh data on an open page: only what changed is touched, so nothing blinks, reloads or starts over (src/morph.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { canMorph, morph } from '../src/morph.js';
import { hudAside, hudBusy, hudClear, hudDone, hudFail, hudWait } from '../src/hud.js';
import { drawIn, installTapTicks, rollNumber, tapFx } from '../src/touch.js';
import { screen, smallDocument } from './fixtures/small-dom.mjs';

const inPage = work => { globalThis.document = smallDocument; try { return work(); } finally { delete globalThis.document; } };
function redraw(before, after, options) {
  const root = screen(before);
  const nodes = [...root.all()];
  inPage(() => morph(root, after, options));
  return { root, nodes, stayed: node => [...root.all()].includes(node) };
}

test('the same page drawn again touches nothing', () => {
  const html = '<article class="post"><img src="/a.jpg"><h2>Игра</h2><p>Текст</p></article>';
  const { root, nodes, stayed } = redraw(html, html);
  assert.equal(root.innerHTML, html);
  assert.ok(nodes.every(stayed));
});

test('a number that changed changes, its picture and its neighbours stay', () => {
  const { root, nodes, stayed } = redraw(
    '<article class="post"><img src="/a.jpg" class="cover loaded" data-cors="1"><b>2</b></article>',
    '<article class="post"><img src="/a.jpg" class="cover"><b>3</b></article>');
  assert.ok(nodes.every(stayed));
  assert.equal(root.querySelector('b').textContent, '3');
  assert.ok(root.querySelector('img').classList.contains('loaded'), 'the picture has come already: it is not hidden to come again');
  assert.equal(root.querySelector('img').getAttribute('data-cors'), '1');
});

test('another picture in the same place has not come yet', () => {
  const { root } = redraw('<div class="art loaded"><img src="/a.jpg" class="loaded"></div>', '<div class="art"><img src="/b.jpg"></div>');
  assert.equal(root.querySelector('img').getAttribute('src'), '/b.jpg');
  assert.ok(!root.querySelector('img').classList.contains('loaded') && !root.querySelector('div').classList.contains('loaded'));
});

test('a row that came pushes the others aside, and a row that went takes only itself away', () => {
  const row = (id, text) => `<a class="row" data-id="${id}">${text}</a>`;
  const came = redraw(row(1, 'один') + row(2, 'два'), row(3, 'три') + row(1, 'один') + row(2, 'два'));
  assert.ok(came.nodes.every(came.stayed));
  assert.equal(came.root.textContent, 'триодиндва');
  const went = redraw(row(1, 'один') + row(2, 'два') + row(3, 'три'), row(1, 'один') + row(3, 'три'));
  assert.deepEqual(went.nodes.map(went.stayed), [true, false, true]);
  const moved = redraw(row(1, 'один') + row(2, 'два'), row(2, 'два') + row(1, 'один'));
  assert.ok(moved.nodes.every(moved.stayed));
  assert.equal(moved.root.textContent, 'дваодин');
});

test('a video goes on playing, and a drawing is drawn anew only when it is another one', () => {
  const video = redraw('<video src="/v.mp4" data-time="7"></video>', '<video src="/v.mp4"></video>');
  assert.ok(video.stayed(video.nodes[0]));
  const wave = id => `<svg><path id="${id}" d="M0 0"><circle fill="url(#${id})"></svg>`;
  const same = redraw(wave('wave-1'), wave('wave-2'));
  assert.ok(same.stayed(same.nodes[0]), 'only the made-up name of its gradient is new');
  const other = redraw('<svg><path d="M0 0"></svg>', '<svg><path d="M9 9"></svg>');
  assert.ok(!other.stayed(other.nodes[0]));
  assert.match(other.root.innerHTML, /M9 9/);
});

test('what is being typed and an opened block stay while a person is at them, and go once the form was sent', () => {
  const before = '<details class="more"><p>1</p></details><input name="text">';
  const open = () => { const root = screen(before); root.querySelector('details').setAttribute('open', ''); root.querySelector('input').value = 'привет'; return root; };
  const typing = open();
  inPage(() => morph(typing, before.replace('1', '2'), { typing: true }));
  assert.ok(typing.querySelector('details').hasAttribute('open'));
  assert.equal(typing.querySelector('input').value, 'привет');
  assert.equal(typing.querySelector('p').textContent, '2');
  const sent = open();
  inPage(() => morph(sent, before.replace('1', '2')));
  assert.ok(!sent.querySelector('details').hasAttribute('open'));
  assert.equal(sent.querySelector('input').value, '');
});

test('the new page is translated before it is compared, not after', () => {
  const root = screen('<b>Save</b>');
  const [was] = root.all();
  inPage(() => morph(root, '<b>Сохранить</b>', { prepare: content => { content.querySelector('b').firstChild.data = 'Save'; } }));
  assert.equal(root.firstChild, was);
  assert.equal(root.textContent, 'Save');
});

test('where there is no real page the new HTML goes in whole, and the signs of the middle give way to the line at the top', () => {
  assert.equal(canMorph({ innerHTML: '' }), false);
  assert.equal(canMorph(null), false);
  globalThis.document = { body: null };
  try {
    assert.deepEqual([hudWait('Публикуем…'), hudDone('Опубликовано'), hudFail('Не получилось'), hudBusy()], [false, false, false, false]);
    assert.doesNotThrow(() => { hudClear(); hudAside(); tapFx(null, 'up', 1); drawIn(null); rollNumber(null, 1, 2); installTapTicks({ wants: () => null, felt() {} }); });
  } finally { delete globalThis.document; }
});
