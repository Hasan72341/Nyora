import test from 'node:test';
import assert from 'node:assert/strict';
import { pageDecode } from '../src/decode.ts';

test('a mounted adjacent page remembers its failed URI when it becomes visible', () => {
  const results = { 0: { uri: 'file:///one', ratio: 1 }, 1: { uri: 'file:///bad', failed: true } };
  assert.equal(pageDecode(results, 0, 'file:///one').ratio, 1);
  assert.equal(pageDecode(results, 1, 'file:///bad').failed, true);
  assert.equal(pageDecode(results, 1, 'file:///repaired'), undefined);
  assert.equal(pageDecode({ ...results, 1: { uri: 'file:///repaired', ratio: 2 } }, 1, 'file:///repaired').ratio, 2);
});
