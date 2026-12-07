// The fourth cut's narrator: a male voice from ElevenLabs reads every line of timeline4.js (VOICE, TEXT[lang].say or
// .voice), in Russian and in English, and each line is fitted into the time the picture gives it.
//   node voice4.mjs            both languages        LANG4=en node voice4.mjs   one of them
// The API key is read from the macOS Keychain, never from a file or the command line:
//   security add-generic-password -a "$USER" -s dotop-elevenlabs -w        (asks for the key)
// Writes out/vo/<lang>/<id>.wav (48 kHz mono, silence trimmed) and out/vo-<lang>.json { lang, voice, lines: { id: s } },
// which music.mjs lays on its own track (out/voice-v4-<lang>.wav), and out/dotop-trailer-v4-<lang>.srt, the same
// words as subtitles on the same seconds, for an editor. Lines already made with the same words and voice are kept
// (out/vo/<lang>/<id>.json), so a rerun costs nothing.
// VOICE_ID picks another voice (default: Brian, a deep, calm narrator from the ElevenLabs library). FORCE=1 records
// every line again (after moving to a paid plan, say: ElevenLabs gives commercial rights only to audio made on one).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { herePath } from './chrome.mjs';
import { VOICE, TEXT } from './timeline4.js';

const VOICE_ID = process.env.VOICE_ID || 'nPczCjzI2devNBz1zQrb';
const MODEL = 'eleven_multilingual_v2';
const SR = 48000;
const langs = process.env.LANG4 ? [process.env.LANG4 === 'en' ? 'en' : 'ru'] : ['ru', 'en'];

let key;
try { key = execFileSync('security', ['find-generic-password', '-s', 'dotop-elevenlabs', '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
catch { console.error('No ElevenLabs key in the Keychain. Add it with:\n  security add-generic-password -a "$USER" -s dotop-elevenlabs -w'); process.exit(1); }

async function speak(text, speed, context) {
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({
      text, model_id: MODEL, previous_text: context.previous, next_text: context.next,
      voice_settings: { stability: 0.55, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true, speed }
    })
  });
  if (!response.ok) throw new Error(`ElevenLabs ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return Buffer.from(await response.arrayBuffer());
}

// MP3 → 16-bit mono WAV at 48 kHz with afconvert (macOS), then the samples, the silence at both ends cut off.
async function decode(mp3, scratch) {
  await writeFile(`${scratch}.mp3`, mp3);
  execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEI16@${SR}`, '-c', '1', `${scratch}.mp3`, `${scratch}.wav`]);
  const wav = await readFile(`${scratch}.wav`);
  await rm(`${scratch}.mp3`); await rm(`${scratch}.wav`);
  let offset = 12, data = null;
  while (offset < wav.length - 8) {
    const id = wav.toString('ascii', offset, offset + 4), size = wav.readUInt32LE(offset + 4);
    if (id === 'data') { data = wav.subarray(offset + 8, offset + 8 + size); break; }
    offset += 8 + size + (size % 2);
  }
  const samples = new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length - (data.length % 2)));
  const loud = 32767 * Math.pow(10, -38 / 20);
  let first = 0, last = samples.length - 1;
  while (first < samples.length && Math.abs(samples[first]) < loud) first += 1;
  while (last > first && Math.abs(samples[last]) < loud) last -= 1;
  // Keep a breath of 20 ms before and 90 ms after, so the words are not clipped.
  return samples.slice(Math.max(0, first - SR * 0.02), Math.min(samples.length, last + SR * 0.09));
}

function wavOf(samples) {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + samples.length * 2, 4); data.write('WAVE', 8);
  data.write('fmt ', 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, index) => data.writeInt16LE(value, 44 + index * 2));
  return data;
}

for (const lang of langs) {
  const X = TEXT[lang];
  const dir = herePath(`out/vo/${lang}/`);
  await mkdir(dir, { recursive: true });
  const lines = {};
  const textOf = id => (X.say && X.say[id]) || X.voice[id];
  for (const [index, line] of VOICE.entries()) {
    const text = textOf(line.id);
    const context = { previous: index ? textOf(VOICE[index - 1].id) : undefined, next: VOICE[index + 1] ? textOf(VOICE[index + 1].id) : undefined };
    const metaFile = `${dir}${line.id}.json`, wavFile = `${dir}${line.id}.wav`;
    const meta = existsSync(metaFile) ? JSON.parse(await readFile(metaFile, 'utf8')) : null;
    const hash = createHash('sha1').update(JSON.stringify([text, VOICE_ID, MODEL, line.max])).digest('hex').slice(0, 12);
    if (!process.env.FORCE && meta && meta.hash === hash && existsSync(wavFile)) { lines[line.id] = meta.seconds; console.log(lang, line.id, 'kept', meta.seconds.toFixed(2), 's'); continue; }
    // First at a natural pace; if it runs past its time, again a little faster (ElevenLabs allows up to 1.2×).
    let speed = 1, samples = await decode(await speak(text, speed, context), `${dir}${line.id}.tmp`);
    for (let attempt = 0; attempt < 2 && samples.length / SR > line.max; attempt += 1) {
      speed = Math.min(1.2, speed * (samples.length / SR) / line.max * 1.03);
      samples = await decode(await speak(text, speed, context), `${dir}${line.id}.tmp`);
      if (speed >= 1.2) break;
    }
    const seconds = samples.length / SR;
    if (seconds > line.max + 0.05) console.warn(`  ${lang} ${line.id} is ${seconds.toFixed(2)} s, over its ${line.max} s`);
    await writeFile(wavFile, wavOf(samples));
    await writeFile(metaFile, JSON.stringify({ hash, text, speed, seconds }, null, 2));
    lines[line.id] = seconds;
    console.log(lang, line.id, `${seconds.toFixed(2)} s at ${speed.toFixed(2)}×`, text);
  }
  await writeFile(herePath(`out/vo-${lang}.json`), JSON.stringify({ lang, voice: VOICE_ID, model: MODEL, lines }, null, 2));
  // Subtitles for the editor: each line while it is said, a quarter of a second longer, never into the next one.
  const stamp = seconds => { const ms = Math.round(seconds * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  const srt = VOICE.map((line, index) => {
    const until = Math.min(line.at + lines[line.id] + 0.25, VOICE[index + 1] ? VOICE[index + 1].at - 0.05 : Infinity);
    return `${index + 1}\n${stamp(line.at)} --> ${stamp(until)}\n${X.voice[line.id]}\n`;
  }).join('\n');
  await writeFile(herePath(`out/dotop-trailer-v4-${lang}.srt`), srt);
  console.log('voice:', `out/vo-${lang}.json`);
}
