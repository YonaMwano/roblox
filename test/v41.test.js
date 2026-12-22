// v4.1 tests: story-shown validation, framing, separation, captions,
// script payoff guardrails, loudness calibration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBible, validateShots, qaScenes } from '../validation.js';
import { frameCamera, frameSubjects, checkScript } from '../director.js';
import { requiredBuilders, requiredSet, separateActors, propOccludesActor, captionGroup } from '../story-props.js';
import { captionStateAtTime } from '../alignment.js';
import { getCaptionState } from '../video-effects.js';
import { measureLoudness, normalizationGain, limitSamples } from '../audio-tools.js';
import { CONFIG } from '../config.js';

const bible = () => validateBible({
  cast: { narrator: { shirt: '#2244cc' }, baker: { shirt: '#e8b13a' } },
  props: { cupcakes: { builder: 'cupcake' }, mystery: { builder: 'spaceship' } }
}).bible;

test('builder props validate; unknown builder repaired to box', () => {
  const { bible: b, repairs } = validateBible({
    cast: { n: {} }, props: { cupcake: { builder: 'cupcake' }, x: { builder: 'nope' } }
  });
  assert.equal(b.props.cupcake.builder, 'cupcake');
  assert.ok(Array.isArray(b.props.x));
  assert.ok(repairs.some(r => r.includes('unknown builder')));
});

test('named things and places are detected', () => {
  assert.deepEqual(requiredBuilders('Glowing cupcakes and candles by the clock'),
    ['cupcake', 'candle', 'clock']);
  assert.equal(requiredSet('the Midnight Market appears'), 'market');
  assert.equal(requiredSet('a quiet street'), null);
});

test('validateShots repairs set, adds named props, sunrise + vanish', () => {
  const lines = [
    'In this town, the Midnight Market appears at 3am.',
    'The baker sells glowing cupcakes by candlelight.',
    'At sunrise, the whole market vanishes.'
  ];
  const shots = lines.map((_, i) => ({
    i, set: 'town', time: 'night', cam: 'wide',
    actors: [{ id: 'narrator', x: 0, z: 0, act: 'talk' }], props: []
  }));
  const b = bible();
  const { shots: out, repairs } = validateShots(b, shots, 3, lines);
  assert.equal(out[0].set, 'market');
  assert.ok(out[0].props.some(p => p.id === 'clock') === false); // clock not named
  assert.ok(out[1].props.some(p => b.props[p.id]?.builder === 'cupcake'));
  assert.ok(out[1].props.some(p => b.props[p.id]?.builder === 'candle'));
  assert.equal(out[2].time, 'sunrise');
  assert.equal(out[2].effect, 'vanish');
  assert.ok(repairs.length >= 4);
});

test('actors are separated and occluding props moved', () => {
  const b = bible();
  const shots = [{
    i: 0, set: 'market', time: 'night', cam: 'wide',
    actors: [{ id: 'narrator', x: 0, z: 0, act: 'talk' }, { id: 'baker', x: 0.4, z: 0, act: 'idle' }],
    props: [{ id: 'cupcakes', x: 0.1, z: 2.5, scale: 2 }]
  }];
  const { shots: out } = validateShots(b, shots, 1, ['Cupcakes for everyone.']);
  const [a, c] = out[0].actors;
  assert.ok(Math.abs(a.x - c.x) >= 2.7, `spacing ${a.x} ${c.x}`);
  assert.equal(propOccludesActor(out[0].props[0], out[0].actors), null);
  const sep = separateActors([{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }]);
  assert.ok(sep[2].x - sep[0].x >= 5.4);
});

test('camera solver fits subjects, front hemisphere, close min distance', () => {
  const subjects = [{ x: -4, halfWidth: 1.8 }, { x: 4, halfWidth: 1.8 }, { x: 0, halfWidth: 1.6 }];
  for (const cam of ['wide', 'close', 'follow', 'orbit', 'top']) {
    for (const k of [0, 0.5, 1]) {
      const s = frameCamera(subjects, 9 / 16, cam, k);
      assert.ok(Math.abs(s.angle) <= 0.6, `${cam} angle ${s.angle}`);
      assert.ok(s.distance >= 10.5);
      if (cam === 'close') assert.ok(s.distance >= 11);
    }
  }
  const wide = frameCamera(subjects, 9 / 16, 'wide');
  const single = frameCamera([{ x: 0, halfWidth: 1.8 }], 9 / 16, 'wide');
  assert.ok(wide.distance > single.distance);
  assert.ok(frameSubjects(subjects, 9 / 16).lookY <= 3.1);
});

test('caption grouping never orphans a trailing punctuated word', () => {
  const words = ['the', 'narrator', 'peeks,', 'then', 'runs', 'home', 'fast.'];
  // 7 words: first group takes 4 so 'fast.' is never orphaned alone
  assert.deepEqual(captionGroup(words, 0).group, ['the', 'narrator', 'peeks,', 'then']);
  assert.deepEqual(captionGroup(words, 6).group, ['runs', 'home', 'fast.']);
  const timed = words.map((word, i) => ({ word, start: i, end: i + 0.9 }));
  assert.equal(captionStateAtTime(timed, 6.2).group.length, 3);
  assert.equal(getCaptionState(words.join(' '), 0.99).group.length, 3);
  assert.equal(CONFIG.captionHeight, 0.68);
});

test('script guardrails flag missing flaw/payoff and setup-only', () => {
  const setupOnly = checkScript([
    'In this town, the market appears at night.',
    'The baker sells cupcakes to everyone.',
    'The mayor walks past the stalls.'
  ], { targetWords: 255 });
  assert.ok(setupOnly.warnings.some(w => w.includes('flaw')));
  assert.ok(setupOnly.warnings.some(w => w.includes('payoff')));
  assert.ok(setupOnly.warnings.some(w => w.includes('setup only')));
});

test('qa warns on same-background runs and missing named props', () => {
  const timed = Array.from({ length: 5 }, (_, i) => ({
    line: 'Glowing cupcakes everywhere.', fullLine: 'Glowing cupcakes everywhere.',
    start: i, end: i + 1,
    shot: { set: 'town', cam: 'wide', transition: 'cut', actors: [{ id: 'n', x: 0, z: 0 }], props: [] }
  }));
  const w = qaScenes(timed, 5);
  assert.ok(w.some(x => x.includes('same background')));
  assert.ok(w.some(x => x.includes('cupcake')));
});

test('loudness calibration hits -14 LUFS target with peak ceiling', () => {
  // voice-like signal: bursts of sine at RMS ~0.09
  const sr = 48000, data = new Float32Array(sr * 4);
  for (let i = 0; i < data.length; i++) {
    const burst = (i / sr) % 1 < 0.7 ? 1 : 0.05;
    data[i] = Math.sin(i / sr * 2 * Math.PI * 220) * 0.16 * burst;
  }
  const gain = normalizationGain([data, data], -14, 0.89);
  const scaled = Float32Array.from(data, v => v * gain);
  const { lufs, peak } = measureLoudness([scaled, scaled]);
  assert.ok(Math.abs(lufs - -14) < 0.6, `lufs ${lufs}`);
  assert.ok(peak <= 0.9, `peak ${peak}`);
});

test('limiter lets peaky voice reach loudness target under ceiling', () => {
  const sr = 48000, data = new Float32Array(sr * 4);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.sin(i / sr * 2 * Math.PI * 200) * 0.12;
    if (i % 4800 === 0) data[i] = 0.95; // peaks that capped gain before
  }
  const gain = normalizationGain([data, data], -14, null);
  const scaled = Float32Array.from(data, v => v * gain);
  limitSamples(scaled, 0.89);
  const { lufs, peak } = measureLoudness([scaled, scaled]);
  assert.ok(peak <= 0.9, `peak ${peak}`);
  assert.ok(Math.abs(lufs - -14) < 1.0, `lufs ${lufs}`);
});
