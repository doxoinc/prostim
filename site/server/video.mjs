// The server's half of the video pipeline, the way TikTok treats uploads: every video is checked once it has arrived,
// and whatever is above the quality its author picked (and may pick: 2K is Plus) is compressed here with ffmpeg
// before it joins the uploads — a 4K original from a browser that could not compress it, HEVC from an iPhone, a
// camera's raw bitrate. A MOV or a file with its index at the end is only repacked. Most videos arrive already
// compressed by the phone (src/compress.js, the same plan) and go in untouched.
import { execFile, spawn } from 'node:child_process';
import { open, stat, unlink } from 'node:fs/promises';
import os from 'node:os';
import { promisify } from 'node:util';
import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny';
import { VIDEO_UPLOAD_LIMIT, durationText, readTracks, videoBox, videoPlan } from '../src/compress.js';

const run = promisify(execFile);
// A video the phone has just compressed may come out a little above its bitrate (and Safari's needs a fifth more):
// the server lets it through rather than compress it a second time.
const SERVER_TOLERANCE = 1.5;

// The video's frame, length and codecs, read without decoding it; null when it cannot be read.
export async function probeVideoFile(file) {
  const input = new Input({ source: new FilePathSource(file), formats: ALL_FORMATS });
  try {
    const { size } = await stat(file);
    const tracks = await readTracks(input, size, false);
    return tracks ? { ...tracks.source, moovFirst: await moovFirst(file) } : null;
  } catch {
    return null;
  } finally {
    input.dispose?.();
  }
}

// Whether an MP4's index (moov) comes before the frames (mdat), so playback starts before the file has loaded.
export async function moovFirst(file) {
  const handle = await open(file, 'r');
  try {
    const { size } = await handle.stat();
    const head = Buffer.alloc(16);
    let offset = 0;
    for (let step = 0; step < 64 && offset + 8 <= size; step += 1) {
      await handle.read(head, 0, 16, offset);
      const type = head.toString('latin1', 4, 8);
      if (type === 'moov') return true;
      if (type === 'mdat') return false;
      let length = head.readUInt32BE(0);
      if (length === 1) length = Number(head.readBigUInt64BE(8));
      if (length < 8) return false;
      offset += length;
    }
    return false;
  } finally {
    await handle.close();
  }
}

// What the server does with a video at a quality: 'keep' it, 'remux' it into MP4 with the index first, 'transcode' it
// to the plan, or 'reject' it (too long to fit at any bitrate). A video Mediabunny cannot read goes to ffmpeg, which
// reads more formats. big: the frame is larger than the quality allows (without ffmpeg such a video is refused).
export function videoWork(source, quality, limit = VIDEO_UPLOAD_LIMIT) {
  if (!source) return { action: 'transcode', plan: null, box: videoBox(quality), big: true };
  const plan = videoPlan(source, { quality, limit, tolerance: SERVER_TOLERANCE });
  const big = Math.min(plan.width, plan.height) < Math.min(source.width, source.height);
  if (plan.playable && plan.fits) return { action: source.container === 'mp4' && source.moovFirst ? 'keep' : 'remux', plan, big: false };
  if (plan.tooLong) return { action: 'reject', plan, big, error: `Видео длиннее ${durationText(plan.maxSeconds)} не помещается даже сжатым — обрежь его или дай ссылку на YouTube` };
  return { action: 'transcode', plan, big };
}

// The ffmpeg arguments for a job. Without a plan (a file only ffmpeg reads) the frame is fitted into the quality's.
export function ffmpegArgs({ input, output, work, source, zscale = false }) {
  const args = ['-hide_banner', '-nostdin', '-y', '-i', input, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn', '-map_metadata', '-1'];
  if (work.action === 'remux') return [...args, '-c', 'copy', '-movflags', '+faststart', '-f', 'mp4', '-progress', 'pipe:1', '-nostats', output];
  const plan = work.plan;
  const filters = [];
  if (plan) {
    filters.push(`scale=${plan.width}:${plan.height}:flags=bicubic`);
    if (plan.resample) filters.push(`fps=${plan.fps}`);
  } else {
    const { long, short } = work.box;
    filters.push(`scale='min(iw,if(gte(iw,ih),${long},${short}))':'min(ih,if(gte(iw,ih),${short},${long}))':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=bicubic`);
  }
  // HDR from an iPhone is mapped to ordinary colours when this ffmpeg can (zscale); otherwise it is only made 8-bit.
  const hdr = source?.hdr && zscale;
  if (hdr) filters.push('zscale=t=linear:npl=100', 'format=gbrpf32le', 'zscale=p=bt709', 'tonemap=tonemap=hable:desat=0', 'zscale=t=bt709:m=bt709:r=tv');
  filters.push('format=yuv420p');
  const bitrate = plan ? plan.bitrate : work.box.bitrate;
  const fps = plan?.fps || 30;
  args.push('-vf', filters.join(','), '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-crf', '21',
    '-maxrate', String(bitrate), '-bufsize', String(bitrate * 2), '-g', String(Math.round(fps * 2)), '-threads', '2');
  if (!plan) args.push('-fpsmax', String(work.box.fps));
  if (hdr) args.push('-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709');
  if (source?.audioCodec === 'aac') args.push('-c:a', 'copy');
  else args.push('-c:a', 'aac', '-b:a', String(plan?.audioBitrate || 128_000), '-ac', '2');
  return [...args, '-movflags', '+faststart', '-f', 'mp4', '-progress', 'pipe:1', '-nostats', output];
}

// ffmpeg on this machine: FFMPEG in the environment, or ffmpeg on the PATH. Jobs run one at a time at a lower
// priority, so the site stays quick while a video is compressed.
export function createVideoWorker({ env = process.env, log = console } = {}) {
  const binary = env.FFMPEG || 'ffmpeg';
  let ready = null;
  let queue = Promise.resolve();
  const check = () => (ready ||= (async () => {
    try {
      await run(binary, ['-hide_banner', '-version'], { timeout: 10000 });
      const { stdout } = await run(binary, ['-hide_banner', '-filters'], { timeout: 10000, maxBuffer: 4 * 1024 * 1024 });
      return { ok: true, zscale: /\szscale\s/.test(stdout) };
    } catch (error) {
      log.warn?.(`ffmpeg is not available (${binary}): ${error.code || error.message} — videos above their quality are refused, others are kept as they are`);
      return { ok: false, zscale: false };
    }
  })());

  function encode({ input, output, work, source, onProgress }) {
    return check().then(({ ok, zscale }) => new Promise((resolve, reject) => {
      if (!ok) return reject(new Error('ffmpeg is not available'));
      const child = spawn(binary, ffmpegArgs({ input, output, work, source, zscale }), { stdio: ['ignore', 'pipe', 'pipe'] });
      try { os.setPriority(child.pid, 10); } catch {}
      const duration = Math.max(0.1, Number(source?.duration) || 0);
      const limit = setTimeout(() => child.kill('SIGKILL'), Math.max(10 * 60, duration * 30) * 1000);
      let errors = '';
      let pending = '';
      child.stdout.on('data', chunk => {
        pending += chunk;
        const lines = pending.split('\n');
        pending = lines.pop();
        for (const line of lines) {
          const match = /^out_time_us=(\d+)/.exec(line);
          if (match && source?.duration) onProgress?.(Math.min(0.99, Number(match[1]) / 1e6 / duration));
        }
      });
      child.stderr.on('data', chunk => { errors = (errors + chunk).slice(-4000); });
      child.on('error', error => { clearTimeout(limit); reject(error); });
      child.on('close', code => {
        clearTimeout(limit);
        if (code === 0) return resolve();
        reject(new Error(`ffmpeg ${code === null ? 'was stopped' : `exited with ${code}`}: ${errors.trim().split('\n').slice(-3).join(' | ')}`));
      });
    }));
  }

  return {
    available: async () => (await check()).ok,
    // Queued: the job starts after the ones before it. The output is checked to be a readable video.
    process(job) {
      const task = queue.then(async () => {
        await encode(job);
        const result = await probeVideoFile(job.output);
        if (!result) {
          await unlink(job.output).catch(() => {});
          throw new Error('ffmpeg wrote an unreadable file');
        }
        return result;
      });
      queue = task.catch(() => {});
      return task;
    }
  };
}
