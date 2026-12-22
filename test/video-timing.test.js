import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateBoundaries, formatTimestamp, splitSentences} from '../video-timing.js';
import {easeInOutCubic, getCaptionState, getCameraShake} from '../video-effects.js';
import {createSupportedRecorder} from '../video-recorder.js';

test('splits narration into punctuated sentences', () => {
  assert.deepEqual(splitSentences('Wait! Here we go. Is it real?'), [
    'Wait!',
    'Here we go.',
    'Is it real?'
  ]);
});

test('estimates ordered scene boundaries across the complete voice track', () => {
  const boundaries = estimateBoundaries(['Short line.', 'A longer second line.', 'Last.'], 12);
  assert.equal(boundaries[0], 0);
  assert.equal(boundaries.at(-1), 12);
  assert.ok(boundaries.every((time, index) => index === 0 || time > boundaries[index - 1]));
});

test('snaps a sentence cut toward a nearby quiet pause', () => {
  const sampleRate = 1000;
  const samples = new Float32Array(sampleRate * 10).fill(0.5);
  samples.fill(0, 4900, 5200);
  const [start, cut, end] = estimateBoundaries(['First sentence.', 'Second sentence.'], 10, samples, sampleRate);
  assert.equal(start, 0);
  assert.ok(cut >= 4.9 && cut <= 5.2);
  assert.equal(end, 10);
});

test('keeps cuts valid for short audio and formats timestamps', () => {
  const boundaries = estimateBoundaries(['One.', 'Two.', 'Three.'], 0.3);
  boundaries.forEach((time, index) => assert.ok(Math.abs(time - index * 0.1) < 1e-12));
  assert.equal(formatTimestamp(65.4), '1:05.40');
});

test('eases cinematic transitions into a bounded range', () => {
  assert.equal(easeInOutCubic(-1), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(2), 1);
});

test('keeps word-highlighting and three-word captions synchronized', () => {
  const state = getCaptionState('A tiny hero crossed the bright bridge.', 0.55);
  assert.equal(state.group.length, 3);
  assert.ok(state.activeWord >= 0 && state.activeWord < state.words.length);
  assert.equal(getCaptionState('', 0).group.length, 0);
});

test('adds camera shake only for impact and respects reduced motion', () => {
  assert.ok(Math.abs(getCameraShake('A huge boom shook the town.', 1, 0.1, false).x) > 0);
  assert.deepEqual(getCameraShake('A huge boom shook the town.', 1, 0.1, true), { x: 0, y: 0 });
  assert.deepEqual(getCameraShake('They reached the bridge.', 1, 0.1, false), { x: 0, y: 0 });
});

test('falls back to supported codecs and default bitrates when encoder configs fail', () => {
  const attempts = [];
  class TestRecorder {
    static isTypeSupported(type) {
      return type.startsWith('video/webm');
    }

    constructor(stream, options) {
      attempts.push(options);
      if (options?.videoBitsPerSecond) throw new Error('Unsupported bitrate');
      if (options?.mimeType?.includes('vp8')) throw new Error('Encoder unavailable');
      this.mimeType = options?.mimeType || 'video/webm';
      this.stream = stream;
    }
  }

  const stream = {};
  const recorder = createSupportedRecorder(stream, TestRecorder, 16_000_000);
  assert.equal(recorder.stream, stream);
  assert.equal(recorder.mimeType, 'video/webm;codecs=vp9,opus');
  assert.deepEqual(attempts.slice(0, 3), [
    { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 16_000_000 },
    { mimeType: 'video/webm;codecs=vp8,opus' },
    { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: 16_000_000 }
  ]);
});

test('uses the browser default recorder when all explicit MIME types fail', () => {
  class TestRecorder {
    static isTypeSupported() {
      return true;
    }

    constructor(stream, options) {
      if (options) throw new Error('Explicit config rejected');
      this.stream = stream;
      this.mimeType = '';
    }
  }

  const stream = {};
  assert.equal(createSupportedRecorder(stream, TestRecorder).stream, stream);
});
