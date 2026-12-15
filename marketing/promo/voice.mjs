// The narrator with room to breathe: cuts the take (voice/vo.mp3) at the PAUSES of timeline.js — each cut sits in
// a silence between two sentences — and puts that many seconds of silence there, with a few milliseconds of fade on
// both sides of every cut so nothing clicks. The words themselves are untouched.
//   node voice.mjs → voice/vo-paced.wav (48 kHz, mono, 24-bit)
import { writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PAUSES, DURATION, paced, TAKE_END } from './timeline.js';

const here = path => fileURLToPath(new URL(path, import.meta.url));
const SR = 48000, FADE = Math.round(0.004 * SR);
const decoded = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', here('voice/vo.mp3'), '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1 << 30 });
if (decoded.status) throw new Error(`ffmpeg could not read voice/vo.mp3: ${decoded.stderr}`);
const take = new Float32Array(decoded.stdout.buffer, decoded.stdout.byteOffset, decoded.stdout.length / 4);

const out = new Float32Array(Math.ceil(DURATION * SR));
const cuts = [...PAUSES].sort((a, b) => a[0] - b[0]).map(([cut]) => Math.round(cut * SR));
let from = 0;
for (const cut of [...cuts, take.length]) {
  // The piece of the take from the last cut to this one, faded at both ends, placed where the film needs it.
  const at = Math.round(paced(from / SR + 1e-6) * SR);
  for (let i = from; i < Math.min(cut, take.length); i += 1) {
    const fade = Math.min(1, (i - from) / FADE, (cut - 1 - i) / FADE);
    if (at + i - from < out.length) out[at + i - from] = take[i] * (from === 0 ? Math.min(1, (cut - 1 - i) / FADE) : fade);
  }
  from = cut;
}

// 24-bit mono WAV.
const data = Buffer.alloc(44 + out.length * 3);
data.write('RIFF', 0); data.writeUInt32LE(36 + out.length * 3, 4); data.write('WAVE', 8); data.write('fmt ', 12);
data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(SR, 24);
data.writeUInt32LE(SR * 3, 28); data.writeUInt16LE(3, 32); data.writeUInt16LE(24, 34); data.write('data', 36); data.writeUInt32LE(out.length * 3, 40);
for (let i = 0; i < out.length; i += 1) data.writeIntLE(Math.round(Math.max(-1, Math.min(1, out[i])) * 8388607), 44 + i * 3, 3);
await writeFile(here('voice/vo-paced.wav'), data);
console.log(`voice/vo-paced.wav · ${(out.length / SR).toFixed(2)} s · ${PAUSES.length} pauses, +${(paced(TAKE_END) - TAKE_END).toFixed(2)} s`);
