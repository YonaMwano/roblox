// Offline deterministic rendering with WebCodecs: frames are drawn at a
// fixed timestep (t = i / fps) and encoded H.264 + AAC, then muxed to MP4.
// No real-time capture, so no dropped frames and the tab may be hidden.
import { muxMp4 } from './mp4-muxer.js';
import { frameCount, frameTime, frameTimestampUs, frameDurationUs } from './frame-schedule.js';

export async function offlineSupport(width, height, fps, bitrate) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return { ok: false, reason: 'This browser has no WebCodecs VideoEncoder (try current Chrome or Edge).' };
  }
  const config = {
    codec: 'avc1.640028', width, height, bitrate, framerate: fps,
    avc: { format: 'avc' }, hardwareAcceleration: 'prefer-hardware'
  };
  try {
    let support = await VideoEncoder.isConfigSupported(config);
    if (!support.supported) {
      config.hardwareAcceleration = 'prefer-software';
      support = await VideoEncoder.isConfigSupported(config);
    }
    if (!support.supported) return { ok: false, reason: `H.264 encoding at ${width}x${height} is not supported by this browser.` };
    return { ok: true, config: support.config || config };
  } catch (e) {
    return { ok: false, reason: `WebCodecs check failed: ${e.message}` };
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitForQueue(encoder, max = 8) {
  while (encoder.encodeQueueSize > max) await sleep(4);
}

// drawFrame(tSeconds, frameIndex) must draw into `canvas` synchronously.
// audioBuffer: mixed AudioBuffer (voice+music+SFX) or null for silent video.
export async function renderOfflineMp4({
  canvas, width, height, fps, bitrate, duration, drawFrame,
  audioBuffer = null, onProgress = () => {}, signal = null
}) {
  const support = await offlineSupport(width, height, fps, bitrate);
  if (!support.ok) throw new Error(support.reason);
  // Fail fast: check audio encoding BEFORE rendering hundreds of frames.
  const audioPlan = audioBuffer ? await pickAudioCodec(audioBuffer) : null;
  const totalFrames = frameCount(duration, fps);
  const videoSamples = [];
  let avcC = null, encodeError = null;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      if (metadata?.decoderConfig?.description && !avcC) {
        avcC = new Uint8Array(metadata.decoderConfig.description);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      videoSamples.push({ data, duration: 100, keyframe: chunk.type === 'key' });
    },
    error: e => { encodeError = e; }
  });
  encoder.configure(support.config);
  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.cancelled) throw new Error('Render cancelled.');
      if (encodeError) throw encodeError;
      drawFrame(frameTime(i, fps), i);
      const frame = new VideoFrame(canvas, {
        timestamp: frameTimestampUs(i, fps), duration: frameDurationUs(fps)
      });
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      await waitForQueue(encoder);
      if (i % 5 === 0 || i === totalFrames - 1) {
        onProgress((i + 1) / totalFrames, i + 1, totalFrames);
        await sleep(0); // let progress/cancel UI update
      }
    }
    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (encodeError) throw encodeError;
  if (!avcC) throw new Error('Encoder did not provide H.264 configuration (avcC).');
  if (videoSamples.length !== totalFrames) {
    throw new Error(`Encoder produced ${videoSamples.length} of ${totalFrames} frames.`);
  }

  let audio = null;
  if (audioBuffer) audio = await encodeAudio(audioBuffer, audioPlan, signal);
  const bytes = muxMp4({
    video: { width, height, fps, avcC, samples: videoSamples },
    audio
  });
  return new Blob([bytes], { type: 'video/mp4' });
}

// Prefer AAC (best platform compatibility); fall back to Opus-in-MP4 when
// the browser has no AAC encoder (Chromium without proprietary codecs).
export async function pickAudioCodec(buffer) {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    throw new Error('This browser cannot encode audio (no WebCodecs AudioEncoder). Use the real-time fallback or Chrome/Edge.');
  }
  const channels = Math.min(2, buffer.numberOfChannels);
  const aac = { codec: 'mp4a.40.2', sampleRate: buffer.sampleRate, numberOfChannels: channels, bitrate: 160000 };
  const aacSupport = await AudioEncoder.isConfigSupported(aac).catch(() => null);
  if (aacSupport?.supported) return { codec: 'aac', config: aacSupport.config || aac, channels };
  const opus = { codec: 'opus', sampleRate: 48000, numberOfChannels: channels, bitrate: 160000 };
  const opusSupport = await AudioEncoder.isConfigSupported(opus).catch(() => null);
  if (opusSupport?.supported) return { codec: 'opus', config: opusSupport.config || opus, channels };
  throw new Error('Neither AAC nor Opus audio encoding is supported by this browser. Use the real-time fallback.');
}

async function resample(buffer, sampleRate, channels) {
  if (buffer.sampleRate === sampleRate && buffer.numberOfChannels === channels) return buffer;
  const off = new OfflineAudioContext(channels, Math.ceil(buffer.duration * sampleRate), sampleRate);
  const src = off.createBufferSource();
  src.buffer = buffer;
  src.connect(off.destination);
  src.start();
  return off.startRendering();
}

async function encodeAudio(buffer, plan, signal) {
  const { codec, channels } = plan;
  const sampleRate = codec === 'opus' ? 48000 : buffer.sampleRate;
  if (codec === 'opus') buffer = await resample(buffer, sampleRate, channels);
  const config = plan.config;
  const samples = [];
  let asc = null, encodeError = null;
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      if (metadata?.decoderConfig?.description && !asc) {
        asc = new Uint8Array(metadata.decoderConfig.description);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, duration: Math.round(chunk.duration * sampleRate / 1e6) || (codec === 'opus' ? 960 : 1024) });
    },
    error: e => { encodeError = e; }
  });
  encoder.configure(config);
  const frameSize = codec === 'opus' ? 960 : 1024; // 20ms Opus / AAC frame
  const channelData = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  try {
    for (let start = 0; start < buffer.length; start += frameSize) {
      if (signal?.cancelled) throw new Error('Render cancelled.');
      if (encodeError) throw encodeError;
      const n = Math.min(frameSize, buffer.length - start);
      const planar = new Float32Array(n * channels);
      for (let c = 0; c < channels; c++) planar.set(channelData[c].subarray(start, start + n), c * n);
      const data = new AudioData({
        format: 'f32-planar', sampleRate, numberOfFrames: n, numberOfChannels: channels,
        timestamp: Math.round(start * 1e6 / sampleRate), data: planar
      });
      encoder.encode(data);
      data.close();
      await waitForQueue(encoder, 16);
    }
    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (encodeError) throw encodeError;
  if (!samples.length || (codec === 'aac' && !asc)) throw new Error('Audio encoder produced no audio.');
  // Encoder priming: first frame may carry delay; durations stay exact
  // per frame, players handle the small offset.
  return { codec, sampleRate, channels, asc, samples };
}
