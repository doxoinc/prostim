// Small motion toolkit for promo.html: everything is a pure function of the time t, so any frame renders alone.
export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const lerp = (a, b, k) => a + (b - a) * k;
export const mix = lerp;
// Progress of t through [a, b], clamped to 0…1.
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const smooth = k => k * k * (3 - 2 * k);
export const smoother = k => k * k * k * (k * (k * 6 - 15) + 10);

// Easings (k in 0…1).
export const ease = {
  linear: k => k,
  inQuad: k => k * k,
  outQuad: k => 1 - (1 - k) * (1 - k),
  inOutQuad: k => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
  inCubic: k => k * k * k,
  outCubic: k => 1 - Math.pow(1 - k, 3),
  inOutCubic: k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
  outQuart: k => 1 - Math.pow(1 - k, 4),
  inQuart: k => k * k * k * k,
  inOutQuart: k => (k < 0.5 ? 8 * k * k * k * k : 1 - Math.pow(-2 * k + 2, 4) / 2),
  outExpo: k => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)),
  inExpo: k => (k <= 0 ? 0 : Math.pow(2, 10 * k - 10)),
  inOutExpo: k => (k <= 0 ? 0 : k >= 1 ? 1 : k < 0.5 ? Math.pow(2, 20 * k - 10) / 2 : (2 - Math.pow(2, -20 * k + 10)) / 2),
  outBack: (k, s = 1.70158) => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2),
  inBack: (k, s = 1.70158) => (s + 1) * k * k * k - s * k * k,
  inOutSine: k => -(Math.cos(Math.PI * k) - 1) / 2,
  outSine: k => Math.sin((k * Math.PI) / 2)
};

// A damped spring released at t0 (0 → 1 with overshoot), like UIKit's spring animations.
export function spring(t, t0, { stiffness = 170, damping = 18, mass = 1 } = {}) {
  const time = t - t0;
  if (time <= 0) return 0;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w0 * time) * (Math.cos(wd * time) + (zeta * w0 / wd) * Math.sin(wd * time));
  }
  return 1 - Math.exp(-w0 * time) * (1 + w0 * time);
}

// Eased progress through [a, b].
export const prog = (t, a, b, easing = ease.inOutCubic) => easing(seg(t, a, b));
// In from a over d, out at b over d: 0…1…0 (eased), for things that appear and leave.
export function life(t, a, b, inDur = 0.4, outDur = 0.4, easeIn = ease.outCubic, easeOut = ease.inCubic) {
  if (t < a || t > b + outDur) return 0;
  const k = easeIn(seg(t, a, a + inDur));
  const out = 1 - easeOut(seg(t, b, b + outDur));
  return Math.min(k, out);
}

// Deterministic randomness.
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
export function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}
// Smooth 1-D value noise, for handheld camera drift.
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const a = hash(i + seed * 57.3), b = hash(i + 1 + seed * 57.3);
  return lerp(a, b, smoother(f)) * 2 - 1;
}

// Keyframes: [[t, value], …] with an easing per segment (the easing of the segment's end key).
export function keys(t, frames, easing = ease.inOutCubic) {
  if (t <= frames[0][0]) return frames[0][1];
  for (let index = 1; index < frames.length; index += 1) {
    const [t1, v1, e] = frames[index];
    const [t0, v0] = frames[index - 1];
    if (t <= t1) {
      const k = (e || easing)(seg(t, t0, t1));
      if (Array.isArray(v0)) return v0.map((value, i) => lerp(value, v1[i], k));
      return lerp(v0, v1, k);
    }
  }
  return frames[frames.length - 1][1];
}

export const css = (element, styles) => { for (const key in styles) element.style[key] = styles[key]; return element; };
export const show = (element, on) => { element.style.display = on ? '' : 'none'; return on; };
export const el = (tag, className = '', html = '') => { const node = document.createElement(tag); if (className) node.className = className; if (html) node.innerHTML = html; return node; };
