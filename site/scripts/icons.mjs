import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';
import { logoPath } from '../src/icons.js';

// Draws the app icons as PNG files: the white mark of dotop, let into a tile of the brand gradient.
// Run `node scripts/icons.mjs` after changing the mark; the files live in src/ and are committed.

const root = fileURLToPath(new URL('../', import.meta.url));
const stops = [[0, [0x58, 0xc0, 0xab]], [0.5, [0x5f, 0xcd, 0xbc]], [1, [0x72, 0xda, 0xcd]]];
const ink = [0xff, 0xff, 0xff]; // the mark, as .brand-mark in styles.css
const shades = [[0.56, [0x0f, 0x85, 0x71]], [0.34, [0x0b, 0x67, 0x57]]]; // the soft one and the thin one, as in `logoReliefFilter`

function gradient(t) {
  for (let index = 1; index < stops.length; index += 1) {
    const [end, to] = stops[index];
    const [start, from] = stops[index - 1];
    if (t <= end) {
      const k = (t - start) / (end - start);
      return from.map((value, channel) => Math.round(value + (to[channel] - value) * k));
    }
  }
  return stops.at(-1)[1];
}

// The outline of the mark as closed polygons in its 64×64 box (commands M H V C A Z, arcs are parts of circles).
function outline(d) {
  const shapes = [];
  let points = [];
  let x = 0;
  let y = 0;
  const line = (nx, ny) => { points.push([nx, ny]); x = nx; y = ny; };
  for (const [, command, rest] of d.matchAll(/([MHVCAZ])([^MHVCAZ]*)/g)) {
    const n = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (command === 'M') { points = []; line(n[0], n[1]); }
    else if (command === 'H') line(n[0], y);
    else if (command === 'V') line(x, n[0]);
    else if (command === 'Z') shapes.push(points);
    else if (command === 'C') {
      const [x0, y0] = [x, y];
      for (let step = 1; step <= 24; step += 1) {
        const t = step / 24;
        const u = 1 - t;
        const at = (a, b, c, e) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * e;
        line(at(x0, n[0], n[2], n[4]), at(y0, n[1], n[3], n[5]));
      }
    } else {
      const [r, , , , sweep, ex, ey] = n; // every arc here is half a circle: its centre is midway
      const [cx, cy] = [(x + ex) / 2, (y + ey) / 2];
      const from = Math.atan2(y - cy, x - cx);
      for (let step = 1; step <= 96; step += 1) {
        const angle = from + (sweep ? 1 : -1) * Math.PI * step / 96;
        line(cx + r * Math.cos(angle), cy + r * Math.sin(angle));
      }
    }
  }
  return shapes;
}
const mark = outline(logoPath);

// How much of every pixel the mark covers, 0…1: `lines` rows of samples in each pixel, exact along the row.
function coverage(size, scale, lines = 8) {
  const cover = new Float32Array(size * size);
  const place = value => ((value - 32) * scale + 32) / 64 * size;
  for (let row = 0; row < size * lines; row += 1) {
    const y = (row + 0.5) / lines;
    const cuts = [];
    for (const shape of mark) {
      for (let index = 0; index < shape.length; index += 1) {
        const [x1, y1] = shape[index].map(place);
        const [x2, y2] = shape[(index + 1) % shape.length].map(place);
        if ((y1 <= y) !== (y2 <= y)) cuts.push(x1 + (y - y1) / (y2 - y1) * (x2 - x1));
      }
    }
    cuts.sort((a, b) => a - b);
    for (let index = 0; index + 1 < cuts.length; index += 2) {
      for (let px = Math.floor(cuts[index]); px < Math.min(size, cuts[index + 1]); px += 1) {
        cover[Math.floor(row / lines) * size + px] += Math.max(0, Math.min(px + 1, cuts[index + 1]) - Math.max(px, cuts[index])) / lines;
      }
    }
  }
  return cover;
}

// The mask moved by (dx, dy) and blurred, as in `logoReliefFilter`.
function moved(cover, size, dx, dy, sigma) {
  const reach = Math.ceil(sigma * 3) + 2;
  const pass = (from, shift, step) => {
    const weights = Array.from({ length: reach * 2 + 1 }, (_, index) => Math.exp(-((index - reach + shift) ** 2) / (2 * sigma * sigma)));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return from.map((_, at) => {
      const [px, py] = [at % size, Math.floor(at / size)];
      let sum = 0;
      for (let index = 0; index < weights.length; index += 1) {
        const offset = index - reach;
        const [sx, sy] = step === 1 ? [px + offset, py] : [px, py + offset];
        if (sx >= 0 && sy >= 0 && sx < size && sy < size) sum += from[sy * size + sx] * weights[index];
      }
      return sum / total;
    });
  };
  return pass(pass(cover, dx, 1), dy, size);
}

function roundedInside(x, y, size, radius) {
  const dx = Math.max(radius - x, 0, x - (size - radius));
  const dy = Math.max(radius - y, 0, y - (size - radius));
  return Math.hypot(dx, dy) <= radius;
}

// mode: 'rounded' (any purpose), 'full' (maskable and Apple: the system cuts the shape), 'badge' (white mark only)
function draw(size, mode, scale = 1) {
  const pixels = Buffer.alloc(size * size * 4);
  const cover = coverage(size, scale);
  const unit = size / 64 * scale;
  const cast = (dx, dy, sigma) => mode === 'badge' ? null : moved(cover, size, dx * unit, dy * unit, sigma * unit);
  const deep = [cast(0, 1.7, 1.35), cast(0, 0.4, 0.35)];
  const samples = 4;
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const at = py * size + px;
      if (mode === 'badge') { pixels.set([255, 255, 255, Math.round(255 * Math.min(1, cover[at]))], at * 4); continue; }
      let inside = 0;
      for (let sample = 0; sample < samples * samples; sample += 1) {
        if (mode === 'full' || roundedInside(px + (sample % samples + 0.5) / samples, py + (Math.floor(sample / samples) + 0.5) / samples, size, size * 0.225)) inside += 1;
      }
      const lay = (color, over, share) => color.map((value, channel) => value + (over[channel] - value) * Math.max(0, Math.min(1, share)));
      let face = ink;
      shades.forEach(([share, shade], index) => { face = lay(face, shade, (1 - deep[index][at]) * share); });
      const color = lay(gradient((px + py) / (2 * size)), face, cover[at]);
      pixels.set([...color.map(Math.round), Math.round(255 * inside / (samples * samples))], at * 4);
    }
  }
  return png(size, pixels);
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buffer => {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export const iconFiles = () => ({
  'icon-192.png': () => draw(192, 'rounded'),
  'icon-512.png': () => draw(512, 'rounded'),
  'icon-maskable-512.png': () => draw(512, 'full', 0.84),
  'apple-touch-icon.png': () => draw(180, 'full'),
  'badge-96.png': () => draw(96, 'badge', 1.3)
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, make] of Object.entries(iconFiles())) await writeFile(path.join(root, 'src', name), make());
  console.log(`Wrote ${Object.keys(iconFiles()).join(', ')}`);
}
