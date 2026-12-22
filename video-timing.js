export function splitSentences(text) {
  return (text.match(/[^.!?]+[.!?]+["”']?|[^.!?]+$/g) || [])
    .map(line => line.trim())
    .filter(Boolean);
}

function windowLevel(samples, sampleRate, time) {
  const start = Math.max(0, Math.floor((time - 0.08) * sampleRate));
  const end = Math.min(samples.length, Math.ceil((time + 0.08) * sampleRate));
  if (end <= start) return 0;
  let energy = 0;
  let count = 0;
  for (let i = start; i < end; i += 32) {
    const value = samples[i] || 0;
    energy += value * value;
    count++;
  }
  return count ? Math.sqrt(energy / count) : 0;
}

export function estimateBoundaries(lines, duration, samples, sampleRate) {
  if (!Number.isFinite(duration) || duration < 0) {
    throw new RangeError('Audio duration must be a non-negative number.');
  }
  if (!lines.length) return [0, duration];
  if (lines.length === 1) return [0, duration];

  const lengths = lines.map(line => Math.max(1, String(line).trim().length));
  const totalLength = lengths.reduce((sum, length) => sum + length, 0);
  const minDuration = Math.min(0.25, duration / lines.length);
  const boundaries = [0];
  let cumulativeLength = 0;

  for (let i = 0; i < lines.length - 1; i++) {
    cumulativeLength += lengths[i];
    const lower = boundaries[i] + minDuration;
    const upper = duration - minDuration * (lines.length - i - 1);
    const ideal = Math.max(lower, Math.min(upper, duration * cumulativeLength / totalLength));
    let best = ideal;
    let bestScore = samples?.length && sampleRate
      ? windowLevel(samples, sampleRate, ideal)
      : Number.POSITIVE_INFINITY;
    const searchStart = Math.max(lower, ideal - 0.8);
    const searchEnd = Math.min(upper, ideal + 0.8);

    if (samples?.length && sampleRate) {
      for (let time = searchStart; time <= searchEnd; time += 0.04) {
        const score = windowLevel(samples, sampleRate, time) + Math.abs(time - ideal) * 0.001;
        if (score < bestScore) {
          best = time;
          bestScore = score;
        }
      }
    }

    boundaries.push(best);
  }

  boundaries.push(duration);
  return boundaries;
}

export function formatTimestamp(seconds) {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  return `${minutes}:${String((safeSeconds % 60).toFixed(2)).padStart(5, '0')}`;
}
