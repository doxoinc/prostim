// Videos are compressed on the device before upload, the way the TikTok, Reels and Shorts apps do it:
// H.264 and AAC in MP4 with the index at the start (it starts playing before it has fully loaded), at most
// 1080 pixels on the short side and 1920 on the long one, at most 30 frames a second, about 3.5 Mbit/s for
// 1080p and less for smaller frames, AAC at 128 kbit/s. A minute of 4K from a phone (hundreds of MB)
// becomes about 25–30 MB and looks the same on a phone screen. The browser does the work with WebCodecs
// (Mediabunny, served from /vendor/mediabunny.mjs); without it the file goes up as it is.

export const VIDEO_UPLOAD_LIMIT = 40 * 1024 * 1024; // the server's limit for one video
export const videoTarget = { long: 1920, short: 1080, fps: 30, bitrate: 3_500_000, lowShort: 720, lowLong: 1280, lowBitrate: 1_400_000, minBitrate: 700_000, audio: 128_000 };

const evenSize = value => Math.max(2, Math.round(value / 2) * 2);
const FILL = 0.94; // room for the MP4 boxes around the frames

function frameFor(width, height, long, short) {
  const scale = width && height ? Math.min(1, long / Math.max(width, height), short / Math.min(width, height)) : 1;
  return { scale, width: evenSize(width * scale), height: evenSize(height * scale) };
}

function bitrateFor(width, height, fps) {
  const pixels = (width * height) / (1920 * 1080);
  return Math.round(videoTarget.bitrate * Math.pow(Math.min(1, pixels), 0.75) * Math.sqrt(Math.min(1, fps / 30)));
}

// What to do with a video: its frame, frame rate and bitrate after compression, whether it is already
// small enough to upload as it is, and whether it is too long to fit the server's limit at all.
// source: { width, height (as displayed), duration (s), fps, size (bytes), container, codec, audioCodec, hasAudio }
export function videoPlan(source, limit = VIDEO_UPLOAD_LIMIT) {
  const width = Number(source.width) || 0;
  const height = Number(source.height) || 0;
  const duration = Math.max(0.1, Number(source.duration) || 0);
  const inputFps = Number(source.fps) || 0;
  const fps = inputFps ? Math.min(videoTarget.fps, Math.round(inputFps)) : videoTarget.fps;
  const audioBitrate = source.hasAudio === false ? 0 : videoTarget.audio;
  const budget = Math.floor((limit * FILL * 8) / duration) - audioBitrate;
  let frame = frameFor(width, height, videoTarget.long, videoTarget.short);
  let bitrate = bitrateFor(frame.width, frame.height, fps);
  // A long video gets fewer bits per second; below what 1080p needs to stay sharp, a 720p frame looks better.
  if (budget < bitrate && budget < videoTarget.lowBitrate && Math.min(frame.width, frame.height) > videoTarget.lowShort) {
    frame = frameFor(width, height, videoTarget.lowLong, videoTarget.lowShort);
    bitrate = Math.min(bitrateFor(frame.width, frame.height, fps), budget);
  } else bitrate = Math.min(bitrate, budget);
  const maxSeconds = Math.floor((limit * FILL * 8) / (videoTarget.minBitrate + audioBitrate));
  const tooLong = bitrate < videoTarget.minBitrate;
  const size = Number(source.size) || 0;
  // Already close to our target (a phone's «high efficiency» off, an editor's export): upload as it is.
  const ready = source.container === 'mp4' && source.codec === 'avc' && (!source.hasAudio || source.audioCodec === 'aac')
    && frame.scale === 1 && inputFps <= videoTarget.fps + 1 && size > 0 && size <= limit
    && (size * 8) / duration <= (bitrate + audioBitrate) * 1.25;
  return { transcode: !ready && !tooLong, ready, tooLong, maxSeconds, width: frame.width, height: frame.height, fps, resample: inputFps > videoTarget.fps + 1, bitrate: Math.max(0, bitrate), audioBitrate };
}

export function durationText(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes >= 1 ? `${minutes} мин${seconds % 60 >= 30 ? ' 30 с' : ''}` : `${seconds} с`;
}

let mediabunnyLoad = null;
const loadMediabunny = () => (mediabunnyLoad ||= import('/vendor/mediabunny.mjs').catch(error => { mediabunnyLoad = null; throw error; }));

export const canCompressVideo = () => typeof VideoEncoder === 'function' && typeof VideoDecoder === 'function';

// Compresses a picked video. Returns { blob, compressed, from, to } — the original file when the browser
// cannot compress it or it is already small. holder.cancel() stops a running compression.
// Throws only for a video that cannot fit the server's limit even compressed.
export async function compressVideo(file, { onProgress = null, limit = VIDEO_UPLOAD_LIMIT, holder = null } = {}) {
  const asIs = reason => ({ blob: file, compressed: false, reason, from: file.size, to: file.size });
  if (!canCompressVideo()) return asIs('unsupported');
  let mb;
  try { mb = await loadMediabunny(); } catch { return asIs('unsupported'); }
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) return asIs('no-video');
    const audio = await input.getPrimaryAudioTrack();
    const [duration, metrics, mime, codec, audioCodec, width, height] = await Promise.all([
      input.computeDuration(), video.computeFrameRateMetrics().catch(() => null), input.getMimeType().catch(() => ''),
      video.getCodec(), audio ? audio.getCodec() : null, video.getDisplayWidth(), video.getDisplayHeight()
    ]);
    const plan = videoPlan({ width, height, duration, fps: metrics?.averageFrameRate, size: file.size, container: /mp4/.test(mime) ? 'mp4' : '', codec, audioCodec, hasAudio: Boolean(audio) }, limit);
    if (plan.tooLong) {
      const error = new Error(`Видео длиннее ${durationText(plan.maxSeconds)} не помещается даже сжатым — обрежь его или дай ссылку на YouTube`);
      error.final = true;
      throw error;
    }
    if (!plan.transcode) return asIs('ready');
    // ProRes (an editor's or an iPhone Pro's master copy) the browser usually cannot read; the person is told what to do.
    if (codec === 'prores' && !(await video.canDecode())) return asIs('prores');
    if (!(await video.canDecode()) || !(await mb.canEncodeVideo('avc', { width: plan.width, height: plan.height, bitrate: plan.bitrate, frameRate: plan.fps }))) return asIs('unsupported');
    let audioOptions;
    if (audio) {
      if (!(await audio.canDecode())) return asIs('unsupported');
      // AAC is kept as it is when it is already AAC; otherwise encoded anew. Without an encoder the sound
      // would be lost, so the file goes up uncompressed instead.
      if (audioCodec === 'aac') audioOptions = { codec: 'aac' };
      else if (await mb.canEncodeAudio('aac', { bitrate: plan.audioBitrate })) audioOptions = { codec: 'aac', bitrate: plan.audioBitrate };
      else if (await mb.canEncodeAudio('opus', { bitrate: plan.audioBitrate })) audioOptions = { codec: 'opus', bitrate: plan.audioBitrate };
      else return asIs('unsupported');
    }
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() });
    const conversion = await mb.Conversion.init({
      input, output, tracks: 'primary',
      video: { codec: 'avc', width: plan.width, height: plan.height, fit: 'contain', bitrate: plan.bitrate, keyFrameInterval: 2, forceTranscode: true, ...(plan.resample ? { frameRate: plan.fps } : {}) },
      ...(audioOptions ? { audio: audioOptions } : {})
    });
    if (!conversion.isValid) return asIs('unsupported');
    if (holder) holder.cancel = () => conversion.cancel().catch(() => {});
    conversion.onProgress = progress => onProgress?.(Math.max(0, Math.min(1, progress)));
    await conversion.execute();
    const buffer = output.target.buffer;
    if (!buffer) return asIs('unsupported');
    const blob = new Blob([buffer], { type: 'video/mp4' });
    if (blob.size >= file.size && file.size <= limit) return asIs('ready');
    return { blob, compressed: true, reason: 'compressed', from: file.size, to: blob.size, width: plan.width, height: plan.height };
  } catch (error) {
    if (error?.final) throw error;
    if (holder?.cancelled) throw Object.assign(new Error('Загрузка отменена'), { final: true });
    return asIs('failed');
  } finally {
    if (holder) holder.cancel = null;
    input.dispose?.();
  }
}
