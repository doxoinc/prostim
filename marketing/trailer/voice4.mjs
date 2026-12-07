// The fourth cut's narrator: a male voice from ElevenLabs reads every line of timeline4.js (VOICE, TEXT[lang].say or
// .voice), in Russian and in English, played up like a reels ad, and each line is fitted into the time the picture
// gives it. All the lines of a language are said in one take, one request, so the voice stays the same person from
// the first line to the last (each line on its own came back a different voice: higher, lower, brighter). The take
// comes with the time of every letter, which is where it is cut into lines. The model is Eleven v3, which takes an
// audio tag per line (VOICE[].tone, e.g. [excited]), at its «Natural» stability, 0.5; STABILITY=0 is the wilder
// «Creative», MODEL=eleven_multilingual_v2 the calmer older model. SEED picks another take of the same words.
//   node voice4.mjs            both languages        LANG4=en node voice4.mjs   one of them
// The API key is read from the macOS Keychain, never from a file or the command line:
//   security add-generic-password -a "$USER" -s dotop-elevenlabs -w        (asks for the key)
// Writes out/vo/<lang>/take.mp3 and take.json (the take and its letter times), out/vo/<lang>/<id>.wav (48 kHz mono,
// silence trimmed) and out/vo-<lang>.json { lang, voice, lines: { id: s } }, which music.mjs lays on its own track
// (out/voice-v4-<lang>.wav), and out/dotop-trailer-v4-<lang>.srt, the same words as subtitles on the same seconds,
// for an editor. A take made from the same words, voice and settings is kept, so a rerun costs nothing.
// VOICE_ID picks another voice (default: Brian, a deep narrator from the ElevenLabs library). FORCE=1 records the
// take again (after moving to a paid plan, say: ElevenLabs gives commercial rights only to audio made on one).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { herePath } from './chrome.mjs';
import { VOICE, TEXT } from './timeline4.js';

const VOICE_ID = process.env.VOICE_ID || 'nPczCjzI2devNBz1zQrb';
const MODEL = process.env.MODEL || 'eleven_v3';
const V3 = MODEL === 'eleven_v3';
const STABILITY = Number(process.env.STABILITY ?? 0.5);
const SEED = Number(process.env.SEED ?? 7);
const SR = 48000;
const langs = process.env.LANG4 ? [process.env.LANG4 === 'en' ? 'en' : 'ru'] : ['ru', 'en'];

let key;
try { key = execFileSync('security', ['find-generic-password', '-s', 'dotop-elevenlabs', '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
catch { console.error('No ElevenLabs key in the Keychain. Add it with:\n  security add-generic-password -a "$USER" -s dotop-elevenlabs -w'); process.exit(1); }

// The whole script in one take, with the start and end second of every character.
async function speak(text) {
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      text, model_id: MODEL, seed: SEED,
      voice_settings: V3
        ? { stability: STABILITY, similarity_boost: 0.8, speed: 1.08 }
        : { stability: STABILITY, similarity_boost: 0.8, style: 0.6, use_speaker_boost: true, speed: 1.08 }
    })
  });
  if (!response.ok) throw new Error(`ElevenLabs ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const { audio_base64: audio, alignment, normalized_alignment: normalized } = await response.json();
  return { mp3: Buffer.from(audio, 'base64'), alignment: alignment || normalized };
}

// The samples of a 16-bit mono WAV.
function samplesOf(wav) {
  let offset = 12, data = null;
  while (offset < wav.length - 8) {
    const id = wav.toString('ascii', offset, offset + 4), size = wav.readUInt32LE(offset + 4);
    if (id === 'data') { data = wav.subarray(offset + 8, offset + 8 + size); break; }
    offset += 8 + size + (size % 2);
  }
  return new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length - (data.length % 2)));
}

// MP3 → the samples of 16-bit mono at 48 kHz, with afconvert (macOS).
async function decode(mp3, scratch) {
  await writeFile(`${scratch}.mp3`, mp3);
  execFileSync('afconvert', ['-f', 'WAVE', '-d', `LEI16@${SR}`, '-c', '1', `${scratch}.mp3`, `${scratch}.wav`]);
  const samples = samplesOf(await readFile(`${scratch}.wav`));
  await rm(`${scratch}.mp3`); await rm(`${scratch}.wav`);
  return samples;
}

// The silence at both ends cut off, keeping a breath of 20 ms before and 90 ms after, so the words are not clipped.
function trim(samples) {
  const loud = 32767 * Math.pow(10, -38 / 20);
  let first = 0, last = samples.length - 1;
  while (first < samples.length && Math.abs(samples[first]) < loud) first += 1;
  while (last > first && Math.abs(samples[last]) < loud) last -= 1;
  return samples.slice(Math.max(0, first - SR * 0.02), Math.min(samples.length, last + SR * 0.09));
}

// Faster without a higher pitch (ffmpeg's atempo), for a line that runs past its time.
async function hurry(samples, factor, scratch) {
  await writeFile(`${scratch}-in.wav`, wavOf(samples));
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', `${scratch}-in.wav`, '-filter:a', `atempo=${factor.toFixed(4)}`, '-ar', String(SR), '-ac', '1', '-c:a', 'pcm_s16le', `${scratch}-out.wav`]);
  const faster = samplesOf(await readFile(`${scratch}-out.wav`));
  await rm(`${scratch}-in.wav`); await rm(`${scratch}-out.wav`);
  return faster;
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

// Where each line lies in the take, in seconds: its letters are looked up among the take's characters, ignoring
// case, spaces, punctuation and the tags, which the model may echo or drop.
function spans(alignment, texts) {
  const letter = /[\p{L}\p{N}]/u;
  const chars = alignment.characters, starts = alignment.character_start_times_seconds, ends = alignment.character_end_times_seconds;
  const where = [], letters = [];
  chars.forEach((char, index) => { if (letter.test(char)) { letters.push(char.toLowerCase()); where.push(index); } });
  const said = letters.join('');
  let cursor = 0;
  return texts.map(text => {
    const wanted = [...text].filter(char => letter.test(char)).join('').toLowerCase();
    const found = said.indexOf(wanted, cursor);
    if (found < 0) throw new Error(`the take does not have the line «${text}»`);
    cursor = found + wanted.length;
    return { start: starts[where[found]], end: ends[where[found + wanted.length - 1]] };
  });
}

// The quietest 20 ms between two seconds of the take: where it is cut.
function quietest(samples, from, to) {
  const size = Math.round(SR * 0.02), step = Math.round(SR * 0.005);
  let a = Math.max(0, Math.round(from * SR)), b = Math.min(samples.length - size, Math.round(to * SR));
  if (b <= a) return Math.round((from + to) / 2 * SR);
  let best = a, least = Infinity;
  for (let at = a; at <= b; at += step) {
    let sum = 0; for (let i = at; i < at + size; i += 4) sum += Math.abs(samples[i]);
    if (sum < least) { least = sum; best = at; }
  }
  return best + Math.round(size / 2);
}

for (const lang of langs) {
  const X = TEXT[lang];
  const dir = herePath(`out/vo/${lang}/`);
  await mkdir(dir, { recursive: true });
  const textOf = id => (X.say && X.say[id]) || X.voice[id];
  const texts = VOICE.map(line => textOf(line.id));
  // One paragraph per line, so the take breathes between them; v3 reads the tag as how to say the line.
  const script = VOICE.map((line, index) => (V3 && line.tone ? `[${line.tone}] ${texts[index]}` : texts[index])).join('\n\n');
  const hash = createHash('sha1').update(JSON.stringify([script, VOICE_ID, MODEL, STABILITY, SEED])).digest('hex').slice(0, 12);
  const takeFile = `${dir}take.json`, takeAudio = `${dir}take.mp3`;
  const kept = existsSync(takeFile) && existsSync(takeAudio) ? JSON.parse(await readFile(takeFile, 'utf8')) : null;
  let take;
  if (!process.env.FORCE && kept && kept.hash === hash) { take = { mp3: await readFile(takeAudio), alignment: kept.alignment }; console.log(lang, 'take kept'); }
  else {
    take = await speak(script);
    await writeFile(takeAudio, take.mp3);
    await writeFile(takeFile, JSON.stringify({ hash, script, voice: VOICE_ID, model: MODEL, stability: STABILITY, seed: SEED, alignment: take.alignment }));
    console.log(lang, 'take recorded', `${script.length} characters`);
  }
  const whole = await decode(take.mp3, `${dir}take.tmp`);
  const at = spans(take.alignment, texts);
  // Cut in the quietest moment between one line's last letter and the next one's first.
  const cuts = at.slice(0, -1).map((span, index) => quietest(whole, span.end, at[index + 1].start));
  const lines = {};
  for (const [index, line] of VOICE.entries()) {
    let samples = trim(whole.slice(index ? cuts[index - 1] : 0, cuts[index] ?? whole.length));
    // What runs past its time is sped up to fit, by at most a third.
    const speed = Math.min(1.35, samples.length / SR / line.max * 1.02);
    if (speed > 1) samples = await hurry(samples, speed, `${dir}${line.id}.tmp`);
    const seconds = samples.length / SR;
    if (seconds > line.max + 0.05) console.warn(`  ${lang} ${line.id} is ${seconds.toFixed(2)} s, over its ${line.max} s`);
    await writeFile(`${dir}${line.id}.wav`, wavOf(samples));
    await writeFile(`${dir}${line.id}.json`, JSON.stringify({ take: hash, text: texts[index], tone: line.tone, model: MODEL, speed: Math.max(1, speed), seconds }, null, 2));
    lines[line.id] = seconds;
    console.log(lang, line.id, `${seconds.toFixed(2)} s${speed > 1 ? ` sped up ${speed.toFixed(2)}×` : ''}`, `[${line.tone}]`, texts[index]);
  }
  await writeFile(herePath(`out/vo-${lang}.json`), JSON.stringify({ lang, voice: VOICE_ID, model: MODEL, take: hash, lines }, null, 2));
  // Subtitles for the editor: each line while it is said, a quarter of a second longer, never into the next one.
  const stamp = seconds => { const ms = Math.round(seconds * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  const srt = VOICE.map((line, index) => {
    const until = Math.min(line.at + lines[line.id] + 0.25, VOICE[index + 1] ? VOICE[index + 1].at - 0.05 : Infinity);
    return `${index + 1}\n${stamp(line.at)} --> ${stamp(until)}\n${X.voice[line.id]}\n`;
  }).join('\n');
  await writeFile(herePath(`out/dotop-trailer-v4-${lang}.srt`), srt);
  console.log('voice:', `out/vo-${lang}.json`);
}
