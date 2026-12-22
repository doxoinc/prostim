import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { trackBars } from '../src/bars.js';

const read = name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8');
const SCREEN = 800;
// Goes from one place to another the way a finger does: in small steps.
const go = (track, from, to, end = 9000) => {
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 20));
  for (let step = 1; step <= steps; step += 1) track.move(from + (to - from) * step / steps, end, SCREEN);
  return track.folded;
};

test('a page: the bars fold on the way down and open with the first move back up', () => {
  const page = trackBars();
  page.move(0, 9000, SCREEN);
  assert.equal(go(page, 0, 20), false, 'at the very top they are always open');
  assert.equal(go(page, 20, 400), true);
  assert.equal(go(page, 400, 395), true, 'a trembling finger is no way up');
  assert.equal(go(page, 395, 385), false);
  assert.equal(go(page, 385, 390), false);
  assert.equal(go(page, 390, 420), true, 'and down again');
  assert.equal(go(page, 420, 0), false);
});

test('the feed: a small pull up opens the bars, and falling back on the same post does not fold them', () => {
  const feed = trackBars({ snaps: true });
  feed.move(0, 9000, SCREEN);
  assert.equal(go(feed, 0, 800), true, 'the next post');
  feed.rest();
  assert.equal(go(feed, 800, 780), false, 'the finger pulls a little');
  assert.equal(go(feed, 780, 800), false, 'the post falls back');
  feed.rest();
  assert.equal(go(feed, 800, 1600), true, 'the next post again');
  feed.rest();
  assert.equal(go(feed, 1600, 800), false, 'one post back');
});

test('the rubber band at the end of a page and a card that went away above do not open the bars', () => {
  const page = trackBars();
  page.move(1000, 2000, SCREEN);
  assert.equal(go(page, 1000, 2060, 2000), true);
  assert.equal(go(page, 2060, 2000, 2000), true, 'the page springs back by itself');
  assert.equal(page.move(1200, 2000, SCREEN), true, 'the list was put a whole screen higher in one step');
  assert.equal(page.move(1190, 2000, SCREEN), false, 'a real move still counts from there');
});

/* What made people tap twice on an iPhone. */

test('no style answers a mouse that is not there: a tap that only shows something is taken for a look, not for a tap', async () => {
  const css = (await read('styles.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const open = [];
  const bare = [];
  let start = 0;
  for (const { 0: brace, index } of css.matchAll(/[{}]/g)) {
    if (brace === '{') {
      const selector = css.slice(start, index).trim();
      if (selector.includes(':hover') && !open.some(outer => outer.includes('hover: hover'))) bare.push(selector.slice(0, 80));
      open.push(selector);
    } else open.pop();
    start = index + 1;
  }
  assert.deepEqual(bare, [], 'wrap these in @media (hover: hover)');
});

test('nothing is put under the finger, and a tap ends the show of a changing screen', async () => {
  const [touch, app] = await Promise.all([read('touch.js'), read('app.js')]);
  assert.doesNotMatch(touch, /addEventListener|'switch'/);
  assert.match(app, /const target = endSoftening\(\) \? document\.elementFromPoint/);
  assert.match(app, /softening\.skipTransition\?\.\(\)/);
});
