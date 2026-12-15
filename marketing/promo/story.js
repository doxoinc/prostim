// The second line in detail — «Сотни тысяч проектов летят на свалку. А ты растворяешься, как капля в море.» —
// its beats, and the physics of the wall falling into a mountain of cards. Plain math, no three.js, so the picture
// (gl.js, acta.js) and the sound (sfx.mjs) read the same plan: every card lands, and is heard landing, on its frame.
import { w, wEnd, SCENES } from './timeline.js';
import { rng } from './engine.js';

export const CW = 1, CH = 1.6, SX = 1.25, SY = 1.85;
export const COLS = 30, ROWS = 17;            // the wall: -COLS…COLS × -ROWS…ROWS cells
export const HEAP_Y = -44;                    // the ground the mountain stands on
export const SEA_Y = -45.2;
export const G = 30;                          // gravity: a little slow, like high-speed footage
const PEAK = 11, SPREAD_X = 15, SPREAD_Z = 6.5;
export const mountain = (x, z) => PEAK * Math.exp(-(x * x / (2 * SPREAD_X * SPREAD_X) + z * z / (2 * SPREAD_Z * SPREAD_Z)));

// Where your card waits above the mountain, and where it is lifted from.
export const MINE_HOVER = { x: 0, y: HEAP_Y + 8.2, z: 12.5 };
export const MINE_START = { x: 2.2, y: HEAP_Y + 3.2, z: 8.6 };

export const BEATS = (() => {
  const sotni = w('Сотни'), svalku = w('свалку'), ty = w('ты', 9), rast = w('растворяешься'), kak = w('как', 10), kaplya = w('капля'), more = w('море');
  return {
    wall: w('Софта'),                         // the wall flips in
    fall: sotni - 0.05,                       // it gives way
    svalku,
    lift: [ty - 0.75, ty + 0.35],             // your card floats up out of the mountain
    dissolve: [rast - 0.06, kak - 0.28],      // a glowing front eats it from the top, its pixels come off as dust
    pull: [rast + 0.47, kak - 0.03],          // the dust swirls down into one drop under the card
    drop: kaplya + 0.04,                      // the drop falls on «капля»…
    splash: more + 0.08,                      // …into the sea on «море»
    seaMorph: [rast + 0.3, more - 0.15],      // meanwhile the mountain melts into a sea of dots
    rise: [more + 0.43, SCENES.shelves[0] + 0.35],
    end: SCENES.shelves[0],
    sotniEnd: wEnd('свалку')
  };
})();

// Every card of the wall (all cells but the heroes' three, then the heroes), with its fall planned out.
export function fallPlan() {
  const random = rng(7), r = rng(31);
  const cells = [];
  for (let row = -ROWS; row <= ROWS; row += 1) for (let col = -COLS; col <= COLS; col += 1) {
    if (row === 0 && Math.abs(col) <= 1) continue;
    cells.push({ col, row });
  }
  cells.push({ col: -1, row: 0, hero: 0 }, { col: 0, row: 0, hero: 1 }, { col: 1, row: 0, hero: 2 });
  const softa = w('Софта');
  for (const cell of cells) {
    cell.pick = random();                                       // which cover (gl.js maps it into the atlas)
    const ring = Math.max(Math.abs(cell.col), Math.abs(cell.row) * 1.35);
    cell.appear = cell.hero !== undefined ? -1 : softa + 0.05 + Math.pow(ring, 0.85) * 0.085 + random() * 0.3;
    cell.start = { x: cell.col * SX, y: cell.row * SY, z: 0 };
    // The wall gives way from the bottom up, in a ragged wave, the middle first.
    const fromBottom = (cell.row + ROWS) / (2 * ROWS);
    cell.release = BEATS.fall + fromBottom * 0.6 + Math.abs(cell.col) / COLS * 0.25 + r() * 0.4;
    cell.vy0 = r() * 1.8;                                       // a small hop as it comes off
    cell.vz0 = 0.8 + r() * 3.2;                                 // and a shove toward us
    // Where it comes to rest: below where it was, pulled in a little, piled into a mountain.
    const rx = cell.col * SX * 0.62 + (r() - 0.5) * 7;
    const rz = (r() - 0.5) * 2 * SPREAD_Z * 1.3 + 1.2;
    cell.rest = { x: rx, y: 0, z: rz };
    cell.coneH = mountain(rx, rz);
    cell.e = 0.14 + r() * 0.12;                                 // restitution: cards are light, they barely bounce
    cell.spinX = (r() < 0.5 ? -1 : 1) * (1 + Math.floor(r() * 2));  // end-over-end turns on the way down
    cell.spinZ = Math.round((r() - 0.5) * 2);
    cell.flutter = { a: 0.25 + r() * 0.55, f: 0.9 + r() * 1.4, p: r() * Math.PI * 2 };
    // Lying on the slope: flat, tipped by the slope and a little at random.
    const slopeX = -cell.rest.x / (SPREAD_X * SPREAD_X) * cell.coneH, slopeZ = -cell.rest.z / (SPREAD_Z * SPREAD_Z) * cell.coneH;
    cell.restRot = { x: -Math.PI / 2 + Math.atan(slopeZ) * 0.8 + (r() - 0.5) * 0.5, y: -Math.atan(slopeX) * 0.8 + (r() - 0.5) * 0.4, z: r() * Math.PI * 2 };
    cell.jitter = r();
    cell.spot = Math.exp(-(rx * rx / 300 + rz * rz / 120));
  }
  // The mountain grows: who lands first lies lowest. Estimate the landing order, then settle heights by it.
  const fallTime = (cell, restY) => (cell.vy0 + Math.sqrt(cell.vy0 * cell.vy0 + 2 * G * Math.max(0.1, cell.start.y - restY))) / G;
  for (const cell of cells) cell.land = cell.release + fallTime(cell, HEAP_Y + cell.coneH * 0.6);
  const order = [...cells].sort((a, b) => a.land - b.land);
  order.forEach((cell, rank) => {
    const fill = Math.pow((rank + 1) / order.length, 0.8);
    cell.rest.y = HEAP_Y + 0.2 + cell.coneH * (0.5 + 0.5 * fill) + (cell.jitter - 0.5) * 0.35;
    cell.T = fallTime(cell, cell.rest.y);
    cell.land = cell.release + cell.T;
    // A short slide after touching down: aim the flight a little short so the slide ends exactly at rest.
    const tau = 0.09, k = tau / cell.T;
    cell.touch = { x: (cell.rest.x + cell.start.x * k) / (1 + k), z: (cell.rest.z + cell.start.z * k) / (1 + k) };
    cell.vx = (cell.touch.x - cell.start.x) / cell.T;
    cell.vz = (cell.touch.z - cell.start.z) / cell.T;
    cell.tau = tau;
    cell.vImpact = cell.vy0 - G * cell.T;                       // negative, world units per second
  });
  return cells;
}

// Where a card is, and how it is turned, at time t (after its release).
export function fallPose(cell, t, out) {
  const s = t - cell.release;
  if (s <= cell.T) {
    const u = s / cell.T, env = Math.sin(Math.PI * u);
    const fl = cell.flutter, wob = Math.sin(fl.p + s * fl.f * Math.PI * 2);
    out.x = cell.start.x + cell.vx * s + env * fl.a * wob;
    out.y = cell.start.y + cell.vy0 * s - 0.5 * G * s * s;
    out.z = cell.start.z + cell.vz0 * s * (1 - u) + (cell.vz * s - cell.vz0 * s * (1 - u)) * u + env * fl.a * 0.4 * Math.cos(fl.p + s * fl.f * 5);
    // Constant tumble (end over end), so it arrives lying the way it will rest; a flutter on top.
    out.rx = cell.restRot.x * u + cell.spinX * Math.PI * 2 * u + env * 0.35 * wob;
    out.ry = cell.restRot.y * u + env * 0.25 * Math.cos(fl.p + s * 3.1);
    out.rz = cell.restRot.z * u + cell.spinZ * Math.PI * u;
    out.landed = 0;
    return out;
  }
  // Down: one low hop, a slide to rest, a rock that dies away.
  const a = s - cell.T;
  const vb = Math.min(-cell.vImpact * cell.e, 3.2), hop = 2 * vb / G;   // a low hop: cards are light and flat
  const y = a < hop ? vb * a - 0.5 * G * a * a : 0;
  const slide = 1 - Math.exp(-a / cell.tau);
  out.x = cell.touch.x + (cell.rest.x - cell.touch.x) * slide;
  out.y = cell.rest.y + y;
  out.z = cell.touch.z + (cell.rest.z - cell.touch.z) * slide;
  const rock = Math.exp(-a * 7) * Math.sin(a * 24);
  out.rx = cell.restRot.x + cell.spinX * Math.PI * 2 + rock * 0.32;
  out.ry = cell.restRot.y + rock * 0.12;
  out.rz = cell.restRot.z + cell.spinZ * Math.PI;
  out.landed = a;
  return out;
}

// How many cards touch down around t (per second), for the camera's shake and the sound.
export function landingRate(cells, t, window = 0.12) {
  let n = 0;
  for (const cell of cells) if (Math.abs(cell.land - t) < window / 2) n += 1;
  return n / window;
}
