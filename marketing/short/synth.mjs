// The instruments of the promo's sound design (marketing/promo/sfx.mjs), each writing into one stereo track.
import { rng } from '../promo/engine.js';
export function synth(DURATION, SR = 48000) {
const N = Math.ceil(DURATION * SR), L = new Float32Array(N), R = new Float32Array(N), TAU = Math.PI * 2;
const random = rng(2026), noise = () => random() * 2 - 1, db = value => Math.pow(10, value / 20);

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

return { SR, N, L, R, random, put, whoosh, impact, tap, pop, tone, chord, sparkle, slap, crackle, ticks, riser, rumble, droplet, bed };
}
