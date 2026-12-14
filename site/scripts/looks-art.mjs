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

art.sunset = () => {
  const random = rng(11);
  const horizon = 104;
  let body = '<rect width="600" height="160" fill="url(#sky)"/>';
  for (let i = 0; i < 40; i++) body += `<circle cx="${n(random() * 600)}" cy="${n(random() * 38)}" r="${n(0.4 + random() * 0.7)}" fill="#fff" opacity="${n(0.25 + random() * 0.5)}"/>`;
  body += '<circle cx="410" cy="96" r="120" fill="url(#halo)"/>';
  // Clouds: long bands of puffs, lit from below by the sun, purple on top.
  const cloud = (cx, cy, length, height, seed) => {
    const r = rng(seed);
    let puffs = '';
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const x = cx - length / 2 + t * length + gauss(r) * 6;
      const ry = height * (0.5 + Math.sin(t * Math.PI) * 0.6) * (0.8 + r() * 0.4);
      puffs += `<ellipse cx="${n(x)}" cy="${n(cy - ry * 0.3)}" rx="${n(length / 9 + r() * 8)}" ry="${n(ry)}"/>`;
    }
    return `<g fill="url(#cloudLit)">${puffs}</g><g fill="#3b1650" opacity=".55" transform="translate(0 -${n(height * 0.55)})">${puffs}</g>`;
  };
  body += `<g opacity=".9">${cloud(120, 40, 170, 7, 3)}${cloud(300, 26, 120, 5, 4)}${cloud(520, 52, 150, 6, 5)}${cloud(250, 70, 90, 4, 6)}<animateTransform attributeName="transform" type="translate" values="0 0;14 0;0 0" dur="40s" repeatCount="indefinite"/></g>`;
  // The sun sinking into the sea: rings of light, then the disc cut by the horizon with thin dark bands.
  body += `<g clip-path="url(#aboveSea)"><circle cx="410" cy="${horizon - 6}" r="34" fill="url(#sun)"/>${[0, 1, 2, 3].map(i => `<rect x="370" y="${horizon - 16 + i * 4.2}" width="80" height="${n(0.8 + i * 0.5)}" fill="#ff7a59" opacity=".8"/>`).join('')}</g>`;
  // Mountains in three layers, lighter with distance.
  const layers = [[horizon - 22, 14, '#8a3d7a', 0.55, 21], [horizon - 12, 10, '#5a2363', 0.8, 22], [horizon - 4, 6, '#2c0f3d', 1, 23]];
  for (const [y, rough, color, opacity, seed] of layers) {
    const r = rng(seed);
    const settle = (list, edge) => list.map(([x, py]) => [x, horizon - (horizon - py) * Math.min(1, Math.abs(edge - x) / 70) ** 0.7]);
    const left = settle(ridge(r, -10, 300, y, rough), 300);
    const right = settle(ridge(r, 470, 610, y + 4, rough), 470);
    body += `<path d="${pathOf([...left, [300, horizon], [-10, horizon]])}" fill="${color}" opacity="${opacity}"/>`;
    body += `<path d="${pathOf([...right, [610, horizon], [470, horizon]])}" fill="${color}" opacity="${opacity}"/>`;
  }
  // Sea and the sun's path on the water: short strokes, wider and denser near the sun.
  body += `<rect y="${horizon}" width="600" height="${160 - horizon}" fill="url(#sea)"/>`;
  let path = '';
  let glints = '';
  for (let i = 0; i < 160; i++) {
    const depth = random();
    const y = horizon + 2 + depth * depth * 54;
    const spread = 14 + depth * 70;
    const x = 410 + gauss(random) * spread;
    const len = 4 + depth * 18 * random();
    const near = Math.max(0, 1 - Math.abs(x - 410) / (spread * 1.4));
    path += `<rect x="${n(x - len / 2)}" y="${n(y)}" width="${n(len)}" height="${n(0.6 + depth * 1.3)}" rx=".6" fill="${near > 0.5 ? '#ffe3a1' : '#ff9a5c'}" opacity="${n(0.25 + near * 0.7)}"/>`;
  }
  for (let i = 0; i < 70; i++) {
    const depth = random();
    glints += `<rect x="${n(random() * 600)}" y="${n(horizon + 3 + depth * depth * 52)}" width="${n(3 + depth * 12)}" height=".7" fill="#c9a2ff" opacity="${n(0.12 + random() * 0.2)}"/>`;
  }
  body += `<g>${path}${blink(3.2, '.75;1;.8;.95;.75')}</g><g>${glints}${blink(4.6, '1;.5;1', 1)}</g>`;
  // A sailboat on the horizon and birds on their way home.
  body += '<g fill="#1d0a2b"><path d="M176 101h26l-4 4h-19z"/><path d="M188 100V74l11 26z"/><path d="M186.5 100V80l-9 20z" opacity=".85"/><animateTransform attributeName="transform" type="translate" values="0 0;10 .4;0 0" dur="30s" repeatCount="indefinite"/></g>';
  const birds = [[230, 52, 1], [244, 46, 0.8], [256, 56, 0.7], [520, 28, 0.9], [536, 34, 0.6]];
  body += `<g fill="none" stroke="#24102f" stroke-width="1.3" stroke-linecap="round">${birds.map(([x, y, s]) => `<path d="M${x - 6 * s} ${y}q${3 * s} ${-4 * s} ${6 * s} 0q${3 * s} ${-4 * s} ${6 * s} 0"><animate attributeName="d" values="M${x - 6 * s} ${y}q${3 * s} ${-4 * s} ${6 * s} 0q${3 * s} ${-4 * s} ${6 * s} 0;M${x - 6 * s} ${y - 1}q${3 * s} ${2 * s} ${6 * s} 1q${3 * s} ${2 * s} ${6 * s} -1;M${x - 6 * s} ${y}q${3 * s} ${-4 * s} ${6 * s} 0q${3 * s} ${-4 * s} ${6 * s} 0" dur="${n(0.9 + s * 0.4)}s" repeatCount="indefinite"/></path>`).join('')}<animateTransform attributeName="transform" type="translate" values="0 0;-30 -6" dur="26s" repeatCount="indefinite"/></g>`;
  // A palm on the right edge, leaf by leaf.
  const palm = [];
  palm.push('<path d="M566 160c2-30 4-52 12-74" fill="none" stroke="#14061d" stroke-width="5" stroke-linecap="round"/>');
  for (let i = 0; i < 9; i++) palm.push(`<path d="M${562 + i * 2.2} ${150 - i * 7.6}l7 -1" stroke="#2b1236" stroke-width="1"/>`);
  const leaves = [[-150, 46], [-120, 52], [-80, 40], [-35, 44], [-5, 38], [-180, 36], [30, 30]];
  for (const [angle, length] of leaves) {
    const a = angle * Math.PI / 180;
    const ex = 578 + Math.cos(a) * length;
    const ey = 86 + Math.sin(a) * length + length * 0.35;
    const mx = 578 + Math.cos(a) * length * 0.5;
    const my = 86 + Math.sin(a) * length * 0.5 - 8;
    let fronds = '';
    for (let k = 1; k < 9; k++) {
      const t = k / 9;
      const px = (1 - t) * (1 - t) * 578 + 2 * (1 - t) * t * mx + t * t * ex;
      const py = (1 - t) * (1 - t) * 86 + 2 * (1 - t) * t * my + t * t * ey;
      const side = 9 * (1 - t * 0.7);
      fronds += `M${n(px)} ${n(py)}l${n(Math.cos(a + 1.2) * side)} ${n(Math.sin(a + 1.2) * side + 4)}M${n(px)} ${n(py)}l${n(Math.cos(a - 1.2) * side)} ${n(Math.sin(a - 1.2) * side + 4)}`;
    }
    palm.push(`<path d="M578 86Q${n(mx)} ${n(my)} ${n(ex)} ${n(ey)}${fronds}" fill="none" stroke="#14061d" stroke-width="2" stroke-linecap="round"/>`);
  }
  body += `<g>${palm.join('')}<animateTransform attributeName="transform" type="rotate" values="0 566 160;1.2 566 160;0 566 160" dur="7s" repeatCount="indefinite"/></g>`;
  const defs = linear('sky', [[0, '#170a3a'], [0.32, '#4c1d75'], [0.55, '#b03a76'], [0.74, '#f06a5a'], [0.9, '#ffb36b'], [1, '#ffd89a']], [0, 0, 0, horizon / 160])
    + radial('halo', [[0, '#ffe7b0', 0.85], [0.25, '#ffb070', 0.4], [1, '#ff6a6a', 0]])
    + radial('sun', [[0, '#fffbe6'], [0.5, '#ffe08a'], [0.85, '#ffab52'], [1, '#ff7a45']])
    + linear('cloudLit', [[0, '#a24d8f'], [0.6, '#ff8a70'], [1, '#ffc98f']])
    + linear('sea', [[0, '#5a2a6e'], [0.4, '#2f1a55'], [1, '#0c0b28']])
    + `<clipPath id="aboveSea"><rect width="600" height="${horizon}"/></clipPath>`;
  return svg(body, { defs });
};

// Neon tubes are drawn letter by letter as single strokes, so the sign reads as bent glass, not type.
const neonLetters = {
  G: 'M18 4C10 1 2 6 2 15s5 14 11 14c5 0 8-3 8-8v-3h-8',
  A: 'M2 29L11 3l9 26M6 19h11',
  M: 'M2 29V4l10 14 10-14v25',
  E: 'M18 4H3v25h15M3 16h11',
  O: 'M12 3C5 3 2 9 2 16s3 13 10 13 10-6 10-13S19 3 12 3z',
  N: 'M2 29V4l17 25V4',
  P: 'M3 29V4h9c5 0 8 3 8 7s-3 7-8 7H3',
  L: 'M3 3v26h14',
  Y: 'M2 3l9 13 9-13M11 16v13'
};
const letterWidth = { G: 22, A: 22, M: 24, E: 20, O: 24, N: 21, P: 21, L: 18, Y: 22 };

function neonWord(word, x, y, scale, color, id) {
  let cursor = x;
  let d = '';
  for (const char of word) {
    if (char === ' ') { cursor += 12 * scale; continue; }
    d += `<path d="${neonLetters[char]}" transform="translate(${n(cursor)} ${n(y)}) scale(${scale})"/>`;
    cursor += (letterWidth[char] + 6) * scale;
  }
  const tube = (width, stroke, extra = '') => `<g fill="none" stroke="${stroke}" stroke-width="${n(width / scale)}" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</g>`;
  return `<g id="${id}">${tube(9 * scale, color, `opacity=".55" filter="url(#wide)"`)}${tube(3.4 * scale, color)}${tube(1.2 * scale, '#fff', 'opacity=".9"')}</g>`;
}

art.neon = () => {
  const random = rng(7);
  // A brick wall: every brick its own shade, worn corners, a lit top edge, dark mortar.
  // Bricks of one shade share a path, so hundreds of them stay a small file.
  const shades = Array.from({ length: 7 }, () => '');
  let lit = '';
  let pits = '';
  let cracks = '';
  const bw = 26;
  const bh = 11;
  for (let row = 0; row < 15; row++) {
    const offset = row % 2 ? -bw / 2 : 0;
    for (let col = -1; col < 25; col++) {
      const x = col * bw + offset;
      const y = row * bh;
      shades[Math.floor(random() * shades.length)] += `M${n(x + 1.5)} ${y + 1}h${bw - 3}q1 0 1 1v${bh - 4}q0 1-1 1h-${bw - 3}q-1 0-1-1v-${bh - 4}q0-1 1-1z`;
      lit += `M${n(x + 2)} ${n(y + 1.6)}h${n(bw - 5 - random() * 6)}`;
      if (random() < 0.25) pits += `M${n(x + 3 + random() * (bw - 6))} ${n(y + 3 + random() * 5)}h.1`;
      if (random() < 0.12) cracks += `M${n(x + 4 + random() * 14)} ${y + 2}l${n(random() * 4 - 2)} 3l${n(random() * 4 - 2)} 3`;
    }
  }
  let bricks = shades.map((d, i) => `<path d="${d}" fill="${mix('2a1424', '45202f', i / (shades.length - 1))}"/>`).join('');
  bricks += `<path d="${lit}" stroke="#6a3446" stroke-width=".8" opacity=".55"/><path d="${pits}" stroke="#160a12" stroke-width="2" stroke-linecap="round" opacity=".8"/><path d="${cracks}" stroke="#120810" stroke-width=".6" fill="none"/>`;
  let body = `<rect width="600" height="160" fill="#120910"/>${bricks}`;
  // Light the tubes throw on the bricks.
  body += '<ellipse cx="200" cy="80" rx="190" ry="70" fill="url(#pinkCast)"/><ellipse cx="470" cy="80" rx="110" ry="70" fill="url(#cyanCast)"/>';
  // Mounting: a steel rail with clips, cables to a transformer box.
  body += '<g><path d="M70 120C80 140 130 150 160 160M470 128c-6 14 2 24 10 32" fill="none" stroke="#0a0508" stroke-width="2.4"/><rect x="86" y="113" width="230" height="3" rx="1.5" fill="#3a3540"/><rect x="86" y="113" width="230" height="1" fill="#7a7480"/>';
  for (let x = 96; x < 316; x += 36) body += `<rect x="${x}" y="108" width="4" height="11" rx="1" fill="#55505c"/><rect x="${x}" y="108" width="1.2" height="11" fill="#9a94a0"/>`;
  body += '<rect x="40" y="126" width="34" height="20" rx="2" fill="#26222b"/><rect x="40" y="126" width="34" height="2" fill="#4a4552"/><circle cx="48" cy="136" r="2.2" fill="#ff3df0"><animate attributeName="opacity" values="1;.2;1" dur="1.4s" repeatCount="indefinite"/></circle><path d="M56 133h12M56 137h12M56 141h12" stroke="#3a3540"/></g>';
  // The sign itself.
  body += `<g transform="rotate(-4 200 74)">${neonWord('GAME ON', 92, 52, 1.35, '#ff3df0', 'word')}<animate attributeName="opacity" values="1;1;.35;1;1;.5;1;1" keyTimes="0;.3;.31;.33;.7;.71;.73;1" dur="5s" repeatCount="indefinite"/></g>`;
  // A controller in cyan tube, with an arrow that runs.
  const pad = 'M440 64h56c14 0 22 12 22 26 0 10-6 16-13 16-6 0-9-4-13-9h-48c-4 5-7 9-13 9-7 0-13-6-13-16 0-14 8-26 22-26z';
  const marks = 'M446 82v14M439 89h14M494 84h.1M504 90h.1M494 96h.1M484 90h.1';
  const tube = (width, stroke, extra = '') => `<path d="${pad}${marks}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
  body += `<g>${tube(10, '#3df5ff', 'opacity=".5" filter="url(#wide)"')}${tube(3.6, '#3df5ff')}${tube(1.3, '#effeff')}<animate attributeName="opacity" values="1;1;.4;1;1" keyTimes="0;.55;.56;.58;1" dur="7s" repeatCount="indefinite"/></g>`;
  const arrow = 'M352 112h52l-10-8M404 112l-10 8';
  body += `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${arrow}" stroke="#ffe14d" stroke-width="9" opacity=".45" filter="url(#wide)"/><path d="${arrow}" stroke="#ffe14d" stroke-width="3"/><path d="${arrow}" stroke="#fffbe0" stroke-width="1.1"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.15;.85;1" dur="2.2s" repeatCount="indefinite"/></g>`;
  // A wet pavement line under the wall picks up the glow.
  body += '<rect y="146" width="600" height="14" fill="url(#floor)"/><use href="#word" transform="translate(0 300) scale(1 -1) rotate(-4 200 74)" opacity=".12"/>';
  const defs = blur('wide', 4) + radial('pinkCast', [[0, '#ff3df0', 0.28], [1, '#ff3df0', 0]]) + radial('cyanCast', [[0, '#3df5ff', 0.22], [1, '#3df5ff', 0]])
    + linear('floor', [[0, '#1b0c18'], [1, '#07040a']]);
  return svg(body, { defs });
};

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

// The forge, bought for sparks: a stone wall, tools on hooks, an anvil with a glowing bar and a hammer that hits it.
art.forge = () => {
  const random = rng(41);
  let stones = '';
  for (let row = 0; row < 9; row++) {
    let x = -random() * 30;
    while (x < 600) {
      const w = 26 + random() * 30;
      const y = row * 17;
      const shade = mix('1d1714', '3a2c22', random());
      stones += `<rect x="${n(x + 1.2)}" y="${n(y + 1.2)}" width="${n(w - 2.4)}" height="14.6" rx="${n(2 + random() * 3)}" fill="${shade}"/>`;
      x += w;
    }
  }
  let body = `<rect width="600" height="160" fill="#0e0a08"/>${stones}`;
  body += '<rect width="600" height="160" fill="url(#fireLight)"/><rect width="600" height="160" fill="url(#dark)"/>';
  // Tools on hooks, left: tongs, a hammer, a file; their edges catch the fire.
  body += `<g stroke-linecap="round" stroke-linejoin="round">
<path d="M60 22v6M100 22v6M138 22v6" stroke="#6b5a4a" stroke-width="2"/>
<path d="M56 30l-6 70M64 30l6 70M60 30v-4" fill="none" stroke="#2a2420" stroke-width="3.4"/><path d="M56 30l-6 70" stroke="#a4683c" stroke-width=".8" opacity=".7"/><circle cx="60" cy="34" r="3" fill="#3a322c" stroke="#a4683c" stroke-width=".6"/><path d="M50 100l-3 8M70 100l3 8" stroke="#2a2420" stroke-width="4"/>
<path d="M100 30v58" stroke="#5a3a22" stroke-width="5"/><path d="M98.6 30v58" stroke="#8a5a32" stroke-width="1.2"/><path d="M88 86h24v12H88z" fill="#2d2824"/><path d="M88 86h24v2H88z" fill="#c07a44" opacity=".8"/>
<path d="M138 30l2 66" stroke="#2c2723" stroke-width="5"/><path d="M137 32l2 60" stroke="#77675a" stroke-width=".8" stroke-dasharray="1.4 1.4"/><path d="M136 96l5 12" stroke="#5a3a22" stroke-width="6"/>
</g>`;
  // The forge mouth on the right: brick arch, coals inside, flames licking up.
  body += '<path d="M470 160V96c0-30 22-48 52-48s52 18 52 48v64z" fill="#2a1d16"/><path d="M484 160V100c0-22 16-36 38-36s38 14 38 36v60z" fill="url(#mouth)"/>';
  for (let i = 0; i < 9; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    body += `<rect x="${n(522 + Math.cos(a) * 45 - 6)}" y="${n(96 + Math.sin(a) * 45 - 4)}" width="12" height="8" rx="1.5" fill="#3a2a20" stroke="#140d09" transform="rotate(${n(a * 180 / Math.PI + 90)} ${n(522 + Math.cos(a) * 45)} ${n(96 + Math.sin(a) * 45)})"/>`;
  }
  for (let i = 0; i < 16; i++) body += `<circle cx="${n(492 + random() * 60)}" cy="${n(136 + random() * 20)}" r="${n(4 + random() * 6)}" fill="url(#coal)"/>`;
  for (let i = 0; i < 5; i++) {
    const x = 500 + i * 11;
    const h = 22 + random() * 18;
    body += `<path d="M${x - 6} 140q${n(2 + random() * 3)} -${n(h * 0.6)} 6 -${n(h)}q4 ${n(h * 0.5)} 6 ${n(h)}z" fill="url(#flame)"><animateTransform attributeName="transform" type="scale" values="1 1;1 1.12;1 .92;1 1" dur="${n(0.8 + random() * 0.6)}s" repeatCount="indefinite" additive="sum"/><animateTransform attributeName="transform" type="translate" values="0 0;0 -16.8;0 11.2;0 0" dur="${n(0.8 + random() * 0.6)}s" repeatCount="indefinite" additive="sum"/></path>`;
  }
  // The anvil, lit from the bar on it.
  body += '<path d="M232 112h126c-8 0-14 8-14 14v8c0 4 4 6 10 6v14H256v-14c6 0 10-2 10-6v-8c0-6-6-14-14-14h-46c4-6 14-8 26-8z" fill="url(#iron)"/><path d="M206 112c4-6 14-8 26-8h126" fill="none" stroke="#d89a5c" stroke-width="1.6" opacity=".85"/><path d="M262 140h84" stroke="#000" stroke-width="2" opacity=".4"/><path d="M226 154h150v6H226z" fill="#1a1411"/>';
  body += '<rect x="262" y="100" width="64" height="6" rx="3" fill="url(#hotBar)" filter="url(#barGlow)"><animate attributeName="opacity" values="1;.85;1" dur="1.6s" repeatCount="indefinite"/></rect>';
  // The hammer swings down and the sparks fly on each hit.
  body += '<g><path d="M312 44l40 -30" stroke="#5a3a22" stroke-width="5" stroke-linecap="round"/><path d="M300 34h22v22h-22z" fill="#2d2824" transform="rotate(-36 311 45)"/><path d="M300 34h22v3h-22z" fill="#d89a5c" opacity=".8" transform="rotate(-36 311 45)"/><animateTransform attributeName="transform" type="rotate" values="-26 352 14;8 352 14;-26 352 14" keyTimes="0;.18;1" dur="1.6s" repeatCount="indefinite"/></g>';
  let sparks = '';
  for (let i = 0; i < 22; i++) {
    const a = -Math.PI * (0.08 + random() * 0.84);
    const d = 30 + random() * 70;
    const ex = 300 + Math.cos(a) * d * 1.5;
    const ey = 100 + Math.sin(a) * d;
    sparks += `<path d="M300 100l${n(Math.cos(a) * 4)} ${n(Math.sin(a) * 4)}" stroke="${random() < 0.5 ? '#fff3c0' : '#ffb347'}" stroke-width="${n(0.8 + random() * 0.9)}" stroke-linecap="round"><animateTransform attributeName="transform" type="translate" values="0 0;${n(ex - 300)} ${n(ey - 100 + 30)}" keyTimes="0;1" dur="1.6s" repeatCount="indefinite" begin="${n(0.29 + random() * 0.05)}s"/><animate attributeName="opacity" values="0;1;0;0" keyTimes="0;.02;.5;1" dur="1.6s" repeatCount="indefinite" begin="${n(0.29)}s"/></path>`;
  }
  body += `<g filter="url(#spark)">${sparks}</g>`;
  const defs = radial('fireLight', [[0, '#ff8a2a', 0.5], [0.45, '#ff5a1f', 0.18], [1, '#000', 0]], 'cx=".75" cy=".8" r=".7"')
    + linear('dark', [[0, '#000', 0.55], [0.5, '#000', 0.1], [1, '#000', 0.35]])
    + radial('mouth', [[0, '#ffe08a'], [0.4, '#ff7a2a'], [0.8, '#7a1e08'], [1, '#2a0d06']], 'cy=".95" r=".9"')
    + radial('coal', [[0, '#fff0b0'], [0.4, '#ff8a2a'], [1, '#5a1206']])
    + linear('flame', [[0, '#ffd27a', 0.2], [0.4, '#ff9a3c'], [1, '#fff4c2']], [0, 0, 0, 1])
    + linear('iron', [[0, '#3c332e'], [0.3, '#26201c'], [1, '#100c0a']])
    + linear('hotBar', [[0, '#ff6a1f'], [0.5, '#fff0b0'], [1, '#ff6a1f']], [0, 0, 1, 0])
    + glow('barGlow', 3) + glow('spark', 1);
  return svg(body, { defs });
};

// Points along a log spiral arm, scattered more toward the rim: the galaxy and its dust.
function spiralArms(random, count, arms, spread) {
  const list = [];
  for (let i = 0; i < count; i++) {
    const arm = i % arms;
    const t = Math.pow(random(), 0.8);
    const angle = arm * (Math.PI * 2 / arms) + t * 3.6;
    const radius = 6 + t * 120;
    const scatter = spread * (0.3 + t) * gauss(random);
    list.push({ x: Math.cos(angle) * radius + Math.cos(angle + 1.57) * scatter, y: Math.sin(angle) * radius + Math.sin(angle + 1.57) * scatter, t });
  }
  return list;
}

art.galaxy = () => {
  const random = rng(53);
  let body = '<rect width="600" height="160" fill="url(#deep)"/>';
  for (let i = 0; i < 140; i++) body += `<circle cx="${n(random() * 600)}" cy="${n(random() * 160)}" r="${n(0.3 + random() * 0.6)}" fill="${['#fff', '#cfe0ff', '#ffe6c0'][i % 3]}" opacity="${n(0.3 + random() * 0.6)}"/>`;
  body += '<ellipse cx="300" cy="80" rx="250" ry="70" fill="url(#nebula)"/>';
  // The galaxy: stars by colour, dust lanes along the arms, the bright core; the whole disc turns slowly.
  const stars = spiralArms(random, 900, 2, 14);
  const byColor = { '#9ec8ff': '', '#d8c4ff': '', '#ffd9a8': '', '#ffffff': '' };
  for (const star of stars) {
    const color = star.t < 0.2 ? '#ffd9a8' : random() < 0.5 ? '#9ec8ff' : random() < 0.5 ? '#d8c4ff' : '#ffffff';
    byColor[color] += `M${n(star.x)} ${n(star.y)}h.1`;
  }
  let disc = '<circle r="130" fill="url(#discGlow)"/>';
  disc += Object.entries(byColor).map(([color, d]) => `<path d="${d}" stroke="${color}" stroke-width="1.5" stroke-linecap="round" opacity=".8"/>`).join('');
  const dust = spiralArms(random, 260, 2, 6).map(star => `M${n(star.x + 4)} ${n(star.y + 3)}h.1`).join('');
  disc += `<path d="${dust}" stroke="#1a0b2a" stroke-width="3" stroke-linecap="round" opacity=".45" filter="url(#haze)"/>`;
  disc += '<circle r="26" fill="url(#core)"/>';
  body += `<g transform="translate(300 80) rotate(-18) scale(1 .38)"><g>${disc}${spin(160)}</g></g>`;
  // A few near stars with lens spikes, twinkling.
  for (const [x, y, s, d] of [[80, 36, 1, 3.1], [520, 30, 1.3, 4.2], [470, 128, 0.8, 2.6], [150, 124, 0.7, 3.6]]) {
    body += `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-9 0H9M0 -9V9" stroke="#e9f0ff" stroke-width=".6" opacity=".8"/><path d="M-4 -4L4 4M-4 4L4 -4" stroke="#e9f0ff" stroke-width=".4" opacity=".5"/><circle r="1.6" fill="#fff"/>${blink(d, '1;.4;1')}</g>`;
  }
  const defs = linear('deep', [[0, '#05030f'], [1, '#0c0720']])
    + radial('nebula', [[0, '#7a4cff', 0.35], [0.5, '#ff5fb0', 0.12], [1, '#05030f', 0]])
    + radial('discGlow', [[0, '#ffe7c4', 0.55], [0.25, '#b98cff', 0.25], [0.7, '#4a6cff', 0.08], [1, '#05030f', 0]])
    + radial('core', [[0, '#fff'], [0.3, '#fff2d6'], [0.7, '#ffcf9a', 0.6], [1, '#ffcf9a', 0]])
    + blur('haze', 2);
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


// Carbon fibre: a 2x2 twill of tows, each tow lit along its length; a clearcoat sheen on top. The accent stripe stays in CSS.
art.carbon = () => {
  const size = 8;
  let tows = '';
  // One tile of the twill holds 4x4 tow crossings; every crossing shows either the warp or the weft on top.
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x = col * size;
      const y = row * size;
      const warp = (col - row + 8) % 4 < 2;
      tows += warp
        ? `<rect x="${x + 0.4}" y="${y}" width="${size - 0.8}" height="${size}" rx="1.4" fill="url(#warp)"/><path d="M${x + 1.6} ${y + 1}v${size - 2}M${x + 4} ${y + 1}v${size - 2}M${x + 6.4} ${y + 1}v${size - 2}" stroke="#000" stroke-width=".35" opacity=".35"/>`
        : `<rect x="${x}" y="${y + 0.4}" width="${size}" height="${size - 0.8}" rx="1.4" fill="url(#weft)"/><path d="M${x + 1} ${y + 1.6}h${size - 2}M${x + 1} ${y + 4}h${size - 2}M${x + 1} ${y + 6.4}h${size - 2}" stroke="#000" stroke-width=".35" opacity=".35"/>`;
    }
  }
  let body = '<rect width="600" height="160" fill="#0b0b0c"/><rect width="600" height="160" fill="url(#twill)"/>';
  body += '<rect width="600" height="160" fill="url(#coatShade)"/><rect width="600" height="160" fill="url(#coat)"/>';
  // Machined bolts in the corners and a thin chamfer along the edges, like a car part.
  for (const [x, y] of [[14, 14], [586, 14], [14, 146], [586, 146]]) body += `<g transform="translate(${x} ${y})"><circle r="5.5" fill="url(#bolt)" stroke="#000" stroke-width=".6"/><path d="M-2.6 -1.5L0 -3L2.6 -1.5V1.5L0 3L-2.6 1.5Z" fill="#1a1a1c" stroke="#777" stroke-width=".3"/></g>`;
  body += '<rect x=".5" y=".5" width="599" height="159" fill="none" stroke="#fff" stroke-opacity=".12"/>';
  const defs = `<pattern id="twill" width="${size * 4}" height="${size * 4}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">${tows}</pattern>`
    + linear('warp', [[0, '#141416'], [0.45, '#3a3b40'], [0.55, '#46474d'], [1, '#141416']], [0, 0, 1, 0])
    + linear('weft', [[0, '#0e0e10'], [0.5, '#26272b'], [1, '#0e0e10']])
    + linear('coatShade', [[0, '#000', 0], [1, '#000', 0.45]])
    + linear('coat', [[0, '#fff', 0], [0.32, '#fff', 0.02], [0.4, '#fff', 0.16], [0.46, '#fff', 0.03], [1, '#fff', 0]], [0, 0, 1, 1])
    + radial('bolt', [[0, '#cfd2d8'], [0.6, '#7d8088'], [1, '#33353a']], 'cx=".35" cy=".3"');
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
  let body = '<ellipse cx="100" cy="196" rx="96" ry="26" fill="url(#heatGlow)"/>';
  body += `<g filter="url(#soft)">${layer('outer', 1.2, 11, 3)}</g><g filter="url(#softer)">${layer('mid', 0.9, 12, 5)}</g>${layer('core', 0.55, 12, 7)}`;
  for (let i = 0; i < 14; i++) {
    const x = 10 + random() * 180;
    const dur = 1.8 + random() * 1.6;
    const top = -10 + random() * 60;
    body += `<circle cx="${n(x)}" cy="${n(top + random() * (200 - top))}" r="${n(1 + random() * 1.4)}" fill="#ffe39a" filter="url(#ember)" opacity=".8"><animate attributeName="cy" values="200;${n(top)}" dur="${n(dur)}s" begin="${n(random() * dur)}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;0" dur="${n(dur)}s" begin="${n(random() * dur)}s" repeatCount="indefinite"/></circle>`;
  }
  const defs = linear('outer', [[0, '#ff3d00', 0], [0.3, '#ff5a1f', 0.75], [1, '#c81e00', 0.9]])
    + linear('mid', [[0, '#ff9a3c', 0], [0.35, '#ff9a3c'], [1, '#ff5a1f']])
    + linear('core', [[0, '#fff3b0', 0], [0.3, '#ffe08a'], [1, '#fff8d8']])
    + radial('heatGlow', [[0, '#ff7a2a', 0.55], [1, '#ff7a2a', 0]])
    + blur('soft', 1.8) + blur('softer', 0.7) + glow('ember', 1.2);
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

// Cat ears: the outer fur is drawn in the person's accent colour by CSS through a mask; this layer adds the inner
// ear, tufts, fur strokes and shading on top.
const earShape = (side) => {
  const s = side;
  const cx = 100 + s * 62;
  return `M${n(cx - s * 44)} 30C${n(cx - s * 40)} -2 ${n(cx - s * 14)} -42 ${n(cx + s * 10)} -54C${n(cx + s * 22)} -36 ${n(cx + s * 30)} -4 ${n(cx + s * 28)} 26C${n(cx + s * 6)} 12 ${n(cx - s * 24)} 14 ${n(cx - s * 44)} 30Z`;
};
art['deco-ears-mask'] = () => deco(`<path d="${earShape(-1)}" fill="#fff"/><path d="${earShape(1)}" fill="#fff"/>`);
art['deco-ears'] = () => {
  const random = rng(103);
  const ear = (s) => {
    const cx = 100 + s * 62;
    let g = `<path d="${earShape(s)}" fill="url(#earShade)"/>`;
    g += `<path d="M${n(cx - s * 30)} 24C${n(cx - s * 26)} 0 ${n(cx - s * 8)} -26 ${n(cx + s * 8)} -36C${n(cx + s * 16)} -20 ${n(cx + s * 20)} 4 ${n(cx + s * 18)} 20C${n(cx + s * 2)} 12 ${n(cx - s * 18)} 14 ${n(cx - s * 30)} 24Z" fill="url(#inner)"/>`;
    let fur = '';
    for (let i = 0; i < 16; i++) {
      const t = random();
      const x = cx - s * 26 + s * t * 40;
      const y = 22 - t * 20 - random() * 10;
      fur += `M${n(x)} ${n(y)}q${n(s * (2 + random() * 3))} ${n(-6 - random() * 6)} ${n(s * (-1 + random() * 4))} ${n(-12 - random() * 8)}`;
    }
    g += `<path d="${fur}" fill="none" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity=".75"/>`;
    g += `<path d="${earShape(s)}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2"/>`;
    g += `<path d="M${n(cx + s * 10)} -54l${n(s * 3)} -8M${n(cx + s * 6)} -50l${n(-s * 1)} -9M${n(cx + s * 13)} -50l${n(s * 6)} -5" stroke="url(#tuft)" stroke-width="2" stroke-linecap="round"/>`;
    return g;
  };
  const left = ear(-1);
  const right = ear(1);
  // They twitch from CSS, both layers together, so the colour under them stays in place.
  let body = left + right;
  const defs = linear('earShade', [[0, '#fff', 0.35], [0.5, '#fff', 0.05], [1, '#000', 0.35]])
    + linear('inner', [[0, '#ffd6e4'], [0.6, '#ff9ec0'], [1, '#e86a9a']])
    + linear('tuft', [[0, '#fff'], [1, '#fff', 0.3]]);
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

/* Write */

const only = process.argv.slice(2);
await mkdir(out, { recursive: true });
for (const [name, draw] of Object.entries(art)) {
  if (only.length && !only.includes(name)) continue;
  const text = draw();
  await writeFile(path.join(out, `${name}.svg`), text);
  // The same picture without its motion, for people who ask their system for less motion.
  if (/<animate/.test(text)) await writeFile(path.join(out, `${name}-still.svg`), text.replace(/<animate(Transform|Motion)?\b[^>]*\/>/g, '').replaceAll(' data-still="', ' transform="'));
  console.log(`${name}.svg ${(text.length / 1024).toFixed(1)} KB`);
}
