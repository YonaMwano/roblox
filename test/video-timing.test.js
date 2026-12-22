import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateBoundaries, formatTimestamp, splitSentences} from '../video-timing.js';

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
