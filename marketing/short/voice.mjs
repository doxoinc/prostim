// The narrator's one take, cut between phrases and given air where a scene needs it. Takes voice/take.mp3 and the words'
// times that ElevenLabs returns with it (voice/words.txt), writes voice/voice.wav and voice/phrases.json for the clock.
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { DRAFT } from './timeline.js';
const here = path => fileURLToPath(new URL(path, import.meta.url)), RATE = 48000;
const LEAD = 0.4; // before the first word
// Seconds added after a phrase, on top of the narrator's own pause.
const AIR = { online: 0.15, silence: 0.6, look: 0.15, this: 0.45, swipe: 0.15, nostore: 0.45, broke: 0.2, press: 0.25, record: 0.55, ai: 0.1, finds: 0.25, fixes: 0.25, builds: 0.3, phone: 0.15, nopc: 0.5, all: 0.35, reward: 0.5, play: 0.25, hint: 0.25, back: 0.15, higher: 0.45, dot: 0.2, top: 0.45, name: 0.2 };
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', here('voice/take.mp3'), '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const take = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const words = (await readFile(here('voice/words.txt'), 'utf8')).trim().split('|').map(item => { const [start, end, ...word] = item.trim().split(' '); return { start: Number(start), end: Number(end), word: word.join(' ') }; });
const plain = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// The quietest 12 ms between two phrases: the place to cut.
const quiet = (from, to) => { let best = [Infinity, (from + to) / 2]; for (let t = from; t <= to; t += 0.002) { let e = 0; for (let i = Math.round((t - 0.006) * RATE); i < (t + 0.006) * RATE; i += 1) e += (take[i] || 0) ** 2; if (e < best[0]) best = [e, t]; } return best; };
const groups = []; let n = 0;
for (const [id, text] of DRAFT) { const list = text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).map(word => { const w = words[n]; n += 1; if (!w || plain(w.word) !== plain(word)) throw new Error(`the take says «${w?.word}» where the script says «${word}»`); return w; }); groups.push({ id, list }); }
if (n !== words.length) throw new Error('the take is longer than the script');
const cuts = groups.slice(1).map((g, i) => { const [e, t] = quiet(groups[i].list.at(-1).end - 0.03, g.list[0].start + 0.03); return { t, db: 10 * Math.log10(e / (0.012 * RATE) + 1e-12) }; });
const parts = groups.map((g, i) => ({ ...g, from: i ? cuts[i - 1].t : 0, to: i < cuts.length ? cuts[i].t : take.length / RATE }));
// A phrase said softer than the others comes most of the way up to them, so that none is lost on a phone's speaker.
const level = part => { let e = 0, k = 0; for (let i = Math.round(part.list[0].start * RATE); i < part.list.at(-1).end * RATE; i += 1) { e += (take[i] || 0) ** 2; k += 1; } return 10 * Math.log10(e / k); };
const usual = parts.map(level).sort((a, b) => a - b)[Math.floor(parts.length / 2)];
let at = LEAD; const phrases = {}, placed = [];
for (const part of parts) { const shift = at - part.from; placed.push({ part, at, gain: 10 ** (Math.max(-5, Math.min(5, (usual - level(part)) * 0.75)) / 20) }); phrases[part.id] = part.list.map(w => [Number((w.start + shift).toFixed(3)), Number((w.end + shift).toFixed(3))]); at += part.to - part.from + (AIR[part.id] || 0); }
const out = new Float32Array(Math.ceil((at + 0.5) * RATE)), fade = Math.round(0.006 * RATE);
for (const { part, at: start, gain } of placed) { const a = Math.round(part.from * RATE), b = Math.round(part.to * RATE), o = Math.round(start * RATE); for (let i = a; i < b; i += 1) out[o + i - a] += (take[i] || 0) * gain * Math.min(1, (i - a) / fade, (b - i) / fade); }
await writeFile(here('voice/phrases.json'), JSON.stringify(phrases, null, 1));
await writeFile(here('voice/voice.f32'), Buffer.from(out.buffer));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', here('voice/voice.f32'), '-c:a', 'pcm_s24le', here('voice/voice.wav')]); execFileSync('rm', [here('voice/voice.f32')]);
console.log('voice', at.toFixed(2), 's; loudest cut', Math.max(...cuts.map(c => c.db)).toFixed(1), 'dB;', cuts.map((c, i) => `${groups[i].id}:${c.db.toFixed(0)}`).join(' '));
