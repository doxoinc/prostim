// The dotop trailer's music and sound effects. The first cut's score is synthesized here (no samples, no outside
// tracks): 120 BPM in A minor. The intro is booms and a riser; from the logo on the groove is dark and heavy —
// Am–F–Dm–E (E major, for the pull back to A), a punchy kick over an 808 sub, a detuned «reese» bass, chord stabs,
// a low pluck. Cut to the same clock as the picture (timeline.js). Writes out/music.wav, 48 kHz stereo.
// CUT=2 sounds the second cut (timeline2.js) into out/music-v2.wav: no music at all, only the interface — keys,
// taps, swipes, pops, whooshes and chimes on its cues. CUT=3 does the same for the third cut (timeline3.js) into
// out/music-v3.wav, with the agent's own two-note chime of the site (agentChime in site/src/app.js). CUT=4 sounds the
// fourth cut (timeline4.js) in the language LANG4 into out/music-v4-ru.wav: the same interface alone, and the
// narrator from voice4.mjs (out/vo-<lang>.json, out/vo/<lang>/*.wav) on his own track, out/voice-v4-ru.wav, to be
// laid over the video in an editor. NARRATOR=1 mixes him into music-v4 instead, the interface ducking under him.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { herePath } from './chrome.mjs';
const CUT = process.env.CUT || '1';
const timeline = await import({ 2: './timeline2.js', 3: './timeline3.js', 4: './timeline4.js' }[CUT] || './timeline.js');
const { T, cues, DURATION, BPM } = timeline;
const uiOnly = CUT === '2' || CUT === '3' || CUT === '4';
const LANG4 = process.env.LANG4 === 'en' ? 'en' : 'ru';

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
function kick(time, { gain = 0.86, from = 170, to = 44, decay = 0.4, length = 0.55 } = {}) {
  const start = at(time);
  let phase = 0;
  for (let index = 0; index < length * SR; index += 1) {
    const t = index / SR;
    const freq = to + (from - to) * Math.exp(-t / 0.035);
    phase += 2 * Math.PI * freq / SR;
    const body = Math.sin(phase) * Math.exp(-t / decay);
    const click = t < 0.004 ? noise() * (1 - t / 0.004) * 0.5 : 0;
    put(start + index, Math.tanh((body + click) * 2.1) * gain, 0, 0.03);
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
    put(start + index, Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t / 0.06) * gain * 0.9, 0, 0.1);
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
const chords = { Am: { root: 45, notes: [57, 60, 64, 69] }, F: { root: 41, notes: [53, 57, 60, 65] }, Dm: { root: 38, notes: [50, 53, 57, 62] }, E: { root: 40, notes: [52, 56, 59, 64] } };
const progression = ['Am', 'F', 'Dm', 'E'];
const chordAt = time => chords[progression[Math.floor((time - T.logo) / bar + 1e-6) % 4 < 0 ? 0 : Math.floor((time - T.logo) / bar + 1e-6) % 4]];

function saw(phase) { return 2 * (phase - Math.floor(phase + 0.5)); }

function bassNote(time, length, note, gain = 0.3) {
  const start = at(time);
  const voices = [-0.13, 0.13].map(detune => ({ freq: midi(note + detune), phase: (noise() + 1) / 2 }));
  let low = 0, phase = 0;
  for (let index = 0; index < length * SR; index += 1) {
    const t = index / SR;
    let raw = 0;
    for (const voice of voices) { voice.phase += voice.freq / SR; raw += saw(voice.phase) * 0.55; }
    phase += midi(note) / SR;
    const cutoff = 0.035 + 0.12 * Math.exp(-t / 0.07);
    low += cutoff * (raw - low);
    const sub = Math.sin(phase * 2 * Math.PI) * 0.7;
    const env = Math.min(1, t / 0.004) * Math.min(1, (length - t) / 0.02);
    put(start + index, Math.tanh((low * 1.6 + sub) * 1.4) * env * gain * duck[start + index], 0, 0);
  }
}
// The 808 under the kick: a long sine that slides down a little into the root.
function sub808(time, length, note, gain = 0.42) {
  const start = at(time), freq = midi(note);
  let phase = 0;
  for (let index = 0; index < length * SR; index += 1) {
    const t = index / SR;
    phase += freq * (1 + 0.35 * Math.exp(-t / 0.03)) / SR;
    const env = Math.min(1, t / 0.003) * Math.exp(-t / (length * 0.7));
    put(start + index, Math.tanh(Math.sin(phase * 2 * Math.PI) * 1.8) * env * gain, 0, 0);
  }
}
// A short chord stab: detuned saws, a filter that snaps shut.
function stab(time, notes, gain = 0.05) {
  const start = at(time);
  const voices = notes.flatMap(note => [-0.08, 0.08].map(detune => ({ freq: midi(note + detune), phase: (noise() + 1) / 2 })));
  let low = 0;
  for (let index = 0; index < 0.3 * SR; index += 1) {
    const t = index / SR;
    let raw = 0;
    for (const voice of voices) { voice.phase += voice.freq / SR; raw += saw(voice.phase); }
    low += (0.04 + 0.4 * Math.exp(-t / 0.05)) * (raw / voices.length - low);
    put(start + index, low * Math.exp(-t / 0.12) * gain * 4, (index % 2 ? 0.2 : -0.2), 0.35, 0.2);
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
    const square = phase - Math.floor(phase) < 0.5 ? 1 : -1;
    const tri = 1 - 4 * Math.abs(phase - Math.floor(phase) - 0.5);
    const value = (tri * 0.6 + square * 0.25) * Math.exp(-t / 0.16) * Math.min(1, t / 0.002);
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
// Intro: a low drone under the words, a boom on each, a riser into the logo (the first cut only).
if (!uiOnly) pad(0, T.logo + 0.2, [33, 45, 52], { gain: 0.05, bright: 0.02, send: 0.6 });
for (const cue of cues) {
  // A key of a phone keyboard: a short bright click, each a little different.
  if (cue.kind === 'key') { const pitch = 1 + Math.sin(cue.t * 53) * 0.08; tone(cue.t, 0.03, 5200 * pitch, 3600 * pitch, { gain: 0.055, decay: 0.006, pan: Math.sin(cue.t * 31) * 0.3, send: 0.02 }); hat(cue.t, { gain: 0.03, decay: 0.008, pan: Math.sin(cue.t * 31) * 0.3 }); continue; }
  // A soft low thump, like a phone's haptic: where the first cut had its booms.
  if (cue.kind === 'thud') { tone(cue.t, 0.3, 150, 62, { gain: 0.3, decay: 0.09, send: 0.12 }); tone(cue.t, 0.04, 1800, 900, { gain: 0.05, decay: 0.01, send: 0.05 }); continue; }
  if (cue.kind === 'hit') boom(cue.t);
  else if (cue.kind === 'hit2') boom(cue.t, true);
  else if (cue.kind === 'riser') riser(cue.t, cue.length);
  else if (cue.kind === 'impact') impact(cue.t);
  else if (cue.kind === 'whoosh') sweepNoise(cue.t, cue.length || 0.5, cue.soft ? { from: 200, peak: 1700, gain: 0.17, q: 1.1 } : { from: 250, peak: 2600, gain: 0.3 });
  else if (cue.kind === 'swipe') sweepNoise(cue.t, 0.28, { from: 900, peak: 4200, gain: 0.16, pan: [0.3, -0.3] });
  else if (cue.kind === 'whip') { sweepNoise(cue.t, 0.32, { from: 600, peak: 6000, gain: 0.32, pan: [0.9, -0.9], q: 2 }); if (!uiOnly) kick(cue.t + 0.3, { gain: 0.5, from: 120, to: 50, decay: 0.2, length: 0.3 }); }
  else if (cue.kind === 'zip') tone(cue.t, cue.length, 380, 1500, { gain: 0.06, decay: 0.5, pan: -0.2, send: 0.3, shape: 'tri' });
  else if (cue.kind === 'tap') tone(cue.t, 0.05, 2200, 1500, { gain: 0.14, decay: 0.012, pan: 0.15, send: 0.05 });
  else if (cue.kind === 'tick') tone(cue.t, 0.06, 3400, 2600, { gain: 0.08, decay: 0.018, pan: Math.sin(cue.t * 7) * 0.5, send: 0.15 });
  else if (cue.kind === 'pop') tone(cue.t, 0.18, 950, 420, { gain: 0.16, decay: 0.07, pan: 0.1, send: 0.2 });
  else if (cue.kind === 'flip') { sweepNoise(cue.t, 0.45, { from: 400, peak: 3800, gain: 0.2, pan: [-0.5, 0.5] }); tone(cue.t, 0.45, 260, 900, { gain: 0.05, decay: 0.3, send: 0.4, shape: 'tri' }); }
  else if (cue.kind === 'notice') [0, 0.11, 0.22].forEach((offset, index) => tone(cue.t + offset, 0.6, midi([84, 88, 91][index]), midi([84, 88, 91][index]), { gain: 0.06, decay: 0.22, send: 0.45, pan: 0.2 }));
  // The agent's chime when a task is done: two soft sine notes, A5 and E6, as the site plays it.
  else if (cue.kind === 'chime') [[880, 0], [1318.5, 0.11]].forEach(([frequency, offset]) => tone(cue.t + offset, 0.55, frequency, frequency, { gain: 0.11, decay: 0.16, send: 0.35, shape: 'sine' }));
  else if (cue.kind === 'ding') { tone(cue.t, 0.9, midi(88), midi(88), { gain: 0.07, decay: 0.35, send: 0.5 }); tone(cue.t + 0.06, 0.9, midi(93), midi(93), { gain: 0.06, decay: 0.35, send: 0.5 }); }
}

// Logo to the outro: the groove. Bars from the logo; drums from the phone on. The second cut has none.
if (!uiOnly) synthesizeGroove();
function synthesizeGroove() {
const grooveFrom = T.feed, grooveTo = T.outro;
for (let barStart = T.logo; barStart < T.logo2; barStart += bar) {
  const chord = chordAt(barStart + 0.01);
  const dreamy = barStart >= T.ai - 0.5 && barStart < T.update; // ИИ-мир: a softer, wider pad
  pad(barStart, barStart + bar + 0.05, chord.notes, { gain: dreamy ? 0.1 : 0.07, bright: dreamy ? 0.025 : 0.035 });
  if (barStart < grooveFrom - 0.01) continue;
  // Bass: the root an octave down in a driving eighth pattern, the 808 on the one and the «and» of two.
  const pattern = [1, 0, 1, 1, 0, 1, 1, 1];
  for (let step = 0; step < 8; step += 1) {
    const time = barStart + step * beat / 2;
    if (time >= grooveTo - 0.05) break;
    if (pattern[step]) bassNote(time, beat / 2 - 0.03, chord.root - 12 + (step === 7 ? 12 : 0));
  }
  if (barStart < grooveTo - 0.05) { sub808(barStart, beat * 1.4, chord.root - 12); sub808(barStart + beat * 1.5, beat * 1.2, chord.root - 12); }
  if (!dreamy) { stab(barStart, chord.notes.slice(0, 3)); stab(barStart + beat * 2.5, chord.notes.slice(0, 3), 0.04); }
}
for (let time = grooveFrom; time < grooveTo - 0.01; time += beat) {
  const inBar = Math.round((time - T.logo) / beat) % 4;
  const fill = time > T.ai - beat * 2 && time < T.ai + 0.05;
  if (!fill) kick(time);
  if (inBar === 1 || inBar === 3) clap(time);
  hat(time + beat / 2, { gain: 0.1 });
  hat(time, { gain: 0.06 });
  if (time >= T.grid) { hat(time + beat / 4, { gain: 0.045, pan: -0.3 }); hat(time + beat * 3 / 4, { gain: 0.05, pan: -0.3 }); }
  if (time >= T.steam) hat(time + beat / 2, { gain: 0.07, decay: 0.14, pan: 0.4 });
}
// Hat rolls into the big cuts
for (const cut of [T.grid, T.feedback, T.update, T.steam]) for (let index = 0; index < 6; index += 1) hat(cut - beat / 2 + index * beat / 12, { gain: 0.04 + index * 0.012, pan: 0.3 - index * 0.1 });
snareRoll(T.ai - beat * 2, T.ai - 0.04);
// A low pluck from the grid on: chord tones in eighths, an echo after each.
for (let time = T.grid; time < grooveTo - 0.01; time += beat / 2) {
  const step = Math.round((time - T.grid) / (beat / 2));
  const chord = chordAt(time + 0.001);
  const pattern = [0, 2, 1, 3, 2, 1, 3, 2];
  pluck(time, chord.notes[pattern[step % 8]], 0.07 + (step % 4 === 0 ? 0.02 : 0), step % 2 ? 0.35 : -0.35);
}
// The end: the last chord rings under the logo, a soft pluck answers the call.
pad(T.logo2, DURATION, [45, 57, 60, 64, 69], { gain: 0.09, bright: 0.035, send: 0.7 });
sub808(T.logo2, 2.4, 33, 0.5);
[0, 0.25, 0.5, 0.75].forEach((offset, index) => pluck(T.cta + offset, [64, 67, 69, 72][index], 0.08, index % 2 ? 0.3 : -0.3));
}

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
// The narrator (CUT=4): every line where it starts in the picture; the interface goes down to 40 % under him, with
// a quick attack and a slower release, so the clicks between his lines come back.
const voice = new Float32Array(N), under = new Float32Array(N).fill(1);
let voicePeak = 0, voiceSquares = 0, voiceCount = 0;
const NARRATOR = process.env.NARRATOR === '1';
if (CUT === '4' && existsSync(herePath(`out/vo-${LANG4}.json`))) {
  const { lines } = JSON.parse(await readFile(herePath(`out/vo-${LANG4}.json`), 'utf8'));
  for (const line of timeline.VOICE) {
    if (!lines[line.id]) continue;
    const wav = await readFile(herePath(`out/vo/${LANG4}/${line.id}.wav`));
    const start = at(line.at);
    for (let index = 0; 44 + index * 2 < wav.length; index += 1) if (start + index < N) voice[start + index] += wav.readInt16LE(44 + index * 2) / 32768;
  }
  let level = 0;
  const attack = Math.exp(-1 / (0.03 * SR)), release = Math.exp(-1 / (0.35 * SR));
  for (let index = 0; index < N; index += 1) {
    const on = Math.abs(voice[index]) > 0.02 ? 1 : 0;
    level = on > level ? on + (level - on) * attack : on + (level - on) * release;
    under[index] = 1 - 0.6 * Math.min(1, level * 1.6);
    voicePeak = Math.max(voicePeak, Math.abs(voice[index]));
    if (Math.abs(voice[index]) > 0.01) { voiceSquares += voice[index] * voice[index]; voiceCount += 1; }
  }
}
let peak = 0;
for (let index = 0; index < N; index += 1) {
  const t = index / SR;
  const fade = t > T.fade + 0.2 ? Math.max(0, 1 - (t - T.fade - 0.2) / (DURATION - T.fade - 0.2)) : 1;
  const fadeIn = Math.min(1, t / 0.01);
  if (uiOnly) {
    // The interface alone, clean: no saturation, a smooth fade at the end.
    L[index] = (L[index] + verbL[index] + echoL[index] * 0.5) * Math.pow(fade, 1.6) * fadeIn;
    R[index] = (R[index] + verbR[index] + echoR[index] * 0.5) * Math.pow(fade, 1.6) * fadeIn;
  } else {
    L[index] = Math.tanh((L[index] + verbL[index] + echoL[index] * 0.5) * 1.25) * fade * fadeIn;
    R[index] = Math.tanh((R[index] + verbR[index] + echoR[index] * 0.5) * 1.25) * fade * fadeIn;
  }
  peak = Math.max(peak, Math.abs(L[index]), Math.abs(R[index]));
}
const gain = (uiOnly ? 0.71 : 0.89) / peak; // about −3 dBFS for the interface alone, −1 dBFS for the score
// With the narrator: his voice in the middle, loud as in a short ad (about −16 dBFS while he speaks), his rare peaks
// rounded off by a soft limiter; the interface at −9 dBFS, ducked under him.
const limit = value => { const size = Math.abs(value); return size < 0.6 ? value : Math.sign(value) * (0.6 + 0.35 * Math.tanh((size - 0.6) / 0.35)); };
if (NARRATOR && voicePeak > 0) {
  const voiceGain = 0.16 / Math.sqrt(voiceSquares / voiceCount), uiGain = 0.36 / peak;
  for (let index = 0; index < N; index += 1) {
    const t = index / SR;
    const fade = t > T.fade + 0.2 ? Math.pow(Math.max(0, 1 - (t - T.fade - 0.2) / (DURATION - T.fade - 0.2)), 1.6) : 1;
    const spoken = limit(voice[index] * voiceGain) * fade;
    L[index] = (L[index] * uiGain * under[index] + spoken) / gain;
    R[index] = (R[index] * uiGain * under[index] + spoken) / gain;
  }
}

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
const musicFile = { 2: 'out/music-v2.wav', 3: 'out/music-v3.wav', 4: `out/music-v4-${LANG4}.wav` }[CUT] || 'out/music.wav';
await writeFile(herePath(musicFile), data);
// The narrator alone, on the same clock as the video, ready to lay over it in an editor: out/voice-v4-ru.wav (mono,
// about −16 dBFS while he speaks, the same level and limiter as the NARRATOR=1 mix).
if (voicePeak > 0) {
  const alone = Buffer.alloc(44 + N * 2);
  alone.write('RIFF', 0); alone.writeUInt32LE(36 + N * 2, 4); alone.write('WAVE', 8);
  alone.write('fmt ', 12); alone.writeUInt32LE(16, 16); alone.writeUInt16LE(1, 20); alone.writeUInt16LE(1, 22);
  alone.writeUInt32LE(SR, 24); alone.writeUInt32LE(SR * 2, 28); alone.writeUInt16LE(2, 32); alone.writeUInt16LE(16, 34);
  alone.write('data', 36); alone.writeUInt32LE(N * 2, 40);
  for (let index = 0; index < N; index += 1) alone.writeInt16LE(Math.round(Math.max(-1, Math.min(1, limit(voice[index] * 0.16 / Math.sqrt(voiceSquares / voiceCount)))) * 32767), 44 + index * 2);
  await writeFile(herePath(`out/voice-v4-${LANG4}.wav`), alone);
  console.log('voice alone:', `out/voice-v4-${LANG4}.wav`);
}
console.log('music:', musicFile, (N / SR).toFixed(1), 's, peak before gain', peak.toFixed(2), NARRATOR && voicePeak ? 'with the narrator' : '');
