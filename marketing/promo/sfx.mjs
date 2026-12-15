// The promo's sound design, synthesized: whooshes on camera moves and transitions, impacts on the big beats,
// taps on every button press, pops when things appear, soft tones for good news, ticks for flips and typing, and in
// scene 2 every falling card heard landing. No music, no bells. Every event sits on a narrator's word (timeline.js)
// or a beat of story.js, and the whole bed ducks well under the voice.
//   node sfx.mjs → out/sfx.wav (48 kHz, stereo, 16-bit); render.mjs mixes it under voice/vo-paced.wav.
import { writeFile, mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { w, wEnd, SCENES, DURATION } from './timeline.js';
import { rng } from './engine.js';
import { BEATS, fallPlan } from './story.js';

const here = path => fileURLToPath(new URL(path, import.meta.url));
const SR = 48000, N = Math.ceil(DURATION * SR);
const L = new Float32Array(N), R = new Float32Array(N);
const random = rng(2026);
const noise = () => random() * 2 - 1;
const db = value => Math.pow(10, value / 20);
const TAU = Math.PI * 2;

function put(i, value, pan = 0) {
  if (i < 0 || i >= N) return;
  const a = (pan + 1) * Math.PI / 4; // equal-power pan, -1 … 1
  L[i] += value * Math.cos(a);
  R[i] += value * Math.sin(a);
}

// A state-variable filter (TPT form): stays stable while its cutoff sweeps every sample.
function svf() {
  let ic1 = 0, ic2 = 0;
  return (x, fc, q = 0.7) => {
    const g = Math.tan(Math.PI * Math.min(fc, SR * 0.45) / SR), k = 1 / q;
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    const v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
    return { low: v2, band: v1, high: x - k * v1 - v2 };
  };
}

// Swept band of air: up for things arriving, down for things leaving.
function whoosh(t0, dur, { f0 = 300, f1 = 3000, q = 1.2, gain = -24, pan0 = 0, pan1 = 0, peak = 0.62, body = 0.5 } = {}) {
  const f = svf(), lp = svf(), n = Math.floor(dur * SR), start = Math.floor(t0 * SR), amp = db(gain);
  for (let i = 0; i < n; i += 1) {
    const x = i / n;
    const env = x < peak ? Math.pow(x / peak, 2.2) : Math.pow(1 - (x - peak) / (1 - peak), 1.6);
    const fc = f0 * Math.pow(f1 / f0, x);
    const s = noise();
    const v = f(s, fc, q).band * 1.6 + lp(s, Math.max(80, fc * 0.25), 0.6).low * body;
    put(start + i, v * env * amp, pan0 + (pan1 - pan0) * x);
  }
}

// A deep hit: a falling sine thump, a short noise crack and a soft saturated tail.
function impact(t0, { gain = -12, f0 = 90, f1 = 38, decay = 0.9, crack = 0.5, pan = 0 } = {}) {
  const lp = svf(), n = Math.floor((decay * 4 + 0.2) * SR), start = Math.floor(t0 * SR), amp = db(gain);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    phase += TAU * (f1 + (f0 - f1) * Math.exp(-t * 9)) / SR;
    const thump = Math.sin(phase) * Math.exp(-t / decay) * Math.min(1, t * 400);
    const hit = lp(noise(), 900 * Math.exp(-t * 6) + 120, 0.8).low * Math.exp(-t * 18) * crack * 2.2;
    put(start + i, Math.tanh((thump + hit) * 1.4) * amp, pan);
  }
}

// A finger tap on glass: two short sines and a tiny click.
function tap(t0, { gain = -20, pan = 0 } = {}) {
  const hp = svf(), n = Math.floor(0.12 * SR), start = Math.floor(t0 * SR), amp = db(gain);
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    const v = Math.sin(TAU * 2350 * t) * Math.exp(-t * 95) * 0.7 + Math.sin(TAU * 1180 * t) * Math.exp(-t * 55) * 0.5
      + hp(noise(), 4000, 0.7).high * Math.exp(-t * 900) * 0.8;
    put(start + i, v * amp, pan);
  }
}

// Something pops into place: a quick upward sine blip.
function pop(t0, { gain = -24, f = 640, pan = 0, decay = 32 } = {}) {
  const n = Math.floor(0.16 * SR), start = Math.floor(t0 * SR), amp = db(gain);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    phase += TAU * f * (1 + 0.7 * (1 - Math.exp(-t * 60))) / SR;
    put(start + i, Math.sin(phase) * Math.exp(-t * decay) * Math.min(1, t * 900) * amp, pan);
  }
}

// A soft tone: a sine with a faint octave, a gentle attack and a short fade. Warm, not a bell: no inharmonic
// partials, so nothing rings or clangs (the client heard the old bells as a «колокольчик»).
function tone(t0, freq, { gain = -38, decay = 0.5, attack = 0.025, pan = 0 } = {}) {
  const n = Math.floor((attack + decay * 4) * SR), start = Math.floor(t0 * SR), amp = db(gain);
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    const env = Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / decay);
    put(start + i, (Math.sin(TAU * freq * t) + 0.16 * Math.sin(TAU * freq * 2 * t) * Math.exp(-t * 8)) * env * amp, pan);
  }
}
const chord = (t0, freqs, options = {}) => freqs.forEach((freq, index) => tone(t0 + index * 0.03, freq, { ...options, pan: (index - (freqs.length - 1) / 2) * 0.3 }));

// Glints: a few faint, very short high tones at random times and places.
function sparkle(t0, dur, count, { gain = -50, low = 2400, high = 5200 } = {}) {
  for (let k = 0; k < count; k += 1) tone(t0 + random() * dur, low + random() * (high - low), { gain: gain - random() * 6, decay: 0.05 + random() * 0.07, attack: 0.004, pan: random() * 1.6 - 0.8 });
}

// A card landing on the pile: a papery slap and a little body, louder the harder it hits.
function slap(t0, { gain = -48, pan = 0, tint = 1 } = {}) {
  const bp = svf(), n = Math.floor(0.06 * SR), start = Math.floor(t0 * SR), amp = db(gain);
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    const v = bp(noise(), 1500 * tint, 1.1).band * 2.2 * Math.exp(-t * 110) + Math.sin(TAU * 140 * tint * t) * Math.exp(-t * 45) * 0.5;
    put(start + i, v * Math.min(1, t * 3000) * amp, pan);
  }
}

// Embers: an airy hiss with sparse dry crackles, swelling and dying away.
function crackle(t0, dur, { gain = -38, rate = 70 } = {}) {
  whoosh(t0, dur + 0.3, { f0: 2600, f1: 6500, q: 0.7, gain: gain - 3, peak: 0.45, body: 0 });
  let t = t0;
  while (t < t0 + dur) {
    const x = (t - t0) / dur, env = Math.sin(Math.PI * Math.min(1, x));
    const hp = svf(), n = Math.floor(0.006 * SR), start = Math.floor(t * SR), amp = db(gain - 4 + env * 6 - random() * 8), p = random() * 1.4 - 0.7;
    for (let i = 0; i < n; i += 1) put(start + i, hp(noise(), 3500, 0.7).high * Math.exp(-i / SR * 900) * amp, p);
    t += (0.4 + random() * 1.2) / (rate * (0.25 + env));
  }
}

// A run of clicks whose rate glides from rate0 to rate1 per second (flips, a spinning reel, typing, a boot log).
function ticks(t0, dur, rate0, rate1, { gain = -32, f = 3200, jitter = 0.35, pan = 0, spread = 0.6 } = {}) {
  let t = t0;
  while (t < t0 + dur) {
    const x = (t - t0) / dur, rate = rate0 + (rate1 - rate0) * x;
    const g = gain + (random() - 0.5) * 6;
    const freq = f * (0.8 + random() * 0.5), start = Math.floor(t * SR), amp = db(g), n = Math.floor(0.03 * SR), hp = svf();
    const p = pan + (random() - 0.5) * spread;
    for (let i = 0; i < n; i += 1) {
      const s = i / SR;
      put(start + i, (Math.sin(TAU * freq * s) * 0.6 + hp(noise(), 2500, 0.7).high * 0.5) * Math.exp(-s * 260) * amp, p);
    }
    t += (1 / rate) * (1 + (random() - 0.5) * jitter);
  }
}

// Rising tension into a reveal: a noise band and a sine climbing together, cut at the end.
function riser(t0, dur, { gain = -26, f0 = 250, f1 = 5000 } = {}) {
  const f = svf(), n = Math.floor(dur * SR), start = Math.floor(t0 * SR), amp = db(gain);
  let phase = 0;
  for (let i = 0; i < n; i += 1) {
    const x = i / n, env = Math.pow(x, 2.4) * Math.min(1, (1 - x) * 40);
    const fc = f0 * Math.pow(f1 / f0, x);
    phase += TAU * (fc * 0.25) / SR;
    put(start + i, (f(noise(), fc, 2.5).band * 1.8 + Math.sin(phase) * 0.25) * env * amp, Math.sin(x * 6) * 0.2);
  }
}

// A low rumble: a heap settling, a wall of cards moving.
function rumble(t0, dur, { gain = -22, cutoff = 140 } = {}) {
  const f = svf(), n = Math.floor(dur * SR), start = Math.floor(t0 * SR), amp = db(gain);
  for (let i = 0; i < n; i += 1) {
    const x = i / n, env = Math.min(1, x * 8) * Math.pow(1 - x, 1.5);
    put(start + i, f(noise(), cutoff, 0.9).low * 3 * env * amp, 0);
  }
}

// A drop of water: a sine falling fast in pitch, then a softer echo.
function droplet(t0, { gain = -20 } = {}) {
  [[0, 1], [0.09, 0.35]].forEach(([delay, level]) => {
    const n = Math.floor(0.2 * SR), start = Math.floor((t0 + delay) * SR), amp = db(gain) * level;
    let phase = 0;
    for (let i = 0; i < n; i += 1) {
      const t = i / SR;
      phase += TAU * (380 + 1300 * Math.exp(-t * 38)) / SR;
      put(start + i, Math.sin(phase) * Math.exp(-t * 22) * Math.min(1, t * 2000) * amp, delay ? 0.3 : -0.1);
    }
  });
}

// Room air under the 3D scenes: dark filtered noise that breathes, so silence never sounds digital.
function bed(t0, t1, { gain = -40 } = {}) {
  const f = svf(), h = svf(), start = Math.floor(t0 * SR), n = Math.floor((t1 - t0) * SR), amp = db(gain);
  for (let i = 0; i < n; i += 1) {
    const x = i / n, t = i / SR;
    const env = Math.min(1, x * 6) * Math.min(1, (1 - x) * 5) * (0.8 + 0.2 * Math.sin(t * 0.9));
    const s = noise();
    const v = f(s, 180, 0.7).low * 2.5 + h(s, 5000, 0.7).high * 0.08;
    put(start + i, v * env * amp, Math.sin(t * 0.37) * 0.25);
  }
}

/* ===================== the cue sheet ===================== */
const S = SCENES;

// 1 · nobody finds them
bed(0, S.dotop[0] + 0.3, { gain: -42 });
[[w('игры'), -0.5], [w('сайты'), 0], [w('приложения'), 0.5]].forEach(([at, pan]) => { whoosh(at - 0.3, 0.42, { f0: 400, f1: 2600, gain: -30, pan0: pan * 1.6, pan1: pan }); pop(at + 0.06, { gain: -27, f: 520, pan }); });
impact(w('НИКТО') - 0.02, { gain: -15, f0: 80, f1: 34, decay: 0.55, crack: 0.6 });
whoosh(w('НИКТО') - 0.02, 1.2, { f0: 2400, f1: 200, gain: -32, peak: 0.08 });

// 2 · a sea of software
whoosh(w('Софта') - 0.45, 0.75, { f0: 200, f1: 6000, gain: -22, q: 0.9 });
ticks(w('Софта') + 0.05, 2.1, 8, 70, { gain: -36, f: 2600, spread: 1.6 });
// The wall gives way: a creak of air, then every card heard landing where story.js lands it, thickening into a
// roar of paper as the mountain grows, with a low rumble under it.
whoosh(BEATS.fall - 0.1, 2.4, { f0: 2600, f1: 180, gain: -30, peak: 0.45, body: 0.9 });
const cards = fallPlan();
for (const card of cards) {
  const hard = Math.min(1, -card.vImpact / 55);
  slap(card.land, { gain: -53 + hard * 7 + (random() - 0.5) * 5, pan: Math.max(-0.9, Math.min(0.9, card.rest.x / 26)), tint: 0.8 + random() * 0.5 });
}
const landings = cards.map(card => card.land).sort((a, b) => a - b);
rumble(landings[Math.floor(landings.length * 0.05)], landings.at(-1) - landings[Math.floor(landings.length * 0.05)] + 0.8, { gain: -29, cutoff: 100 });
impact(landings[Math.floor(landings.length * 0.5)], { gain: -24, f0: 70, f1: 30, decay: 0.55, crack: 0.5 });
// Your card floats up, a glowing front eats it, its dust spirals into a drop, the drop falls into the sea.
whoosh(BEATS.lift[0], 1.1, { f0: 180, f1: 1500, gain: -33, peak: 0.7 });
crackle(BEATS.dissolve[0], BEATS.dissolve[1] - BEATS.dissolve[0], { gain: -38 });
whoosh(BEATS.pull[0], BEATS.pull[1] - BEATS.pull[0] + 0.15, { f0: 2400, f1: 480, q: 1.1, gain: -33, peak: 0.75, pan0: 0.6, pan1: -0.2, body: 0.3 });
tone(BEATS.pull[1] - 0.05, 660, { gain: -42, decay: 0.3 });
whoosh(BEATS.drop, BEATS.splash - BEATS.drop + 0.05, { f0: 1600, f1: 380, gain: -36, peak: 0.9, body: 0 });
droplet(BEATS.splash, { gain: -24 });
impact(BEATS.splash, { gain: -27, f0: 110, f1: 50, decay: 0.35, crack: 0.15 });
whoosh(BEATS.splash + 0.05, 1.8, { f0: 600, f1: 120, q: 0.7, gain: -33, peak: 0.2, body: 1 });
tone(BEATS.splash + 0.04, 196, { gain: -42, decay: 0.8, attack: 0.06 });
whoosh(BEATS.rise[0], BEATS.rise[1] - BEATS.rise[0], { f0: 160, f1: 900, q: 0.6, gain: -36, peak: 0.6, body: 1 });

// 3 · shelves, then the giants
whoosh(S.shelves[0] - 0.25, 0.4, { f0: 300, f1: 5000, gain: -24, pan0: 0, pan1: 0 });
impact(w('Площадки') + 0.02, { gain: -24, f0: 140, f1: 70, decay: 0.25, crack: 0.4 });
ticks(w('Площадки') + 0.1, 0.8, 50, 18, { gain: -36, f: 1500, spread: 1.4 });
whoosh(w('подборки') - 0.25, 0.4, { f0: 300, f1: 5000, gain: -25 });
impact(w('устарели') + 0.08, { gain: -22, f0: 180, f1: 90, decay: 0.18, crack: 1 }); // the stamp
whoosh(w('алгоритмы') - 0.25, 0.4, { f0: 300, f1: 5000, gain: -25 });
ticks(w('алгоритмы') - 0.05, wEnd('себе') - w('алгоритмы') + 0.05, 34, 5, { gain: -31, f: 2100, jitter: 0.05, spread: 0.2 }); // the reel
pop(w('себе') + 0.04, { gain: -24, f: 300, decay: 20 }); // lands on the wrong thing
whoosh(S.giants[0] - 0.3, 0.6, { f0: 4000, f1: 250, gain: -24, peak: 0.4 });
whoosh(S.giants[0], w('продукты') + 0.6 - S.giants[0], { f0: 90, f1: 900, q: 0.6, gain: -30, peak: 0.85, body: 1.2 }); // the rise
[w('продукты'), w('многомиллионным'), w('маркетингом')].forEach((at, index) => { pop(at - 0.1, { gain: -27, f: 880 + index * 220, pan: (index - 1) * 0.5 }); ticks(at - 0.05, 0.6, 40, 12, { gain: -38, f: 3600, spread: 0.3, pan: (index - 1) * 0.5 }); });
whoosh(w('Их', 19) - 0.55, 0.6, { f0: 700, f1: 2400, gain: -30, pan0: -0.8, pan1: 0 }); // the drop rolls in
impact(w('не', 19.5) + 0.06, { gain: -15, f0: 62, f1: 30, decay: 0.7, crack: 0.35 }); // it pushes, nothing moves
tone(w('не', 19.5) + 0.06, 58, { gain: -36, decay: 0.9 });

// 4 · dotop
whoosh(S.dotop[0] - 0.15, w('мы') - S.dotop[0] + 0.3, { f0: 400, f1: 1200, gain: -32, pan0: -0.5, pan1: 0 });
riser(w('сделали') - 0.35, w('дутоп') - w('сделали') + 0.33, { gain: -24 });
impact(w('дутоп') - 0.03, { gain: -16, f0: 110, f1: 45, decay: 0.6, crack: 0.3 });
chord(w('дутоп') - 0.02, [261.63, 392, 523.25], { gain: -39, decay: 0.8 });
whoosh(w('Это') - 0.15, 0.6, { f0: 250, f1: 2200, gain: -26 }); // the tile grows into the phone
[w('ТикТок'), w('только'), w('проектов', 24)].forEach(at => whoosh(at - 0.08, 0.34, { f0: 2400, f1: 700, gain: -29, peak: 0.35, pan0: 0.4, pan1: 0.2 }));
for (let index = 0; index < 6; index += 1) pop(w('подстраивается') - 0.1 + index * 0.12 + 0.35, { gain: -30, f: 600 + index * 70, pan: (index % 3 - 1) * 0.5 });
whoosh(w('лично') - 0.2, 0.55, { f0: 3000, f1: 300, gain: -27, peak: 0.6, pan0: -0.4, pan1: 0.4 });
pop(w('лично') + 0.3, { gain: -25, f: 420, decay: 22, pan: 0.4 });

// 5 · the loop
whoosh(S.loop[0] - 0.1, wEnd('разработки') - S.loop[0] + 0.2, { f0: 220, f1: 3600, q: 0.7, gain: -30, peak: 0.7, pan0: -0.7, pan1: 0.7 });
[w('быстрый'), w('цикл'), w('разработки')].forEach((at, index) => pop(at, { gain: -24, f: 520 + index * 160, pan: (index - 1) * 0.6 }));
whoosh(w('Любой') - 0.3, 0.55, { f0: 300, f1: 7000, gain: -24 }); // dive into «Отзыв»
pop(w('одной'), { gain: -27, f: 700 });
tap(w('кнопкой') + 0.05, { gain: -17, pan: 0.2 });
whoosh(w('летит') - 0.05, w('промпт') - w('летит'), { f0: 500, f1: 2600, gain: -27, pan0: -0.2, pan1: 0.5 });
pop(w('летит') - 0.05, { gain: -26, f: 430, pan: 0.6 }); // the agent appears
ticks(w('промпт') - 0.1, 1.45, 22, 26, { gain: -37, f: 2800, jitter: 0.6, spread: 0.3 }); // the prompt types itself
whoosh(wEnd('проекта', 34) - 0.25, 0.45, { f0: 2500, f1: 500, gain: -28, pan0: 0, pan1: 0.6 }); // docks into the agent
for (let index = 0; index < 14; index += 1) pop(w('Или') + index * 0.07 + 0.05, { gain: -34, f: 760 + (index % 5) * 90, pan: (index % 3 - 1) * 0.7, decay: 45 });
whoosh(w('разобранные') - 0.1, 1.2, { f0: 1800, f1: 600, gain: -29, peak: 0.4 }); // the sort
whoosh(w('разобранные') + 0.05, 0.9, { f0: 900, f1: 120, gain: -34, peak: 0.3, body: 0 }); // the noise falls away
impact(w('баги') - 0.06, { gain: -23, f0: 200, f1: 110, decay: 0.15, crack: 0.5, pan: -0.5 });
impact(w('предложения') - 0.06, { gain: -23, f0: 240, f1: 130, decay: 0.15, crack: 0.5, pan: 0.5 });
whoosh(S.ship[0] - 0.4, 0.55, { f0: 2400, f1: 300, gain: -27 });

// 6 · fixed and shipped
whoosh(S.ship[0] - 0.1, 0.45, { f0: 300, f1: 3000, gain: -28 });
whoosh(w('починил') - 0.25, 0.4, { f0: 4000, f1: 1500, q: 2, gain: -32, peak: 0.5, body: 0 }); // strike-through
ticks(w('починил') + 0.02, 0.5, 18, 18, { gain: -35, f: 2600, jitter: 0.2 });
pop(w('починил') + 0.4, { gain: -28, f: 520, decay: 26 }); // «Исправлено»
pop(w('тут') - 0.1, { gain: -24, f: 560 });
tap(w('выпускаешь') + 0.07, { gain: -16 });
whoosh(w('выпускаешь') + 0.18, w('обновление', 40) - w('выпускаешь') - 0.1, { f0: 600, f1: 5200, gain: -25, pan0: 0, pan1: 0.6 });
impact(w('обновление', 40) + 0.02, { gain: -17, f0: 120, f1: 60, decay: 0.45, crack: 0.3, pan: 0.4 });
chord(w('обновление', 40) + 0.03, [329.63, 493.88], { gain: -41, decay: 0.5 });

// 7 · sparks and the showcase
whoosh(S.sparks[0] - 0.2, 0.5, { f0: 300, f1: 2800, gain: -28 });
sparkle(w('получает') - 0.3, 1.2, 9);
impact(w('искры', 42) - 0.08, { gain: -21, f0: 160, f1: 80, decay: 0.3, crack: 0.2 });
pop(w('искры', 42) - 0.04, { gain: -27, f: 700, decay: 24 });
whoosh(w('рейтинг') - 0.1, 0.75, { f0: 300, f1: 2400, q: 3, gain: -32, peak: 0.95, body: 0 }); // the bar fills
pop(w('рейтинг') + 0.33, { gain: -28, f: 820, decay: 26 }); // level up
whoosh(w('Каждый') - 0.2, 1.4, { f0: 250, f1: 1600, q: 0.6, gain: -29, peak: 0.4, pan0: 0.6, pan1: -0.6 }); // the shelf tracks past
[w('кому'), w('чем'), w('какие')].forEach((at, index) => ticks(at - 0.05, 0.25, 22, 22, { gain: -33, f: 3000 + index * 400, spread: 1.6 }));
sparkle(w('награды'), 0.5, 4);

// 8 · looks and promotion
whoosh(S.style[0] - 0.2, 0.5, { f0: 300, f1: 2800, gain: -28 });
[w('оформить'), w('профиль', 51), w('по-своему', 51.5)].forEach((at, index) => { whoosh(at - 0.08, 0.42, { f0: 1500, f1: 6000, q: 1.5, gain: -31, pan0: -0.6, pan1: 0.6, body: 0 }); pop(at + 0.02, { gain: -29, f: 980 + index * 120, pan: 0.5 }); });
whoosh(w('или', 52.5) - 0.15, 0.45, { f0: 2400, f1: 400, gain: -28 });
tap(w('продвинуть') + 0.05, { gain: -17, pan: 0.3 });
whoosh(w('продвинуть') + 0.15, w('проект', 53.5) - w('продвинуть') + 0.05, { f0: 300, f1: 3600, q: 1.4, gain: -26, peak: 0.85 }); // the climb
chord(w('проект', 53.5) + 0.12, [392, 587.33], { gain: -41, decay: 0.5 }); // to the top

// 9 · fork
whoosh(S.fork[0] - 0.2, 0.5, { f0: 300, f1: 2800, gain: -28 });
pop(w('Сделай') - 0.15, { gain: -25, f: 600 });
tap(w('форк') + 0.05, { gain: -16 });
whoosh(w('форк') + 0.05, 0.75, { f0: 500, f1: 2200, gain: -27, pan0: 0, pan1: 0.7 });
[0, 1, 2].forEach(index => pop(w('развивай') - 0.1 + index * 0.16, { gain: -28, f: 700 + index * 150, pan: 0.6 }));
[0, 1, 2].forEach(index => pop(w('развивай') + index * 0.2 + 0.02, { gain: -32, f: 1300 + index * 100, pan: 0.6, decay: 50 }));

// 10 · Linux in a tab
whoosh(S.linux[0] - 0.2, 0.5, { f0: 300, f1: 2800, gain: -28 });
whoosh(w('Нет', 57.9) - 0.1, 0.55, { f0: 1200, f1: 2600, q: 2, gain: -34, body: 0 }); // the line laptop draws
whoosh(w('компьютера') + 0.12, 0.35, { f0: 5000, f1: 1200, q: 1.5, gain: -27, peak: 0.3, body: 0 }); // crossed out
whoosh(w('Запусти') - 0.25, 0.55, { f0: 250, f1: 3200, gain: -25 }); // the phone flips in
ticks(w('Запусти') + 0.1, w('с Claude Code') - w('Запусти') - 0.15, 30, 14, { gain: -38, f: 3400, jitter: 0.8, spread: 0.3, pan: 0.3 }); // the boot log
pop(w('с Claude Code') - 0.05, { gain: -25, f: 620, pan: -0.4 });
pop(w('Codex.') - 0.05, { gain: -25, f: 780, pan: -0.4 });

// 11 · the end
whoosh(S.end[0] - 0.35, 0.55, { f0: 3000, f1: 200, gain: -26, peak: 0.5 });
riser(w('Дутоп') - 0.5, 0.48, { gain: -27 });
impact(w('Дутоп') - 0.13, { gain: -15, f0: 100, f1: 40, decay: 0.8, crack: 0.3 });
chord(w('Дутоп') - 0.12, [196, 293.66, 392, 523.25], { gain: -38, decay: 1.2, attack: 0.05 });
whoosh(w('создаёт') + 0.25, 1.2, { f0: 2000, f1: 8000, q: 1.2, gain: -33, peak: 0.5, pan0: -0.6, pan1: 0.6, body: 0 }); // the shine
sparkle(w('создаёт') + 0.3, 0.8, 4);
pop(w('создаёт') + 0.45, { gain: -26, f: 660 });

/* ===================== duck under the voice, write ===================== */
const decoded = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', here('voice/vo-paced.wav'), '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1 << 30 });
if (decoded.status) throw new Error(`ffmpeg could not read the voice: ${decoded.stderr}`);
const voice = new Float32Array(decoded.stdout.buffer, decoded.stdout.byteOffset, decoded.stdout.length / 4);
const attack = Math.exp(-1 / (0.008 * SR)), release = Math.exp(-1 / (0.3 * SR));
let env = 0;
for (let i = 0; i < N; i += 1) {
  const level = Math.abs(voice[i] || 0);
  env = level > env ? attack * env + (1 - attack) * level : release * env + (1 - release) * level;
  const duck = 1 - 0.65 * Math.min(1, Math.max(0, (env - 0.012) / 0.1)); // about -9 dB while the narrator talks
  L[i] *= duck; R[i] *= duck;
}
// Tail: fade the last half second to silence with the picture.
const fadeFrom = Math.floor((DURATION - 0.9) * SR);
for (let i = fadeFrom; i < N; i += 1) { const k = Math.max(0, 1 - (i - fadeFrom) / (0.8 * SR)); L[i] *= k; R[i] *= k; }

let peak = 0;
for (let i = 0; i < N; i += 1) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const scale = peak > 0.7 ? 0.7 / peak : 1;
const data = Buffer.alloc(44 + N * 4);
data.write('RIFF', 0); data.writeUInt32LE(36 + N * 4, 4); data.write('WAVE', 8); data.write('fmt ', 12);
data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22); data.writeUInt32LE(SR, 24);
data.writeUInt32LE(SR * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i += 1) {
  const dither = () => (random() - random()) / 32768;
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * scale + dither())) * 32767), 44 + i * 4);
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * scale + dither())) * 32767), 46 + i * 4);
}
await mkdir(here('out/'), { recursive: true });
await writeFile(here('out/sfx.wav'), data);
console.log(`out/sfx.wav · ${DURATION} s · peak ${(20 * Math.log10(peak * scale)).toFixed(1)} dBFS${scale < 1 ? ` (scaled ${(20 * Math.log10(scale)).toFixed(1)} dB)` : ''}`);
