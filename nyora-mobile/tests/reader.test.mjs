import test from 'node:test';
import assert from 'node:assert/strict';
import { fromSource, windowAfter, hydrateWindow, progressAt, filterSources } from '../src/reading.ts';

test('attach the requested source and retain the exact signed 64-bit manga ID and opaque lookup URL', () => {
  const manga = { id: '-9223372036854775807', title: 'Fixture', url: '/comic/a%2Fb' };
  assert.deepEqual(fromSource('data:fixture', manga), { ...manga, sourceId: 'data:fixture' });
  assert.throws(() => fromSource('123', manga));
  assert.throws(() => fromSource('data:Fixture', manga));
});
test('a visible page must finish before the next five start, at most two at a time', async () => {
  assert.deepEqual(windowAfter(98, 100), [99]);
  let active = 0,
    peak = 0;
  const start = [],
    finish = [];
  await hydrateWindow(
    13,
    100,
    async (index) => {
      if (index !== 13) assert.ok(finish.includes(13));
      start.push(index);
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active--;
      finish.push(index);
    },
    () => true,
  );
  assert.deepEqual(start, [13, 14, 15, 16, 17, 18]);
  assert.equal(peak, 2);
});
test('moving or closing reader cancels the rest of its pending lookahead', async () => {
  const loaded = [];
  let current = true;
  await hydrateWindow(
    0,
    100,
    async (index) => {
      loaded.push(index);
      current = false;
    },
    () => current,
  );
  assert.deepEqual(loaded, [0]);
});
test('reopening an earlier page records reread progress and clamps a shortened chapter', () => {
  assert.deepEqual(progressAt(3, 10), { page: 3, total: 10, percent: 40 });
  assert.deepEqual(progressAt(100, 5), { page: 4, total: 5, percent: 100 });
  assert.deepEqual(progressAt(0, 0), null);
});
test('language and adult settings constrain even pinned sources', () => {
  const sources = [
    { id: 'data:a', lang: 'en', name: 'Alpha' },
    { id: 'data:b', lang: 'en', name: 'Beta', isNsfw: true },
    { id: 'data:c', lang: 'fr', name: 'Gamma' },
  ];
  assert.deepEqual(filterSources(sources, { lang: 'en', adult: false, query: '', pins: ['data:b'] }), [
    sources[0],
  ]);
});
