// The dotop trailer's music and sound effects, synthesized here (no samples, no outside tracks): 120 BPM in A minor,
// Am–F–C–G a bar each, cut to the same clock as the picture (timeline.js). Writes out/music.wav, 48 kHz stereo.
import { mkdir, writeFile } from 'node:fs/promises';
import { herePath } from './chrome.mjs';
import { T, cues, DURATION, BPM } from './timeline.js';

const SR = 48000;
const N = Math.round(SR * DURATION);
const L = new Float32Array(N), R = new Float32Array(N);
const verb = new Float32Array(N);   // send to the reverb
const echo = new Float32Array(N);   // send to the ping-pong delay
const duck = new Float32Array(N).fill(1); // sidechain: the kick pushes the bass and pads down
const beat = 60 / BPM;
const bar = beat * 4;

let seed = 1234567;
const noise = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
const midi = note => 440 * Math.pow(2, (note - 69) / 12);
const at = time => Math.max(0, Math.min(N - 1, Math.round(time * SR)));

function put(index, value, pan = 0, send = 0, delay = 0) {
  if (index < 0 || index >= N) return;
  const left = Math.cos((pan + 1) * Math.PI / 4), right = Math.sin((pan + 1) * Math.PI / 4);
  L[index] += value * left * 1.41;
  R[index] += value * right * 1.41;
  if (send) verb[index] += value * send;
  if (delay) echo[index] += value * delay;
}

/* Drums */
function kick(time, { gain = 0.78, from = 150, to = 46, decay = 0.36, length = 0.5 } = {}) {
  const start = at(time);
  let phase = 0;
  for (let index = 0; index < length * SR; index += 1) {
    const t = index / SR;
    const freq = to + (from - to) * Math.exp(-t / 0.035);
    phase += 2 * Math.PI * freq / SR;
    const body = Math.sin(phase) * Math.exp(-t / decay);
    const click = t < 0.004 ? noise() * (1 - t / 0.004) * 0.5 : 0;
    put(start + index, Math.tanh((body + click) * 1.6) * gain, 0, 0.04);
  }
  for (let index = 0; index < 0.3 * SR; index += 1) { const i = start + index; if (i < N) duck[i] = Math.min(duck[i], 1 - 0.65 * Math.exp(-index / SR / 0.11)); }
}
function clap(time, gain = 0.32) {
  const start = at(time);
  let low = 0, band = 0;
  for (let index = 0; index < 0.3 * SR; index += 1) {
    const t = index / SR;
    const bursts = [0, 0.011, 0.022].reduce((sum, offset) => sum + (t >= offset ? Math.exp(-(t - offset) / (offset === 0.022 ? 0.09 : 0.008)) : 0), 0);
    const raw = noise();
    low += 0.35 * (raw - low); band = raw - low; // a rough band: noise minus its low end
    put(start + index, band * bursts * gain, -0.1, 0.35);
  }
}
function hat(time, { gain = 0.11, decay = 0.035, pan = 0.25 } = {}) {
  const start = at(time);
  let previous = 0;
  for (let index = 0; index < decay * 6 * SR; index += 1) {
    const raw = noise();
    const high = raw - previous; previous = raw;
    put(start + index, high * Math.exp(-index / SR / decay) * gain, pan, 0.05);
  }
}
function snareRoll(from, to) {
  for (let time = from, step = beat / 2; time < to; time += step, step = Math.max(beat / 8, step * 0.82)) clap(time, 0.12 + 0.18 * (time - from) / (to - from));
}

/* Bass, pad and plucks */
const chords = { Am: { root: 45, notes: [57, 60, 64, 69] }, F: { root: 41, notes: [53, 57, 60, 65] }, C: { root: 48, notes: [55, 60, 64, 67] }, G: { root: 43, notes: [55, 59, 62, 67] } };
const progression = ['Am', 'F', 'C', 'G'];
const chordAt = time => chords[progression[Math.floor((time - T.logo) / bar + 1e-6) % 4 < 0 ? 0 : Math.floor((time - T.logo) / bar + 1e-6) % 4]];

function saw(phase) { return 2 * (phase - Math.floor(phase + 0.5)); }

function bassNote(time, length, note, gain = 0.32) {
  const start = at(time), freq = midi(note);
  let phase = 0, low = 0;
  for (let index = 0; index < length * SR; index += 1) {
    const t = index / SR;
    phase += freq / SR;
    const raw = saw(phase) * 0.7 + Math.sin(phase * 2 * Math.PI) * 0.6;
    const cutoff = 0.05 + 0.25 * Math.exp(-t / 0.08);
    low += cutoff * (raw - low);
    const env = Math.min(1, t / 0.004) * Math.min(1, (length - t) / 0.03);
    put(start + index, low * env * gain * duck[start + index], 0, 0);
  }
}
function pad(from, to, notes, { gain = 0.07, bright = 0.06, send = 0.5 } = {}) {
  const start = at(from), length = to - from;
  const voices = notes.flatMap(note => [-0.09, 0, 0.11].map(detune => ({ freq: midi(note + detune), phase: (noise() + 1) / 2, pan: detune * 6 })));
  let lowL = 0, lowR = 0;
  for (let index = 0; index < length * SR; index += 1) {
    const t = index / SR;
    let left = 0, right = 0;
    for (const voice of voices) { voice.phase += voice.freq / SR; const value = saw(voice.phase); left += value * (1 - voice.pan); right += value * (1 + voice.pan); }
    const cutoff = bright * (1 + 0.5 * Math.sin(t * 1.3));
    lowL += cutoff * (left - lowL); lowR += cutoff * (right - lowR);
    const env = Math.min(1, t / 0.35) * Math.min(1, (length - t) / 0.4);
    const i = start + index;
    if (i >= N) break;
    const value = env * gain * (0.55 + 0.45 * duck[i]) / voices.length * 3;
    L[i] += lowL * value; R[i] += lowR * value;
    verb[i] += (lowL + lowR) * value * send * 0.5;
  }
}
function pluck(time, note, gain = 0.1, pan = 0) {
  const start = at(time), freq = midi(note);
  let phase = 0;
  for (let index = 0; index < 0.4 * SR; index += 1) {
    const t = index / SR;
    phase += freq / SR;
    const tri = 1 - 4 * Math.abs(phase - Math.floor(phase) - 0.5);
    const value = (tri * 0.7 + Math.sin(phase * 4 * Math.PI) * 0.3) * Math.exp(-t / 0.12) * Math.min(1, t / 0.002);
    put(start + index, value * gain, pan, 0.25, 0.35);
  }
}

/* Effects for the cuts */
function sweepNoise(time, length, { from = 300, peak = 3200, gain = 0.25, pan = [-0.7, 0.7], q = 1.4 } = {}) {
  const start = at(time);
  let low = 0, band = 0;
  for (let index = 0; index < length * SR; index += 1) {
    const p = index / (length * SR);
    const center = from + (peak - from) * Math.sin(p * Math.PI);
    const f = 2 * Math.sin(Math.PI * Math.min(center, 9000) / SR);
    const high = noise() - low - band / q;
    band += f * high; low += f * band;
    const env = Math.pow(Math.sin(p * Math.PI), 1.6);
    put(start + index, band * env * gain, pan[0] + (pan[1] - pan[0]) * p, 0.3);
  }
}
function tone(time, length, from, to, { gain = 0.12, decay = 0.1, pan = 0, send = 0.2, shape = 'sine' } = {}) {
  const start = at(time);
  let phase = 0;
  for (let index = 0; index < length * SR; index += 1) {
    const t = index / SR;
    const freq = to + (from - to) * Math.exp(-t / Math.max(0.001, length / 3));
    phase += freq / SR;
    const wave = shape === 'tri' ? 1 - 4 * Math.abs(phase - Math.floor(phase) - 0.5) : Math.sin(phase * 2 * Math.PI);
    put(start + index, wave * Math.exp(-t / decay) * Math.min(1, t / 0.002) * gain, pan, send);
  }
}
function riser(time, length) {
  const start = at(time);
  let phase = 0, low = 0;
  for (let index = 0; index < length * SR; index += 1) {
    const p = index / (length * SR);
    const freq = 180 * Math.pow(7, p);
    phase += freq / SR;
    const raw = noise();
    low += (0.02 + 0.5 * p * p) * (raw - low);
    const env = Math.pow(p, 2.2);
    put(start + index, (low * 0.6 + Math.sin(phase * 2 * Math.PI) * 0.25 + saw(phase * 1.5) * 0.08) * env * 0.35, Math.sin(p * 20) * 0.4, 0.4);
  }
}
function impact(time) {
  kick(time, { gain: 1, from: 180, to: 34, decay: 0.9, length: 1.6 });
  tone(time, 1.4, 70, 30, { gain: 0.35, decay: 0.6, send: 0.1 });
  const start = at(time);
  let low = 0;
  for (let index = 0; index < 2.2 * SR; index += 1) {
    const t = index / SR;
    const raw = noise();
    low += 0.25 * (raw - low);
    put(start + index, (raw - low * 0.6) * Math.exp(-t / 0.55) * 0.22, Math.sin(t * 9) * 0.3, 0.6);
  }
}
function boom(time, big = false) {
  kick(time, { gain: big ? 1 : 0.85, from: 160, to: 38, decay: big ? 0.7 : 0.5, length: 1.0 });
  sweepNoise(time, 0.35, { from: 2000, peak: 5000, gain: 0.12, pan: [0, 0] });
  tone(time, 0.6, midi(big ? 69 : 57), midi(big ? 69 : 57), { gain: 0.05, decay: 0.3, send: 0.6, shape: 'tri' });
}

/* The arrangement */
// Intro: a low drone under the words, a boom on each, a riser into the logo.
pad(0, T.logo + 0.2, [33, 45, 52], { gain: 0.05, bright: 0.02, send: 0.6 });
for (const cue of cues) {
  if (cue.kind === 'hit') boom(cue.t);
  else if (cue.kind === 'hit2') boom(cue.t, true);
  else if (cue.kind === 'riser') riser(cue.t, cue.length);
  else if (cue.kind === 'impact') impact(cue.t);
  else if (cue.kind === 'whoosh') sweepNoise(cue.t, cue.length || 0.5, { from: 250, peak: 2600, gain: 0.3 });
  else if (cue.kind === 'swipe') sweepNoise(cue.t, 0.28, { from: 900, peak: 4200, gain: 0.16, pan: [0.3, -0.3] });
  else if (cue.kind === 'whip') { sweepNoise(cue.t, 0.32, { from: 600, peak: 6000, gain: 0.32, pan: [0.9, -0.9], q: 2 }); kick(cue.t + 0.3, { gain: 0.5, from: 120, to: 50, decay: 0.2, length: 0.3 }); }
  else if (cue.kind === 'zip') tone(cue.t, cue.length, 380, 1500, { gain: 0.06, decay: 0.5, pan: -0.2, send: 0.3, shape: 'tri' });
  else if (cue.kind === 'tap') tone(cue.t, 0.05, 2200, 1500, { gain: 0.14, decay: 0.012, pan: 0.15, send: 0.05 });
  else if (cue.kind === 'pop') tone(cue.t, 0.18, 950, 420, { gain: 0.16, decay: 0.07, pan: 0.1, send: 0.2 });
  else if (cue.kind === 'notice') [0, 0.11, 0.22].forEach((offset, index) => tone(cue.t + offset, 0.6, midi([84, 88, 91][index]), midi([84, 88, 91][index]), { gain: 0.06, decay: 0.22, send: 0.45, pan: 0.2 }));
  else if (cue.kind === 'ding') { tone(cue.t, 0.9, midi(88), midi(88), { gain: 0.07, decay: 0.35, send: 0.5 }); tone(cue.t + 0.06, 0.9, midi(93), midi(93), { gain: 0.06, decay: 0.35, send: 0.5 }); }
}

// Logo to the end of Steam: the groove. Bars from the logo; drums from the phone on.
const grooveFrom = T.feed, grooveTo = T.outro;
for (let barStart = T.logo; barStart < T.logo2; barStart += bar) {
  const chord = chordAt(barStart + 0.01);
  const dreamy = barStart >= T.ai - 0.5 && barStart < T.update; // ИИ-мир: a softer, wider pad
  pad(barStart, barStart + bar + 0.05, chord.notes, { gain: dreamy ? 0.12 : 0.095, bright: dreamy ? 0.03 : 0.06 });
  if (barStart < grooveFrom - 0.01) continue;
  for (let step = 0; step < 8; step += 1) {
    const time = barStart + step * beat / 2;
    if (time >= grooveTo - 0.05) break;
    const note = chord.root + (step % 4 === 3 ? 12 : 0) - 12 + 12;
    bassNote(time, beat / 2 - 0.02, note);
  }
}
for (let time = grooveFrom; time < grooveTo - 0.01; time += beat) {
  const inBar = Math.round((time - T.logo) / beat) % 4;
  const fill = time > T.ai - beat * 2 && time < T.ai + 0.05;
  if (!fill) kick(time);
  if (inBar === 1 || inBar === 3) clap(time);
  hat(time + beat / 2, { gain: 0.1 });
  hat(time, { gain: 0.06 });
  if (time >= T.grid) { hat(time + beat / 4, { gain: 0.04, pan: -0.3 }); hat(time + beat * 3 / 4, { gain: 0.045, pan: -0.3 }); }
  if (time >= T.steam) hat(time + beat / 2, { gain: 0.07, decay: 0.14, pan: 0.4 });
}
snareRoll(T.ai - beat * 2, T.ai - 0.04);
// Plucks from the grid on: chord tones up an octave, sixteenths, an echo after each.
for (let time = T.grid; time < grooveTo - 0.01; time += beat / 4) {
  const step = Math.round((time - T.grid) / (beat / 4));
  const chord = chordAt(time + 0.001);
  const pattern = [0, 2, 1, 3, 2, 1, 0, 2];
  if (step % 8 === 7) continue;
  pluck(time, chord.notes[pattern[step % 8]] + 12, 0.075 + (step % 4 === 0 ? 0.025 : 0), step % 2 ? 0.35 : -0.35);
}
// The end: the last chord rings under the logo, a soft pluck answers the call.
pad(T.logo2, DURATION, [45, 57, 64, 71, 72], { gain: 0.09, bright: 0.05, send: 0.7 });
[0, 0.25, 0.5, 0.75].forEach((offset, index) => pluck(T.cta + offset, [76, 79, 81, 84][index], 0.07, index % 2 ? 0.3 : -0.3));

/* Mixing: reverb, echo, a little glue, the fade */
function reverb(input) {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map(size => ({ buffer: new Float32Array(Math.round(size * 1.09)), index: 0, low: 0 }));
  const allpasses = [225, 556, 441].map(size => ({ buffer: new Float32Array(Math.round(size * 1.09)), index: 0 }));
  const outL = new Float32Array(N), outR = new Float32Array(N);
  for (let index = 0; index < N; index += 1) {
    let sumL = 0, sumR = 0;
    combs.forEach((comb, number) => {
      const out = comb.buffer[comb.index];
      comb.low = out * 0.7 + comb.low * 0.3;
      comb.buffer[comb.index] = input[index] + comb.low * 0.83;
      comb.index = (comb.index + 1) % comb.buffer.length;
      if (number % 2) sumR += out; else sumL += out;
    });
    let value = (sumL + sumR) * 0.5;
    for (const pass of allpasses) { const buffered = pass.buffer[pass.index]; const out = -value + buffered; pass.buffer[pass.index] = value + buffered * 0.5; pass.index = (pass.index + 1) % pass.buffer.length; value = out; }
    outL[index] = sumL * 0.12 + value * 0.08;
    outR[index] = sumR * 0.12 + value * 0.08;
  }
  return [outL, outR];
}
const [verbL, verbR] = reverb(verb);
const delaySamples = Math.round(beat * 0.75 * SR);
const echoL = new Float32Array(N), echoR = new Float32Array(N);
for (let index = 0; index < N; index += 1) {
  const back = index - delaySamples;
  echoL[index] = (back >= 0 ? echo[back] + echoR[back] * 0.42 : 0);
  echoR[index] = (back >= 0 ? echoL[back] * 0.42 : 0);
}
let peak = 0;
for (let index = 0; index < N; index += 1) {
  const t = index / SR;
  const fade = t > T.fade + 0.2 ? Math.max(0, 1 - (t - T.fade - 0.2) / (DURATION - T.fade - 0.2)) : 1;
  const fadeIn = Math.min(1, t / 0.01);
  L[index] = Math.tanh((L[index] + verbL[index] + echoL[index] * 0.5) * 1.1) * fade * fadeIn;
  R[index] = Math.tanh((R[index] + verbR[index] + echoR[index] * 0.5) * 1.1) * fade * fadeIn;
  peak = Math.max(peak, Math.abs(L[index]), Math.abs(R[index]));
}
const gain = 0.89 / peak; // about −1 dBFS

/* WAV, 16-bit */
const data = Buffer.alloc(44 + N * 4);
data.write('RIFF', 0); data.writeUInt32LE(36 + N * 4, 4); data.write('WAVE', 8);
data.write('fmt ', 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22);
data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34);
data.write('data', 36); data.writeUInt32LE(N * 4, 40);
for (let index = 0; index < N; index += 1) {
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[index] * gain)) * 32767), 44 + index * 4);
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[index] * gain)) * 32767), 46 + index * 4);
}
await mkdir(herePath('out/'), { recursive: true });
await writeFile(herePath('out/music.wav'), data);
console.log('music: out/music.wav', (N / SR).toFixed(1), 's, peak before gain', peak.toFixed(2));
