// Central settings — edit here to update behaviour everywhere.
// Bump VERSION in VERSION file + CHANGELOG.md when you change behaviour.
export const CONFIG = {
  version: '4.0.1',
  defaultMinutes: 1,          // 60-second Short by default
  wordsPerMinute: 255,        // narration pace the script generator targets
  maxScenes: 60,              // sentences per video
  maxShotsAfterClauses: 180,  // clause sub-shots cap
  captionHeight: 0.76,        // caption baseline as fraction of frame height
  loudnessTargetLufs: -14,    // YouTube/TikTok integrated loudness target
  bitrates: { compact: 4e6, standard: 8e6, high: 16e6 },
  shapes: { p: [1080, 1920], l: [1920, 1080], ps: [720, 1280] }
};
