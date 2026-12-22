import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAlignment, boundariesFromWords, captionStateAtTime, charAlignmentToWords } from '../alignment.js';
import { validateBible, validateShots, qaScenes } from '../validation.js';
import { frameCount, frameTime, frameTimestampUs, smoothingAlpha } from '../frame-schedule.js';
import { muxMp4, parseBoxes } from '../mp4-muxer.js';
import { splitClauses, enforceShotGrammar, expandClauseShots, frameSubjects, legSwing, poseEnvelope, checkScript } from '../director.js';
import { sfxForScene, duckGain, measureLoudness, normalizationGain } from '../audio-tools.js';
import { makeExportPack } from '../export-pack.js';

test('parses ElevenLabs and simple alignment formats', () => {
  const el = parseAlignment({ words: [
    { text: 'Hello', start: 0, end: 0.4, type: 'word' },
    { text: ' ', start: 0.4, end: 0.5, type: 'spacing' },
    { text: 'town', start: 0.5, end: 0.9, type: 'word' }] });
  assert.deepEqual(el.map(w => w.word), ['Hello', 'town']);
  const simple = parseAlignment([{ word: 'Hi', start: 0, end: 0.2 }]);
  assert.equal(simple[0].word, 'Hi');
  assert.throws(() => parseAlignment('nope'), /not valid JSON/);
  assert.throws(() => parseAlignment({}), /words/);
});

test('boundaries and captions come from real word timings', () => {
  const lines = ['One two three.', 'Four five.'];
  const words = parseAlignment([
    { word: 'One', start: 0, end: 0.3 }, { word: 'two', start: 0.3, end: 0.6 },
    { word: 'three', start: 0.6, end: 1.0 }, { word: 'Four', start: 1.4, end: 1.7 },
    { word: 'five', start: 1.7, end: 2.0 }]);
  assert.deepEqual(boundariesFromWords(lines, words, 2.2), [0, 1.4, 2.2]);
  const cap = captionStateAtTime(words.slice(0, 3), 0.45);
  assert.equal(cap.activeWord, 1);
  assert.deepEqual(cap.group, ['One', 'two', 'three']);
});

test('character alignment folds into words with offset', () => {
  const words = charAlignmentToWords({
    characters: ['H', 'i', ' ', 'y', 'o'],
    character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.4],
    character_end_times_seconds: [0.1, 0.2, 0.3, 0.4, 0.5] }, 10);
  assert.deepEqual(words.map(w => [w.word, w.start]), [['Hi', 10], ['yo', 10.3]]);
});

test('validator repairs bible and shots, drops unknowns, fills gaps', () => {
  const { bible, repairs: br } = validateBible({
    cast: { Milo: { shirt: 'red', hat: 'beret', hairStyle: 'spiky', scale: 99 } },
    props: { duck: [['blob', 0, 'x', 0, 1, 1, 1, 'yellow']] } });
  assert.equal(bible.cast.Milo.shirt, '#c44444');
  assert.equal(bible.cast.Milo.hat, 'none');
  assert.equal(bible.cast.Milo.hairStyle, 'spiky');
  assert.equal(bible.cast.Milo.scale, 2.5);
  assert.equal(bible.props.duck[0][0], 'box');
  assert.ok(br.length >= 4);
  const { shots, errors, repairs } = validateShots(bible, [
    { i: 0, set: 'moon', cam: 'wide', actors: [{ id: 'Ghost', act: 'fly' }, { id: 'Milo', x: 99, act: 'dance' }],
      props: [{ id: 'spaceship' }, { id: 'duck', scale: 99 }] },
    { i: 0, set: 'town', actors: [] }], 2);
  assert.equal(errors.length, 0);
  assert.equal(shots.length, 2);
  assert.equal(shots[0].set, 'town');
  assert.deepEqual(shots[0].actors.map(a => a.id), ['Milo']);
  assert.equal(shots[0].actors[0].x, 8);
  assert.deepEqual(shots[0].props.map(p => p.id), ['duck']);
  assert.equal(shots[1].actors[0].id, 'Milo'); // missing shot filled
  assert.ok(repairs.length >= 5);
  const empty = validateBible({});
  assert.equal(empty.errors.length, 1);
});

test('QA flags pace, long scenes and unnamed props', () => {
  const timed = [{ line: 'Hello there friend.', start: 0, end: 6,
    shot: { cam: 'wide', set: 'town', actors: [{ id: 'Milo' }], props: [{ id: 'dragon' }] } }];
  const warnings = qaScenes(timed, 6);
  assert.ok(warnings.some(w => /lasts 6/.test(w)));
  assert.ok(warnings.some(w => /dragon/.test(w)));
  assert.ok(warnings.some(w => /shots\/minute/.test(w)));
});

test('frame schedule is exact and smoothing is timestep-based', () => {
  assert.equal(frameCount(60, 30), 1800);
  assert.equal(frameCount(61.7, 30), 1851);
  assert.equal(frameTime(90, 30), 3);
  assert.equal(frameTimestampUs(1, 30), 33333);
  assert.ok(Math.abs(smoothingAlpha(1 / 60) - 0.22) < 1e-9);
  assert.ok(smoothingAlpha(1 / 30) > smoothingAlpha(1 / 60));
});

test('MP4 muxer produces ftyp/moov/mdat with correct chunk offsets', () => {
  const video = { width: 720, height: 1280, fps: 30, avcC: new Uint8Array([1, 100, 0, 40, 255]),
    samples: [
      { data: new Uint8Array([0, 0, 0, 5, 65, 1, 2, 3, 4]), duration: 100, keyframe: true },
      { data: new Uint8Array([0, 0, 0, 3, 65, 5, 6]), duration: 100, keyframe: false }] };
  const audio = { sampleRate: 48000, channels: 2, asc: new Uint8Array([0x11, 0x90]),
    samples: [{ data: new Uint8Array([1, 2, 3, 4]), duration: 1024 }] };
  const bytes = muxMp4({ video, audio });
  const boxes = parseBoxes(bytes);
  assert.deepEqual(boxes.map(b => b.type), ['ftyp', 'moov', 'mdat']);
  assert.equal(boxes.reduce((a, b) => a + b.size, 0), bytes.length);
  const text = new TextDecoder('latin1').decode(bytes);
  for (const type of ['mvhd', 'trak', 'avc1', 'avcC', 'mp4a', 'esds', 'stts', 'stss', 'stsz', 'co64']) {
    assert.ok(text.includes(type), `missing ${type}`);
  }
  // mdat payload = video samples then audio sample, byte for byte
  const mdat = boxes[2];
  assert.deepEqual([...bytes.slice(mdat.offset + 8, mdat.offset + 8 + 9)], [...video.samples[0].data]);
  assert.throws(() => muxMp4({ video: { samples: [] } }), /at least one/);
});

test('clause splitting and expansion pace the shots', () => {
  assert.deepEqual(splitClauses('Short line.'), ['Short line.']);
  const clauses = splitClauses('Milo fell into the pit, and then he shouted for help, but nobody heard him at all.');
  assert.ok(clauses.length >= 2 && clauses.length <= 3);
  const timed = [{ line: 'Milo fell into the pit, and then he shouted for help, but nobody heard him at all.',
    start: 0, end: 3, words: [], shot: { cam: 'wide', set: 'town', actors: [{ id: 'Milo', act: 'fall', act2: 'cry' }], props: [] } }];
  const expanded = expandClauseShots(timed);
  assert.ok(expanded.length >= 2);
  assert.equal(expanded[0].start, 0);
  assert.equal(expanded.at(-1).end, 3);
  assert.notEqual(expanded[1].shot.cam, 'wide');
  assert.equal(expanded[1].shot.actors[0].act, 'cry');
});

test('shot grammar: wide on new set, no three same cameras', () => {
  const shots = [
    { set: 'town', cam: 'close' }, { set: 'forest', cam: 'close' },
    { set: 'forest', cam: 'close' }, { set: 'forest', cam: 'close' }];
  const repairs = enforceShotGrammar(shots);
  assert.equal(shots[1].cam, 'wide');
  assert.ok(repairs.length >= 1);
  const cams = shots.map(s => s.cam);
  assert.ok(!(cams[1] === cams[2] && cams[2] === cams[3]));
});

test('framing, gait and pose envelope behave', () => {
  const framed = frameSubjects([{ x: -3 }, { x: 3 }], 9 / 16);
  assert.equal(framed.lookX, 0);
  assert.ok(framed.distance >= 9 && framed.distance <= 34);
  assert.ok(Math.abs(legSwing(0, 0)) < 1e-9);
  assert.ok(Math.abs(legSwing(1.2, 0) - Math.sin(Math.PI)) < 1e-9);
  assert.ok(poseEnvelope(0.06) < 0);       // anticipation crouch
  assert.equal(poseEnvelope(0.9), 1);      // hold
});

test('script guardrails catch hook, length and callback', () => {
  const good = ['In this town, sorry makes a duck.',
    ...Array.from({ length: 24 }, () => 'Milo ran and ran and ran fast today now.'),
    'And that is why sorry makes a duck.'];
  const ok = checkScript(good, { targetWords: 255 });
  assert.ok(!ok.warnings.some(w => /hook|callback/i.test(w)));
  const bad = checkScript(['Hello there.', 'The end.'], { targetWords: 255 });
  assert.ok(bad.warnings.length >= 2);
});

test('sfx mapping, ducking and loudness normalisation', () => {
  assert.equal(sfxForScene({ actors: [{ act: 'jump' }] }, 'He jumped.'), 'boing');
  assert.equal(sfxForScene({ effect: 'flash', actors: [] }, 'Boom!'), 'thump');
  assert.equal(sfxForScene({ actors: [{ act: 'talk' }] }, 'Hello.'), null);
  assert.ok(duckGain(0.12, 0.1) < duckGain(0.12, 0));
  const quiet = [new Float32Array(4800).fill(0.01)];
  const { lufs } = measureLoudness(quiet);
  assert.ok(lufs < -35);
  const gain = normalizationGain(quiet, -14);
  assert.ok(gain > 1 && gain <= 4);
  const loud = [new Float32Array(4800).fill(0.9)];
  assert.ok(normalizationGain(loud, -14) < 1);
});

test('export pack contains title, caption, hashtags', () => {
  const pack = makeExportPack({ title: 'Sorry Makes a Duck', script: 'In this town, sorry makes a duck. Milo laughed.' });
  assert.match(pack, /TITLE/);
  assert.match(pack, /#robloxshorts/);
  assert.match(pack, /PINNED COMMENT/);
});

test('muxer writes Opus-in-MP4 audio track (AAC fallback)', () => {
  const video = { width: 720, height: 1280, fps: 30, avcC: new Uint8Array([1, 100, 0, 40]),
    samples: [{ data: new Uint8Array([0, 0, 0, 1, 103]), duration: 100, keyframe: true }] };
  const audio = { codec: 'opus', sampleRate: 48000, channels: 2,
    samples: [{ data: new Uint8Array([248, 255, 254]), duration: 960 }] };
  const bytes = muxMp4({ video, audio });
  const text = new TextDecoder('latin1').decode(bytes);
  assert.ok(text.includes('Opus'));
  assert.ok(text.includes('dOps'));
  assert.deepEqual(parseBoxes(bytes).map(b => b.type), ['ftyp', 'moov', 'mdat']);
});
