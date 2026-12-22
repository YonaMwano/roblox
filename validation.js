// Schema validation + safe auto-repair for AI-generated bible/shots,
// plus data-level pre-render QA. Pure functions, node-testable.

import {PROP_BUILDERS, requiredBuilders, requiredSet, separateActors, propOccludesActor} from './story-props.js';

export const ENUMS = {
  set: ['town', 'market', 'forest', 'desert', 'snow', 'beach', 'city', 'room', 'space', 'volcano'],
  time: ['day', 'dusk', 'night', 'sunrise'],
  weather: ['clear', 'rain', 'snow'],
  cam: ['wide', 'close', 'orbit', 'follow', 'top'],
  transition: ['cut', 'fade', 'zoom'],
  effect: ['none', 'dust', 'sparkles', 'speedlines', 'confetti', 'flash', 'vanish'],
  act: ['idle', 'talk', 'walk', 'run', 'jump', 'wave', 'cheer', 'sit', 'point', 'fall',
    'dance', 'cry', 'laugh', 'think', 'surprised', 'scared', 'clap', 'nod', 'shake',
    'push', 'hug', 'kneel', 'sleep', 'fly'],
  mood: ['happy', 'sad', 'scared', 'angry', 'neutral'],
  hat: ['none', 'cap', 'crown', 'tall'],
  shape: ['box', 'ball', 'cone', 'cyl', 'prism', 'arch', 'wheel', 'star'],
  hairStyle: ['flat', 'spiky', 'bun', 'long', 'mohawk', 'bald'],
  outfit: ['plain', 'stripes', 'jacket', 'dress'],
  accessory: ['none', 'glasses', 'scarf', 'backpack']
};
const DEFAULTS = { set: 'town', time: 'day', weather: 'clear', cam: 'wide', transition: 'cut', effect: 'none', act: 'idle', mood: 'neutral', hat: 'none', hairStyle: 'flat', outfit: 'plain', accessory: 'none' };
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const HEX = /^#[0-9a-f]{6}$/i;

function enumField(obj, key, where, repairs) {
  if (!ENUMS[key].includes(obj[key])) {
    repairs.push(`${where}: ${key} "${obj[key]}" -> "${DEFAULTS[key]}"`);
    obj[key] = DEFAULTS[key];
  }
}
function numField(obj, key, lo, hi, fallback, where, repairs) {
  if (!isNum(obj[key])) { repairs.push(`${where}: ${key} missing/invalid -> ${fallback}`); obj[key] = fallback; }
  else if (obj[key] < lo || obj[key] > hi) { repairs.push(`${where}: ${key} ${obj[key]} clamped to ${clamp(obj[key], lo, hi)}`); obj[key] = clamp(obj[key], lo, hi); }
}
function colorField(obj, key, fallback, where, repairs) {
  if (typeof obj[key] !== 'string' || !HEX.test(obj[key])) {
    repairs.push(`${where}: ${key} "${obj[key]}" -> "${fallback}"`);
    obj[key] = fallback;
  }
}

export function validateBible(input) {
  const errors = [], repairs = [];
  const bible = JSON.parse(JSON.stringify(input ?? {}));
  if (!bible.cast || typeof bible.cast !== 'object' || !Object.keys(bible.cast).length) {
    errors.push('Bible has no cast. Regenerate scenes.');
    bible.cast = {};
  }
  const castNames = Object.keys(bible.cast).slice(0, 8);
  if (Object.keys(bible.cast).length > 8) repairs.push('Cast trimmed to 8 characters.');
  bible.cast = Object.fromEntries(castNames.map(name => [name, bible.cast[name] || {}]));
  for (const [name, c] of Object.entries(bible.cast)) {
    colorField(c, 'shirt', '#c44444', `cast ${name}`, repairs);
    colorField(c, 'pants', '#333344', `cast ${name}`, repairs);
    colorField(c, 'skin', '#f1c27d', `cast ${name}`, repairs);
    colorField(c, 'hair', '#553322', `cast ${name}`, repairs);
    enumField(c, 'hat', `cast ${name}`, repairs);
    enumField(c, 'hairStyle', `cast ${name}`, repairs);
    enumField(c, 'outfit', `cast ${name}`, repairs);
    enumField(c, 'accessory', `cast ${name}`, repairs);
    numField(c, 'scale', 0.4, 2.5, 1, `cast ${name}`, repairs);
  }
  if (!bible.props || typeof bible.props !== 'object') bible.props = {};
  const propNames = Object.keys(bible.props).slice(0, 12);
  if (Object.keys(bible.props).length > 12) repairs.push('Props trimmed to 12.');
  bible.props = Object.fromEntries(propNames.map(name => [name, bible.props[name]]));
  for (const [name, blocks] of Object.entries(bible.props)) {
    // Named builder props: {builder:'cupcake', color:'#hex'} (v4.1)
    const builder = typeof blocks === 'string' ? blocks : blocks?.builder;
    if (builder !== undefined) {
      if (PROP_BUILDERS.includes(builder)) {
        bible.props[name] = { builder, color: HEX.test(blocks?.color || '') ? blocks.color : undefined };
      } else {
        repairs.push(`prop ${name}: unknown builder "${builder}" -> single box`);
        bible.props[name] = [['box', 0, 0.5, 0, 1, 1, 1, '#888888']];
      }
      continue;
    }
    if (!Array.isArray(blocks) || !blocks.length) {
      repairs.push(`prop ${name}: no blocks -> single box`);
      bible.props[name] = [['box', 0, 0.5, 0, 1, 1, 1, '#888888']];
      continue;
    }
    bible.props[name] = blocks.slice(0, 12).map((b, i) => {
      const where = `prop ${name} block ${i}`;
      if (!Array.isArray(b) || b.length < 8) { repairs.push(`${where}: malformed -> box`); return ['box', 0, 0.5, 0, 1, 1, 1, '#888888']; }
      const out = [...b];
      if (!ENUMS.shape.includes(out[0])) { repairs.push(`${where}: shape "${out[0]}" -> "box"`); out[0] = 'box'; }
      for (let k = 1; k <= 6; k++) {
        if (!isNum(out[k])) { repairs.push(`${where}: number ${k} invalid -> ${k === 2 ? 0.5 : 1}`); out[k] = k === 2 ? 0.5 : 1; }
        out[k] = clamp(out[k], k <= 3 ? -20 : 0.05, 30);
      }
      if (typeof out[7] !== 'string' || !HEX.test(out[7])) { repairs.push(`${where}: color -> #888888`); out[7] = '#888888'; }
      return out;
    });
  }
  return { bible, errors, repairs };
}

export function validateShots(bible, input, lineCount, lines = []) {
  const errors = [], warnings = [], repairs = [];
  const castIds = new Set(Object.keys(bible.cast || {}));
  const propIds = new Set(Object.keys(bible.props || {}));
  const narrator = [...castIds][0];
  const raw = Array.isArray(input) ? input : [];
  if (!raw.length) errors.push('Scene planner returned no shots. Regenerate scenes.');
  const byIndex = new Map();
  for (const shot of raw) {
    if (!shot || typeof shot !== 'object' || !Number.isInteger(shot.i)) { repairs.push('Dropped a shot with no valid line index.'); continue; }
    if (shot.i < 0 || shot.i >= lineCount) { repairs.push(`Dropped shot for out-of-range line ${shot.i}.`); continue; }
    if (byIndex.has(shot.i)) { repairs.push(`Dropped duplicate shot for line ${shot.i + 1}.`); continue; }
    byIndex.set(shot.i, JSON.parse(JSON.stringify(shot)));
  }
  const shots = [];
  for (let i = 0; i < lineCount; i++) {
    let s = byIndex.get(i);
    if (!s) {
      repairs.push(`Scene ${i + 1}: missing shot -> default town shot.`);
      s = { i, set: 'town', time: 'day', weather: 'clear', cam: 'wide', actors: narrator ? [{ id: narrator, x: 0, z: 0, act: 'talk' }] : [], props: [] };
    }
    const where = `scene ${i + 1}`;
    for (const key of ['set', 'time', 'weather', 'cam', 'transition', 'effect']) enumField(s, key, where, repairs);
    if (!Array.isArray(s.actors)) s.actors = [];
    s.actors = s.actors.filter(a => {
      if (!a || !castIds.has(a.id)) { repairs.push(`${where}: dropped unknown actor "${a?.id}".`); return false; }
      return true;
    }).slice(0, 4);
    if (!s.actors.length && narrator) {
      repairs.push(`${where}: no actors -> narrator added.`);
      s.actors = [{ id: narrator, x: 0, z: 0, act: 'talk' }];
    }
    s.actors.forEach((a, n) => {
      numField(a, 'x', -8, 8, (n - (s.actors.length - 1) / 2) * 3, `${where} actor ${a.id}`, repairs);
      numField(a, 'z', -8, 4, 0, `${where} actor ${a.id}`, repairs);
      enumField(a, 'act', `${where} actor ${a.id}`, repairs);
      if (a.act2 !== undefined && !ENUMS.act.includes(a.act2)) { repairs.push(`${where} actor ${a.id}: act2 "${a.act2}" removed`); delete a.act2; }
      enumField(a, 'mood', `${where} actor ${a.id}`, repairs);
      if (a.to !== undefined) {
        if (!Array.isArray(a.to) || !a.to.every(isNum)) { repairs.push(`${where} actor ${a.id}: invalid "to" removed`); delete a.to; }
        else a.to = [clamp(a.to[0], -8, 8), clamp(a.to[1], -8, 4)];
      }
    });
    if (!Array.isArray(s.props)) s.props = [];
    s.props = s.props.filter(p => {
      if (!p || !propIds.has(p.id)) { repairs.push(`${where}: dropped unknown prop "${p?.id}".`); return false; }
      return true;
    });
    s.props.forEach(p => {
      numField(p, 'x', -10, 10, 0, `${where} prop ${p.id}`, repairs);
      numField(p, 'z', -10, 6, 0, `${where} prop ${p.id}`, repairs);
      numField(p, 'scale', 0.1, 6, 1, `${where} prop ${p.id}`, repairs);
      if (p.move !== undefined && (!Array.isArray(p.move) || p.move.length !== 3 || !p.move.every(isNum))) {
        repairs.push(`${where} prop ${p.id}: invalid move removed`); delete p.move;
      }
    });
    // --- v4.1 story repairs: show what the line says ---
    const line = lines[i] || '';
    const wantSet = requiredSet(line);
    if (wantSet && s.set !== wantSet) {
      repairs.push(`${where}: line mentions ${wantSet} -> set "${s.set}" changed to "${wantSet}".`);
      s.set = wantSet;
    }
    if (/\bsunrise|sun comes up|dawn\b/i.test(line) && s.time === 'night') {
      repairs.push(`${where}: sunrise in line -> time "sunrise".`); s.time = 'sunrise';
    }
    if (/\bvanish|disappear\w*\b/i.test(line) && s.effect === 'none') {
      repairs.push(`${where}: vanishing in line -> "vanish" effect.`); s.effect = 'vanish';
    }
    for (const builder of requiredBuilders(line)) {
      const present = s.props.some(p => bible.props[p.id]?.builder === builder || p.id.toLowerCase().includes(builder));
      if (present) continue;
      let id = Object.keys(bible.props).find(k => bible.props[k]?.builder === builder);
      if (!id) { id = builder; bible.props[id] = { builder }; repairs.push(`${where}: created "${builder}" prop (named in line).`); }
      // place beside the first actor, never in front of a body
      const ax = s.actors[0]?.x ?? 0;
      s.props.push({ id, x: ax <= 0 ? 3.4 : -3.4, z: -1.6, scale: 1 });
      repairs.push(`${where}: "${builder}" named in line -> added to shot.`);
    }
    // character separation + prop occlusion
    const before = s.actors.map(a => a.x).join(',');
    separateActors(s.actors);
    if (s.actors.map(a => a.x).join(',') !== before) repairs.push(`${where}: actors spaced apart so they do not overlap.`);
    for (const p of s.props) {
      const hit = propOccludesActor(p, s.actors);
      if (hit) {
        const candidates = [hit.x + 3.6, hit.x - 3.6, 5.5, -5.5, 0];
        p.z = Math.min(p.z, Math.min(...s.actors.map(a => a.z ?? 0)) - 1.8);
        p.x = candidates.find(cx => !propOccludesActor({ ...p, x: cx }, s.actors)) ?? 5.5;
        repairs.push(`${where}: prop "${p.id}" was covering ${hit.id} -> moved beside/behind.`);
      }
    }
    shots.push(s);
  }
  return { shots, errors, warnings, repairs };
}

// Data-level QA over timed scenes. Returns human-readable warnings.
export function qaScenes(timed, duration, bible = null) {
  const warnings = [];
  if (!timed.length) return ['No scenes to check.'];
  const cams = new Set(timed.map(t => t.shot.cam));
  if (timed.length >= 6 && cams.size < 3) warnings.push(`Camera variety is low (${[...cams].join(', ')}). Mix wide/close/follow shots.`);
  timed.forEach((t, i) => {
    const dur = t.end - t.start;
    if (dur > 4) warnings.push(`Scene ${i + 1} lasts ${dur.toFixed(1)}s — long for a Short. Consider splitting the line.`);
    if (dur < 0.4) warnings.push(`Scene ${i + 1} is only ${dur.toFixed(2)}s — may flash by.`);
    if (!(t.shot.actors || []).length) warnings.push(`Scene ${i + 1} has no actors.`);
    // Clause sub-shots carry fullLine: a prop named anywhere in the
    // sentence counts as named (avoids false warnings on clause cuts).
    const lineWords = new Set(String(t.fullLine || t.line).toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\s+/));
    for (const p of t.shot.props || []) {
      if (bible?.props?.[p.id]?.builder) continue; // named set dressing is fine
      const propWords = String(p.id).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2);
      if (propWords.length && !propWords.some(w => lineWords.has(w))) {
        warnings.push(`Scene ${i + 1}: prop "${p.id}" is on screen but not named in the line.`);
      }
    }
    if (i && t.shot.set !== timed[i - 1].shot.set && t.shot.transition === 'cut' && dur < 1) {
      warnings.push(`Scene ${i + 1}: new place (${t.shot.set}) with a very short shot — viewers may not register it.`);
    }
  });
  // same-background runs and named things (v4.1)
  let runLen = 1;
  timed.forEach((t, i) => {
    const line = t.fullLine || t.line;
    for (const builder of requiredBuilders(line)) {
      const present = (t.shot.props || []).some(p => p.id.toLowerCase().includes(builder)) || t.shot.set === 'market' && builder === 'stall';
      if (!present) warnings.push(`Scene ${i + 1}: "${builder}" is named but not in the shot.`);
    }
    const wantSet = requiredSet(line);
    if (wantSet && t.shot.set !== wantSet) warnings.push(`Scene ${i + 1}: line is set in the ${wantSet} but the shot uses "${t.shot.set}".`);
    for (const p of t.shot.props || []) {
      if (propOccludesActor(p, t.shot.actors)) warnings.push(`Scene ${i + 1}: prop "${p.id}" may cover an actor.`);
    }
    if (i) {
      const prev = timed[i - 1].shot;
      const sameBg = t.shot.set === prev.set && t.shot.cam === prev.cam &&
        JSON.stringify((t.shot.props || []).map(p => p.id)) === JSON.stringify((prev.props || []).map(p => p.id));
      runLen = sameBg ? runLen + 1 : 1;
      if (runLen === 4) warnings.push(`Scenes ${i - 2}-${i + 1}: same background/camera/props for 4 shots — vary the shot.`);
    }
  });
  const pace = timed.length / Math.max(duration, 1) * 60;
  if (pace < 20) warnings.push(`Pace is ${pace.toFixed(0)} shots/minute. Professional Shorts usually cut 30–60 times a minute.`);
  warnings.push('Captions sit at 68% height (inside the platform safe zone).');
  return warnings;
}
