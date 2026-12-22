// Minimal MP4 (ISO-BMFF) muxer for one H.264 video track + optional AAC
// audio track, fed by WebCodecs EncodedVideoChunk/EncodedAudioChunk data.
// Layout: ftyp, moov, mdat (video chunk, then audio chunk). Pure bytes in,
// bytes out — unit-testable in node.

const enc = new TextEncoder();
const u8 = (...v) => new Uint8Array(v);
function u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v); return b; }
function u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0); return b; }
function u64(v) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(v)); return b; }
function i16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setInt16(0, v); return b; }
function i32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v); return b; }
const fourcc = s => enc.encode(s);
const zeros = n => new Uint8Array(n);
function concat(parts) {
  const total = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function box(type, ...payload) {
  const body = concat(payload);
  return concat([u32(body.length + 8), fourcc(type), body]);
}
const fullBox = (type, version, flags, ...payload) =>
  box(type, u8(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...payload);

const MATRIX = concat([u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000)]);
const LANGUAGE_UND = u16(0x55c4); // 'und'

function mvhd(timescale, duration) {
  return fullBox('mvhd', 0, 0, u32(0), u32(0), u32(timescale), u32(duration),
    u32(0x10000), u16(0x100), u16(0), u32(0), u32(0), MATRIX, zeros(24), u32(3));
}
function tkhd(trackId, duration, width, height, isVideo) {
  return fullBox('tkhd', 0, 3, u32(0), u32(0), u32(trackId), u32(0), u32(duration),
    u32(0), u32(0), i16(0), i16(0), i16(isVideo ? 0 : 0x100), u16(0), MATRIX,
    u32(isVideo ? width << 16 : 0), u32(isVideo ? height << 16 : 0));
}
function mdhd(timescale, duration) {
  return fullBox('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(duration), LANGUAGE_UND, u16(0));
}
function hdlr(kind, name) {
  return fullBox('hdlr', 0, 0, u32(0), fourcc(kind), u32(0), u32(0), u32(0), enc.encode(name + '\0'));
}
const dinf = () => box('dinf', box('dref', u8(0, 0, 0, 0), u32(1), fullBox('url ', 0, 1)));

function stts(durations) {
  // Run-length encode sample durations.
  const runs = [];
  for (const d of durations) {
    if (runs.length && runs.at(-1)[1] === d) runs.at(-1)[0]++;
    else runs.push([1, d]);
  }
  return fullBox('stts', 0, 0, u32(runs.length), ...runs.flatMap(([n, d]) => [u32(n), u32(d)]));
}
function stss(keyframes) {
  if (!keyframes.length) return new Uint8Array(0);
  return fullBox('stss', 0, 0, u32(keyframes.length), ...keyframes.map(u32));
}
const stsc = count => fullBox('stsc', 0, 0, u32(1), u32(1), u32(count), u32(1));
const stsz = sizes => fullBox('stsz', 0, 0, u32(0), u32(sizes.length), ...sizes.map(u32));
const co64 = offset => fullBox('co64', 0, 0, u32(1), u64(offset));

function avc1(width, height, avcC) {
  return box('avc1', zeros(6), u16(1), u16(0), u16(0), u32(0), u32(0), u32(0),
    u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1),
    u8(0), zeros(31), u16(0x18), i16(-1), box('avcC', avcC));
}
function esds(asc) {
  // Elementary Stream Descriptor for AAC (objectTypeIndication 0x40).
  const decSpecific = concat([u8(0x05, asc.length), asc]);
  const decConfig = concat([u8(0x04, 13 + decSpecific.length), u8(0x40, 0x15),
    u8(0, 0, 0), u32(0), u32(0), decSpecific]);
  const slConfig = u8(0x06, 1, 2);
  const esDesc = concat([u8(0x03, 3 + decConfig.length + slConfig.length),
    u16(2), u8(0), decConfig, slConfig]);
  return fullBox('esds', 0, 0, esDesc);
}
function mp4a(channels, sampleRate, asc) {
  return box('mp4a', zeros(6), u16(1), u32(0), u32(0), u16(channels), u16(16),
    u16(0), u16(0), u32(sampleRate << 16), esds(asc));
}
// Opus-in-MP4 (ISO-BMFF encapsulation): 'Opus' sample entry + 'dOps' box.
// Used when the browser cannot encode AAC (e.g. Chromium without
// proprietary codecs); AAC remains preferred for platform compatibility.
function opusEntry(channels, preSkip = 312) {
  const dOps = box('dOps', u8(0, channels), u16(preSkip), u32(48000), i16(0), u8(0));
  return box('Opus', zeros(6), u16(1), u32(0), u32(0), u16(channels), u16(16),
    u16(0), u16(0), u32(48000 << 16), dOps);
}
const stsd = entry => fullBox('stsd', 0, 0, u32(1), entry);

function trak({ trackId, timescale, duration, isVideo, width, height, sampleEntry,
  durations, sizes, keyframes, chunkOffset, movieDuration }) {
  const mediaHeader = isVideo
    ? fullBox('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0))
    : fullBox('smhd', 0, 0, i16(0), u16(0));
  const stbl = box('stbl', stsd(sampleEntry), stts(durations),
    isVideo ? stss(keyframes) : new Uint8Array(0),
    stsc(sizes.length), stsz(sizes), co64(chunkOffset));
  const minf = box('minf', mediaHeader, dinf(), stbl);
  const mdia = box('mdia', mdhd(timescale, duration),
    hdlr(isVideo ? 'vide' : 'soun', isVideo ? 'VideoHandler' : 'SoundHandler'), minf);
  return box('trak', tkhd(trackId, movieDuration, width, height, isVideo), mdia);
}

// video: { width, height, fps, avcC:Uint8Array, samples:[{data,duration,keyframe}] }
//        sample durations are in units of 1/(fps*100) seconds; pass duration=100.
// audio: { codec:'aac'|'opus', sampleRate, channels, asc?:Uint8Array,
//          samples:[{data,duration}] } | null
//        durations in sampleRate units (AAC frame = 1024, Opus 20ms = 960 @48k).
export function muxMp4({ video, audio = null }) {
  if (!video?.samples?.length) throw new Error('muxMp4 needs at least one video sample.');
  const ftyp = box('ftyp', fourcc('isom'), u32(0x200), fourcc('isom'), fourcc('iso2'),
    fourcc('avc1'), fourcc('mp41'));
  const movieTimescale = 1000;
  const videoTimescale = video.fps * 100;
  const videoDuration = video.samples.reduce((a, s) => a + s.duration, 0);
  const videoSeconds = videoDuration / videoTimescale;
  const audioDuration = audio ? audio.samples.reduce((a, s) => a + s.duration, 0) : 0;
  const movieDuration = Math.round(Math.max(videoSeconds,
    audio ? audioDuration / audio.sampleRate : 0) * movieTimescale);
  const videoBytes = video.samples.reduce((a, s) => a + s.data.length, 0);

  // Build moov twice: first to learn its size (offsets are fixed-width co64,
  // so size is stable), then with real chunk offsets.
  const buildMoov = (videoOffset, audioOffset) => box('moov',
    mvhd(movieTimescale, movieDuration),
    trak({
      trackId: 1, timescale: videoTimescale, duration: videoDuration, isVideo: true,
      width: video.width, height: video.height,
      sampleEntry: avc1(video.width, video.height, video.avcC),
      durations: video.samples.map(s => s.duration),
      sizes: video.samples.map(s => s.data.length),
      keyframes: video.samples.flatMap((s, i) => s.keyframe ? [i + 1] : []),
      chunkOffset: videoOffset, movieDuration
    }),
    audio ? trak({
      trackId: 2, timescale: audio.sampleRate, duration: audioDuration, isVideo: false,
      sampleEntry: audio.codec === 'opus'
        ? opusEntry(audio.channels, audio.preSkip)
        : mp4a(audio.channels, audio.sampleRate, audio.asc),
      durations: audio.samples.map(s => s.duration),
      sizes: audio.samples.map(s => s.data.length),
      keyframes: [], chunkOffset: audioOffset, movieDuration
    }) : new Uint8Array(0));
  const moovSize = buildMoov(0, 0).length;
  const mdatHeader = 8;
  const videoOffset = ftyp.length + moovSize + mdatHeader;
  const audioOffset = videoOffset + videoBytes;
  const moov = buildMoov(videoOffset, audioOffset);
  const mdat = box('mdat',
    ...video.samples.map(s => s.data),
    ...(audio ? audio.samples.map(s => s.data) : []));
  return concat([ftyp, moov, mdat]);
}

// Parse top-level boxes (for tests/diagnostics).
export function parseBoxes(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const boxes = [];
  let offset = 0;
  while (offset + 8 <= bytes.length) {
    const size = view.getUint32(offset);
    const type = new TextDecoder().decode(bytes.slice(offset + 4, offset + 8));
    if (size < 8 || offset + size > bytes.length) break;
    boxes.push({ type, offset, size });
    offset += size;
  }
  return boxes;
}
