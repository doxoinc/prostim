// The narrator's take → voice/voice.wav and voice/clock.json. voice/take.mp3 (or .wav) and voice/words.txt («start end word|…»)
// come from ElevenLabs; without them the clock is a guess, for the scenes to be built on. node voice.mjs
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { FPS, LEAD, TAIL, SCRIPT, SHOTS } from './timeline.js';
const here = path => fileURLToPath(new URL(path, import.meta.url)), RATE = 48000, TEMPO = 1.08; // the take, a little brisker
const phrases = {}; let frames;
const TAKE = ['voice/take.wav', 'voice/take.mp3'].map(here).find(p => existsSync(p));
if (!TAKE) { // a brisk narrator, by the length of the words
  let at = LEAD; for (const [id, text, air] of SCRIPT) { phrases[id] = text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).map(word => { const plain = word.replace(/[^\p{L}\p{N}]/gu, ''), start = at, end = start + 0.1 + plain.length * 0.05; at = end + 0.05; return { word: plain, start: +start.toFixed(3), end: +end.toFixed(3) }; }); at += air; }
  frames = Math.round((phrases[SCRIPT.at(-1)[0]].at(-1).end + TAIL) * FPS);
} else {
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', TAKE, '-af', `atempo=${TEMPO}`, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const take = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const words = (await readFile(here('voice/words.txt'), 'utf8')).trim().split('|').map(item => { const [start, end, ...word] = item.trim().split(' '); return { start: Number(start) / TEMPO, end: Number(end) / TEMPO, word: word.join(' ') }; });
const plain = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const power = (t, w = 0.006) => { let e = 0; for (let i = Math.round((t - w) * RATE); i < (t + w) * RATE; i += 1) e += (take[i] || 0) ** 2; return 10 * Math.log10(e / (2 * w * RATE) + 1e-12); };
// The quietest place between two phrases: the recogniser's borders are only a hint.
const quiet = (from, to) => { let best = [Infinity, from]; for (let t = from; t <= to; t += 0.002) { const e = power(t); if (e < best[0]) best = [e, t]; } return best; };
let n = 0; const groups = SCRIPT.map(([id, text, air]) => ({ id, air, list: text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).map(word => { const w = words[n]; n += 1; if (!w || plain(w.word) !== plain(word)) throw new Error(`the take says «${w?.word}» where the script says «${word}»`); return w; }) }));
if (n !== words.length) throw new Error('the take is longer than the script');
const cuts = groups.slice(1).map((g, i) => quiet(groups[i].list.at(-1).end - 0.1, g.list[0].start + 0.06));
// The narrator's own silences go: the pause after a phrase is the script's `air`, all of it. Words said in one breath
// (no silence at the cut) stay together.
const LOUD = -44, placed = []; let at = LEAD - 0.04;
groups.forEach((g, i) => {
  let from = i ? cuts[i - 1][1] : 0.02, to = i < cuts.length ? cuts[i][1] : take.length / RATE; const joined = i < cuts.length && cuts[i][0] > -37;
  if (!i || cuts[i - 1][0] <= -37) { let t = from; while (t < to && power(t, 0.01) < LOUD) t += 0.004; from = Math.max(from, t - 0.04); }
  if (!joined) { let t = to; while (t > from && power(t, 0.01) < LOUD) t -= 0.004; to = Math.min(to, t + 0.07); }
  const start = at, shift = start - from; placed.push({ from, to, start, soft: !joined && i < cuts.length && cuts[i][0] > -50 });
  phrases[g.id] = g.list.map(w => ({ word: w.word, start: +(Math.max(from, w.start) + shift).toFixed(3), end: +(Math.min(to, w.end) + shift).toFixed(3) }));
  at = start + to - from + (joined ? 0 : Math.max(0, g.air - 0.07));
});
const last = phrases[SCRIPT.at(-1)[0]].at(-1).end; frames = Math.round((last + TAIL) * FPS);
const out = new Float32Array(Math.ceil(frames / FPS * RATE)), fade = Math.round(0.007 * RATE);
for (const { from, to, start, soft } of placed) { const a = Math.round(from * RATE), b = Math.round(to * RATE), o = Math.round(start * RATE); for (let i = a; i < b; i += 1) if (o + i - a < out.length) out[o + i - a] += (take[i] || 0) * Math.min(1, (i - a) / fade, (b - i) / (soft ? fade * 4 : fade)); }
await writeFile(here('voice/voice.f32'), Buffer.from(out.buffer));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', here('voice/voice.f32'), '-c:a', 'pcm_s24le', here('voice/voice.wav')]); await rm(here('voice/voice.f32'));
console.log('cuts, dB:', cuts.map((c, i) => `${groups[i].id}:${c[0].toFixed(0)}`).join(' '));
}
const starts = SHOTS.map(([, phrase, before]) => (phrase ? Math.round((phrases[phrase][0].start - before) * FPS) : 0));
const shots = Object.fromEntries(SHOTS.map(([id], i) => [id, { from: starts[i], to: (starts[i + 1] ?? frames) }]));
await writeFile(here('voice/clock.json'), JSON.stringify({ fps: FPS, frames, duration: frames / FPS, phrases, shots }, null, 1));
console.log(`${(frames / FPS).toFixed(2)} s, ${frames} frames;`, Object.entries(shots).map(([k, s]) => `${k} ${(s.from / FPS).toFixed(2)} (${s.to - s.from}f)`).join(', '));
