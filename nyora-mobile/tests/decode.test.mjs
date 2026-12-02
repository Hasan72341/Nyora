import test from 'node:test';
import assert from 'node:assert/strict';
import { pageDecode, resolveImage, finishImage } from '../src/decode.ts';

test('a mounted adjacent page remembers its failed URI when it becomes visible', () => {
  let results = resolveImage({}, 0, 'file:///one');
  results = finishImage(results, 0, { uri: 'file:///one', ratio: 1 });
  results = resolveImage(results, 1, 'file:///bad');
  results = finishImage(results, 1, { uri: 'file:///bad', failed: true });
  assert.equal(pageDecode(results, 0, 'file:///one').ratio, 1);
  results = resolveImage(results, 1, 'file:///bad'); // reader turns to the already mounted cell
  assert.equal(pageDecode(results, 1, 'file:///bad').failed, true);
  results = resolveImage(results, 1, 'file:///repaired');
  results = finishImage(results, 1, { uri: 'file:///repaired', ratio: 2 });
  results = finishImage(results, 1, { uri: 'file:///bad', failed: true });
  assert.equal(pageDecode(results, 1, 'file:///bad'), undefined);
  assert.equal(pageDecode(results, 1, 'file:///repaired').ratio, 2);
});
