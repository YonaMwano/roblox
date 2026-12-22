// Deterministic frame schedule for offline rendering.
export function frameCount(duration, fps) {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  if (!Number.isFinite(fps) || fps <= 0) throw new RangeError('fps must be positive.');
  return Math.max(1, Math.round(duration * fps));
}
export const frameTime = (index, fps) => index / fps;
export const frameTimestampUs = (index, fps) => Math.round(index * 1e6 / fps);
export const frameDurationUs = fps => Math.round(1e6 / fps);
// Smoothing factor for pose blending that depends only on the fixed
// timestep, not on how fast the device happens to run.
export const smoothingAlpha = (dt, base = 0.22, baseFps = 60) =>
  1 - Math.pow(1 - base, dt * baseFps);
