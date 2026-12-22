// Real word-timing support: parse forced-alignment output and derive
// scene boundaries + caption state from it. Pure functions, node-testable.
//
import {captionGroup} from './story-props.js';
//
// Accepted inputs:
//  1. ElevenLabs forced alignment: { words: [{ text, start, end, type }] }
//     (also nested under .alignment), spacing entries are dropped.
//  2. Simple array: [{ word, start, end }, ...]
//  3. { words: [{ word, start, end }] } / { alignment: [...] }

function toWord(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (entry.type && entry.type !== 'word') return null; // drop spacing etc.
  const text = String(entry.word ?? entry.text ?? '').trim();
  const start = Number(entry.start ?? entry.start_time ?? entry.startTime);
  const end = Number(entry.end ?? entry.end_time ?? entry.endTime);
  if (!text || !Number.isFinite(start) || !Number.isFinite(end)) return null;
  return { word: text, start: Math.max(0, start), end: Math.max(start, end) };
}

export function parseAlignment(input) {
  let data = input;
  if (typeof input === 'string') {
    try { data = JSON.parse(input); } catch { throw new Error('Alignment file is not valid JSON.'); }
  }
  let list = null;
  if (Array.isArray(data)) list = data;
  else if (Array.isArray(data?.words)) list = data.words;
  else if (Array.isArray(data?.alignment)) list = data.alignment;
  else if (Array.isArray(data?.alignment?.words)) list = data.alignment.words;
  if (!list) throw new Error('Alignment JSON must be an array of words or contain a "words" array.');
  const words = list.map(toWord).filter(Boolean).sort((a, b) => a.start - b.start);
  if (!words.length) throw new Error('Alignment JSON contained no timed words.');
  return words;
}

export const normalizeToken = s => String(s).toLowerCase().replace(/[^a-z0-9']/g, '');
export const lineTokens = line => String(line).trim().split(/\s+/).filter(Boolean);

// Assign alignment words to script lines. Exact when token counts match;
// otherwise words are distributed proportionally to each line's token count.
export function assignWordsToLines(lines, words) {
  const counts = lines.map(line => Math.max(1, lineTokens(line).length));
  const total = counts.reduce((a, b) => a + b, 0);
  const assigned = [];
  let cursor = 0;
  lines.forEach((line, i) => {
    let take;
    if (i === lines.length - 1) take = words.length - cursor;
    else if (total === words.length) take = counts[i];
    else take = Math.max(1, Math.round(words.length * counts[i] / total));
    take = Math.min(take, words.length - cursor - (lines.length - i - 1));
    take = Math.max(0, take);
    assigned.push(words.slice(cursor, cursor + take));
    cursor += take;
  });
  return assigned;
}

// Scene boundaries from real word timings: a scene ends when the next
// line's first word starts. Monotonic, clamped to [0, duration].
export function boundariesFromWords(lines, words, duration) {
  if (!lines.length) return [0, duration];
  const assigned = assignWordsToLines(lines, words);
  const boundaries = [0];
  for (let i = 1; i < lines.length; i++) {
    const first = assigned[i][0];
    const prevEnd = assigned[i - 1].at(-1)?.end;
    let t = first ? first.start : (prevEnd ?? duration * i / lines.length);
    t = Math.max(boundaries[i - 1] + 0.05, Math.min(duration - 0.05 * (lines.length - i), t));
    boundaries.push(t);
  }
  boundaries.push(duration);
  return boundaries;
}

// Caption state at an absolute time, from the line's timed words.
// Groups of 3 words; active word is exact, not estimated.
export function captionStateAtTime(lineWords, time) {
  const words = (lineWords || []).map(w => w.word);
  if (!words.length) return { words: [], activeWord: -1, groupStart: 0, group: [] };
  let activeWord = words.length - 1;
  for (let i = 0; i < lineWords.length; i++) {
    if (time < lineWords[i].end) { activeWord = i; break; }
  }
  const { groupStart, group } = captionGroup(words, activeWord);
  return { words, activeWord, groupStart, group };
}

// ElevenLabs with-timestamps returns character alignment; fold into words.
export function charAlignmentToWords(alignment, offset = 0) {
  const chars = alignment?.characters || [];
  const starts = alignment?.character_start_times_seconds || [];
  const ends = alignment?.character_end_times_seconds || [];
  const words = [];
  let current = null;
  chars.forEach((ch, i) => {
    if (/\s/.test(ch)) { if (current) { words.push(current); current = null; } return; }
    if (!current) current = { word: '', start: offset + (starts[i] || 0), end: offset + (ends[i] || 0) };
    current.word += ch;
    current.end = offset + (ends[i] ?? current.end - offset);
  });
  if (current) words.push(current);
  return words;
}
