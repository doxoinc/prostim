// Boots promo.html: the format, the fonts, the pictures, the 3D world and the interface scenes; then window.renderAt(t).
import { createWorld } from './gl.js';
import { createActA } from './acta.js';
import { createActB } from './actb.js';
import { hash, clamp, seg, ease } from './engine.js';
import { FPS, DURATION } from './timeline.js';

const params = new URLSearchParams(location.search);
const FORMAT = params.get('format') === 'tall' ? 'tall' : 'wide';
const [W, H] = FORMAT === 'tall' ? [1080, 1920] : [1920, 1080];
const stage = document.getElementById('stage');
stage.style.width = `${W}px`;
stage.style.height = `${H}px`;
stage.classList.add(FORMAT);

const COVERS = ['whale', 'vizitka', 'rhythm', 'kadr', 'termy', 'pulse', 'aurora', 'commitly', 'drift', 'flowboard', 'palette', 'pixel',
  'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12', 'f13', 'f14', 'f15', 'f16', 'f17', 'f18'];
const image = src => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error(`no image ${src}`)); img.src = src; });

async function boot() {
  await Promise.all(['400', '600', '650', '700', '800', '850', '900'].map(weight => document.fonts.load(`${weight} 64px Inter`, 'Аа Zz 0123456789')));
  await Promise.all(['500', '700', '800'].map(weight => document.fonts.load(`${weight} 32px "JetBrains Mono"`, 'Aa Аа 01')));
  await document.fonts.ready;

  const covers = await Promise.all(COVERS.map(name => image(`assets/covers/cover-${name}.jpg`)));
  // One atlas for the wall: 6 × 5 cells of 360 × 576.
  const grid = [6, 5], cw = 360, ch = 576;
  const atlas = document.createElement('canvas');
  atlas.width = grid[0] * cw; atlas.height = grid[1] * ch;
  const g = atlas.getContext('2d');
  covers.forEach((img, index) => g.drawImage(img, (index % grid[0]) * cw, Math.floor(index / grid[0]) * ch, cw, ch));

  const world = await createWorld({ canvas: document.getElementById('gl'), W, H, atlas, atlasGrid: grid, heroImages: covers.slice(0, 3), kadrImage: covers[3] });
  const ctx = { W, H, TALL: H > W, world, covers, stage, ui: document.getElementById('ui'), type: document.getElementById('type'), image };
  const acts = [await createActA(ctx), await createActB(ctx)];

  // Film grain: a fixed noise tile, moved every frame.
  const noise = document.createElement('canvas');
  noise.width = noise.height = 256;
  const ng = noise.getContext('2d'), data = ng.createImageData(256, 256);
  for (let i = 0; i < data.data.length; i += 4) { const v = Math.floor(hash(i * 0.731 + 3.1) * 255); data.data[i] = data.data[i + 1] = data.data[i + 2] = v; data.data[i + 3] = 255; }
  ng.putImageData(data, 0, 0);
  const grain = document.getElementById('grain');
  grain.style.backgroundImage = `url(${noise.toDataURL()})`;
  const fade = document.getElementById('fade');

  window.renderAt = t => {
    const frame = Math.round(t * FPS);
    grain.style.transform = `translate(${Math.floor(hash(frame) * 256)}px, ${Math.floor(hash(frame + 0.5) * 256)}px)`;
    world.update(t);
    world.render();
    for (const act of acts) act.update(t);
    // In from black at the start, out to black at the end.
    fade.style.opacity = String(Math.max(1 - clamp(t / 0.35), ease.inOutCubic(seg(t, DURATION - 0.9, DURATION - 0.1))));
  };

  const start = Number(params.get('t') || 0);
  window.renderAt(start);
  if (params.has('play')) {
    const audio = new Audio('voice/vo.mp3');
    audio.currentTime = start;
    audio.play().catch(() => {});
    const began = performance.now() - start * 1000;
    const tick = () => { const t = (performance.now() - began) / 1000; if (t < DURATION) { window.renderAt(t); requestAnimationFrame(tick); } };
    requestAnimationFrame(tick);
  }
  document.body.dataset.ready = '1';
}
boot().catch(error => { console.error(error.stack || error.message); document.body.dataset.ready = '1'; });
