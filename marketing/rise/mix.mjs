// The narrator and the sound together, as loud as short videos are (−14 LUFS): the voice is levelled first, the effects
// go under it. Without a narrator the effects play alone. node mix.mjs → out/mix.wav
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = path => fileURLToPath(new URL(path, import.meta.url)), VOICE = -14.6, UNDER = 11.5; // LU; one voice in both channels measures 3 LU louder than alone
const run = args => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const loudness = path => { const text = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', here(path), '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr, tail = text.slice(text.lastIndexOf('Summary:')); return { i: Number(/I:\s+(-?[\d.]+)/.exec(tail)[1]), tp: Number(/Peak:\s+(-?[\d.]+)/.exec(tail)[1]) }; };
if (!['voice/take.wav', 'voice/take.mp3'].some(p => existsSync(here(p)))) { const { i } = loudness('out/sfx.wav'); run(['-i', here('out/sfx.wav'), '-af', `volume=${-16 - i}dB,alimiter=limit=0.8:attack=2:release=70:level=0`, '-ar', '48000', '-c:a', 'pcm_s24le', here('out/mix.wav')]); console.log('no narrator;', loudness('out/mix.wav')); process.exit(0); }
// Rumble out, the harsh top calmed, the loud and the quiet words brought together.
run(['-i', here('voice/voice.wav'), '-af', 'highpass=f=70,volume=14dB,acompressor=threshold=-24dB:ratio=3:attack=6:release=140:knee=6,equalizer=f=3200:t=q:w=1.1:g=1.5,volume=6dB,alimiter=limit=0.6:attack=3:release=80:level=0', '-c:a', 'pcm_s24le', here('out/voice-even.wav')]);
const voice = loudness('out/voice-even.wav'), effects = loudness('out/sfx.wav'), up = VOICE - voice.i - 3, down = VOICE - UNDER - effects.i;
run(['-i', here('out/voice-even.wav'), '-i', here('out/sfx.wav'), '-filter_complex', `[0:a]aresample=48000,pan=stereo|c0=c0|c1=c0,volume=${up}dB,apad[v];[1:a]volume=${down}dB[s];[v][s]amix=inputs=2:normalize=0:duration=shortest,alimiter=limit=0.8:attack=2:release=70:level=0[a]`, '-map', '[a]', '-c:a', 'pcm_s24le', here('out/mix.wav')]);
const mix = loudness('out/mix.wav'); console.log(`voice ${voice.i} → ${VOICE} LUFS, effects ${effects.i} → ${(VOICE - UNDER).toFixed(1)}; mix ${mix.i} LUFS, true peak ${mix.tp} dB`);
