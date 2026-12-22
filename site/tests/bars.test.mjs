import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { trackBars } from '../src/bars.js';

const read = name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8');
const SCREEN = 800;
// Goes from one place to another the way a finger does: in small steps.
const go = (track, from, to, end = 9000, finger = 0) => {
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 20));
  for (let step = 1; step <= steps; step += 1) track.move(from + (to - from) * step / steps, end, SCREEN, finger);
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
  assert.equal(go(feed, 800, 780), false, 'the finger pulls a little');
  assert.equal(go(feed, 780, 800), false, 'the post falls back');
  assert.equal(go(feed, 800, 1600), true, 'the next post again');
  assert.equal(go(feed, 1600, 1660), true);
  assert.equal(go(feed, 1660, 1600), true, 'a small pull down that falls back leaves them small');
  assert.equal(go(feed, 1600, 800), false, 'one post back');
});

test('the feed, leafed without a pause: a few posts back up, then the bars fold with the very next post down', () => {
  const feed = trackBars({ snaps: true });
  feed.move(0, 20000, SCREEN);
  assert.equal(go(feed, 0, 8000, 20000), true, 'ten posts down');
  assert.equal(go(feed, 8000, 5600, 20000), false, 'three back up');
  assert.equal(go(feed, 5600, 5620, 20000), true, 'not only once the tenth is reached again');
  assert.equal(go(feed, 5620, 6400, 20000), true);
  assert.equal(go(feed, 6400, 6385, 20000), false);
  assert.equal(go(feed, 6385, 5600, 20000), false);
  assert.equal(go(feed, 5600, 5580, 20000), false, 'pulled up a little there');
  assert.equal(go(feed, 5580, 5600, 20000), false, 'and fell back');
  assert.equal(go(feed, 5600, 5630, 20000), true);
  assert.equal(go(feed, 5630, 5800, 20000), true);
  assert.equal(go(feed, 5800, 5700, 20000), true, 'the post falls back by itself');
  assert.equal(go(feed, 5700, 5680, 20000, 1), true, 'a finger already goes for the next one');
  assert.equal(go(feed, 5680, 5660, 20000, -1), false, 'a finger that pulls the same way means it');
});

test('the rubber band at the end of a page and a card that went away above do not open the bars', () => {
  const page = trackBars();
  page.move(1000, 2000, SCREEN);
  assert.equal(go(page, 1000, 2060, 2000), true);
  assert.equal(go(page, 2060, 2000, 2000), true, 'the page springs back by itself');
  assert.equal(page.move(1200, 1200, SCREEN), true, 'the card above is gone: the list is a whole screen shorter');
  assert.equal(page.move(1190, 1200, SCREEN), false, 'a real move still counts from there');
  const feed = trackBars({ snaps: true });
  feed.move(1600, 9000, SCREEN);
  assert.equal(feed.move(2300, 9000, SCREEN), true, 'a quick flick that comes as one big step is a move like any other');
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
