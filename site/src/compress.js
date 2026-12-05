// Videos are compressed on the device before upload, the way the TikTok, Reels and Telegram apps do it: H.264 and
// AAC in MP4 with the index at the start (it starts playing before it has fully loaded). The author picks the
// quality, like in Telegram: SD 480p, HD 720p, Full HD 1080p (the default) or 2K 1440p with Plus — the largest frame
// the site keeps, so a 4K original never stays on the server. Bitrates follow what YouTube asks of uploads (8 Mbit/s
// for 1080p at 30 fps), so a picture stays sharp on a phone held close. The browser does the work with WebCodecs
// (Mediabunny, served from /vendor/mediabunny.mjs); without it the file goes up as it is. Either way the server
// checks the video it gets with the same plan and compresses whatever is above the quality (server/video.mjs).

export const VIDEO_UPLOAD_LIMIT = 300 * 1024 * 1024; // the server's limit for one video (uploaded in parts)
export const VIDEO_QUALITIES = ['sd', 'hd', 'fhd', '2k'];
export const DEFAULT_VIDEO_QUALITY = 'fhd';

// The ladder of frames, largest first: the short and the long side, and the bitrate a full frame needs at 30 fps.
const RUNGS = [
  { short: 1440, long: 2560, bitrate: 14_000_000 },
  { short: 1080, long: 1920, bitrate: 8_000_000 },
  { short: 720, long: 1280, bitrate: 4_000_000 },
  { short: 480, long: 854, bitrate: 1_600_000 }
];
// Where each quality starts on the ladder and how many frames a second it keeps.
export const videoQualities = {
  sd: { rung: 3, fps: 30 },
  hd: { rung: 2, fps: 30 },
  fhd: { rung: 1, fps: 60 },
  '2k': { rung: 0, fps: 60, plus: true }
};
// 2K is part of Plus; without it the same choice means Full HD (the server holds to this too).
export const allowedVideoQuality = (quality, plus) => {
  const known = videoQualities[quality] ? quality : DEFAULT_VIDEO_QUALITY;
  return videoQualities[known].plus && !plus ? DEFAULT_VIDEO_QUALITY : known;
};
// H.264 profiles every browser plays: Baseline, Main, Extended and High (8-bit 4:2:0). High 10 and the rest do not.
const PLAYABLE_AVC = [66, 77, 88, 100];
export const avcProfile = codecString => {
  const match = /^avc[13]\.([0-9a-f]{2})/i.exec(String(codecString || ''));
  return match ? parseInt(match[1], 16) : 0;
};
// Safari and every browser on iPhone encode H.264 in the Baseline profile, which needs about a fifth more bits for
// the same picture.
export const videoTarget = { audio: 128_000, minBitrate: 500_000, baseline: 1.2 };

const evenSize = value => Math.max(2, Math.round(value / 2) * 2);
const FILL = 0.94; // room for the MP4 boxes around the frames
const ENOUGH = 0.7; // below this share of what a frame needs, the next smaller frame looks better

function frameFor(width, height, long, short) {
  const scale = width && height ? Math.min(1, long / Math.max(width, height), short / Math.min(width, height)) : 1;
  return { scale, width: evenSize(width * scale), height: evenSize(height * scale) };
}

function bitrateFor(rung, frame, fps) {
  const pixels = (frame.width * frame.height) / (rung.long * rung.short);
  return Math.round(rung.bitrate * Math.pow(Math.min(1, pixels), 0.75) * Math.sqrt(fps / 30));
}

const qualityOf = quality => (videoQualities[quality] ? quality : DEFAULT_VIDEO_QUALITY);

// What to do with a video at a quality: its frame, frame rate and bitrate after compression, whether it can go up as
// it is, and whether it is too long to fit the server's limit at all. A long video gets fewer bits per second; when
// they are too few for its frame, it drops to 30 fps and then to the next smaller frame.
// source: { width, height (as displayed), duration (s), fps, size (bytes), container, codec, profile, audioCodec,
// hasAudio, baseline }. tolerance: how far above the quality's bitrate a file may be and still go as it is — the
// server allows a little more than the phone, so a video the phone has just compressed is never compressed twice.
export function videoPlan(source, { quality = DEFAULT_VIDEO_QUALITY, limit = VIDEO_UPLOAD_LIMIT, tolerance = 1.25 } = {}) {
  const level = videoQualities[qualityOf(quality)];
  const width = Number(source.width) || 0;
  const height = Number(source.height) || 0;
  const duration = Math.max(0.1, Number(source.duration) || 0);
  const inputFps = Number(source.fps) || 0;
  const topFps = Math.max(1, inputFps ? Math.min(level.fps, Math.round(inputFps)) : 30);
  const audioBitrate = source.hasAudio === false ? 0 : videoTarget.audio;
  const budget = Math.floor((limit * FILL * 8) / duration) - audioBitrate;
  const factor = source.baseline ? videoTarget.baseline : 1;
  let choice = null;
  for (let index = level.rung; index < RUNGS.length && !choice; index += 1) {
    const rung = RUNGS[index];
    const frame = frameFor(width, height, rung.long, rung.short);
    for (const fps of topFps > 30 ? [topFps, 30] : [topFps]) {
      const wanted = Math.round(bitrateFor(rung, frame, fps) * factor);
      if (budget >= wanted * ENOUGH) { choice = { frame, fps, bitrate: Math.min(wanted, budget) }; break; }
    }
  }
  if (!choice) {
    const rung = RUNGS[RUNGS.length - 1];
    const frame = frameFor(width, height, rung.long, rung.short);
    const fps = Math.min(topFps, 30);
    choice = { frame, fps, bitrate: Math.min(Math.round(bitrateFor(rung, frame, fps) * factor), budget) };
  }
  const maxSeconds = Math.floor((limit * FILL * 8) / (videoTarget.minBitrate + audioBitrate));
  const tooLong = choice.bitrate < videoTarget.minBitrate;
  const size = Number(source.size) || 0;
  // H.264 (8-bit) and AAC play in every browser; HEVC from an iPhone, VP9 or High 10 do not everywhere.
  const playable = source.codec === 'avc' && (!source.profile || PLAYABLE_AVC.includes(source.profile)) && (!source.hasAudio || source.audioCodec === 'aac');
  // …and in MP4: a MOV with the same streams only needs repacking.
  const compatible = source.container === 'mp4' && playable && size > 0 && size <= limit;
  const fileBitrate = (size * 8) / duration;
  const topRung = RUNGS[level.rung];
  const top = frameFor(width, height, topRung.long, topRung.short);
  // Within the quality: not a pixel larger, not more frames a second, and not many more bits than it needs (a
  // camera's or a screen recorder's raw bitrate would stall in the feed).
  const fits = top.scale === 1 && inputFps <= level.fps + 1 && size <= limit
    && fileBitrate <= (Math.round(bitrateFor(topRung, top, topFps) * factor) + audioBitrate) * tolerance;
  const ready = compatible && fits;
  return {
    quality: qualityOf(quality), transcode: !ready && !tooLong, ready, tooLong, compatible, playable, fits, maxSeconds,
    width: choice.frame.width, height: choice.frame.height, fps: choice.fps, resample: inputFps > choice.fps + 1,
    bitrate: Math.max(0, choice.bitrate), audioBitrate
  };
}

// About how many bytes a video takes at a quality (null when it cannot fit), for the sizes on the quality picker.
export function videoBytes(source, quality, limit = VIDEO_UPLOAD_LIMIT) {
  const plan = videoPlan(source, { quality, limit });
  if (plan.tooLong) return null;
  if (plan.ready) return Number(source.size) || 0;
  return Math.round(((plan.bitrate + plan.audioBitrate) * Math.max(0.1, Number(source.duration) || 0)) / 8);
}

// The largest frame, frame rate and bitrate of a quality, for a video whose own frame is not known.
export function videoBox(quality) {
  const level = videoQualities[qualityOf(quality)];
  const rung = RUNGS[level.rung];
  return { long: rung.long, short: rung.short, fps: level.fps, bitrate: Math.round(rung.bitrate * Math.sqrt(level.fps / 30)) };
}

export function durationText(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes >= 1 ? `${minutes} мин${seconds % 60 >= 30 ? ' 30 с' : ''}` : `${seconds} с`;
}

let mediabunnyLoad = null;
const loadMediabunny = () => (mediabunnyLoad ||= import('/vendor/mediabunny.mjs').catch(error => { mediabunnyLoad = null; throw error; }));

export const canCompressVideo = () => typeof VideoEncoder === 'function' && typeof VideoDecoder === 'function';

// The same test Mediabunny uses to pick the Baseline profile.
const baselineEncoder = () => typeof navigator !== 'undefined'
  && (/apple/i.test(navigator.vendor || '') || /\b(iPad|iPhone|iPod)\b/.test(navigator.userAgent || ''));

// What the plan needs to know about a video, read from a Mediabunny Input (the server reads files with it too).
export async function readTracks(input, size, baseline = baselineEncoder()) {
  const video = await input.getPrimaryVideoTrack();
  if (!video) return null;
  const audio = await input.getPrimaryAudioTrack();
  const [duration, metrics, mime, codec, codecString, hdr, audioCodec, width, height] = await Promise.all([
    input.computeDuration(), video.computeFrameRateMetrics().catch(() => null), input.getMimeType().catch(() => ''),
    video.getCodec(), video.getCodecParameterString().catch(() => ''), video.hasHighDynamicRange().catch(() => false),
    audio ? audio.getCodec() : null, video.getDisplayWidth(), video.getDisplayHeight()
  ]);
  // The MIME type lists the codecs too («video/quicktime; codecs="avc1…, mp4a…"»), so only its start says MP4.
  const container = /^(video|audio)\/mp4\b/.test(mime) ? 'mp4' : '';
  const source = { width, height, duration, fps: metrics?.averageFrameRate, size, container, codec, profile: codec === 'avc' ? avcProfile(codecString) : 0, hdr: Boolean(hdr), audioCodec, hasAudio: Boolean(audio), baseline };
  return { video, audio, source };
}

// The video's frame, length and codecs, read without decoding it: null when the browser cannot read it.
export async function probeVideo(file) {
  if (!canCompressVideo()) return null;
  let mb;
  try { mb = await loadMediabunny(); } catch { return null; }
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    return (await readTracks(input, file.size))?.source || null;
  } catch {
    return null;
  } finally {
    input.dispose?.();
  }
}

const lowerQuality = quality => VIDEO_QUALITIES[VIDEO_QUALITIES.indexOf(quality) - 1] || '';

// Compresses a picked video at a quality. Returns { blob, compressed, from, to } — the original file when the
// browser cannot compress it or it can go up as it is. holder.cancel() stops a running compression.
// Throws only for a video that cannot fit the server's limit even compressed.
export async function compressVideo(file, { onProgress = null, limit = VIDEO_UPLOAD_LIMIT, holder = null, quality = DEFAULT_VIDEO_QUALITY } = {}) {
  const asIs = reason => ({ blob: file, compressed: false, reason, from: file.size, to: file.size, quality: qualityOf(quality) });
  if (!canCompressVideo()) return asIs('unsupported');
  let mb;
  try { mb = await loadMediabunny(); } catch { return asIs('unsupported'); }
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const tracks = await readTracks(input, file.size);
    if (!tracks) return asIs('no-video');
    const { video, audio, source } = tracks;
    let plan = videoPlan(source, { quality, limit });
    if (plan.tooLong) {
      const error = new Error(`Видео длиннее ${durationText(plan.maxSeconds)} не помещается даже сжатым — обрежь его или дай ссылку на YouTube`);
      error.final = true;
      throw error;
    }
    if (!plan.transcode) return asIs('ready');
    // ProRes (an editor's or an iPhone Pro's master copy) the browser usually cannot read; the person is told what to do.
    if (!(await video.canDecode())) return asIs(source.codec === 'prores' ? 'prores' : 'unsupported');
    // A phone that cannot encode 2K (or 60 fps) gets the next quality down.
    while (!(await mb.canEncodeVideo('avc', { width: plan.width, height: plan.height, bitrate: plan.bitrate, frameRate: plan.fps }))) {
      const lower = lowerQuality(plan.quality);
      if (!lower) return asIs('unsupported');
      plan = videoPlan(source, { quality: lower, limit });
    }
    let audioOptions;
    if (audio) {
      if (!(await audio.canDecode())) return asIs('unsupported');
      // AAC is kept as it is when it is already AAC; otherwise encoded anew. Without an encoder the sound
      // would be lost, so the file goes up uncompressed instead.
      if (source.audioCodec === 'aac') audioOptions = { codec: 'aac' };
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
    // A compressed copy that came out larger is not worth it — when the original plays everywhere and has the same
    // frame (the server checks its bitrate again).
    if (plan.compatible && blob.size >= file.size && plan.width === source.width && plan.height === source.height) return asIs('ready');
    return { blob, compressed: true, reason: 'compressed', from: file.size, to: blob.size, quality: plan.quality, width: plan.width, height: plan.height, fps: plan.fps };
  } catch (error) {
    if (error?.final) throw error;
    if (holder?.cancelled) throw Object.assign(new Error('Загрузка отменена'), { final: true });
    return asIs('failed');
  } finally {
    if (holder) holder.cancel = null;
    input.dispose?.();
  }
}
