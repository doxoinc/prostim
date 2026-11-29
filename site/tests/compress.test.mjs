import test from 'node:test';
import assert from 'node:assert/strict';
import { VIDEO_UPLOAD_LIMIT, durationText, videoPlan } from '../src/compress.js';

const MB = 1024 * 1024;

test('a 4K phone video becomes 1080p at 30 fps, about 3.5 Mbit/s, so a minute fits in ~27 MB', () => {
  const plan = videoPlan({ width: 2160, height: 3840, duration: 60, fps: 60, size: 800 * MB, container: '', codec: 'hevc', audioCodec: 'aac', hasAudio: true });
  assert.equal(plan.transcode, true);
  assert.deepEqual([plan.width, plan.height], [1080, 1920]);
  assert.equal(plan.fps, 30);
  assert.equal(plan.resample, true);
  assert.equal(plan.bitrate, 3_500_000);
  const bytes = ((plan.bitrate + plan.audioBitrate) * 60) / 8;
  assert.ok(bytes < 28 * MB && bytes > 24 * MB, `${(bytes / MB).toFixed(1)} MB`);
});

test('a landscape video keeps its shape and a smaller frame gets fewer bits', () => {
  const plan = videoPlan({ width: 1280, height: 720, duration: 20, fps: 30, size: 30 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac', hasAudio: true });
  assert.deepEqual([plan.width, plan.height], [1280, 720]);
  assert.ok(plan.bitrate < 2_200_000 && plan.bitrate > 1_500_000, String(plan.bitrate));
  assert.equal(plan.transcode, true, '12 Mbit/s is far above the target');
});

test('a video already close to the target goes up as it is', () => {
  const plan = videoPlan({ width: 1080, height: 1920, duration: 30, fps: 30, size: 13 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac', hasAudio: true });
  assert.equal(plan.ready, true);
  assert.equal(plan.transcode, false);
});

test('a long video gets fewer bits, drops to 720p, and one that cannot fit says how long it may be', () => {
  const long = videoPlan({ width: 1080, height: 1920, duration: 240, fps: 30, size: 400 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac', hasAudio: true });
  assert.equal(long.transcode, true);
  assert.deepEqual([long.width, long.height], [720, 1280]);
  assert.ok(((long.bitrate + long.audioBitrate) * 240) / 8 <= VIDEO_UPLOAD_LIMIT * 0.95);
  const huge = videoPlan({ width: 1080, height: 1920, duration: 1200, fps: 30, size: 2000 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac', hasAudio: true });
  assert.equal(huge.tooLong, true);
  assert.equal(huge.transcode, false);
  assert.match(durationText(huge.maxSeconds), /^\d+ мин/);
});
