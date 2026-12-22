// The short's sound: air on the camera's moves, weight when something lands, taps, pops and soft tones for good news.
// No music and no bells. Everything sits on the beats the pictures move on (beats.js) and steps back while the
// narrator talks. node sfx.mjs → out/sfx.wav
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { clock as makeClock } from './timeline.js';
import { beats } from './beats.js';
import { synth } from './synth.mjs';
const here = path => fileURLToPath(new URL(path, import.meta.url));
const clock = makeClock(JSON.parse(await readFile(here('voice/phrases.json'), 'utf8'))), { w, p, DURATION } = clock, B = beats(clock);
const { SR, N, L, R, random, whoosh, impact, tap, pop, tone, chord, sparkle, slap, ticks, riser, rumble, bed } = synth(DURATION);
// A ball touching down: soft and round, the bigger the lower.
const land = (t, gain = -26, f = 150) => { impact(t, { gain, f0: f, f1: f * 0.45, decay: 0.09, crack: 0.25 }); pop(t, { gain: gain - 8, f: f * 2.4, decay: 60 }); };

{ // 1 · lost, found, a phone, a game, a bug
  const T = B.one;
  bed(0, T.impact, { gain: -41 }); land(0.86, -30); land(1.4, -33);
  whoosh(w('online', 0) - 0.2, 1.4, { f0: 1500, f1: 160, gain: -28, peak: 0.35 }); whoosh(w('silence', 1) - 0.25, 1.1, { f0: 700, f1: 90, gain: -30, peak: 0.2 });
  land(w('look', 1) - 0.02, -32); whoosh(w('look', 2) - 0.05, 0.42, { f0: 300, f1: 2400, gain: -27, peak: 0.3 }); riser(T.impact - 0.75, 0.74, { gain: -24 });
  impact(T.impact, { gain: -10, f0: 105, f1: 36, decay: 0.75, crack: 0.7 }); rumble(T.impact, 1.3, { gain: -25 }); ticks(T.impact + 0.03, 0.95, 110, 26, { gain: -34, f: 1500, spread: 1.8 }); whoosh(T.impact, 1.0, { f0: 500, f1: 5200, gain: -27, peak: 0.12 });
  pop(T.impact + 0.16, { gain: -26, f: 330 }); land(T.letter + 0.12, -22, 190); pop(T.letter + 0.04, { gain: -25, f: 420 });
  whoosh(T.flip - 0.05, 0.8, { f0: 260, f1: 2600, gain: -23, pan0: -0.4, pan1: 0.4 }); land(T.flip + 0.72, -28, 120);
  T.swipes.forEach((s, i) => { tap(s - 0.02, { gain: -24 }); whoosh(s, 0.4, { f0: 700, f1: 3400, q: 1, gain: -26, pan0: 0.2, pan1: -0.1, peak: 0.4 }); if (i === 2) tap(s + 0.42, { gain: -28 }); });
  whoosh(T.lie, 0.55, { f0: 1800, f1: 260, gain: -24 }); for (let i = 0; i < 7; i += 1) pop(T.rise + 0.03 + i * 0.055, { gain: -27 + i * 0.4, f: 300 * 2 ** (i * 2 / 12), pan: (i % 3 - 1) * 0.4 });
  T.hops.forEach(([a, b], i) => { if (i) pop(a + 0.03, { gain: -31, f: 360 + i * 40 }); if (i < 4) land(b, -23, 170 + i * 14); if (i) pop((a + b) / 2, { gain: -32, f: 1050 + i * 90, decay: 45 }); });
  [1, 2].forEach(i => { const at = T.hops[i][1] - 0.06, side = i === 1 ? 1 : -1; slap(at, { gain: -19, tint: 0.8, pan: side * 0.2 }); impact(at, { gain: -21, f0: 210, f1: 90, decay: 0.07, crack: 0.8 }); whoosh(at + 0.02, 0.55, { f0: 2600, f1: 500, gain: -27, pan0: 0, pan1: side * 0.9, peak: 0.2 }); });
  impact(T.broke, { gain: -12, f0: 130, f1: 40, decay: 0.4, crack: 1 }); ticks(T.broke, 0.42, 120, 24, { gain: -29, f: 1300, spread: 1.6 }); whoosh(T.broke + 0.05, 0.85, { f0: 2200, f1: 80, gain: -24, peak: 0.12 }); // time stops
  tone(T.broke + 0.14, 98, { gain: -27, decay: 0.35 }); tone(T.broke + 0.14, 103.8, { gain: -29, decay: 0.35 }); pop(T.broke + 0.16, { gain: -25, f: 250 });
  pop(w('press', 0) - 0.24, { gain: -28, f: 380 }); tap(T.press, { gain: -13 }); impact(T.press, { gain: -21, f0: 170, f1: 80, decay: 0.08, crack: 0.5 });
  whoosh(T.rewind[0], 0.6, { f0: 3800, f1: 600, q: 2, gain: -23, peak: 0.85 }); ticks(T.rewind[0] + 0.05, 0.5, 34, 80, { gain: -33, f: 2600 }); whoosh(T.stand, 0.55, { f0: 240, f1: 2000, gain: -25 }); whoosh(T.spin, 0.62, { f0: 500, f1: 2600, gain: -25, pan0: -0.7, pan1: 0.7 }); land(T.spin + 0.6, -27, 130); pop(T.spin + 0.62, { gain: -27, f: 620 });
  tap(T.give, { gain: -16 }); whoosh(T.give + 0.1, 0.62, { f0: 200, f1: 4200, gain: -22, peak: 0.8 });
}
{ // 2 · the AI's workshop
  const T = B.two, out = B.three.in;
  bed(T.in, out, { gain: -42 }); impact(T.in + 0.1, { gain: -19, f0: 70, f1: 34, decay: 0.7, crack: 0.15 }); chord(T.in + 0.12, [146.83, 220, 293.66], { gain: -35, decay: 1.1, attack: 0.08 }); whoosh(T.in + 0.05, 1.2, { f0: 5200, f1: 900, q: 1.6, gain: -31, peak: 0.2, pan0: -0.5, pan1: 0.5, body: 0 });
  ticks(w('ai', 1) - 0.3, 0.62, 18, 34, { gain: -30, f: 1700, spread: 1.2, pan: -0.2 });
  whoosh(T.scan[0], T.scan[1] - T.scan[0], { f0: 900, f1: 2600, q: 5, gain: -27, peak: 0.9, body: 0 }); ticks(T.scan[0] + 0.05, T.scan[1] - T.scan[0] - 0.08, 22, 40, { gain: -38, f: 4200 });
  impact(T.found, { gain: -16, f0: 150, f1: 70, decay: 0.16, crack: 0.6 }); [0, 0.15].forEach(d => { tone(T.found + d, 185, { gain: -27, decay: 0.07, attack: 0.006 }); tone(T.found + d, 196, { gain: -29, decay: 0.07, attack: 0.006 }); });
  whoosh(T.fix, 0.3, { f0: 600, f1: 3600, gain: -24, peak: 0.6 }); land(T.fix + 0.26, -24, 170); chord(T.fix + 0.27, [392, 587.33], { gain: -35, decay: 0.35 });
  whoosh(T.pack, T.cube - T.pack, { f0: 300, f1: 3400, gain: -23, peak: 0.85 }); for (let i = 0; i < 12; i += 1) pop(T.pack + 0.12 + i * (T.cube - T.pack - 0.12) / 12, { gain: -32, f: 420 + i * 34, pan: random() * 1.2 - 0.6 }); impact(T.cube, { gain: -15, f0: 120, f1: 48, decay: 0.3, crack: 0.35 }); pop(T.cube + 0.02, { gain: -23, f: 520 });
  whoosh(T.phone, 0.5, { f0: 200, f1: 1800, gain: -24, peak: 0.7 }); whoosh(T.inside - 0.32, 0.34, { f0: 400, f1: 5000, gain: -25, peak: 0.9 }); impact(T.inside + 0.04, { gain: -18, f0: 90, f1: 42, decay: 0.35, crack: 0.2 }); chord(T.inside + 0.06, [293.66, 440, 587.33], { gain: -34, decay: 0.6 });
  whoosh(T.laptop - 0.3, 0.6, { f0: 900, f1: 240, gain: -26, pan0: -0.9, pan1: 0 }); slap(T.shut + 0.26, { gain: -17, tint: 0.7 }); impact(T.shut + 0.26, { gain: -17, f0: 130, f1: 60, decay: 0.12, crack: 0.9 }); whoosh(T.shut + 0.36, 0.6, { f0: 1600, f1: 130, gain: -25, peak: 0.45 });
}
{ // 3 · the update goes out, and the one who helped
  const T = B.three;
  whoosh(T.in - 0.15, 0.5, { f0: 300, f1: 3000, gain: -25 }); pop(T.in + 0.02, { gain: -25, f: 420 }); pop(T.leap, { gain: -28, f: 330 }); whoosh(T.leap, T.burst - T.leap, { f0: 260, f1: 3400, gain: -23, peak: 0.6 });
  impact(T.burst, { gain: -12, f0: 110, f1: 38, decay: 0.6, crack: 0.7 }); whoosh(T.burst, 0.9, { f0: 700, f1: 6000, gain: -25, peak: 0.15 }); ticks(T.burst + 0.05, 0.5, 60, 20, { gain: -33, f: 1200, spread: 1.8 });
  for (let i = 0; i < 24; i += 1) { const at = T.wave + 0.02 + (i / 24) ** 0.8 * 0.85, pan = random() * 1.8 - 0.9; slap(at, { gain: -31 - i * 0.25, tint: 0.8 + random() * 0.5, pan }); pop(at + 0.27, { gain: -36, f: 640 + random() * 260, pan, decay: 48 }); } whoosh(T.wave - 0.05, 1.1, { f0: 400, f1: 2800, gain: -26, pan0: -0.5, pan1: 0.5 });
  whoosh(T.down, 0.85, { f0: 2600, f1: 200, gain: -24, peak: 0.5 }); land(T.down + 0.84, -28, 110); whoosh(T.spark - 0.5, 0.5, { f0: 3600, f1: 500, gain: -26, peak: 0.85 });
  impact(T.spark, { gain: -17, f0: 160, f1: 60, decay: 0.2, crack: 0.3 }); chord(T.spark + 0.02, [392, 493.88, 587.33, 783.99], { gain: -32, decay: 0.75, attack: 0.015 }); sparkle(T.spark + 0.05, 0.6, 5, { gain: -47 }); pop(T.spark + 0.2, { gain: -25, f: 660 }); [0.45, 0.62, 0.95].forEach((d, i) => land(T.spark + d, -33, 150 + i * 20));
}
{ // 4 · round and round, up
  const T = B.four, notes = [293.66, 369.99, 440];
  whoosh(T.in - 0.15, 0.6, { f0: 300, f1: 2600, gain: -26 }); rumble(T.in, T.out - T.in, { gain: -27, cutoff: 210 });
  T.stops.forEach((at, i) => { whoosh(at - 0.42, 0.5, { f0: 500, f1: 2600, gain: -26, pan0: 0.8, pan1: 0, peak: 0.7 }); pop(at, { gain: -22, f: 460 + i * 90, pan: 0.2 }); tone(at + 0.01, notes[i], { gain: -31, decay: 0.3 }); tone(at + 0.03, notes[i] * 1.5, { gain: -36, decay: 0.3, pan: 0.3 }); land(at + 0.28, -31, 180); land(at + 0.52, -34, 200); });
  riser(T.higher + 0.2, T.out - T.higher - 0.25, { gain: -24, f0: 160, f1: 4600 }); [0, 0.5, 0.9, 1.2, 1.45, 1.65].forEach((d, i) => whoosh(T.higher + d, 0.36, { f0: 500 + i * 160, f1: 1800 + i * 420, gain: -29 + i * 0.6, pan0: i % 2 ? -0.7 : 0.7, pan1: i % 2 ? 0.7 : -0.7 }));
}
{ // 5 · the dot, the letter, the top
  const T = B.five;
  impact(T.land, { gain: -13, f0: 120, f1: 42, decay: 0.4, crack: 0.3 }); land(T.land + 0.42, -27, 170); pop(T.land, { gain: -24, f: 300 });
  whoosh(T.letter - 0.05, 0.35, { f0: 260, f1: 1800, gain: -25 }); impact(T.letter + 0.1, { gain: -19, f0: 120, f1: 56, decay: 0.16, crack: 0.3 });
  pop(T.jump, { gain: -25, f: 380 }); whoosh(T.jump, T.land2 - T.jump, { f0: 400, f1: 2800, gain: -26, peak: 0.45 }); land(T.land2, -18, 200); chord(T.land2 + 0.01, [440, 659.26], { gain: -34, decay: 0.4 }); land(T.land2 + 0.3, -29, 220);
  whoosh(T.name - 0.4, 0.5, { f0: 240, f1: 3000, gain: -23, peak: 0.85 }); for (let i = 0; i < 5; i += 1) { land(T.name + 0.16 + i * 0.05, -23, 120 + i * 14); pop(T.name + 0.16 + i * 0.05, { gain: -29, f: 380 + i * 60, pan: (i - 2) * 0.25 }); }
  impact(T.name + 0.14, { gain: -13, f0: 100, f1: 40, decay: 0.7, crack: 0.3 }); chord(T.name + 0.15, [196, 293.66, 392, 493.88], { gain: -32, decay: 1.2, attack: 0.04 }); whoosh(T.name + 0.35, 1.0, { f0: 2000, f1: 7000, gain: -33, pan0: -0.6, pan1: 0.6, body: 0 });
  land(w('show', 0) + 0.22, -29, 210); land(w('show', 2) + 0.26, -28, 210); pop(p('show').end + 0.12, { gain: -29, f: 560 });
  whoosh(T.home, 0.42, { f0: 1800, f1: 400, gain: -27 }); land(T.home + 0.44, -19, 150); chord(T.home + 0.45, [196, 293.66, 392], { gain: -32, decay: 0.5, attack: 0.02 }); whoosh(T.home + 0.36, 0.55, { f0: 2400, f1: 7000, gain: -34, body: 0 });
}

/* Step back while the narrator talks, end with the picture, write. */
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', here('voice/voice.wav'), '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1 << 30 }), voice = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
let loud = 0; for (const x of voice) loud = Math.max(loud, Math.abs(x)); const attack = Math.exp(-1 / (0.008 * SR)), release = Math.exp(-1 / (0.22 * SR)); let env = 0, peak = 0;
for (let i = 0; i < N; i += 1) { const level = Math.abs(voice[i] || 0) / loud; env = level > env ? attack * env + (1 - attack) * level : release * env + (1 - release) * level; const k = (1 - 0.5 * Math.min(1, env / 0.08)) * Math.min(1, (N - i) / (0.12 * SR)); L[i] *= k; R[i] *= k; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
const out = new Float32Array(N * 2); for (let i = 0; i < N; i += 1) { out[i * 2] = L[i]; out[i * 2 + 1] = R[i]; }
await mkdir(here('out/'), { recursive: true }); await writeFile(here('out/sfx.f32'), Buffer.from(out.buffer));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', here('out/sfx.f32'), '-c:a', 'pcm_s24le', here('out/sfx.wav')]); execFileSync('rm', [here('out/sfx.f32')]);
console.log(`out/sfx.wav · ${DURATION.toFixed(2)} s · peak ${(20 * Math.log10(peak)).toFixed(1)} dBFS`);
