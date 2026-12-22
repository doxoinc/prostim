import { THREE, createStage } from './world.js';
import { clock as makeClock, FPS } from './timeline.js';
import { captions } from './kit.js';
import { lines } from './lines.js';
import { createActOne } from './act1.js';
import { createActTwo } from './act2.js';
import { createActThree } from './act3.js';
import { createActFour, createActFive } from './act4.js';

const params = new URLSearchParams(location.search), W = 1080, H = 1920;
const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`no picture ${src}`)); i.src = src; });
const texture = (source, color = true) => { const t = new THREE.Texture(source); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; };
const COVERS = ['whale', 'vizitka', 'rhythm', 'kadr', 'termy', 'pulse', 'aurora', 'commitly', 'drift', 'flowboard', 'palette', 'pixel', ...Array.from({ length: 18 }, (_, i) => `f${i + 1}`)];

async function boot() {
  await Promise.all([500, 600, 700, 750, 800, 850, 900].map(n => document.fonts.load(`${n} 64px Inter`, 'Аа Zz 09')));
  await document.fonts.load('500 32px "JetBrains Mono"', 'Аа Zz'); await document.fonts.ready;
  const measured = await fetch('voice/phrases.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  const clock = makeClock(measured);
  const covers = await Promise.all(COVERS.map(name => image(`../promo/assets/covers/cover-${name}.jpg`)));
  const atlas = document.createElement('canvas'); atlas.width = 6 * 256; atlas.height = 5 * 410; const g = atlas.getContext('2d');
  covers.forEach((c, i) => g.drawImage(c, (i % 6) * 256, Math.floor(i / 6) * 410, 256, 410));
  const names = { feedA: 'feed-a', feedB: 'feed-b', feedC: 'feed-c', feedGame: 'feed-game', chrome: 'chrome', author: 'author', task: 'task', done: 'done', fresh: 'fresh' };
  const blank = color => { const c = document.createElement('canvas'); c.width = 39; c.height = 84; const x = c.getContext('2d'); if (color) { x.fillStyle = color; x.fillRect(0, 0, 39, 84); } return texture(c); };
  const shots = Object.fromEntries(await Promise.all(Object.entries(names).map(async ([key, file]) => [key, await image(`assets/${file}.png`).then(i => texture(i), () => blank(key === 'chrome' ? null : '#20312d'))])));
  const stage = createStage({ canvas: document.getElementById('gl'), W, H });
  const assets = { atlas: texture(atlas), shots, covers };
  const acts = { one: await createActOne({ stage, clock, assets }), two: await createActTwo({ stage, clock, assets }), three: await createActThree({ stage, clock, assets }), four: await createActFour({ stage, clock }), five: await createActFive({ stage, clock }) };
  const type = captions(document.getElementById('type'), lines(clock));
  const passes = Number(params.get('passes') || 16);
  // Scenes melt into each other: near a border some of a frame's passes are taken from one and some from the other.
  const order = [['one', 0], ['two', clock.scenes.ai[0], 0.22], ['three', clock.scenes.ship[0], 0.24], ['four', clock.scenes.climb[0], 0.24], ['five', clock.scenes.end[0], 0.16]];
  const pick = (t, n) => { let found = order[0]; for (const item of order) if (t >= item[1] - (item[2] || 0) / 2 + (item[2] || 0) * (((n * 0.618034) % 1) || 0)) found = item; return acts[found[0]]; };
  window.DURATION = clock.DURATION; window.FPS = FPS; window.clock = clock; window.acts = acts;
  window.renderAt = t => { stage.render(t, (s, n) => pick(t, n).pose(s), { passes }); type(t); };
  window.renderCover = (what = 'cover') => stage.render(1, () => acts.one[what](), { passes: 48 });
  window.renderAt(Number(params.get('t') || 0));
  document.body.dataset.ready = '1';
}
boot().catch(error => { console.error(error.stack || error.message); document.body.dataset.ready = 'error'; });
