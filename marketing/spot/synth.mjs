// The short's instruments (marketing/short/synth.mjs) plus what this film needs: glass, buttons, servos, coins, engines.
import { synth as base } from '../short/synth.mjs';
export function synth(DURATION) {
  const s = base(DURATION), { SR, put, random, impact, whoosh, ticks } = s, TAU = Math.PI * 2, db = v => 10 ** (v / 20), noise = () => random() * 2 - 1;
  const band = () => { let l = 0, b = 0; return (x, fc, q) => { const f = 2 * Math.sin(Math.PI * Math.min(fc, SR / 7) / SR); for (let i = 0; i < 2; i += 1) { l += f * b * 0.5; const h = x - l - b / q; b += f * h * 0.5; } return b; }; };
  // A hit made of three things at once: weight below, a body and a dry crack on top.
  const slam = (t, { gain = -10, low = 62, crack = 1 } = {}) => { impact(t, { gain, f0: low * 2.6, f1: low * 0.62, decay: 0.34, crack: 0.9 * crack }); impact(t, { gain: gain - 5, f0: 240, f1: 110, decay: 0.07, crack: 1.2 * crack }); const f = band(), n = Math.floor(0.05 * SR), a = db(gain - 4) * crack; for (let i = 0; i < n; i += 1) put(Math.floor(t * SR) + i, f(noise(), 2600, 0.8) * Math.exp(-i / SR * 95) * a, 0); };
  // Glass: a crack, then many short dry splinters; no ringing tails.
  const glass = (t, { gain = -14, count = 70, dur = 0.7 } = {}) => { const f = band(), n = Math.floor(0.12 * SR), a = db(gain); for (let i = 0; i < n; i += 1) put(Math.floor(t * SR) + i, (f(noise(), 5200, 1.1) + noise() * 0.18) * Math.exp(-i / SR * 48) * a, 0); for (let k = 0; k < count; k += 1) { const at = t + 0.01 + dur * random() ** 1.7, g = band(), fc = 2800 + random() * 5200, m = Math.floor((0.012 + random() * 0.03) * SR), p = random() * 1.8 - 0.9, v = db(gain - 7 - random() * 13); for (let i = 0; i < m; i += 1) put(Math.floor(at * SR) + i, g(noise(), fc, 6) * Math.exp(-i / m * 5) * v, p); } };
  // Something heavy on a spring: down, and up again.
  const clunk = (t, { gain = -16, f = 1 } = {}) => { for (const [d, l, k] of [[0, 1, 1], [0.13, 0.5, 1.35]]) { const b = band(), n = Math.floor(0.07 * SR), a = db(gain) * l; for (let i = 0; i < n; i += 1) { const x = i / SR; put(Math.floor((t + d) * SR) + i, (b(noise(), 1250 * f * k, 2.2) * 1.4 + Math.sin(TAU * 180 * f * k * x) * 0.7) * Math.exp(-x * 62) * a, 0); } } };
  // A motor that turns a joint: a soft buzz whose pitch follows the speed.
  const servo = (t, dur, { gain = -34, f0 = 180, f1 = 420, pan = 0 } = {}) => { const n = Math.floor(dur * SR), lp = band(), a = db(gain); let p = 0; for (let i = 0; i < n; i += 1) { const x = i / n, e = Math.sin(Math.PI * x) ** 0.6, f = f0 + (f1 - f0) * Math.sin(Math.PI * x); p += f / SR; const saw = 2 * (p % 1) - 1; put(Math.floor(t * SR) + i, lp(saw + noise() * 0.12, f * 5, 0.9) * e * a, pan); } };
  // A machine that wakes up: relay, then a quick climb of the tube.
  const wake = (t, { gain = -30, pan = 0, f = 1 } = {}) => { const n = Math.floor(0.2 * SR), a = db(gain), b = band(); let p = 0; for (let i = 0; i < n; i += 1) { const x = i / SR; p += TAU * (150 + 520 * (1 - Math.exp(-x * 26))) * f / SR; put(Math.floor(t * SR) + i, (Math.sin(p) * Math.exp(-x * 17) * 0.6 + b(noise(), 1900 * f, 1.5) * Math.exp(-x * 130) * 1.6) * a, pan); } };
  // Coins as dry metal ticks, close together, without a chime.
  const coins = (t, dur, { gain = -30, count = 60 } = {}) => { for (let k = 0; k < count; k += 1) { const at = t + dur * random() ** 1.3, b = band(), fc = 3300 + random() * 3000, n = Math.floor((0.014 + random() * 0.02) * SR), p = random() * 1.6 - 0.8, a = db(gain - random() * 9); for (let i = 0; i < n; i += 1) put(Math.floor(at * SR) + i, b(noise(), fc, 11) * Math.exp(-i / n * 4.5) * a * 2, p); } };
  const engine = (t, dur, { gain = -14 } = {}) => { const n = Math.floor(dur * SR), b = band(), c = band(), a = db(gain); let l = 0; for (let i = 0; i < n; i += 1) { const x = i / n, e = Math.min(1, x * 9) * (1 - x) ** 0.7, r = noise(); l += (r - l) * 0.02; put(Math.floor(t * SR) + i, Math.tanh((l * 7 + b(r, 260 + 500 * x, 0.7) * 0.8 + c(r, 1900 + 2600 * x, 0.8) * 0.28) * (0.85 + 0.15 * Math.sin(i / SR * TAU * 27))) * e * a, Math.sin(x * 5) * 0.15); } };
  // The film's own cut: a fast sweep that ends exactly on the picture's change.
  const cut = (t, { gain = -23, dir = 1 } = {}) => { whoosh(t - 0.2, 0.32, { f0: 420, f1: 4600, q: 0.9, gain, pan0: -0.5 * dir, pan1: 0.5 * dir, peak: 0.64 }); };
  return { ...s, slam, glass, clunk, servo, wake, coins, engine, cut };
}
