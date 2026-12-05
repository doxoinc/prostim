import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_VIDEO_QUALITY, VIDEO_QUALITIES, VIDEO_UPLOAD_LIMIT, allowedVideoQuality, avcProfile, durationText, videoBox, videoBytes, videoPlan } from '../src/compress.js';

const MB = 1024 * 1024;
const phone4k = { width: 2160, height: 3840, duration: 60, fps: 60, size: 800 * MB, container: '', codec: 'hevc', audioCodec: 'aac', hasAudio: true };

test('the qualities are SD, HD, Full HD and 2K, Full HD by default, 2K only with Plus, and a video may weigh up to 300 MB', () => {
  assert.deepEqual(VIDEO_QUALITIES, ['sd', 'hd', 'fhd', '2k']);
  assert.equal(DEFAULT_VIDEO_QUALITY, 'fhd');
  assert.equal(VIDEO_UPLOAD_LIMIT, 300 * MB);
  assert.equal(videoPlan(phone4k, { quality: 'nonsense' }).quality, 'fhd');
  assert.equal(allowedVideoQuality('2k', true), '2k');
  assert.equal(allowedVideoQuality('2k', false), 'fhd', 'without Plus 2K means Full HD');
  assert.equal(allowedVideoQuality('sd', false), 'sd');
  assert.equal(allowedVideoQuality('max', true), 'fhd', 'the old «Оригинал» is gone');
  assert.deepEqual(videoBox('2k'), { long: 2560, short: 1440, fps: 60, bitrate: Math.round(14_000_000 * Math.SQRT2) });
});

test('a 4K phone video at each quality: 480p and 720p at 30 fps, 1080p and 1440p keeping 60 fps — never 4K', () => {
  const sd = videoPlan(phone4k, { quality: 'sd' });
  assert.deepEqual([sd.width, sd.height, sd.fps, sd.bitrate], [480, 854, 30, 1_600_000]);
  assert.equal(sd.resample, true);
  const hd = videoPlan(phone4k, { quality: 'hd' });
  assert.deepEqual([hd.width, hd.height, hd.fps, hd.bitrate], [720, 1280, 30, 4_000_000]);
  const fhd = videoPlan(phone4k, { quality: 'fhd' });
  assert.deepEqual([fhd.width, fhd.height, fhd.fps], [1080, 1920, 60]);
  assert.equal(fhd.resample, false);
  assert.ok(fhd.bitrate > 11_000_000 && fhd.bitrate < 11_500_000, `1080p60 gets about 11.3 Mbit/s, not ${fhd.bitrate}`);
  const qhd = videoPlan(phone4k, { quality: '2k' });
  assert.deepEqual([qhd.width, qhd.height, qhd.fps], [1440, 2560, 60]);
  assert.equal(qhd.bitrate, Math.round(14_000_000 * Math.SQRT2));
  assert.equal(qhd.transcode, true);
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

test('a video within its quality goes up as it is; above it — in frame, bitrate or codec — it is compressed', () => {
  const ready = { width: 1080, height: 1920, duration: 30, fps: 30, size: 30 * MB, container: 'mp4', codec: 'avc', profile: 100, audioCodec: 'aac', hasAudio: true };
  assert.equal(videoPlan(ready, { quality: 'fhd' }).ready, true);
  assert.equal(videoBytes(ready, 'fhd'), ready.size);
  assert.equal(videoPlan(ready, { quality: 'sd' }).transcode, true, 'a lower quality compresses it');
  assert.equal(videoPlan(ready, { quality: '2k' }).ready, true, 'a smaller frame is never enlarged');
  const camera = { ...ready, size: 90 * MB }; // 25 Mbit/s straight from a camera
  assert.equal(videoPlan(camera, { quality: 'fhd' }).transcode, true);
  assert.equal(videoPlan(camera, { quality: '2k' }).transcode, true);
  const lively = { ...ready, size: 45 * MB }; // 12.6 Mbit/s
  assert.equal(videoPlan(lively, { quality: '2k' }).fits, false);
  assert.equal(videoPlan(lively, { quality: '2k', tolerance: 1.5 }).fits, true, 'the server allows a little more than the phone');
  assert.equal(avcProfile('avc1.64001f'), 100);
  assert.equal(avcProfile('avc1.6e0028'), 110);
  assert.equal(avcProfile('hvc1.2.4.L153'), 0);
  assert.equal(videoPlan({ ...ready, profile: 110 }, { quality: 'fhd' }).playable, false, 'High 10 does not play in browsers');
  const mov = videoPlan({ ...ready, container: '' }, { quality: 'fhd' });
  assert.deepEqual([mov.playable, mov.compatible, mov.fits, mov.ready], [true, false, true, false], 'a MOV only needs repacking');
});

test('a long video gets fewer bits and a smaller frame, and one that cannot fit says how long it may be', () => {
  const source = { width: 1080, height: 1920, duration: 600, fps: 30, size: 1200 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac', hasAudio: true };
  const long = videoPlan(source, { quality: 'fhd' });
  assert.equal(long.transcode, true);
  assert.deepEqual([long.width, long.height], [720, 1280]);
  assert.ok(((long.bitrate + long.audioBitrate) * 600) / 8 <= VIDEO_UPLOAD_LIMIT * 0.95);
  const qhd = videoPlan({ ...phone4k, duration: 180 }, { quality: '2k' });
  assert.deepEqual([qhd.width, qhd.height, qhd.fps], [1440, 2560, 30], 'three minutes of 2K drop to 30 fps before they lose pixels');
  const huge = videoPlan({ ...source, duration: 3 * 3600 }, { quality: 'fhd' });
  assert.equal(huge.tooLong, true);
  assert.equal(huge.transcode, false);
  assert.equal(videoBytes({ ...source, duration: 3 * 3600 }, 'sd'), null);
  assert.match(durationText(huge.maxSeconds), /^\d+ мин/);
});
