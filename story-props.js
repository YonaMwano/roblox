// Named story props + place/named-thing lexicon (v4.1).
// The AI bible may define a prop as {builder:'cupcake'} instead of raw
// blocks; the engine builds a readable model. To add a builder: add its
// name here, a build case in index.html buildNamedProp(), and a lexicon
// entry below so lines naming it get it on screen automatically.

export const PROP_BUILDERS = ['cupcake', 'candle', 'clock', 'bed', 'book',
  'stall', 'lantern', 'duck', 'ladder', 'door', 'tree', 'sandwich', 'cake'];

// Words in a line -> builder that must be visible in that shot.
export const NAMED_THINGS = [
  [/\bcupcakes?\b/i, 'cupcake'], [/\bcandles?\b|candlelight/i, 'candle'],
  [/\bclock\b/i, 'clock'], [/\bbed\b/i, 'bed'], [/\bbooks?\b/i, 'book'],
  [/\bstalls?\b/i, 'stall'], [/\blanterns?\b/i, 'lantern'],
  [/\bducks?\b/i, 'duck'], [/\bladders?\b/i, 'ladder'],
  [/\bdoors?\b/i, 'door'], [/\bchristmas tree\b/i, 'tree'],
  [/\bsandwich(?:es)?\b/i, 'sandwich'], [/\bcakes?\b/i, 'cake']
];

// Place words in a line -> set that must be used for that shot.
export const PLACE_SETS = [
  [/\bmarket\b/i, 'market'], [/\blibrary\b/i, 'room'],
  [/\bforest|woods\b/i, 'forest'], [/\bbeach\b/i, 'beach'],
  [/\bdesert\b/i, 'desert'], [/\bsnow\b/i, 'snow'],
  [/\bspace|moon\b/i, 'space'], [/\bvolcano\b/i, 'volcano'],
  [/\bcity\b/i, 'city'], [/\bbedroom|kitchen|classroom\b/i, 'room']
];

export const requiredBuilders = line =>
  NAMED_THINGS.filter(([re]) => re.test(line || '')).map(([, b]) => b);
export const requiredSet = line =>
  PLACE_SETS.find(([re]) => re.test(line || ''))?.[1] || null;

// Enforce minimum actor spacing so characters never merge/overlap.
// Sorts by x, pushes neighbours apart, alternates depth. Mutates+returns.
export function separateActors(actors, minGap = 2.7) {
  const sorted = [...actors].sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].x - sorted[i - 1].x < minGap) sorted[i].x = sorted[i - 1].x + minGap;
  }
  const overflow = sorted.length ? sorted.at(-1).x - 8 : 0;
  if (overflow > 0) sorted.forEach(a => { a.x -= overflow; });
  if (sorted.length && sorted[0].x < -8) {
    const shift = -8 - sorted[0].x; sorted.forEach(a => { a.x += shift; });
  }
  sorted.forEach((a, i) => { if (sorted.length > 1) a.z = (a.z ?? 0) + (i % 2 ? -0.9 : 0.35); });
  return actors;
}

// A prop occludes an actor if it sits in front of them (higher z = nearer
// camera) within body width. Returns the occluded actor or null.
export function propOccludesActor(prop, actors) {
  return (actors || []).find(a =>
    Math.abs((prop.x ?? 0) - (a.x ?? 0)) < 1.7 && (prop.z ?? 0) > (a.z ?? 0) - 0.6) || null;
}

// Caption grouping: groups of 3, but never leave a lone trailing word
// (especially one carrying punctuation, e.g. "peeks,") as its own group.
export function captionGroup(words, activeWord) {
  if (!words.length) return { groupStart: 0, group: [] };
  // 7,10,13... words: first group takes 4 so the last group is a full 3.
  if (words.length % 3 === 1 && words.length > 3) {
    if (activeWord < 4) return { groupStart: 0, group: words.slice(0, 4) };
    const groupStart = 4 + Math.floor((activeWord - 4) / 3) * 3;
    return { groupStart, group: words.slice(groupStart, groupStart + 3) };
  }
  const groupStart = Math.floor(activeWord / 3) * 3;
  return { groupStart, group: words.slice(groupStart, groupStart + 3) };
}
