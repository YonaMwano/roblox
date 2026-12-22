const MIME_TYPES = [
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm',
  'video/mp4;codecs=avc1.42E028,mp4a.40.2',
  'video/mp4'
];

export function createSupportedRecorder(stream, Recorder = globalThis.MediaRecorder, videoBitsPerSecond) {
  if (!Recorder) throw new Error('This browser does not support video recording.');

  const candidates = MIME_TYPES.filter(type => {
    try {
      return typeof Recorder.isTypeSupported !== 'function' || Recorder.isTypeSupported(type);
    } catch {
      return false;
    }
  });
  const errors = [];

  for (const mimeType of candidates) {
    if (Number.isFinite(videoBitsPerSecond) && videoBitsPerSecond > 0) {
      try {
        return new Recorder(stream, { mimeType, videoBitsPerSecond });
      } catch (error) {
        errors.push(error);
      }
    }
    try {
      return new Recorder(stream, { mimeType });
    } catch (error) {
      errors.push(error);
    }
  }

  try {
    return new Recorder(stream);
  } catch (error) {
    errors.push(error);
  }

  const detail = errors.at(-1)?.message;
  throw new Error(
    `This browser could not initialize a supported video encoder.${detail ? ` ${detail}` : ''} Try a current Chrome, Edge, or Firefox browser.`
  );
}
