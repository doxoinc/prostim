import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVideoWorker, ffmpegArgs, moovFirst, probeVideoFile, videoWork } from '../server/video.mjs';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const clip = name => path.join(fixtures, name);
const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-hide_banner', '-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

test('the server reads a video’s frame, codecs and whether its index comes first', async () => {
  const small = await probeVideoFile(clip('clip-360p.mp4'));
  assert.deepEqual([small.width, small.height, small.fps, small.codec, small.profile, small.container, small.hasAudio, small.moovFirst], [640, 360, 30, 'avc', 100, 'mp4', false, true]);
  const mov = await probeVideoFile(clip('clip-360p.mov'));
  assert.deepEqual([mov.container, mov.audioCodec, mov.moovFirst], ['', 'aac', false], 'a MOV whose codecs say mp4a is still not MP4');
  assert.equal(await moovFirst(clip('clip-1440p.mp4')), true);
  assert.equal(await probeVideoFile(fileURLToPath(new URL('../package.json', import.meta.url))), null);
});

test('within the quality a video is kept, a MOV is repacked, a larger frame is compressed', async () => {
  const small = await probeVideoFile(clip('clip-360p.mp4'));
  const wide = await probeVideoFile(clip('clip-1440p.mp4'));
  const mov = await probeVideoFile(clip('clip-360p.mov'));
  assert.equal(videoWork(small, 'fhd').action, 'keep');
  assert.equal(videoWork(wide, '2k').action, 'keep');
  const squeeze = videoWork(wide, 'fhd');
  assert.deepEqual([squeeze.action, squeeze.big, squeeze.plan.width, squeeze.plan.height], ['transcode', true, 1920, 1080]);
  assert.equal(videoWork(mov, 'fhd').action, 'remux');
  const unknown = videoWork(null, 'hd');
  assert.deepEqual([unknown.action, unknown.box.long, unknown.box.short], ['transcode', 1280, 720], 'a file only ffmpeg reads is fitted into the quality');
  const raw = videoWork({ ...small, size: 60 * 1024 * 1024 }, 'fhd'); // 8 Mbit/s for 360p
  assert.equal(raw.action, 'transcode', 'a raw bitrate is compressed even within the frame');
  assert.equal(raw.big, false);
});

test('ffmpeg is asked for H.264 in MP4 with the index first, capped at the plan’s bitrate', async () => {
  const wide = await probeVideoFile(clip('clip-1440p.mp4'));
  const args = ffmpegArgs({ input: 'in', output: 'out', work: videoWork(wide, 'fhd'), source: wide });
  const value = name => args[args.indexOf(name) + 1];
  assert.match(value('-vf'), /^scale=1920:1080:/);
  assert.equal(value('-c:v'), 'libx264');
  assert.equal(value('-maxrate'), String(videoWork(wide, 'fhd').plan.bitrate));
  assert.equal(value('-c:a'), 'copy', 'AAC is kept as it is');
  assert.equal(value('-movflags'), '+faststart');
  assert.equal(value('-map_metadata'), '-1', 'no location or camera data is kept');
  const mov = await probeVideoFile(clip('clip-360p.mov'));
  const remux = ffmpegArgs({ input: 'in', output: 'out', work: videoWork(mov, 'fhd'), source: mov });
  assert.equal(remux[remux.indexOf('-c') + 1], 'copy');
  assert.equal(remux.includes('libx264'), false);
  const hdr = ffmpegArgs({ input: 'in', output: 'out', work: videoWork({ ...wide, codec: 'hevc', hdr: true }, 'fhd'), source: { ...wide, hdr: true }, zscale: true });
  assert.match(hdr[hdr.indexOf('-vf') + 1], /tonemap/, 'HDR is mapped to ordinary colours when zscale is there');
});

test('ffmpeg compresses a 1440p video to Full HD and repacks a MOV', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'video-'));
  try {
    const worker = createVideoWorker({ log: { warn() {} } });
    assert.equal(await worker.available(), true);
    const wide = await probeVideoFile(clip('clip-1440p.mp4'));
    let progress = 0;
    const result = await worker.process({ input: clip('clip-1440p.mp4'), output: path.join(dir, 'a.out'), work: videoWork(wide, 'fhd'), source: wide, onProgress: value => { progress = value; } });
    assert.deepEqual([result.width, result.height, result.codec, result.profile, result.audioCodec, result.container, result.moovFirst], [1920, 1080, 'avc', 100, 'aac', 'mp4', true]);
    assert.ok(progress > 0 && progress < 1);
    const mov = await probeVideoFile(clip('clip-360p.mov'));
    const repacked = await worker.process({ input: clip('clip-360p.mov'), output: path.join(dir, 'b.out'), work: videoWork(mov, 'fhd'), source: mov });
    assert.deepEqual([repacked.width, repacked.height, repacked.container, repacked.moovFirst], [640, 360, 'mp4', true]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('without ffmpeg the worker says so instead of failing later', async () => {
  const worker = createVideoWorker({ env: { FFMPEG: '/nonexistent/ffmpeg' }, log: { warn() {} } });
  assert.equal(await worker.available(), false);
  await assert.rejects(worker.process({ input: 'in', output: 'out', work: { action: 'remux' }, source: null }), /not available/);
});
