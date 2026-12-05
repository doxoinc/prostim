import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_VIDEO_QUALITY, VIDEO_QUALITIES, VIDEO_UPLOAD_LIMIT, durationText, videoBytes, videoPlan } from '../src/compress.js';

const MB = 1024 * 1024;
const phone4k = { width: 2160, height: 3840, duration: 60, fps: 60, size: 800 * MB, container: '', codec: 'hevc', audioCodec: 'aac', hasAudio: true };

test('the qualities are SD, HD, Full HD and the original, Full HD by default, and a video may weigh up to 300 MB', () => {
  assert.deepEqual(VIDEO_QUALITIES, ['sd', 'hd', 'fhd', 'max']);
  assert.equal(DEFAULT_VIDEO_QUALITY, 'fhd');
  assert.equal(VIDEO_UPLOAD_LIMIT, 300 * MB);
  assert.equal(videoPlan(phone4k, { quality: 'nonsense' }).quality, 'fhd');
});

test('a 4K phone video at each quality: 480p, 720p at 30 fps, 1080p keeping 60 fps, and the original 4K', () => {
  const sd = videoPlan(phone4k, { quality: 'sd' });
  assert.deepEqual([sd.width, sd.height, sd.fps, sd.bitrate], [480, 854, 30, 1_600_000]);
  assert.equal(sd.resample, true);
  const hd = videoPlan(phone4k, { quality: 'hd' });
  assert.deepEqual([hd.width, hd.height, hd.fps, hd.bitrate], [720, 1280, 30, 4_000_000]);
  const fhd = videoPlan(phone4k, { quality: 'fhd' });
  assert.deepEqual([fhd.width, fhd.height, fhd.fps], [1080, 1920, 60]);
  assert.equal(fhd.resample, false);
  assert.ok(fhd.bitrate > 11_000_000 && fhd.bitrate < 11_500_000, `1080p60 gets about 11.3 Mbit/s, not ${fhd.bitrate}`);
  const max = videoPlan(phone4k, { quality: 'max' });
  assert.deepEqual([max.width, max.height, max.fps], [2160, 3840, 60]);
  assert.equal(max.transcode, true, 'HEVC does not play in every browser, so even the original becomes H.264');
  const sizes = VIDEO_QUALITIES.map(quality => videoBytes(phone4k, quality));
  assert.deepEqual([...sizes].sort((a, b) => a - b), sizes, 'each quality weighs more than the one before');
  assert.ok(sizes[2] > 75 * MB && sizes[2] < 90 * MB, `a minute of Full HD at 60 fps is about 82 MB, not ${(sizes[2] / MB).toFixed(1)}`);
});

test('a landscape video keeps its shape, a smaller frame gets fewer bits, and the iPhone encoder gets a fifth more', () => {
  const source = { width: 1280, height: 720, duration: 20, fps: 30, size: 30 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac', hasAudio: true };
  const plan = videoPlan(source, { quality: 'fhd' });
  assert.deepEqual([plan.width, plan.height], [1280, 720]);
  assert.ok(plan.bitrate > 4_000_000 && plan.bitrate < 5_000_000, String(plan.bitrate));
  assert.equal(plan.transcode, true, '12 Mbit/s is far above the target');
  const iphone = videoPlan({ ...source, baseline: true }, { quality: 'fhd' });
  assert.equal(iphone.bitrate, Math.round(plan.bitrate * 1.2));
});

test('a video close to its quality goes up as it is; the original keeps any H.264 file short of a raw bitrate', () => {
  const ready = { width: 1080, height: 1920, duration: 30, fps: 30, size: 30 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac', hasAudio: true };
  assert.equal(videoPlan(ready, { quality: 'fhd' }).ready, true);
  assert.equal(videoBytes(ready, 'fhd'), ready.size);
  assert.equal(videoPlan(ready, { quality: 'sd' }).transcode, true, 'a lower quality compresses it');
  const camera = { ...ready, size: 90 * MB }; // 25 Mbit/s straight from a camera
  assert.equal(videoPlan(camera, { quality: 'fhd' }).transcode, true);
  assert.equal(videoPlan(camera, { quality: 'max' }).ready, false, 'twice the target is the most the original keeps as it is');
  assert.equal(videoPlan({ ...camera, size: 50 * MB }, { quality: 'max' }).ready, true);
  assert.equal(videoPlan({ ...camera, size: 50 * MB, codec: 'hevc' }, { quality: 'max' }).ready, false);
});

test('a long video gets fewer bits and a smaller frame, and one that cannot fit says how long it may be', () => {
  const source = { width: 1080, height: 1920, duration: 600, fps: 30, size: 1200 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac', hasAudio: true };
  const long = videoPlan(source, { quality: 'fhd' });
  assert.equal(long.transcode, true);
  assert.deepEqual([long.width, long.height], [720, 1280]);
  assert.ok(((long.bitrate + long.audioBitrate) * 600) / 8 <= VIDEO_UPLOAD_LIMIT * 0.95);
  const fourK = videoPlan({ ...phone4k, duration: 120 }, { quality: 'max' });
  assert.deepEqual([fourK.width, fourK.height, fourK.fps], [2160, 3840, 30], 'two minutes of 4K drop to 30 fps before they lose pixels');
  const huge = videoPlan({ ...source, duration: 3 * 3600 }, { quality: 'fhd' });
  assert.equal(huge.tooLong, true);
  assert.equal(huge.transcode, false);
  assert.equal(videoBytes({ ...source, duration: 3 * 3600 }, 'sd'), null);
  assert.match(durationText(huge.maxSeconds), /^\d+ мин/);
});
