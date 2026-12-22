export function easeInOutCubic(value) {
  const clamped = Math.max(0, Math.min(1, value));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

export function getCaptionState(line, progress) {
  const words = String(line).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { words: [], activeWord: -1, groupStart: 0, group: [] };

  const lengths = words.map(word => word.length);
  const total = lengths.reduce((sum, length) => sum + length, 0) + Math.max(0, words.length - 1);
  let position = Math.max(0, Math.min(total, progress * total));
  let activeWord = 0;

  while (activeWord < words.length - 1) {
    const width = lengths[activeWord] + 1;
    if (position < width) break;
    position -= width;
    activeWord++;
  }

  const groupStart = Math.floor(activeWord / 3) * 3;
  return {
    words,
    activeWord,
    groupStart,
    group: words.slice(groupStart, groupStart + 3)
  };
}

export function getCameraShake(line, elapsed, progress, reduceMotion) {
  if (reduceMotion) return { x: 0, y: 0 };
  const shock = /\b(boom|crash|bang|roar|explosion)\b/i.test(line);
  if (!shock) return { x: 0, y: 0 };
  const strength = Math.max(0, 1 - progress * 2);
  return {
    x: Math.sin(elapsed * 90) * strength * 0.35,
    y: Math.cos(elapsed * 77) * strength * 0.25
  };
}
