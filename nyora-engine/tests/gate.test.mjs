import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit, verdict, VERDICT } from '../lib/engine.mjs';

const supported = new Set(['madara', 'mangareader']);
const policy = { deadIds: new Set(), nativelyServed: new Set(), supported: (k) => supported.has(k) };
const row = (id, extra = {}) => ({ id, engine: 'madara', ...extra });

// These mirror CatalogueGateTest.kt in nyora-data-driven; the Kotlin gate is the authority.
test('Cloudflare Wall-B is hidden only where no solver exists', () => {
  const wallB = row('WALL', { cfWall: 'B' });
  assert.equal(verdict(wallB, 'web', policy), VERDICT.HIDDEN_WALL_B);
  assert.equal(verdict(wallB, 'aidoku', policy), VERDICT.HIDDEN_WALL_B);
  for (const p of ['desktop', 'android', 'ios']) assert.equal(verdict(wallB, p, policy), VERDICT.VISIBLE, p);
});

test('Wall-A is visible everywhere', () => {
  for (const p of ['desktop', 'android', 'ios', 'web', 'aidoku']) assert.equal(verdict(row('FP', { cfWall: 'A' }), p, policy), VERDICT.VISIBLE, p);
});

test('dead beats everything, broken beats unsupported, native adapters count as supported', () => {
  const dead = { ...policy, deadIds: new Set(['GONE']) };
  assert.equal(verdict(row('gone', { engine: 'nope', cfWall: 'B' }), 'web', dead), VERDICT.HIDDEN_DEAD);
  assert.equal(verdict(row('X', { broken: true }), 'ios', policy), VERDICT.HIDDEN_BROKEN);
  assert.equal(verdict(row('OLD', { engine: 'shinynew', broken: true }), 'ios', policy), VERDICT.HIDDEN_BROKEN);
  assert.equal(verdict(row('NEW', { engine: 'shinynew' }), 'ios', policy), VERDICT.UNSUPPORTED);
  const native = { ...policy, nativelyServed: new Set(['mangafire']) };
  assert.equal(verdict(row('MF', { engine: 'mangafire', broken: true }), 'desktop', native), VERDICT.VISIBLE);
});

test('audit counts every verdict and groups unsupported rows by engine', () => {
  const rows = [row('a'), row('b', { engine: 'mangareader' }), row('c', { broken: true }), row('d', { cfWall: 'B' }),
    row('e', { engine: 'future' }), row('f', { engine: 'future' }), row('g', { engine: 'other' }), row('DEAD')];
  const dead = { ...policy, deadIds: new Set(['DEAD']) };
  const web = audit(rows, 'web', dead);
  assert.deepEqual({ visible: web.visible, broken: web.hiddenBroken, dead: web.hiddenDead, wallB: web.hiddenWallB }, { visible: 2, broken: 1, dead: 1, wallB: 1 });
  assert.deepEqual(web.unsupported, { future: ['e', 'f'], other: ['g'] });
  assert.equal(web.unsupportedRows, 3);
  assert.equal(web.complete, false);
  const ios = audit(rows, 'ios', dead);
  assert.equal(ios.visible, 3);
  assert.equal(ios.hiddenWallB, 0);
});
