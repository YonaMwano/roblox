// Directing helpers: clause-level pacing, shot grammar, camera framing,
// gait, easing, and script guardrails. Pure functions, node-testable.

// Split a sentence into 1-3 clauses for sub-shots (cut ~once a second).
export function splitClauses(line) {
  const text = String(line).trim();
  const parts = text.split(/(?<=[,;:])\s+|\s+(?=(?:and then|but then|so then|then|but|so|because|when|while)\b)/i)
    .map(p => p.trim()).filter(Boolean);
  const words = text.split(/\s+/).length;
  if (words < 9 || parts.length < 2) return [text];
  // Merge tiny fragments into neighbours; cap at 3 clauses.
  const merged = [];
  for (const part of parts) {
    if (merged.length && (part.split(/\s+/).length < 3 || merged.length >= 3)) {
      merged[merged.length - 1] += ' ' + part;
    } else merged.push(part);
  }
  return merged.length > 1 ? merged : [text];
}

// Shot grammar: wide establishing shot when the set changes, and never
// three identical cameras in a row. Returns repairs made.
export function enforceShotGrammar(shots) {
  const repairs = [];
  const cycle = ['wide', 'close', 'follow', 'orbit', 'top'];
  shots.forEach((shot, i) => {
    if (i > 0 && shot.set !== shots[i - 1].set && shot.cam !== 'wide') {
      repairs.push(`Scene ${i + 1}: new place (${shot.set}) -> wide establishing shot.`);
      shot.cam = 'wide';
    }
    shot.variation = i % 4; // dressing/colour variant so repeats differ
    if (i >= 3 && shots.slice(i - 3, i).every(p => p.set === shot.set) && shot.cam === shots[i - 1].cam) {
      const next = cycle[(cycle.indexOf(shot.cam) + 1) % cycle.length];
      repairs.push(`Scene ${i + 1}: fourth "${shot.set}" background in a row -> camera "${next}" for variation.`);
      shot.cam = next;
    }
    if (i >= 2 && shot.cam === shots[i - 1].cam && shot.cam === shots[i - 2].cam) {
      const next = cycle[(cycle.indexOf(shot.cam) + 1) % cycle.length];
      repairs.push(`Scene ${i + 1}: third "${shot.cam}" in a row -> "${next}".`);
      shot.cam = next;
    }
  });
  return repairs;
}

// Expand timed sentence-scenes into clause sub-shots. Time is split by
// real word timings when present, else by clause word counts. The first
// clause keeps the planned camera; later clauses push closer / react.
export function expandClauseShots(timed, maxShots = 180) {
  const out = [];
  const closer = { wide: 'close', close: 'follow', follow: 'close', orbit: 'close', top: 'wide' };
  for (const entry of timed) {
    const clauses = splitClauses(entry.line);
    const duration = entry.end - entry.start;
    if (clauses.length < 2 || duration < 1.4 || out.length + clauses.length > maxShots) {
      out.push(entry); continue;
    }
    const weights = clauses.map(c => Math.max(1, c.split(/\s+/).length));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let start = entry.start, wordCursor = 0;
    clauses.forEach((clause, ci) => {
      const isLast = ci === clauses.length - 1;
      const clauseWords = Math.max(1, clause.split(/\s+/).length);
      let end;
      if (isLast) end = entry.end;
      else if (entry.words?.length) {
        const nextWord = entry.words[Math.min(entry.words.length - 1, wordCursor + clauseWords)];
        end = nextWord ? nextWord.start : start + duration * weights[ci] / totalWeight;
      } else end = start + duration * weights[ci] / totalWeight;
      end = Math.max(start + 0.3, Math.min(entry.end - 0.3 * (clauses.length - ci - 1), end));
      const words = entry.words?.length
        ? entry.words.filter(w => w.start >= start - 0.01 && w.start < end + (isLast ? 10 : 0))
        : [];
      const shot = { ...entry.shot, line: clause.toLowerCase() };
      if (ci > 0) {
        shot.cam = closer[entry.shot.cam] || 'close';
        shot.transition = 'cut'; shot.variation = ((entry.shot.variation || 0) + ci) % 4;
        shot.actors = (entry.shot.actors || []).map(a => ({ ...a, act: a.act2 || a.act }));
      }
      out.push({ line: clause, fullLine: entry.line, start, end, words, shot });
      start = end; wordCursor += clauseWords;
    });
  }
  return out;
}

// Camera framing from subject bounds: distance so subjects fit the frame
// width with margin, look point lowered so subjects sit above captions.
export function frameSubjects(subjects, aspect, fovDeg = 45) {
  const xs = subjects.map(s => s.x), ys = subjects.map(s => s.y ?? 3);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  // subject half-widths (actors ~1.7 with arms out, props vary) + margin
  const left = Math.min(...subjects.map(s2 => s2.x - (s2.halfWidth ?? 1.7)));
  const right = Math.max(...subjects.map(s2 => s2.x + (s2.halfWidth ?? 1.7)));
  const width = Math.max(4.2, right - left);
  const halfFovH = Math.atan(Math.tan(fovDeg * Math.PI / 360) * aspect);
  const fitW = (width / 2) / Math.tan(halfFovH) * 1.12;
  // vertical fit: a 5-tall person + headroom must fit the frame height
  const fitH = 3.4 / Math.tan(fovDeg * Math.PI / 360);
  const distance = Math.max(10.5, Math.min(36, Math.max(fitW, fitH)));
  return { lookX: cx, lookY: Math.max(2.4, Math.min(3.1, Math.max(...ys) - 0.9)), distance };
}

// Full camera solve for every cam type (v4.1): fits actors + key prop with
// margins, front-hemisphere angles only (faces stay visible), close-ups
// keep a minimum distance so head/arms are never cropped.
export function frameCamera(subjects, aspect, cam = 'wide', k = 0) {
  const framed = frameSubjects(subjects, aspect, cam === 'close' ? 38 : 45);
  const angles = { wide: 0, close: 0.16, follow: -0.34, top: 0.1 };
  let angle = angles[cam] ?? 0;
  if (cam === 'orbit') angle = -0.55 + 1.1 * (k * k * (3 - 2 * k)); // front sweep
  const distScale = { wide: 1, close: 0.78, follow: 0.92, orbit: 0.95, top: 1.05 }[cam] ?? 1;
  const minDistance = cam === 'close' ? 11 : 10.5;
  const distance = Math.max(minDistance, framed.distance * distScale);
  const height = cam === 'top' ? framed.lookY + distance * 0.85
    : framed.lookY + distance * (cam === 'wide' ? 0.17 : 0.11);
  return { lookX: framed.lookX, lookY: framed.lookY, distance, angle, height };
}

// Distance-based gait: phase advances with metres travelled, so feet
// plant instead of sliding. stride = metres per full cycle.
export const gaitPhase = (distance, stride = 2.4) => distance / stride * Math.PI * 2;
export const legSwing = (distance, side = 0, stride = 2.4) =>
  Math.sin(gaitPhase(distance, stride) + side * Math.PI);

// Eased key-pose envelope with anticipation (wind-up) and hold.
export function poseEnvelope(k, { anticipation = 0.12, settle = 0.75 } = {}) {
  if (k < anticipation) return -0.18 * Math.sin(k / anticipation * Math.PI); // crouch/wind-up
  if (k > settle) return 1;
  const t = (k - anticipation) / (settle - anticipation);
  return 1 - Math.pow(1 - t, 3); // ease-out into the hold
}
export const squashStretch = (impact, k) =>
  impact ? { sx: 1 + 0.25 * Math.sin(Math.min(1, k * 3) * Math.PI), sy: 1 - 0.22 * Math.sin(Math.min(1, k * 3) * Math.PI) }
         : { sx: 1, sy: 1 };

// Script guardrails: hook, length, callback.
export function checkScript(lines, { targetWords = 255, tolerance = 0.15 } = {}) {
  const warnings = [];
  const words = lines.join(' ').split(/\s+/).filter(Boolean).length;
  if (!lines.length) return { words: 0, warnings: ['Script is empty.'] };
  if (!/^in this town\b/i.test(lines[0])) warnings.push('First line should hook with the town rule: "In this town, ...".');
  if (lines[0].split(/\s+/).length > 14) warnings.push('Hook line is long; keep the rule statement under 14 words.');
  const lo = targetWords * (1 - tolerance), hi = targetWords * (1 + tolerance);
  if (words < lo || words > hi) warnings.push(`Script is ${words} words; target is about ${targetWords} (±15%) for the chosen length.`);
  const first = new Set(lines[0].toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).filter(w => w.length > 3));
  const last = lines.at(-1).toLowerCase();
  if (![...first].some(w => last.includes(w))) warnings.push('Last line does not echo the opening rule — add a callback.');
  const text = lines.join(' ').toLowerCase();
  const firstHalf = lines.slice(0, Math.ceil(lines.length / 2)).join(' ').toLowerCase();
  if (!/\bbut (my|i)\b|\bi (can't|cannot|always|never|hate|forget)\b|\bmy (problem|flaw|secret)\b/.test(firstHalf)) {
    warnings.push('No narrator flaw planted in the first half ("But my...") — the ending needs it.');
  }
  const lastThird = lines.slice(Math.floor(lines.length * 2 / 3)).join(' ').toLowerCase();
  if (!/\b(saved|finally|so now|that's why|learned|worked|free|home)\b/.test(lastThird)) {
    warnings.push('No payoff in the last third — the flaw should save the day at the end.');
  }
  if (words < targetWords * 0.6) warnings.push('Script looks like setup only (under 60% of target length) — add rising action and payoff.');
  const longLines = lines.filter(l => l.split(/\s+/).length > 18).length;
  if (longLines) warnings.push(`${longLines} line(s) over 18 words; shorter lines cut faster.`);
  return { words, warnings };
}
