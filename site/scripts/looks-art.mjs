// Draws the hand-made profile art into src/looks/*.svg: banner themes (600×160, cropped to fit by CSS) and
// avatar decorations (viewBox -50 -50 300 300: the avatar is the circle at 100,100 with radius 100).
// Each picture is built from a fixed seed, so running this again gives the same files.
//
//   node scripts/looks-art.mjs          writes every file
//   node scripts/looks-art.mjs sunset   writes only the ones named

import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const out = fileURLToPath(new URL('../src/looks/', import.meta.url));

/* Small tools */

function rng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n = value => (Math.round(value * 10) / 10).toString();
const pts = list => list.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
const pathOf = (list, close = true) => `M${list.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}${close ? 'Z' : ''}`;
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (left, right, t) => {
  const a = left.match(/\w\w/g).map(h => parseInt(h, 16));
  const b = right.match(/\w\w/g).map(h => parseInt(h, 16));
  return `#${a.map((v, i) => Math.round(lerp(v, b[i], t)).toString(16).padStart(2, '0')).join('')}`;
};
const gauss = random => (random() + random() + random() + random() - 2) / 2;

// A ridge line across [x0, x1] by midpoint displacement: rough hills, mountains, rooftops of rock.
function ridge(random, x0, x1, y, rough, steps = 6) {
  let line = [[x0, y + gauss(random) * rough], [x1, y + gauss(random) * rough]];
  let amp = rough;
  for (let step = 0; step < steps; step++) {
    const next = [];
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, ay] = line[i];
      const [bx, by] = line[i + 1];
      next.push([ax, ay], [(ax + bx) / 2, (ay + by) / 2 + gauss(random) * amp]);
    }
    next.push(line[line.length - 1]);
    line = next;
    amp *= 0.55;
  }
  return line;
}

const svg = (body, { w = 600, h = 160, box = `0 0 ${w} ${h}`, defs = '' } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>\n`;

const deco = (body, defs = '') => svg(body, { w: 300, h: 300, box: '-50 -50 300 300', defs });

const stops = list => list.map(([offset, color, opacity = 1]) => `<stop offset="${offset}" stop-color="${color}"${opacity !== 1 ? ` stop-opacity="${opacity}"` : ''}/>`).join('');
const linear = (id, list, [x1, y1, x2, y2] = [0, 0, 0, 1]) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;
const radial = (id, list, extra = '') => `<radialGradient id="${id}" ${extra}>${stops(list)}</radialGradient>`;
const blur = (id, amount, extra = 'x="-50%" y="-50%" width="200%" height="200%"') => `<filter id="${id}" ${extra}><feGaussianBlur stdDeviation="${amount}"/></filter>`;
const glow = (id, amount) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${amount}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;

// Repeating motion for SVG shown as a picture: CSS cannot reach inside it, SMIL can.
const spin = (dur, from = 0, to = 360, cx = 0, cy = 0) => `<animateTransform attributeName="transform" type="rotate" from="${from} ${cx} ${cy}" to="${to} ${cx} ${cy}" dur="${dur}s" repeatCount="indefinite"/>`;
const blink = (dur, values, begin = 0) => `<animate attributeName="opacity" values="${values}" dur="${dur}s" begin="${n(begin)}s" repeatCount="indefinite"/>`;

const art = {};

/* Banner themes */

art.comic = () => {
  const random = rng(5);
  let body = '<rect width="600" height="160" fill="#fdf6e3"/>';
  // Left panel: speed lines rushing to a point, halftone sky.
  body += '<g><rect width="600" height="160" fill="#7cc6ff"/><rect width="600" height="160" fill="url(#dots)"/><rect width="600" height="160" fill="url(#fadeSky)"/>';
  let lines = '';
  for (let i = 0; i < 70; i++) {
    const a = random() * Math.PI * 2;
    const r1 = 30 + random() * 40;
    const width = 0.6 + random() * 2.2;
    const spread = width / 260;
    lines += `<path d="M${n(100 + Math.cos(a) * r1)} ${n(80 + Math.sin(a) * r1)}L${n(100 + Math.cos(a - spread) * 260)} ${n(80 + Math.sin(a - spread) * 260)}L${n(100 + Math.cos(a + spread) * 260)} ${n(80 + Math.sin(a + spread) * 260)}Z" fill="#fff" opacity="${n(0.5 + random() * 0.5)}"/>`;
  }
  body += `<g>${lines}${blink(0.6, '1;.7;1')}</g>`;
  // A paper rocket with a pencil outline and a hatched shadow.
  body += '<g transform="translate(100 82) rotate(-30)"><path d="M-30 0c0-8 14-14 34-14 12 0 22 6 28 14-6 8-16 14-28 14-20 0-34-6-34-14z" fill="#ff5b5b" stroke="#111" stroke-width="2.4"/><path d="M-6 -12c10 4 10 20 0 24" fill="none" stroke="#111" stroke-width="2"/><circle cx="10" cy="0" r="5" fill="#bfe6ff" stroke="#111" stroke-width="2"/><path d="M-18 -12l-10 -10h10l8 8M-18 12l-10 10h10l8-8" fill="#ffd23f" stroke="#111" stroke-width="2" stroke-linejoin="round"/><path d="M-30 -6c-14 -2 -22 2 -30 6 8 4 16 8 30 6" fill="#ffd23f" stroke="#111" stroke-width="2"><animate attributeName="d" values="M-30 -6c-14 -2 -22 2 -30 6 8 4 16 8 30 6;M-30 -6c-18 -2 -30 2 -40 6 10 4 22 8 40 6;M-30 -6c-14 -2 -22 2 -30 6 8 4 16 8 30 6" dur=".4s" repeatCount="indefinite"/></path><path d="M14 8l4 -3M18 10l4 -3M22 8l3 -2" stroke="#111" stroke-width="1"/></g>';
  body += '<text x="18" y="146" font-family="Impact, \'Arial Black\', sans-serif" font-size="20" font-style="italic" fill="#fff" stroke="#111" stroke-width="3" paint-order="stroke" transform="rotate(-6 18 146)">ВЖУХ!</text></g>';
  // Right panel: the hit. A jagged burst in two colours, ink splashes and lettering with a deep shadow.
  body += '<g clip-path="url(#p2)"><rect width="600" height="160" fill="#ffd23f"/><rect width="600" height="160" fill="url(#rays)"/><rect width="600" height="160" fill="url(#dotsRed)" opacity=".5"/>';
  const burst = (cx, cy, r, spikes, jitter, seed) => {
    const r2 = rng(seed);
    const list = [];
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const radius = i % 2 ? r * (0.55 + r2() * 0.08) : r * (1 - jitter + r2() * jitter);
      list.push([cx + Math.cos(a) * radius * 1.5, cy + Math.sin(a) * radius]);
    }
    return pts(list);
  };
  body += `<g><polygon points="${burst(410, 80, 74, 17, 0.25, 9)}" fill="#ff2e63" stroke="#111" stroke-width="3.5" stroke-linejoin="round"/><polygon points="${burst(410, 80, 58, 15, 0.2, 10)}" fill="#fff" stroke="#111" stroke-width="2.5" stroke-linejoin="round"/><animateTransform attributeName="transform" type="scale" values="1;1.06;1" dur="1.2s" additive="sum" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" values="0 0;-24.6 -4.8;0 0" dur="1.2s" additive="sum" repeatCount="indefinite"/></g>`;
  // Ink splatter dots and star bits.
  for (let i = 0; i < 14; i++) {
    const a = random() * Math.PI * 2;
    const d = 90 + random() * 30;
    body += `<circle cx="${n(410 + Math.cos(a) * d * 1.4)}" cy="${n(80 + Math.sin(a) * d * 0.7)}" r="${n(1 + random() * 3)}" fill="#111"/>`;
  }
  body += '<path d="M512 30l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" fill="#fff" stroke="#111" stroke-width="2"/><path d="M300 126l3 6 7 1-5 4 1 7-6-4-6 4 1-7-5-4 7-1z" fill="#fff" stroke="#111" stroke-width="1.6"/>';
  const word = 'БАМ!';
  let shadow = '';
  for (let i = 8; i > 0; i--) shadow += `<text x="${n(366 + i * 0.9)}" y="${n(98 + i * 0.9)}" fill="#111">${word}</text>`;
  body += `<g font-family="Impact, 'Arial Black', sans-serif" font-size="46" transform="rotate(-8 410 84)"><g>${shadow}</g><text x="366" y="98" fill="url(#letter)" stroke="#111" stroke-width="3" paint-order="stroke">${word}</text><text x="366" y="98" fill="none" stroke="#fff" stroke-width=".8" opacity=".9" transform="translate(-1.4 -1.4)">${word}</text></g>`;
  body += '</g>';
  // Panel frames: thick ink with a little wobble, white gutters.
  const frame = list => `<path d="${pathOf(list)}" fill="none" stroke="#111" stroke-width="3.2" stroke-linejoin="round"/>`;
  const panels = [[[6, 6], [228, 8], [210, 154], [6, 154]], [[238, 8], [594, 6], [594, 154], [220, 154]]];
  body += `<path d="M0 0H600V160H0Z${panels.map(list => pathOf(list)).join('')}" fill="#fdf6e3" fill-rule="evenodd"/>`;
  body += panels.map(frame).join('');
  // Paper grain.
  body += '<rect width="600" height="160" filter="url(#grain)" opacity=".18"/>';
  const defs = `<clipPath id="p1"><path d="${pathOf([[6, 6], [228, 8], [210, 154], [6, 154]])}"/></clipPath><clipPath id="p2"><path d="${pathOf([[238, 8], [594, 6], [594, 154], [220, 154]])}"/></clipPath>`
    + '<pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.8" fill="#2a77d8"/></pattern>'
    + '<pattern id="dotsRed" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="3" cy="3" r="1.3" fill="#ff7a00"/></pattern>'
    + linear('fadeSky', [[0, '#7cc6ff', 0], [1, '#7cc6ff', 0.95]])
    + `<pattern id="rays" width="600" height="160" patternUnits="userSpaceOnUse"><g transform="translate(410 80)">${Array.from({ length: 24 }, (_, i) => `<path d="M0 0L${n(Math.cos(i / 12 * Math.PI) * 500)} ${n(Math.sin(i / 12 * Math.PI) * 500)}L${n(Math.cos((i + 0.5) / 12 * Math.PI) * 500)} ${n(Math.sin((i + 0.5) / 12 * Math.PI) * 500)}z" fill="#ff9500" opacity=".55"/>`).join('')}</g></pattern>`
    + linear('letter', [[0, '#fff36b'], [0.5, '#ffb800'], [1, '#ff5e00']])
    + '<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .2  0 0 0 0 .15  0 0 0 0 .1  0 0 0 1.4 -.4"/></filter>';
  return svg(body, { defs });
};


// Coals: a jittered grid of rough lumps, dark on top and glowing at the cracks between them, hotter lower down.
art.ember = () => {
  const random = rng(31);
  const cols = 34;
  const rows = 10;
  const grid = [];
  for (let row = 0; row <= rows; row++) {
    grid.push([]);
    for (let col = 0; col <= cols; col++) {
      const x = col / cols * 640 - 20 + (col && col < cols ? gauss(random) * 7 : 0);
      const y = 40 + row / rows * 130 + (row && row < rows ? gauss(random) * 5 : 0);
      grid[row].push([x, y]);
    }
  }
  let lumps = '';
  let rims = '';
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const corners = [grid[row][col], grid[row][col + 1], grid[row + 1][col + 1], grid[row + 1][col]];
      const cx = corners.reduce((sum, [x]) => sum + x, 0) / 4;
      const cy = corners.reduce((sum, [, y]) => sum + y, 0) / 4;
      // Each lump is the cell shrunk toward its middle, its corners rounded off with extra points.
      const shrink = 0.78 + random() * 0.1;
      const ring = [];
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = corners[i];
        const [bx, by] = corners[(i + 1) % 4];
        for (const t of [0.25, 0.75]) {
          const x = lerp(ax, bx, t);
          const y = lerp(ay, by, t);
          const wobble = 1 + gauss(random) * 0.06;
          ring.push([cx + (x - cx) * shrink * wobble, cy + (y - cy) * shrink * wobble]);
        }
      }
      const heat = Math.max(0, Math.min(1, (cy - 60) / 110 + gauss(random) * 0.25));
      const top = mix('1b1210', '3b2016', heat * 0.6);
      lumps += `<path d="${pathOf(ring)}" fill="${top}"/>`;
      if (heat > 0.45 && random() < 0.55) rims += `<path d="${pathOf(ring.slice(3, 8), false)}" fill="none" stroke="${heat > 0.8 ? '#ffd27a' : '#ff7a2a'}" stroke-width="${n(0.8 + heat)}" stroke-linecap="round" opacity="${n(0.4 + heat * 0.5)}"/>`;
    }
  }
  let body = '<rect width="600" height="160" fill="url(#heat)"/>';
  body += `<g>${lumps}</g><g filter="url(#soft)">${rims}${blink(2.8, '.6;1;.75;1;.6')}</g>`;
  // Hot spots that breathe, and the glow over the bed.
  for (let i = 0; i < 9; i++) body += `<ellipse cx="${n(random() * 600)}" cy="${n(110 + random() * 45)}" rx="${n(18 + random() * 30)}" ry="${n(6 + random() * 8)}" fill="url(#spot)">${blink(2 + random() * 3, '.35;.9;.35', random() * 2)}</ellipse>`;
  body += '<rect width="600" height="160" fill="url(#smoke)"/>';
  // Sparks that rise, drift and fade.
  for (let i = 0; i < 26; i++) {
    const x = random() * 600;
    const dur = 3 + random() * 4;
    const drift = gauss(random) * 30;
    const size = 0.6 + random() * 1.4;
    body += `<circle cx="${n(x)}" cy="${n(20 + random() * 120)}" r="${n(size)}" fill="${random() < 0.5 ? '#ffe9a8' : '#ffb347'}" filter="url(#spark)" opacity=".8"><animate attributeName="cy" values="150;${n(10 + random() * 40)}" dur="${n(dur)}s" begin="${n(random() * dur)}s" repeatCount="indefinite"/><animate attributeName="cx" values="${n(x)};${n(x + drift)};${n(x + drift * 0.4)}" dur="${n(dur)}s" begin="${n(random() * dur)}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;.8;0" dur="${n(dur)}s" begin="${n(random() * dur)}s" repeatCount="indefinite"/></circle>`;
  }
  const defs = linear('heat', [[0, '#0d0504'], [0.35, '#3a0b04'], [0.7, '#c2380c'], [0.9, '#ff8a2a'], [1, '#ffcf6b']])
    + linear('smoke', [[0, '#0d0504', 0.85], [0.35, '#0d0504', 0.2], [1, '#0d0504', 0]])
    + radial('spot', [[0, '#ffcf6b', 0.75], [0.5, '#ff6a1f', 0.35], [1, '#ff6a1f', 0]])
    + blur('soft', 0.8) + glow('spark', 1.2);
  return svg(body, { defs });
};

// Space with a ringed planet: noise nebula, a moon with craters, a comet now and then.
art.cosmos = () => {
  const random = rng(61);
  let body = '<rect width="600" height="160" fill="#04030c"/><rect width="600" height="160" filter="url(#cloud)" opacity=".85"/>';
  for (let i = 0; i < 160; i++) body += `<circle cx="${n(random() * 600)}" cy="${n(random() * 160)}" r="${n(0.25 + random() * 0.7)}" fill="#fff" opacity="${n(0.25 + random() * 0.7)}"/>`;
  let twinkle = '';
  for (let i = 0; i < 14; i++) twinkle += `<circle cx="${n(random() * 600)}" cy="${n(random() * 160)}" r="${n(0.8 + random() * 0.6)}" fill="#fff">${blink(1.5 + random() * 3, '1;.2;1', random() * 2)}</circle>`;
  body += twinkle;
  // The planet: banded sphere, shade on the night side, ring in front and behind.
  const bands = Array.from({ length: 9 }, (_, i) => `<path d="M380 ${n(48 + i * 9 + random() * 3)}q60 ${n(-6 + random() * 4)} 120 0" stroke="${i % 2 ? '#e8a87c' : '#b86b5a'}" stroke-width="${n(3 + random() * 4)}" opacity=".5" fill="none"/>`).join('');
  body += '<ellipse cx="440" cy="90" rx="92" ry="20" fill="none" stroke="url(#ring)" stroke-width="7" transform="rotate(-14 440 90)" clip-path="url(#behind)"/>';
  body += `<g clip-path="url(#planet)"><circle cx="440" cy="90" r="46" fill="url(#planetFill)"/>${bands}<circle cx="440" cy="90" r="46" fill="url(#night)"/></g>`;
  body += '<ellipse cx="440" cy="90" rx="92" ry="20" fill="none" stroke="url(#ring)" stroke-width="7" transform="rotate(-14 440 90)" clip-path="url(#front)"/><ellipse cx="440" cy="90" rx="80" ry="16" fill="none" stroke="#ffe2c4" stroke-width="1" opacity=".5" transform="rotate(-14 440 90)" clip-path="url(#front)"/>';
  // A moon with craters.
  let craters = '';
  for (let i = 0; i < 9; i++) {
    const a = random() * Math.PI * 2;
    const d = random() * 11;
    const r = 1.2 + random() * 3;
    craters += `<circle cx="${n(150 + Math.cos(a) * d)}" cy="${n(54 + Math.sin(a) * d)}" r="${n(r)}" fill="#8a8aa0" stroke="#d6d6e6" stroke-width=".5" opacity=".8"/>`;
  }
  body += `<circle cx="150" cy="54" r="16" fill="url(#moon)"/>${craters}<circle cx="150" cy="54" r="16" fill="url(#moonShade)"/>`;
  // A comet crossing.
  body += '<g opacity="0"><path d="M0 0l-70 -22" stroke="url(#tail)" stroke-width="2.4" stroke-linecap="round"/><circle r="2" fill="#fff" filter="url(#bright)"/><animateTransform attributeName="transform" type="translate" values="80 10;300 80" dur="7s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;.05;.22;.3;1" dur="7s" repeatCount="indefinite"/></g>';
  const defs = '<filter id="cloud" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".006 .014" numOctaves="4" seed="8"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .2  0 0 0 0 .85  0 0 0 1.6 -.75"/></filter>'
    + `<clipPath id="planet"><circle cx="440" cy="90" r="46"/></clipPath><clipPath id="behind"><rect x="300" y="0" width="300" height="88"/></clipPath><clipPath id="front"><rect x="300" y="88" width="300" height="80"/><path d="M300 0h300v88H486a46 46 0 0 0-92 0H300z" fill-rule="evenodd" opacity="0"/></clipPath>`
    + radial('planetFill', [[0, '#ffcf9a'], [0.6, '#d4805c'], [1, '#6a2a3a']], 'cx=".35" cy=".35"')
    + linear('night', [[0, '#04030c', 0], [0.55, '#04030c', 0.1], [1, '#04030c', 0.85]], [0, 0, 1, 0.6])
    + linear('ring', [[0, '#ffe2c4', 0.2], [0.5, '#ffd0a0', 0.9], [1, '#ffe2c4', 0.2]], [0, 0, 1, 0])
    + radial('moon', [[0, '#f2f2ff'], [1, '#a0a0bc']], 'cx=".35" cy=".35"')
    + radial('moonShade', [[0.5, '#04030c', 0], [1, '#04030c', 0.7]], 'cx=".3" cy=".3"')
    + linear('tail', [[0, '#fff', 0.9], [1, '#9ec8ff', 0]], [0, 0, 1, 0.3])
    + glow('bright', 1.4);
  return svg(body, { defs });
};


// Out-of-focus city lights at night: six-bladed aperture shapes of several sizes, soft rims, slow drift.
art.bokeh = () => {
  const random = rng(71);
  const blade = (r) => pathOf(Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3 + 0.3) * r, Math.sin(i * Math.PI / 3 + 0.3) * r]));
  const palette = ['#ffcf6b', '#ff9a3c', '#ff6f9a', '#ffe0a0', '#ff5f8a', '#c79bff'];
  let body = '<rect width="600" height="160" fill="url(#night)"/>';
  // A faint skyline far behind, blurred.
  let skyline = 'M0 160V120';
  let x = 0;
  while (x < 600) {
    const w = 18 + random() * 30;
    const h = 70 + random() * 45;
    skyline += `H${n(x)}V${n(h)}H${n(x + w)}`;
    x += w;
  }
  body += `<path d="${skyline}V160Z" fill="#1a0a2a" filter="url(#far)"/>`;
  const layers = [[22, 4, 10, 0.35, 'far'], [16, 10, 18, 0.45, 'mid'], [8, 20, 34, 0.55, '']];
  for (const [count, min, max, opacity, filter] of layers) {
    let group = '';
    for (let i = 0; i < count; i++) {
      const r = min + random() * (max - min);
      const color = palette[Math.floor(random() * palette.length)];
      const cx = random() * 640 - 20;
      const cy = 20 + random() * 140;
      group += `<g transform="translate(${n(cx)} ${n(cy)})" opacity="${n(opacity + random() * 0.3)}"><path d="${blade(r)}" fill="${color}" fill-opacity=".45"/><path d="${blade(r * 0.94)}" fill="none" stroke="${color}" stroke-width="${n(Math.max(0.8, r * 0.09))}" stroke-opacity=".65"/><circle r="${n(r * 0.5)}" cx="${n(-r * 0.2)}" cy="${n(-r * 0.2)}" fill="#fff" opacity=".12"/>${blink(4 + random() * 5, '1;.6;1', random() * 3)}</g>`;
    }
    const drift = filter === '' ? 18 : filter === 'mid' ? 10 : 5;
    body += `<g${filter === 'far' ? ' filter="url(#far)"' : filter === 'mid' ? ' filter="url(#mid)"' : ' filter="url(#near)"'}>${group}<animateTransform attributeName="transform" type="translate" values="0 0;${drift} ${-drift / 3};0 0" dur="${12 + drift}s" repeatCount="indefinite"/></g>`;
  }
  body += '<rect width="600" height="160" fill="url(#warm)"/>';
  const defs = linear('night', [[0, '#14041f'], [0.6, '#3a0c42'], [1, '#6a1a4a']])
    + radial('warm', [[0, '#ff8a3c', 0.35], [1, '#ff8a3c', 0]], 'cx=".5" cy="1.2" r=".8"')
    + blur('far', 2.2) + blur('mid', 1.1) + blur('near', 0.9);
  return svg(body, { defs });
};

// Hologram foil: guilloche rosettes, a fine diffraction grid, a shimmering seal and a moving glare. Colours turn in CSS.
art.hologram = () => {
  const random = rng(83);
  const rosette = (cx, cy, r, petals, rings) => {
    let d = '';
    for (let k = 0; k < rings; k++) {
      const radius = r * (0.45 + k / rings * 0.55);
      const list = [];
      for (let i = 0; i <= 150; i++) {
        const a = i / 150 * Math.PI * 2;
        const wave = 1 + 0.12 * Math.sin(a * petals + k * 0.6);
        list.push([cx + Math.cos(a) * radius * wave, cy + Math.sin(a) * radius * wave]);
      }
      d += pathOf(list);
    }
    return `<path d="${d}" fill="none" stroke="#fff" stroke-width=".6" opacity=".75"/>`;
  };
  let body = '<rect width="600" height="160" fill="url(#foil)"/>';
  // Wavy guilloche bands across the whole sheet.
  let waves = '';
  for (let i = 0; i < 26; i++) {
    const list = [];
    for (let x = -10; x <= 610; x += 6) list.push([x, i * 7 - 10 + Math.sin(x / 38 + i * 0.4) * 9 + Math.sin(x / 13) * 1.5]);
    waves += pathOf(list, false);
  }
  body += `<path d="${waves}" fill="none" stroke="#fff" stroke-width=".5" opacity=".45"/>`;
  body += rosette(120, 80, 64, 18, 7) + rosette(470, 70, 46, 12, 5);
  // The seal: a starburst with a keyhole star, its rainbow ring turning.
  let rays = '';
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2;
    rays += `M${n(470 + Math.cos(a) * 20)} ${n(70 + Math.sin(a) * 20)}L${n(470 + Math.cos(a) * (i % 2 ? 30 : 36))} ${n(70 + Math.sin(a) * (i % 2 ? 30 : 36))}`;
  }
  body += `<g><circle cx="470" cy="70" r="38" fill="none" stroke="url(#prism)" stroke-width="3"/>${spin(14, 0, 360, 470, 70)}</g><path d="${rays}" stroke="#fff" stroke-width=".8" opacity=".7"/>`;
  const star = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 7 : 16; const a = -Math.PI / 2 + i * Math.PI / 5; return [470 + Math.cos(a) * r, 70 + Math.sin(a) * r]; });
  body += `<path d="${pathOf(star)}" fill="url(#prism)" stroke="#fff" stroke-width=".8" opacity=".9"/>`;
  // Fine diffraction dots and a few sparkles.
  body += '<rect width="600" height="160" fill="url(#grid)" opacity=".4"/>';
  for (let i = 0; i < 18; i++) body += `<path d="M0 -4L1 -1L4 0L1 1L0 4L-1 1L-4 0L-1 -1Z" transform="translate(${n(random() * 600)} ${n(random() * 160)}) scale(${n(0.6 + random())})" fill="#fff">${blink(1.6 + random() * 2.4, '0;1;0', random() * 3)}</path>`;
  const defs = linear('foil', [[0, '#ff9ad5'], [0.2, '#a0f0ff'], [0.42, '#c3a6ff'], [0.62, '#fff3a6'], [0.8, '#9affc8'], [1, '#ff9ad5']], [0, 0, 1, 1])
    + linear('prism', [[0, '#ff6ad5'], [0.25, '#ffe66a'], [0.5, '#6affc8'], [0.75, '#6ad5ff'], [1, '#c36aff']], [0, 0, 1, 1])
    + '<pattern id="grid" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="1" cy="1" r=".45" fill="#fff"/></pattern>';
  return svg(body, { defs });
};


/* Decorations around the avatar. The avatar is the circle at (100, 100) with r 100; the picture is 1.5 times its size.
   Everything stays near the rim, so the face stays clear. */

const star4 = (r, inner = 0.28) => pathOf(Array.from({ length: 8 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 4; const d = i % 2 ? r * inner : r; return [Math.cos(a) * d, Math.sin(a) * d]; }));
const at = (x, y, inner, extra = '') => `<g transform="translate(${n(x)} ${n(y)})"${extra}>${inner}</g>`;
const bob = (dur, dy, begin = 0) => `<animateTransform attributeName="transform" type="translate" values="0 0;0 ${dy};0 0" dur="${dur}s" begin="${n(begin)}s" repeatCount="indefinite" additive="sum"/>`;
const twinkle = (dur, begin = 0) => `<animateTransform attributeName="transform" type="scale" values="1;.5;1" dur="${dur}s" begin="${n(begin)}s" repeatCount="indefinite" additive="sum"/>`;

// A golden halo in perspective above the head, with an engraved band, glow and slow sparkles.
art['deco-halo'] = () => {
  let body = '<circle cx="100" cy="100" r="112" fill="none" stroke="url(#aura)" stroke-width="16" opacity=".5"/>';
  let halo = '<ellipse cx="100" cy="-14" rx="58" ry="15" fill="none" stroke="#fff1b3" stroke-width="16" opacity=".35" filter="url(#glow)"/>';
  halo += '<ellipse cx="100" cy="-14" rx="58" ry="15" fill="none" stroke="url(#gold)" stroke-width="9"/>';
  halo += '<ellipse cx="100" cy="-14" rx="58" ry="15" fill="none" stroke="#7a4a00" stroke-width=".8" stroke-dasharray="2 3" opacity=".6"/>';
  halo += '<ellipse cx="100" cy="-15.6" rx="54" ry="11.4" fill="none" stroke="#fffbe6" stroke-width="1.6" opacity=".9"/>';
  halo += '<ellipse cx="100" cy="-11.6" rx="62.4" ry="18" fill="none" stroke="#a86a00" stroke-width="1.2" opacity=".8"/>';
  halo += '<path d="M60 -22q10 -6 26 -8" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".9"/>';
  // A glint that runs around the ring.
  halo += '<circle r="3.6" fill="#fff" filter="url(#glow)" data-still="translate(158 -14)"><animateMotion dur="3.6s" repeatCount="indefinite" path="M42 -14a58 15 0 1 0 116 0a58 15 0 1 0 -116 0"/></circle>';
  body += `<g>${halo}${bob(3, -7)}</g>`;
  // Light falling from the halo.
  body += '<path d="M52 -6L18 70H182L148 -6Z" fill="url(#beam)" opacity=".3"><animate attributeName="opacity" values=".2;.4;.2" dur="3s" repeatCount="indefinite"/></path>';
  for (const [x, y, r, d] of [[18, 10, 8, 2.4], [184, 4, 10, 3.1], [196, 62, 6, 2.2], [4, 70, 5, 2.8], [150, -40, 5, 3.4]]) body += at(x, y, `<path d="${star4(r)}" fill="#fff4c2" filter="url(#glow)">${twinkle(d)}</path>`);
  const defs = linear('gold', [[0, '#fff3b0'], [0.35, '#ffd24a'], [0.6, '#e3a000'], [1, '#8a5600']])
    + radial('aura', [[0.85, '#ffe6a0', 0], [0.95, '#ffe6a0', 0.6], [1, '#ffe6a0', 0]])
    + linear('beam', [[0, '#fff1b3', 0.45], [1, '#fff1b3', 0]])
    + glow('glow', 2.2);
  return deco(body, defs);
};

// A golden laurel wreath: two branches of leaf pairs meet under the chin at a ribbon bow; berries, and glints that come and go.
art['deco-laurel'] = () => {
  const R = 116;
  const leaf = (x, y, a, len, wide, id) => {
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const tip = [x + c * len, y + sn * len];
    const nx = -sn * wide;
    const ny = c * wide;
    const m1 = [x + c * len * 0.45 + nx, y + sn * len * 0.45 + ny];
    const m2 = [x + c * len * 0.45 - nx, y + sn * len * 0.45 - ny];
    const shape = `M${n(x)} ${n(y)}Q${n(m1[0])} ${n(m1[1])} ${n(tip[0])} ${n(tip[1])}Q${n(m2[0])} ${n(m2[1])} ${n(x)} ${n(y)}Z`;
    return `<path d="${shape}" fill="url(#${id})" stroke="#6b3d00" stroke-width=".7"/>`
      + `<path d="M${n(x)} ${n(y)}L${n(x + c * len * 0.85)} ${n(y + sn * len * 0.85)}" stroke="#fff3c0" stroke-opacity=".55" stroke-width=".8" stroke-linecap="round"/>`;
  };
  let branches = '';
  for (const side of [-1, 1]) {
    // From the bottom (90°) up the side to about 20° from the top.
    const start = Math.PI / 2 + side * 0.12;
    const end = Math.PI / 2 + side * (Math.PI - 0.42);
    const steps = 11;
    let stem = '';
    let leaves = '';
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = lerp(start, end, t);
      const x = 100 + Math.cos(a) * R;
      const y = 100 + Math.sin(a) * R;
      stem += `${i ? 'L' : 'M'}${n(x)} ${n(y)}`;
      if (i === 0) continue;
      const along = a + side * Math.PI / 2; // direction the branch grows
      const len = lerp(24, 15, t);
      const wide = lerp(7.5, 5, t);
      leaves += leaf(x, y, along - side * 0.6 + Math.PI * 0, len, wide, 'leafA');
      leaves += leaf(x, y, along + side * 0.62, len * 0.92, wide * 0.95, 'leafB');
      if (i % 3 === 1) {
        const bx = x + Math.cos(a) * 9;
        const by = y + Math.sin(a) * 9;
        leaves += `<circle cx="${n(bx)}" cy="${n(by)}" r="3.4" fill="url(#berry)"/><circle cx="${n(bx - 1)}" cy="${n(by - 1.2)}" r="1" fill="#fff"/>`;
      }
    }
    // the last leaf at the very tip
    const ea = end;
    const ex = 100 + Math.cos(ea) * R;
    const ey = 100 + Math.sin(ea) * R;
    leaves += leaf(ex, ey, ea + side * Math.PI / 2, 17, 5.4, 'leafA');
    branches += `<path d="${stem}" fill="none" stroke="#7a4a00" stroke-width="3" stroke-linecap="round"/><path d="${stem}" fill="none" stroke="#e7b44a" stroke-width="1.2" stroke-linecap="round"/>${leaves}`;
  }
  let body = '<circle cx="100" cy="100" r="118" fill="none" stroke="#ffd36b" stroke-width="18" opacity=".12" filter="url(#wide)"/>';
  body += `<g filter="url(#shadow)">${branches}</g>`;
  // A ribbon bow where the branches cross.
  body += '<g transform="translate(100 214)">'
    + '<path d="M-4 2L-22 30L-12 28L-8 38L4 6Z" fill="url(#ribbonDark)"/><path d="M4 2L22 30L12 28L8 38L-4 6Z" fill="url(#ribbonDark)"/>'
    + '<path d="M0 0C-10 -14 -30 -16 -30 -4C-30 8 -10 6 0 0Z" fill="url(#ribbon)" stroke="#5e0d16" stroke-width=".8"/>'
    + '<path d="M0 0C10 -14 30 -16 30 -4C30 8 10 6 0 0Z" fill="url(#ribbon)" stroke="#5e0d16" stroke-width=".8"/>'
    + '<path d="M-24 -6C-18 -10 -10 -8 -4 -2" fill="none" stroke="#ff9aa8" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>'
    + '<rect x="-6" y="-6" width="12" height="12" rx="4" fill="url(#ribbon)" stroke="#5e0d16" stroke-width=".8"/>'
    + '<path d="M-3 -3h4" stroke="#ffc2cb" stroke-width="1.4" stroke-linecap="round"/></g>';
  // Glints.
  for (const [x, y, r, d, b] of [[-10, 52, 6, 2.6, 0], [212, 36, 7, 3.2, 0.8], [22, -6, 5, 2.4, 1.4], [184, 182, 5, 2.9, 0.4], [6, 170, 4, 3.4, 1.9]]) {
    body += at(x, y, `<path d="${star4(r)}" fill="#fff6cc" filter="url(#twinkle)" opacity="0">${blink(d, '0;1;0', b)}${twinkle(d, b)}</path>`);
  }
  const defs = linear('leafA', [[0, '#fff0a8'], [0.35, '#ffd24a'], [0.7, '#d99400'], [1, '#8a5600']], [0, 0, 1, 1])
    + linear('leafB', [[0, '#ffe58a'], [0.5, '#e8a816'], [1, '#7a4a00']], [1, 0, 0, 1])
    + radial('berry', [[0, '#ff8a8a'], [0.6, '#d0182e'], [1, '#6a0010']], 'cx=".35" cy=".35"')
    + linear('ribbon', [[0, '#ff5a6e'], [0.55, '#c8102e'], [1, '#7a0a1a']])
    + linear('ribbonDark', [[0, '#b00d26'], [1, '#5e0612']])
    + blur('wide', 6)
    + '<filter id="shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.6" flood-color="#2a1400" flood-opacity=".55"/></filter>'
    + glow('twinkle', 1.6);
  return deco(body, defs);
};

// Feathered wings folded behind the head, rising into the top corners and hanging down the sides. The avatar's
// circle is cut out of them, so they never cover the picture; they beat gently from the shoulders.
art['deco-wings'] = () => {
  const quad = (p0, p1, p2, t) => [0, 1].map((k) => (1 - t) ** 2 * p0[k] + 2 * (1 - t) * t * p1[k] + t * t * p2[k]);
  const wing = (s) => {
    const random = rng(s > 0 ? 401 : 402);
    const X = (x) => 100 + s * (x - 100);
    // The arm of the wing: from behind the avatar up into the corner.
    const P0 = [X(30), 70];
    const P1 = [X(-2), -14];
    const P2 = [X(-30), -38];
    const feather = (base, ang, len, w, fill, edge) => {
      const dx = Math.sin(ang) * -s;
      const dy = Math.cos(ang);
      const [bx, by] = base;
      const tx = bx + dx * len;
      const ty = by + dy * len;
      const nx = -dy * w * -s;
      const ny = dx * w * -s;
      let d = `<path d="M${n(bx)} ${n(by)}C${n(bx + nx)} ${n(by + ny)} ${n(tx + nx * 0.9 - dx * 10)} ${n(ty + ny * 0.9 - dy * 10)} ${n(tx)} ${n(ty)}C${n(tx - nx * 0.5 - dx * 12)} ${n(ty - ny * 0.5 - dy * 12)} ${n(bx - nx * 0.5)} ${n(by - ny * 0.5)} ${n(bx)} ${n(by)}Z" fill="url(#${fill})" stroke="${edge}" stroke-width=".8"/>`;
      d += `<path d="M${n(bx)} ${n(by)}Q${n((bx + tx) / 2 + nx * 0.2)} ${n((by + ty) / 2 + ny * 0.2)} ${n(tx - dx * 3)} ${n(ty - dy * 3)}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width=".8"/>`;
      return d;
    };
    let back = '';
    let mid = '';
    let front = '';
    // Long flight feathers, fanning from the arm down the side.
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const base = quad(P0, P1, P2, t);
      const ang = lerp(0.62, 0.08, t) + (random() - 0.5) * 0.05;
      const len = lerp(64, 148, t ** 0.8) * (0.96 + random() * 0.08);
      back = feather(base, ang, len, lerp(11, 8, t), 'featherA', '#7d8db0') + back;
    }
    // Coverts over their roots.
    for (let i = 0; i < 10; i++) {
      const t = 0.05 + (i / 9) * 0.9;
      const base = quad(P0, P1, P2, t);
      const ang = lerp(0.55, 0.15, t);
      mid = feather([base[0] + s * 2, base[1] + 3], ang, lerp(40, 70, t), 10, 'featherB', '#93a3c4') + mid;
    }
    // Small scalloped down along the arm.
    for (let i = 0; i < 12; i++) {
      const t = 0.02 + (i / 11) * 0.96;
      const base = quad(P0, P1, P2, t);
      front = feather([base[0], base[1] - 2], lerp(0.5, 0.2, t), lerp(18, 26, t), 8, 'featherC', '#a9b7d4') + front;
    }
    // The bone of the wing, a soft rounded top edge.
    const arm = `M${n(P0[0])} ${n(P0[1])}Q${n(P1[0])} ${n(P1[1])} ${n(P2[0])} ${n(P2[1])}`;
    const top = `<path d="${arm}" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/><path d="${arm}" fill="none" stroke="#c9d6f0" stroke-width="9" stroke-linecap="round" stroke-dasharray="1 9" opacity=".7"/>`;
    const pivot = `${n(P0[0])} ${n(P0[1])}`;
    return `<g data-still="rotate(0 ${pivot})">${back}${mid}${front}${top}<animateTransform attributeName="transform" type="rotate" values="0 ${pivot};${s * -7} ${pivot};0 ${pivot}" dur="3s" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" repeatCount="indefinite"/></g>`;
  };
  let body = '<ellipse cx="100" cy="60" rx="160" ry="110" fill="url(#wingGlow)"/>';
  body += `<g filter="url(#wingShadow)">${wing(-1)}${wing(1)}</g>`;
  body = `<g mask="url(#face)">${body}</g>`;
  for (const [x, y, r, d, b] of [[-30, 150, 4, 2.6, 0], [232, 160, 5, 3.1, 1], [100, -34, 4, 2.2, 0.6], [210, 190, 3, 2.8, 1.6]]) {
    body += at(x, y, `<path d="${star4(r)}" fill="#fff" filter="url(#sparkle)" opacity="0">${blink(d, '0;1;0', b)}</path>`);
  }
  const defs = linear('featherA', [[0, '#ffffff'], [0.55, '#e6edfb'], [1, '#aebfe2']])
    + linear('featherB', [[0, '#ffffff'], [1, '#d6e0f4']])
    + linear('featherC', [[0, '#ffffff'], [1, '#edf2fc']])
    + radial('wingGlow', [[0.5, '#cfe0ff', 0.3], [1, '#cfe0ff', 0]])
    + '<mask id="face" maskUnits="userSpaceOnUse" x="-50" y="-50" width="300" height="300"><rect x="-50" y="-50" width="300" height="300" fill="#fff"/><circle cx="100" cy="100" r="101" fill="#000"/></mask>'
    + '<filter id="wingShadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2.4" flood-color="#1a2440" flood-opacity=".5"/></filter>'
    + glow('sparkle', 1.4);
  return deco(body, defs);
};

// A neon tube around the avatar: a colour sweep turning slowly, a bright spark running along it and soft light on the wall.
art['deco-neonring'] = () => {
  let body = '<circle cx="100" cy="100" r="110" fill="none" stroke="url(#neonSweep)" stroke-width="22" opacity=".35" filter="url(#bloom)"/>';
  body += '<g>';
  body += '<circle cx="100" cy="100" r="110" fill="none" stroke="url(#neonSweep)" stroke-width="9" filter="url(#tubeGlow)"/>';
  body += '<circle cx="100" cy="100" r="110" fill="none" stroke="#fff" stroke-width="2.4" opacity=".85"/>';
  body += spin(9, 0, 360, 100, 100);
  body += '</g>';
  // little holders that keep the tube on the wall
  for (const a of [-60, 60, 180]) {
    const r = (a * Math.PI) / 180;
    const x = 100 + Math.cos(r) * 110;
    const y = 100 + Math.sin(r) * 110;
    body += `<rect x="${n(x - 4)}" y="${n(y - 7)}" width="8" height="14" rx="2" fill="#2a2a38" stroke="#555" stroke-width=".8" transform="rotate(${a + 90} ${n(x)} ${n(y)})"/>`;
  }
  // the spark and its tail
  const path = 'M210 100a110 110 0 1 1 -220 0a110 110 0 1 1 220 0';
  body += `<circle r="9" fill="#fff" opacity=".6" filter="url(#bloom)" data-still="translate(210 100)"><animateMotion dur="3s" repeatCount="indefinite" path="${path}"/></circle>`;
  body += `<circle r="3.6" fill="#fff" data-still="translate(210 100)"><animateMotion dur="3s" repeatCount="indefinite" path="${path}"/></circle>`;
  // a faint flicker for the whole tube
  body = `<g>${body}<animate attributeName="opacity" values="1;1;.82;1;1;.9;1" keyTimes="0;.6;.62;.64;.8;.81;1" dur="5s" repeatCount="indefinite"/></g>`;
  const defs = '<linearGradient id="neonSweep" x1="0" y1="0" x2="1" y2="1">'
    + '<stop offset="0" stop-color="#ff3fd0"/><stop offset=".35" stop-color="#7a5cff"/><stop offset=".65" stop-color="#2ee6ff"/><stop offset="1" stop-color="#ff3fd0"/></linearGradient>'
    + blur('bloom', 8) + glow('tubeGlow', 3);
  return deco(body, defs);
};

// Two tilted orbits around the head. Their far halves hide behind the avatar; planets travel along them.
art['deco-orbit'] = () => {
  const ring = (rx, ry, tilt, id, dur, planets) => {
    const path = `M${100 - rx} 100a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
    let back = `<path d="${path}" fill="none" stroke="#bfe0ff" stroke-width="1.3" stroke-dasharray="1 4" stroke-linecap="round" opacity=".55"/>`;
    let front = `<path d="${path}" fill="none" stroke="url(#ringLine)" stroke-width="2.2" opacity=".9"/>`;
    let bodies = '';
    planets.forEach(([art, offset]) => {
      const angle = Math.PI - 2 * Math.PI * offset;
      bodies += `<g data-still="translate(${n(100 + Math.cos(angle) * rx)} ${n(100 + Math.sin(angle) * ry)})">${art}<animateMotion dur="${dur}s" begin="${-offset * dur}s" repeatCount="indefinite" path="${path}"/></g>`;
    });
    return `<g transform="rotate(${tilt} 100 100)"><g mask="url(#behind)">${back}${bodies}</g><g mask="url(#front-${id})">${front}${bodies}</g></g>`;
  };
  const planet = (r, fill, extra = '') => `<g><circle r="${r}" fill="url(#${fill})"/>${extra}<circle r="${r}" fill="url(#shade)"/><circle cx="${-r * 0.35}" cy="${-r * 0.4}" r="${r * 0.28}" fill="#fff" opacity=".5"/></g>`;
  const ringed = `<g transform="rotate(-20)"><ellipse rx="17" ry="5" fill="none" stroke="#ffe2b8" stroke-width="2.2" opacity=".85"/>${planet(9, 'sand', '<path d="M-9 -2h18M-8.4 3h16.8" stroke="#b86b3a" stroke-width="1.6" opacity=".6"/>')}<path d="M-17 0a17 5 0 0 0 34 0" fill="none" stroke="#fff2d8" stroke-width="2.2"/></g>`;
  let body = ring(138, 40, -24, 'a', 9, [[planet(12, 'blue', '<path d="M-8 -4q4 -3 7 0t7 1M-9 4q5 2 9 -1" stroke="#7ad7a0" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".9"/>'), 0], [planet(5, 'moon'), 0.47]]);
  body += ring(124, 30, 30, 'b', 13, [[ringed, 0.2], [planet(4, 'red'), 0.7]]);
  for (const [x, y, r] of [[-30, 20, 1.4], [228, 40, 1.2], [210, 210, 1.6], [-14, 190, 1], [60, -38, 1.2]]) body += `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff">${blink(2 + r, '1;.3;1')}</circle>`;
  const mask = (id, keep) => `<mask id="${id}" maskUnits="userSpaceOnUse" x="-50" y="-50" width="300" height="300"><rect x="-50" y="-50" width="300" height="300" fill="#fff"/>${keep}</mask>`;
  const defs = mask('behind', '<circle cx="100" cy="100" r="101" fill="#000"/>')
    + `<mask id="front-a" maskUnits="userSpaceOnUse" x="-50" y="-50" width="300" height="300"><rect x="-50" y="100" width="300" height="150" fill="#fff" transform="rotate(24 100 100)"/></mask>`
    + `<mask id="front-b" maskUnits="userSpaceOnUse" x="-50" y="-50" width="300" height="300"><rect x="-50" y="100" width="300" height="150" fill="#fff" transform="rotate(-30 100 100)"/></mask>`
    + linear('ringLine', [[0, '#9fd2ff', 0.2], [0.5, '#e8f4ff'], [1, '#9fd2ff', 0.2]], [0, 0, 1, 0])
    + radial('blue', [[0, '#9fe3ff'], [0.6, '#3b82f6'], [1, '#1e3a8a']], 'cx=".35" cy=".35"')
    + radial('sand', [[0, '#ffe6c0'], [0.7, '#e09a5a'], [1, '#8a4a22']], 'cx=".35" cy=".35"')
    + radial('red', [[0, '#ffc2a0'], [0.7, '#e0502a'], [1, '#7a1e0e']], 'cx=".35" cy=".35"')
    + radial('moon', [[0, '#fff'], [1, '#9aa0b0']], 'cx=".35" cy=".35"')
    + radial('shade', [[0.5, '#000', 0], [1, '#000', 0.55]], 'cx=".3" cy=".3"');
  return deco(body, defs);
};

// Flames that lick up both sides from below, in three layers, with embers rising off them.
art['deco-flame'] = () => {
  const random = rng(97);
  // One tongue of fire: a wide foot on the rim, a body that sways one way then the other, a thin curled tip.
  const tongue = (x, base, h, w, sway) => `M${n(x - w)} ${n(base)}C${n(x - w * 1.2)} ${n(base - h * 0.3)} ${n(x - w * 0.2 + sway)} ${n(base - h * 0.45)} ${n(x - w * 0.3 + sway)} ${n(base - h * 0.65)}S${n(x + sway * 0.4)} ${n(base - h * 0.9)} ${n(x - sway * 0.6)} ${n(base - h)}C${n(x + w * 0.5 - sway * 0.3)} ${n(base - h * 0.78)} ${n(x + w * 0.9 + sway * 0.6)} ${n(base - h * 0.55)} ${n(x + w * 0.6 + sway)} ${n(base - h * 0.35)}S${n(x + w * 1.3)} ${n(base - h * 0.1)} ${n(x + w)} ${n(base)}Q${n(x)} ${n(base + w * 0.7)} ${n(x - w)} ${n(base)}Z`;
  const layer = (fill, scale, count, seed) => {
    const local = rng(seed);
    let group = '';
    for (let i = 0; i < count; i++) {
      // Spread along the lower rim of the avatar, unevenly, taller at the sides.
      const a = Math.PI * (0.06 + 0.88 * (i + (local() - 0.5) * 0.7) / (count - 1));
      const x = 100 + Math.cos(a) * 110;
      const base = 100 + Math.sin(a) * 102 + 10;
      const side = Math.abs(Math.cos(a));
      const h = (14 + side * 66) * (0.7 + local() * 0.5) * scale;
      const w = (8 + local() * 7) * scale;
      const sway = (local() - 0.5) * 12 * scale;
      const d1 = tongue(x, base, h, w, sway);
      const d2 = tongue(x, base, h * (0.85 + local() * 0.2), w * 1.06, -sway * 0.8);
      const d3 = tongue(x, base, h * (0.9 + local() * 0.15), w * 0.95, sway * 1.3);
      const dur = n(0.9 + local() * 0.7);
      group += `<path d="${d1}" fill="url(#${fill})"><animate attributeName="d" values="${d1};${d2};${d3};${d1}" dur="${dur}s" repeatCount="indefinite"/></path>`;
    }
    return group;
  };
  let body = '<ellipse cx="100" cy="190" rx="112" ry="40" fill="url(#heatGlow)"/>';
  body += '<path d="M-4 100A104 104 0 0 0 204 100" fill="none" stroke="#ff5a1f" stroke-width="10" opacity=".35" filter="url(#wide)"/>';
  body += `<g filter="url(#wide)" opacity=".7">${layer('back', 1.45, 14, 2)}</g>`;
  body += `<g filter="url(#soft)">${layer('outer', 1.2, 16, 3)}</g><g filter="url(#softer)">${layer('mid', 0.92, 18, 5)}</g><g filter="url(#softer)">${layer('core', 0.5, 15, 7)}</g>`;
  body += '<path d="M2 120A100 100 0 0 0 198 120" fill="none" stroke="#ffd27a" stroke-width="2.4" opacity=".55" filter="url(#softer)"/>';
  for (let i = 0; i < 14; i++) {
    const x = 10 + random() * 180;
    const dur = 1.8 + random() * 1.6;
    const top = -10 + random() * 60;
    body += `<circle cx="${n(x)}" cy="${n(top + random() * (200 - top))}" r="${n(1 + random() * 1.4)}" fill="#ffe39a" filter="url(#ember)" opacity=".8"><animate attributeName="cy" values="200;${n(top)}" dur="${n(dur)}s" begin="${n(random() * dur)}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;0" dur="${n(dur)}s" begin="${n(random() * dur)}s" repeatCount="indefinite"/></circle>`;
  }
  const defs = linear('back', [[0, '#b01000', 0], [0.4, '#c81e00', 0.6], [1, '#7a0a00', 0.8]])
    + linear('outer', [[0, '#ff3d00', 0], [0.3, '#ff4a12', 0.8], [1, '#d42000', 0.95]])
    + linear('mid', [[0, '#ff9a3c', 0], [0.35, '#ff8a2a'], [1, '#ff5a1f']])
    + linear('core', [[0, '#ffe27a', 0], [0.35, '#ffd25a', 0.9], [1, '#fff0b0']])
    + radial('heatGlow', [[0, '#ff7a2a', 0.6], [1, '#ff7a2a', 0]])
    + blur('soft', 1.6) + blur('softer', 0.6) + blur('wide', 4) + glow('ember', 1.2);
  return deco(body, defs);
};

// A small gold crown tipped on the head, with cut gems, pearls, engraving and glints.
art['deco-crown'] = () => {
  const gem = (x, y, r, color, dark) => at(x, y, `<path d="M0 ${-r}L${r * 0.87} ${-r / 2}V${r / 2}L0 ${r}L${-r * 0.87} ${r / 2}V${-r / 2}Z" fill="${dark}"/><path d="M0 ${-r}L${r * 0.87} ${-r / 2}L0 0Z" fill="${color}"/><path d="M${-r * 0.87} ${r / 2}L0 ${r}L0 0Z" fill="${color}" opacity=".7"/><path d="M${-r * 0.4} ${-r * 0.5}l${r * 0.3} ${-r * 0.2}" stroke="#fff" stroke-width="${r * 0.25}" stroke-linecap="round"/>`);
  // Drawn upright around (0, 0) then tipped onto the top right of the head.
  let crown = '<path d="M-50 22L-58 -24L-30 0L-14 -38L0 -6L14 -38L30 0L58 -24L50 22Z" fill="url(#gold)" stroke="#6a3f00" stroke-width="2" stroke-linejoin="round"/>';
  crown += '<path d="M-54 -16L-32 4L-14 -30L0 0" fill="none" stroke="#fff6c8" stroke-width="2" stroke-linejoin="round" opacity=".8"/>';
  crown += '<path d="M-50 22L-48 8H48L50 22Z" fill="url(#band)" stroke="#6a3f00" stroke-width="2" stroke-linejoin="round"/>';
  crown += '<path d="M-46 12H46" stroke="#fff3b0" stroke-width="1.4" opacity=".7"/><path d="M-44 18q4 -3 8 0t8 0t8 0t8 0t8 0t8 0t8 0t8 0t8 0t8 0t8 0" fill="none" stroke="#7a4a00" stroke-width="1" opacity=".7"/>';
  for (const [x, y] of [[-58, -24], [-14, -38], [14, -38], [58, -24]]) crown += `<circle cx="${x}" cy="${y - 4}" r="5" fill="url(#pearl)" stroke="#a89a88" stroke-width=".6"/>`;
  crown += gem(0, 14, 7, '#ff6a8a', '#a0102e') + gem(-28, 14, 5, '#6ac8ff', '#14508a') + gem(28, 14, 5, '#6affb0', '#0e7a44') + gem(0, -12, 5.6, '#c48aff', '#4a1a8a');
  let body = `<g transform="translate(150 6) rotate(22) scale(.78)">${crown}${at(-30, -2, `<path d="${star4(9)}" fill="#fff">${twinkle(1.8)}</path>`)}${at(40, 10, `<path d="${star4(7)}" fill="#fff">${twinkle(2.4, 0.8)}</path>`)}</g>`;
  body += '<ellipse cx="160" cy="22" rx="46" ry="10" fill="#000" opacity=".18" transform="rotate(24 160 22)" filter="url(#soft)"/>';
  for (const [x, y, r, d] of [[110, -30, 5, 2.2], [214, 60, 6, 2.9], [92, -14, 3, 1.6]]) body += at(x, y, `<path d="${star4(r)}" fill="#ffe9a0">${twinkle(d)}</path>`);
  const defs = linear('gold', [[0, '#fff1a8'], [0.45, '#ffc53d'], [0.75, '#e09400'], [1, '#9a5c00']])
    + linear('band', [[0, '#ffdf6a'], [0.5, '#c88400'], [1, '#7a4a00']])
    + radial('pearl', [[0, '#fff'], [0.7, '#efe6da'], [1, '#bdb2a4']], 'cx=".35" cy=".35"')
    + blur('soft', 3);
  return deco(body, defs);
};

// Cat ears: the outer fur is drawn in the person's accent colour by CSS through a mask; this layer adds the shading,
// fur, the pink inner ear with its fold, the long white tufts and a rim of light on top.
// The ear's three corners: two on the rim of the head (so its base follows the round of the avatar) and a soft tip.
const earFrame = (s) => {
  const rim = (deg) => [100 + Math.cos((deg * Math.PI) / 180) * 97, 100 + Math.sin((deg * Math.PI) / 180) * 97];
  const O = rim(s > 0 ? -32 : -148);
  const I = rim(s > 0 ? -74 : -106);
  const T = [100 + s * 74, -58];
  const outerC = [100 + s * 104, -6];
  const innerC = [100 + s * 34, -26];
  return { O, I, T, outerC, innerC };
};
const qpt = (a, c, b, t) => [0, 1].map((k) => (1 - t) ** 2 * a[k] + 2 * (1 - t) * t * c[k] + t * t * b[k]);
const earShape = (s) => {
  const { O, I, T, outerC, innerC } = earFrame(s);
  const random = rng(s > 0 ? 301 : 302);
  const list = [];
  // outer edge: little tufts of fur sticking out
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const [x, y] = qpt(O, outerC, T, t);
    const out = i % 2 && i < 21 ? 1.4 + random() * 2.2 : 0;
    list.push([x + s * out * 0.8, y - out * 0.6]);
  }
  // inner edge, with a few tufts near the tip
  for (let i = 1; i <= 16; i++) {
    const t = i / 16;
    const [x, y] = qpt(T, innerC, I, t);
    const out = i % 2 && i < 8 ? 1 + random() * 1.6 : 0;
    list.push([x - s * out * 0.7, y - out * 0.7]);
  }
  // back along the rim of the head
  return `${pathOf(list, false)}A97 97 0 0 ${s > 0 ? 1 : 0} ${n(O[0])} ${n(O[1])}Z`;
};
art['deco-ears-mask'] = () => deco(`<path d="${earShape(-1)}" fill="#fff"/><path d="${earShape(1)}" fill="#fff"/>`);
art['deco-ears'] = () => {
  const ear = (s) => {
    const random = rng(s > 0 ? 311 : 312);
    const { O, I, T, outerC, innerC } = earFrame(s);
    const shape = earShape(s);
    const side = s > 0 ? 'R' : 'L';
    let g = `<path d="${shape}" fill="url(#earShade${side})"/>`;
    // Fine fur on the back of the ear: short strokes leaning to the tip.
    let light = '';
    let dark = '';
    for (let i = 0; i < 90; i++) {
      let a = random();
      let b = random();
      if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const x = O[0] + (I[0] - O[0]) * a + (T[0] - O[0]) * b;
      const y = O[1] + (I[1] - O[1]) * a + (T[1] - O[1]) * b;
      const len = 4 + random() * 4;
      const dx = T[0] - x;
      const dy = T[1] - y;
      const k = len / (Math.hypot(dx, dy) || 1);
      const d = `M${n(x)} ${n(y)}l${n(dx * k + (random() - 0.5) * 1.5)} ${n(dy * k)}`;
      if (i % 3) light += d; else dark += d;
    }
    g += `<path d="${light}" stroke="#fff" stroke-opacity=".2" stroke-width=".8" stroke-linecap="round"/>`;
    g += `<path d="${dark}" stroke="#000" stroke-opacity=".2" stroke-width=".8" stroke-linecap="round"/>`;
    // Inner ear: a soft pink hollow, set in from the edges, with a deeper fold along it.
    const toward = (p, k) => [lerp(p[0], (O[0] + I[0] + T[0]) / 3, k), lerp(p[1], (O[1] + I[1] + T[1]) / 3 + 6, k)];
    const iO = toward(O, 0.32);
    const iI = toward(I, 0.3);
    const iT = toward(T, 0.24);
    const iOC = toward(outerC, 0.36);
    const iIC = toward(innerC, 0.3);
    const inner = `M${n(iO[0])} ${n(iO[1])}Q${n(iOC[0])} ${n(iOC[1])} ${n(iT[0])} ${n(iT[1])}Q${n(iIC[0])} ${n(iIC[1])} ${n(iI[0])} ${n(iI[1])}Q${n((iO[0] + iI[0]) / 2)} ${n((iO[1] + iI[1]) / 2 + 10)} ${n(iO[0])} ${n(iO[1])}Z`;
    g += `<path d="${inner}" fill="url(#inner)" filter="url(#earSoft)"/>`;
    const fold = qpt(iI, iIC, iT, 0.15);
    const mid = [(iO[0] + iI[0]) / 2, (iO[1] + iI[1]) / 2 + 4];
    g += `<path d="M${n(mid[0])} ${n(mid[1])}Q${n(lerp(mid[0], iT[0], 0.4) - s * 5)} ${n(lerp(mid[1], iT[1], 0.5))} ${n(lerp(iT[0], mid[0], 0.18))} ${n(lerp(iT[1], mid[1], 0.18))}" fill="none" stroke="#b8336c" stroke-opacity=".5" stroke-width="5" stroke-linecap="round" filter="url(#earSoft)"/>`;
    g += `<path d="M${n(fold[0])} ${n(fold[1])}Q${n(lerp(fold[0], mid[0], 0.5) + s * 2)} ${n(lerp(fold[1], mid[1], 0.5))} ${n(lerp(iI[0], mid[0], 0.3))} ${n(lerp(iI[1], mid[1], 0.3))}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round" filter="url(#earSoft)"/>`;
    // Long white tufts curling up out of the ear.
    let tufts = '';
    for (let i = 0; i < 11; i++) {
      const t = 0.12 + (i / 10) * 0.76;
      const bx = lerp(iO[0], iI[0], t) + (random() - 0.5) * 3;
      const by = lerp(iO[1], iI[1], t) + 4 - random() * 4;
      const len = 22 + random() * 18;
      const dx = iT[0] - bx;
      const dy = iT[1] - by;
      const k = len / Math.hypot(dx, dy);
      const lean = (t - 0.5) * 10 * s;
      tufts += `<path d="M${n(bx)} ${n(by)}C${n(bx + dx * k * 0.3)} ${n(by + dy * k * 0.4)} ${n(bx + dx * k * 0.7 + lean)} ${n(by + dy * k * 0.7)} ${n(bx + dx * k + lean * 1.6)} ${n(by + dy * k)}" fill="none" stroke="url(#tuft)" stroke-width="${n(1.2 + random() * 1.4)}" stroke-linecap="round"/>`;
    }
    g += `<g filter="url(#tuftGlow)">${tufts}</g>`;
    // Outline, a rim of light along the outer edge and a soft shadow on the head under the ear.
    g += `<path d="${shape}" fill="none" stroke="#000" stroke-opacity=".32" stroke-width="1.3"/>`;
    const r0 = qpt(O, outerC, T, 0.1);
    const r1 = qpt(O, outerC, T, 0.85);
    const rc = qpt(O, outerC, T, 0.5);
    g += `<path d="M${n(r0[0] - s * 2)} ${n(r0[1])}Q${n(rc[0] + s * 4 - s * 4)} ${n(rc[1] - 2)} ${n(r1[0] - s * 2)} ${n(r1[1] + 1)}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.6" stroke-linecap="round" filter="url(#earSoft)"/>`;
    return g;
  };
  // Shadow the ears cast on the head; kept out of the twitch so it stays put.
  const body = ear(-1) + ear(1);
  const defs = linear('earShadeL', [[0, '#fff', 0.4], [0.5, '#fff', 0.05], [1, '#000', 0.38]], [1, 0, 0.3, 1])
    + linear('earShadeR', [[0, '#fff', 0.4], [0.5, '#fff', 0.05], [1, '#000', 0.38]], [0, 0, 0.7, 1])
    + linear('inner', [[0, '#ffe4ee'], [0.5, '#ffa9c8'], [1, '#e56f9c']])
    + linear('tuft', [[0, '#fff', 0.95], [1, '#fff', 0.2]], [0, 1, 0, 0])
    + blur('earSoft', 0.9) + glow('tuftGlow', 0.6);
  return deco(body, defs);
};

// Studio headphones: a padded band, cushioned cups and grilles. The accent rings on the cups come from CSS
// through a mask; notes drift off the sides.
const cupShape = (s) => `M${100 + s * 104} 64c${s * 18} 0 ${s * 26} 12 ${s * 26} 36v28c0 24 ${-s * 8} 36 ${-s * 26} 36c${-s * 10} 0 ${-s * 14} -8 ${-s * 14} -18v-64c0 -10 ${s * 4} -18 ${s * 14} -18Z`;
art['deco-phones-mask'] = () => deco(`<path d="${cupShape(-1)}" fill="none" stroke="#fff" stroke-width="6"/><path d="${cupShape(1)}" fill="none" stroke="#fff" stroke-width="6"/><path d="M14 30C26 -34 174 -34 186 30" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round"/>`);
art['deco-phones'] = () => {
  let body = '<path d="M-4 88C-6 -30 206 -30 204 88" fill="none" stroke="#141419" stroke-width="12" stroke-linecap="round"/>';
  body += '<path d="M-4 88C-6 -30 206 -30 204 88" fill="none" stroke="url(#bandShine)" stroke-width="4" stroke-linecap="round" opacity=".7"/>';
  body += '<path d="M14 30C26 -34 174 -34 186 30" fill="none" stroke="#2a2a33" stroke-width="16" stroke-linecap="round"/><path d="M18 26C32 -28 168 -28 182 26" fill="none" stroke="#3c3c48" stroke-width="3" stroke-dasharray="2 4"/>';
  const cup = (s) => {
    let g = `<path d="M${100 + s * 98} 84v-14" stroke="#8a8a98" stroke-width="5" stroke-linecap="round"/>`;
    g += `<path d="${cupShape(s)}" fill="url(#cup)" stroke="#0b0b0e" stroke-width="2"/>`;
    g += `<path d="M${100 + s * 104} 74c${s * 10} 0 ${s * 16} 8 ${s * 16} 26v28c0 18 ${-s * 6} 26 ${-s * 16} 26" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="2"/>`;
    for (let i = 0; i < 5; i++) g += `<path d="M${100 + s * (112 + i * 4)} 86v52" stroke="#000" stroke-opacity=".5" stroke-width="1.6" stroke-linecap="round"/>`;
    g += `<circle cx="${100 + s * 118}" cy="112" r="4" fill="#d8d8e0"/><circle cx="${100 + s * 117}" cy="111" r="1.4" fill="#fff"/>`;
    return g;
  };
  body += cup(-1) + cup(1);
  const note = (x, y, dur, begin, single) => `<g transform="translate(${x} ${y - 16})">${single ? '<path d="M0 0V-16l10 -3" fill="none" stroke="#f2f1ee" stroke-width="2.2" stroke-linejoin="round"/><ellipse cx="-3.4" cy="1" rx="4.4" ry="3.4" fill="#f2f1ee" transform="rotate(-20 -3.4 1)"/>' : '<path d="M0 0V-16l14 -4v16" fill="none" stroke="#f2f1ee" stroke-width="2.2" stroke-linejoin="round"/><ellipse cx="-3.4" cy="1" rx="4.4" ry="3.4" fill="#f2f1ee" transform="rotate(-20 -3.4 1)"/><ellipse cx="10.6" cy="-3" rx="4.4" ry="3.4" fill="#f2f1ee" transform="rotate(-20 10.6 -3)"/>'}<animateTransform attributeName="transform" type="translate" values="${x} ${y};${x + (x > 100 ? 14 : -14)} ${y - 46}" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;0" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/></g>`;
  body += note(228, 70, 2.8, 0, false) + note(-30, 80, 2.8, 1.4, true) + note(222, 120, 3.4, 0.7, true);
  const defs = linear('cup', [[0, '#4a4a58'], [0.4, '#23232b'], [1, '#101014']])
    + linear('bandShine', [[0, '#fff', 0], [0.5, '#fff', 0.6], [1, '#fff', 0]], [0, 0, 1, 0]);
  return deco(body, defs);
};

// Glossy hearts that float up around the head, a couple of tiny sparkles with them.
art['deco-hearts'] = () => {
  const random = rng(111);
  const heart = 'M0 9C-8 3 -14 -2 -14 -8C-14 -13 -10 -16 -6 -16C-3 -16 -1 -14 0 -12C1 -14 3 -16 6 -16C10 -16 14 -13 14 -8C14 -2 8 3 0 9Z';
  const one = (fill) => `<path d="${heart}" fill="url(#${fill})"/><path d="${heart}" fill="none" stroke="#7a0a2e" stroke-opacity=".35" stroke-width="1"/><path d="M-9 -10q2 -3 5 -2.6" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none" opacity=".9"/><circle cx="-10" cy="-5" r="1.2" fill="#fff" opacity=".8"/>`;
  let body = '';
  const spots = [[-26, 140, 1.3, 'pink'], [224, 120, 1.6, 'red'], [-10, 40, 0.9, 'rose'], [212, 30, 1.1, 'pink'], [96, -30, 1, 'red'], [30, -16, 0.7, 'rose'], [176, -20, 0.75, 'pink']];
  spots.forEach(([x, y, s, fill], i) => {
    const dur = 3.4 + random() * 1.6;
    const begin = -random() * dur;
    body += `<g transform="translate(${x} ${y})"><g transform="scale(${s}) rotate(${n(gauss(random) * 16)})">${one(fill)}</g><animateTransform attributeName="transform" type="translate" values="${x} ${y + 24};${n(x + gauss(random) * 8)} ${y};${x} ${y - 30}" dur="${n(dur)}s" begin="${n(begin)}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.2;.7;1" dur="${n(dur)}s" begin="${n(begin)}s" repeatCount="indefinite"/></g>`;
  });
  for (const [x, y] of [[10, 90], [196, 80], [60, -36]]) body += at(x, y, `<path d="${star4(5)}" fill="#ffd0e0">${twinkle(1.8 + random())}</path>`);
  const defs = radial('pink', [[0, '#ffc2d8'], [0.6, '#ff5c93'], [1, '#c2185b']], 'cx=".35" cy=".3"')
    + radial('red', [[0, '#ffa0a8'], [0.6, '#ff2e4c'], [1, '#a0001c']], 'cx=".35" cy=".3"')
    + radial('rose', [[0, '#ffe0ee'], [0.6, '#ff8ab8'], [1, '#d0457e']], 'cx=".35" cy=".3"');
  return deco(body, defs);
};

// Snow: six-fold crystals of a few designs, each falling and turning, and a soft cap of snow resting on top.
art['deco-snow'] = () => {
  const random = rng(127);
  const crystal = (kind) => {
    let arm = 'M0 0V-14';
    if (kind === 0) arm += 'M0 -5l-4 -4M0 -5l4 -4M0 -10l-3 -3M0 -10l3 -3';
    if (kind === 1) arm += 'M0 -7l-5 -2M0 -7l5 -2M-2 -12h4';
    if (kind === 2) arm += 'M0 -4l-3 -5M0 -4l3 -5M0 -9l-2 -4M0 -9l2 -4M0 -14l-1.4 -1.4M0 -14l1.4 -1.4';
    const arms = [0, 60, 120, 180, 240, 300].map(a => `<path d="${arm}" transform="rotate(${a})"/>`).join('');
    return `<g fill="none" stroke="#eaf6ff" stroke-width="1.6" stroke-linecap="round">${arms}</g><circle r="2.2" fill="#fff"/>`;
  };
  let body = '<path d="M30 14C46 -6 74 -14 100 -14S154 -6 170 14C160 8 150 12 142 8S120 2 100 4S70 2 58 8S40 6 30 14Z" fill="url(#cap)"/><path d="M38 10C56 -4 80 -10 100 -10S146 -4 162 10" fill="none" stroke="#fff" stroke-width="1.6" opacity=".9"/>';
  for (const x of [60, 84, 116, 140]) body += `<path d="M${x} ${6 + Math.abs(100 - x) / 20}q2 8 0 ${10 + (x % 7)}q-2 -6 0 -${10 + (x % 7)}" fill="#e6f4ff" opacity=".9"/>`;
  const flakes = [[-20, 1.3, 0], [12, 0.9, 2], [44, 1.1, 1], [160, 1, 2], [190, 1.4, 0], [222, 0.8, 1], [-34, 0.7, 2], [210, 1.1, 0]];
  flakes.forEach(([x, s, kind]) => {
    const dur = 5 + random() * 4;
    const begin = -random() * dur;
    const sway = 10 + random() * 10;
    body += `<g transform="translate(${x} ${n(-30 + random() * 260)})"><g transform="scale(${s})"><g>${crystal(kind)}${spin(n(6 + random() * 6))}</g></g><animateTransform attributeName="transform" type="translate" values="${x} -40;${n(x + sway)} 60;${n(x - sway / 2)} 160;${x} 250" dur="${n(dur)}s" begin="${n(begin)}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.12;.8;1" dur="${n(dur)}s" begin="${n(begin)}s" repeatCount="indefinite"/></g>`;
  });
  const defs = linear('cap', [[0, '#ffffff'], [0.7, '#e3f1ff'], [1, '#b8d6f2']]);
  return deco(body, defs);
};

// 8-bit sprites drawn pixel by pixel: a heart, a coin, a gem, a sword and a slime, bobbing in place and blinking.
art['deco-pixels'] = () => {
  const sprite = (rows, colors, px) => {
    let d = {};
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') (d[ch] ||= []).push(`M${x * px} ${y * px}h${px}v${px}h${-px}z`); }));
    return Object.entries(d).map(([ch, list]) => `<path d="${list.join('')}" fill="${colors[ch]}"/>`).join('');
  };
  const heart = sprite(['.kk.kk.', 'kRRkRRk', 'kRWRRRk', 'kRRRRRk', '.kRRRk.', '..kRk..', '...k...'], { k: '#2a0a14', R: '#ff3b6b', W: '#ffd0dc' }, 4.6);
  const coin = sprite(['..kkkk..', '.kYYYYk.', 'kYWYYoYk', 'kYWYYoYk', 'kYYYYoYk', 'kYYYYoYk', '.kYooYk.', '..kkkk..'], { k: '#3a2600', Y: '#ffd23f', W: '#fff7c2', o: '#d99400' }, 4);
  const gem = sprite(['..kkkk..', '.kWCCbk.', 'kWCCCCbk', 'kCCCCCbk', '.kCCCbk.', '..kCbk..', '...kk...'], { k: '#06203a', C: '#3ad7ff', W: '#e0fbff', b: '#1478c8' }, 4);
  const sword = sprite(['......kk', '.....kWk', '....kWk.', '.k.kWk..', '.kkWk...', '..kk....', '.kGkk...', 'kGk.....'], { k: '#101018', W: '#e8ecf2', G: '#c6a03a' }, 4.4);
  const slime = sprite(['...kkk...', '..kGGGk..', '.kGWGGGk.', 'kGGGGGGGk', 'kGkGGGkGk', 'kGGGGGGGk', '.kkkkkkk.'], { k: '#0e2a0e', G: '#6ee36e', W: '#d8ffd8' }, 4);
  const place = (art, x, y, dur, begin) => `<g transform="translate(${x} ${y})"><g>${art}<animateTransform attributeName="transform" type="translate" values="0 0;0 -6;0 0" dur="${dur}s" begin="${begin}s" repeatCount="indefinite" calcMode="discrete"/></g></g>`;
  let body = place(heart, -42, 30, 1.2, 0) + place(coin, 210, 34, 1, 0.3) + place(gem, 212, 150, 1.4, 0.6) + place(sword, -40, 146, 1.6, 0.2) + place(slime, 82, -44, 1.1, 0.5);
  // A few loose pixels that blink like an old screen.
  for (const [x, y, c, d] of [[-8, 90, '#67e8f9', 0.8], [206, 104, '#ff6fb5', 1.1], [50, -26, '#ffe14d', 0.9], [150, -28, '#b78cff', 1.3]]) body += `<rect x="${x}" y="${y}" width="5" height="5" fill="${c}"><animate attributeName="opacity" values="1;0;1" dur="${d}s" repeatCount="indefinite" calcMode="discrete"/></rect>`;
  return deco(body).replace('<svg ', '<svg shape-rendering="crispEdges" ');
};

// Sparks, bought for sparks: four-point stars of gold that wheel around the head, leaving glitter.
art['deco-sparks'] = () => {
  const random = rng(131);
  let wheel = '<circle cx="100" cy="100" r="122" fill="none" stroke="url(#trail)" stroke-width="2" stroke-dasharray="40 30 6 24" opacity=".7"/>';
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const r = 118 + (i % 2) * 10;
    const size = i % 2 ? 9 : 14;
    wheel += at(100 + Math.cos(a) * r, 100 + Math.sin(a) * r, `<g filter="url(#glow)"><path d="${star4(size, 0.22)}" fill="url(#spark)"/><path d="${star4(size * 0.45, 0.3)}" fill="#fff"/>${twinkle(1.2 + random(), random())}</g>`);
  }
  let body = `<g>${wheel}${spin(14, 0, 360, 100, 100)}</g>`;
  let dust = '';
  for (let i = 0; i < 40; i++) {
    const a = random() * Math.PI * 2;
    const r = 108 + random() * 34;
    dust += `<circle cx="${n(100 + Math.cos(a) * r)}" cy="${n(100 + Math.sin(a) * r)}" r="${n(0.6 + random() * 1.2)}" fill="${random() < 0.5 ? '#fff4c2' : '#ffc94d'}">${blink(n(0.8 + random() * 1.6), '0;1;0', random() * 2)}</circle>`;
  }
  body += `<g>${dust}${spin(30, 360, 0, 100, 100)}</g>`;
  const defs = radial('spark', [[0, '#fffbe0'], [0.5, '#ffd36b'], [1, '#ff9a00']])
    + linear('trail', [[0, '#ffd36b', 0], [0.5, '#ffe9a0'], [1, '#ffd36b', 0]], [0, 0, 1, 1])
    + glow('glow', 2);
  return deco(body, defs);
};

// Lightning, bought for sparks: forked arcs that crackle round the rim one after another, with a charged ring.
art['deco-lightning'] = () => {
  const random = rng(139);
  const bolt = (a0, a1, r) => {
    const list = [];
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const a = lerp(a0, a1, i / steps);
      const rr = r + (i && i < steps ? gauss(random) * 12 : 0);
      list.push([100 + Math.cos(a) * rr, 100 + Math.sin(a) * rr]);
    }
    let d = pathOf(list, false);
    // A fork or two off the middle of the arc.
    for (const k of [3, 6]) {
      const [x, y] = list[k];
      const a = lerp(a0, a1, k / steps);
      const out = 14 + random() * 14;
      d += `M${n(x)} ${n(y)}L${n(x + Math.cos(a + 0.5) * out * 0.6)} ${n(y + Math.sin(a + 0.5) * out * 0.6)}L${n(x + Math.cos(a + 0.2) * out)} ${n(y + Math.sin(a + 0.2) * out)}`;
    }
    return d;
  };
  let body = '<circle cx="100" cy="100" r="112" fill="none" stroke="#67e8f9" stroke-width="2.4" stroke-dasharray="3 9" opacity=".8" filter="url(#glow)"><animateTransform attributeName="transform" type="rotate" from="0 100 100" to="360 100 100" dur="3s" repeatCount="indefinite"/></circle>';
  body += '<circle cx="100" cy="100" r="104" fill="none" stroke="url(#charge)" stroke-width="10" opacity=".5"/>';
  const arcs = [[-2.6, -1.4], [-0.9, 0.3], [0.7, 1.7], [2.0, 3.0], [-1.6, -0.6]];
  arcs.forEach(([a0, a1], i) => {
    const d = bolt(a0, a1, 118);
    const begin = n(i * 0.42);
    body += `<g opacity="${i % 2 ? 0 : 1}"><path d="${d}" fill="none" stroke="#67e8f9" stroke-width="6" stroke-linejoin="round" opacity=".5" filter="url(#wide)"/><path d="${d}" fill="none" stroke="#e8fdff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><animate attributeName="opacity" values="0;1;.3;1;0;0" keyTimes="0;.04;.08;.12;.2;1" dur="2.1s" begin="${begin}s" repeatCount="indefinite"/></g>`;
  });
  // Two bolt icons that flash on the sides.
  const icon = '<path d="M6 -22L-10 4H0L-4 22L12 -4H2Z" fill="#ffe14d" stroke="#fff7c2" stroke-width="1.4" stroke-linejoin="round"/>';
  body += at(-26, 60, `<g filter="url(#glow)">${icon}${blink(1.4, '1;.4;1;1')}</g>`, ' transform-origin="0 0"') + at(226, 150, `<g transform="scale(.8)" filter="url(#glow)">${icon}${blink(1.7, '1;1;.4;1')}</g>`);
  const defs = radial('charge', [[0.88, '#67e8f9', 0], [0.96, '#67e8f9', 0.8], [1, '#67e8f9', 0]])
    + glow('glow', 2.2) + blur('wide', 3);
  return deco(body, defs);
};


/* Motion over the painted themes. The pictures themselves are painted by scripts/looks-paint/*.py into
   src/looks/<id>.webp; these transparent layers sit on top of them (same 600x160 frame, cropped the same way)
   and carry what moves: glitter, birds, petals, embers, twinkles. */

const fx = (body, defs = '') => svg(body, { defs });

// Sunset: glitter flashing in the sun's path on the water, and a few birds crossing the sky.
art['sunset-fx'] = () => {
  const random = rng(201);
  let body = '';
  for (let i = 0; i < 46; i++) {
    const y = 105 + Math.pow(random(), 1.4) * 54;
    const spread = 7 + (y - 103) * 0.55;
    const x = 270 + gauss(random) * spread;
    const w = 1 + random() * 2.6 * (1 + (y - 103) / 40);
    const dur = 0.8 + random() * 1.6;
    body += `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(w)}" ry=".55" fill="#fff4cf" opacity="0">${blink(dur, '0;1;0;0', -random() * dur)}</ellipse>`;
  }
  const bird = '<path d="M-4 0Q-2 -2.4 0 0Q2 -2.4 4 0" fill="none" stroke="#1b0d24" stroke-width="1.1" stroke-linecap="round"><animateTransform attributeName="transform" type="scale" values="1 1;1 .2;1 1" dur=".7s" repeatCount="indefinite"/></path>';
  [[0, 32, 0], [9, 38, 0.3], [-7, 40, 0.5]].forEach(([dx, y, delay]) => {
    body += `<g transform="translate(0 ${y})"><g>${bird}<animateTransform attributeName="transform" type="translate" values="${-30 + dx} 0;${640 + dx} -14" dur="38s" begin="${-12 + delay}s" repeatCount="indefinite"/></g></g>`;
  });
  return fx(body);
};

// Galaxy: a dozen stars that pulse and a shooting star now and then.
art['galaxy-fx'] = () => {
  const random = rng(202);
  let body = '';
  for (let i = 0; i < 14; i++) {
    let x, y;
    do { x = random() * 600; y = random() * 160; } while (Math.hypot((x - 370) / 2.2, y - 75) < 70);
    const r = 2 + random() * 2.5;
    const dur = 2 + random() * 3;
    body += at(x, y, `<path d="${star4(r, 0.18)}" fill="#eef3ff" opacity=".5">${blink(dur, '.2;1;.2', -random() * dur)}</path>`);
  }
  body += '<g opacity="0"><line x1="0" y1="0" x2="-46" y2="-14" stroke="url(#trail)" stroke-width="1.4" stroke-linecap="round"/><circle r="1.3" fill="#fff"/>'
    + '<animateTransform attributeName="transform" type="translate" values="120 18;260 60" dur="9s" keyTimes="0;1" calcMode="spline" keySplines=".2 .6 .4 1" repeatCount="indefinite"/>'
    + '<animate attributeName="opacity" values="0;1;0;0" keyTimes="0;.03;.09;1" dur="9s" repeatCount="indefinite"/></g>';
  const defs = '<linearGradient id="trail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>';
  return fx(body, defs);
};

// Sakura: petals drifting down and across, turning as they fall.
art['sakura-fx'] = () => {
  const random = rng(203);
  const petal = 'M0 0C2 -3.4 6 -2.6 5.6 .8C5.2 3.6 1.8 4 0 2.8C-.6 2 -.6 .8 0 0Z';
  const colours = ['#ffd5e4', '#f7aac8', '#ffeef4'];
  let body = '';
  for (let i = 0; i < 24; i++) {
    const x0 = -40 + random() * 600;
    const dur = 9 + random() * 9;
    const sway = 10 + random() * 20;
    const s = 0.8 + random() * 0.9;
    const path = `M${n(x0)} -10C${n(x0 + 40 + sway)} 40 ${n(x0 + 20 - sway)} 100 ${n(x0 + 90)} 172`;
    body += `<g><g transform="scale(${n(s)})"><path d="${petal}" fill="${colours[i % 3]}" opacity=".9">${spin(2 + random() * 3, 0, 360 * (random() < 0.5 ? 1 : -1))}</path></g>`
      + `<animateMotion path="${path}" dur="${n(dur)}s" begin="${n(-random() * dur)}s" repeatCount="indefinite"/></g>`;
  }
  return fx(body);
};

// Forge: the fire breathes, embers rise from it, and every so often the hammer's blow throws a fan of sparks.
art['forge-fx'] = () => {
  const random = rng(204);
  let body = `<ellipse cx="150" cy="112" rx="90" ry="62" fill="url(#fireGlow)" opacity=".35"><animate attributeName="opacity" values=".25;.45;.3;.5;.28;.4;.25" dur="2.3s" repeatCount="indefinite"/></ellipse>`;
  body += `<ellipse cx="384" cy="96" rx="40" ry="20" fill="url(#barGlow)" opacity=".3"><animate attributeName="opacity" values=".2;.9;.3;.2" keyTimes="0;.06;.3;1" dur="2.4s" repeatCount="indefinite"/></ellipse>`;
  for (let i = 0; i < 16; i++) {
    const x = 150 + gauss(random) * 40;
    const dur = 3 + random() * 3;
    const drift = gauss(random) * 30;
    body += `<circle cx="${n(x)}" cy="118" r="${n(0.5 + random() * 0.8)}" fill="#ffc46a" opacity="0">`
      + `<animateTransform attributeName="transform" type="translate" values="0 0;${n(drift)} -130" dur="${n(dur)}s" begin="${n(-random() * dur)}s" repeatCount="indefinite"/>`
      + `${blink(dur, '0;1;.8;0', -random() * dur)}</circle>`;
  }
  // The burst: short streaks that fly out of the bar and fall, all at once, every 2.4 seconds.
  for (let i = 0; i < 18; i++) {
    const side = random() < 0.6 ? 1 : -1;
    const a = -Math.PI / 2 + side * (0.2 + random() * 1.2);
    const v = 40 + random() * 90;
    const dx = Math.cos(a) * v;
    const dy = Math.sin(a) * v;
    const ang = Math.atan2(dy, dx) * 180 / Math.PI;
    body += `<g opacity="0"><line x1="0" y1="0" x2="${n(Math.cos(a) * 5)}" y2="${n(Math.sin(a) * 5)}" stroke="#ffe7a0" stroke-width=".9" stroke-linecap="round"/>`
      + `<animateTransform attributeName="transform" type="translate" values="384 92;${n(384 + dx * 0.6)} ${n(92 + dy * 0.6)};${n(384 + dx)} ${n(92 + dy * 0.6 + 26)}" keyTimes="0;.18;.4" dur="2.4s" repeatCount="indefinite" calcMode="linear" fill="freeze"/>`
      + '<animate attributeName="opacity" values="0;1;0;0" keyTimes="0;.02;.4;1" dur="2.4s" repeatCount="indefinite"/></g>';
    void ang;
  }
  const defs = radial('fireGlow', [[0, '#ff9a3a', 0.9], [1, '#ff6a10', 0]]) + radial('barGlow', [[0, '#ffd27a', 1], [1, '#ff8a2a', 0]]);
  return fx(body, defs);
};

// 8-bit: coins glint, the waterfall runs and the pool ripples. Everything snaps to the 2-unit pixel grid.
art['pixel-fx'] = () => {
  let body = '<g shape-rendering="crispEdges">';
  const glint = (x, y, begin) => `<g opacity="0"><rect x="${x}" y="${y - 2}" width="2" height="6" fill="#fff"/><rect x="${x - 2}" y="${y}" width="6" height="2" fill="#fff"/><animate attributeName="opacity" values="0;1;0;0" keyTimes="0;.05;.1;1" dur="2.4s" begin="${begin}s" repeatCount="indefinite" calcMode="discrete"/></g>`;
  [[130, 82, 0], [142, 82, 0.2], [154, 82, 0.4], [382, 78, 1.2], [394, 78, 1.4], [406, 78, 1.6]].forEach(([x, y, b]) => { body += glint(x, y, b); });
  // Falling water: bright dashes moving down the fall.
  for (let k = 0; k < 6; k++) {
    const x = 314 + k * 3 + (k % 2) * 2;
    body += `<rect x="${x}" y="76" width="2" height="6" fill="#e6f8ff"><animate attributeName="y" values="76;134" dur="${n(0.9 + k * 0.13)}s" begin="${n(-k * 0.17)}s" repeatCount="indefinite"/></rect>`;
  }
  // Ripples on the pool.
  for (let k = 0; k < 3; k++) {
    body += `<rect x="${304 + k * 14}" y="146" width="6" height="2" fill="#bfeaff"><animate attributeName="x" values="${304 + k * 14};${310 + k * 14};${304 + k * 14}" dur="1.2s" begin="${-k * 0.4}s" repeatCount="indefinite" calcMode="discrete"/></rect>`;
  }
  body += '</g>';
  return fx(body);
};

// Relief: a trail that draws itself up to the summit, a pin that pings there, a compass and a scale bar.
art['topo-fx'] = () => {
  const trail = 'M18 152C70 134 104 146 150 124S236 116 270 98S330 80 361 58';
  let body = `<path d="${trail}" fill="none" stroke="#ffd36b" stroke-width="1.4" stroke-dasharray="4 3" stroke-linecap="round" opacity=".9"><animate attributeName="stroke-dashoffset" values="14;0" dur="1.2s" repeatCount="indefinite"/></path>`;
  body += '<circle cx="361" cy="57" r="3" fill="none" stroke="#ffd36b" stroke-width="1.2" opacity="0"><animate attributeName="r" values="3;14" dur="2s" repeatCount="indefinite"/><animate attributeName="opacity" values=".9;0" dur="2s" repeatCount="indefinite"/></circle>';
  body += '<g transform="translate(361 57)"><path d="M0 0C-5 -6 -6 -9 -6 -12A6 6 0 0 1 6 -12C6 -9 5 -6 0 0Z" fill="#ff5a4a" stroke="#2a0a08" stroke-width=".8"/><circle cy="-12" r="2.2" fill="#fff"/></g>';
  body += '<g font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-weight="700" fill="#e9f5dc"><text x="370" y="50" font-size="8" paint-order="stroke" stroke="#06231a" stroke-width="2.4">2417</text>'
    + '<text x="530" y="136" font-size="6" text-anchor="middle" paint-order="stroke" stroke="#06231a" stroke-width="2">0</text><text x="570" y="136" font-size="6" text-anchor="middle" paint-order="stroke" stroke="#06231a" stroke-width="2">1 km</text></g>';
  body += '<g stroke="#e9f5dc" stroke-width="1"><path d="M530 142H570M530 139V145M550 141V143M570 139V145" fill="none"/><rect x="530" y="141" width="20" height="2" fill="#e9f5dc"/></g>';
  body += '<g transform="translate(565 28)" opacity=".9"><circle r="13" fill="#06231a" fill-opacity=".5" stroke="#e9f5dc" stroke-width=".8"/><path d="M0 -10L3 0L0 10L-3 0Z" fill="#e9f5dc"/><path d="M0 -10L3 0H-3Z" fill="#ff5a4a"/><text y="-15" font-size="6" text-anchor="middle" fill="#e9f5dc" font-family="ui-monospace, monospace" font-weight="700">N</text></g>';
  return fx(body);
};

/* Write */

const only = process.argv.slice(2);
await mkdir(out, { recursive: true });
for (const [name, draw] of Object.entries(art)) {
  if (only.length && !only.includes(name)) continue;
  const text = draw();
  await writeFile(path.join(out, `${name}.svg`), text);
  // The same picture without its motion, for people who ask their system for less motion.
  if (/<animate/.test(text) && (!name.endsWith('-fx') || name === 'topo-fx')) await writeFile(path.join(out, `${name}-still.svg`), text.replace(/<animate(Transform|Motion)?\b[^>]*\/>/g, '').replaceAll(' data-still="', ' transform="'));
  console.log(`${name}.svg ${(text.length / 1024).toFixed(1)} KB`);
}
