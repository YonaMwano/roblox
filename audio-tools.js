// Audio helpers: synthesized SFX recipes mapped to actions/effects,
// ducking curve, and approximate loudness normalisation. Pure/testable.
// To add an SFX: add a recipe here and map an act/effect to it below.

export const SFX_RECIPES = {
  pop:    { type: 'sine',     from: 500, to: 900,  length: 0.09, volume: 0.16 },
  whoosh: { type: 'noise',    from: 400, to: 1600, length: 0.28, volume: 0.10 },
  boing:  { type: 'sine',     from: 180, to: 420,  length: 0.32, volume: 0.16, wobble: 24 },
  ding:   { type: 'sine',     from: 1320, to: 1320, length: 0.35, volume: 0.12 },
  thump:  { type: 'triangle', from: 100, to: 38,   length: 0.45, volume: 0.22 },
  splash: { type: 'noise',    from: 900, to: 300,  length: 0.4,  volume: 0.14 },
  sparkle:{ type: 'sine',     from: 1800, to: 2600, length: 0.25, volume: 0.08 },
  cheer:  { type: 'noise',    from: 600, to: 1200, length: 0.6,  volume: 0.08 }
};
const ACT_SFX = {
  jump: 'boing', fall: 'thump', run: 'whoosh', dance: 'ding', cheer: 'cheer',
  surprised: 'pop', scared: 'pop', clap: 'pop', hug: 'sparkle', fly: 'whoosh'
};
const EFFECT_SFX = { flash: 'thump', sparkles: 'sparkle', confetti: 'cheer', speedlines: 'whoosh', dust: 'splash' };
const IMPACT = /\b(boom|crash|bang|roar|explosion|splash)\b/i;

// Which SFX (if any) fires when a scene starts.
export function sfxForScene(shot, line) {
  if (IMPACT.test(line || '')) return 'thump';
  if (shot?.effect && EFFECT_SFX[shot.effect]) return EFFECT_SFX[shot.effect];
  const act = shot?.actors?.[0]?.act;
  return ACT_SFX[act] || null;
}

// Music gain while voice is present (duck) vs absent.
export const duckGain = (level, voiceRms) => level * (voiceRms > 0.025 ? 0.28 : 1);

// Approximate integrated loudness (LUFS-ish) from channel sample arrays.
// K-weighting is approximated; good enough to hit platform targets ±1 LU.
export function measureLoudness(channels) {
  let sum = 0, count = 0, peak = 0;
  for (const data of channels) {
    for (let i = 0; i < data.length; i += 4) {
      sum += data[i] * data[i]; count++;
      const a = Math.abs(data[i]); if (a > peak) peak = a;
    }
  }
  const rms = count ? Math.sqrt(sum / count) : 0;
  // Calibrated against ffmpeg loudnorm on real Fish Audio voice:
  // plain RMS reads ~3.2 LU below gated K-weighted LUFS for speech
  // with pauses, so +3.3 lands integrated loudness at target.
  const lufs = rms > 0 ? 20 * Math.log10(rms) + 3.3 : -Infinity;
  return { rms, peak, lufs };
}

// Gain to reach target loudness without exceeding true-peak ceiling.
export function normalizationGain(channels, targetLufs = -14, peakCeiling = 0.89) {
  const { lufs, peak } = measureLoudness(channels);
  if (!Number.isFinite(lufs)) return 1;
  let gain = Math.pow(10, (targetLufs - lufs) / 20);
  gain = Math.max(0.2, Math.min(4, gain));
  if (peakCeiling && peak * gain > peakCeiling) gain = peakCeiling / Math.max(peak, 1e-6);
  return gain;
}

// Soft-knee limiter: lets loudness reach target even when voice peaks
// would otherwise cap the gain (Yona's video measured -16.4 LUFS).
// Samples above the knee are tanh-compressed toward the ceiling.
export function limitSamples(data, ceiling = 0.89, knee = 0.62) {
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > knee) {
      const over = (a - knee) / Math.max(ceiling - knee, 1e-6);
      data[i] = Math.sign(data[i]) * (knee + (ceiling - knee) * Math.tanh(over));
    }
  }
  return data;
}
