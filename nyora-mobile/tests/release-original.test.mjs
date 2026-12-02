import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOriginalArtifactReader } from '../scripts/release-assets.mjs';

test('APK and AAB recover from one original archive extraction without file collisions', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'nyora-original-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dest = join(root, 'confirmed'); mkdirSync(dest);
  let calls = 0;
  const original = createOriginalArtifactReader({ dir: root, download(run, artifact, target) {
    assert.equal(run, '812'); assert.equal(artifact, 'signed-android'); calls++;
    // gh run download refuses to overwrite existing files while extracting an archive.
    writeFileSync(join(target, 'Nyora.apk'), 'original apk', { flag: 'wx' });
    writeFileSync(join(target, 'Nyora.aab'), 'original aab', { flag: 'wx' });
  } });
  original('812', 'Nyora.apk', dest);
  original('812', 'Nyora.aab', dest);
  assert.equal(calls, 1);
  assert.equal(readFileSync(join(dest, 'Nyora.apk'), 'utf8'), 'original apk');
  assert.equal(readFileSync(join(dest, 'Nyora.aab'), 'utf8'), 'original aab');
});
test('recovering the bundle preserves an APK already validated from the remote release', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'nyora-original-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dest = join(root, 'confirmed'); mkdirSync(dest);
  writeFileSync(join(dest, 'Nyora.apk'), 'validated remote apk');
  const original = createOriginalArtifactReader({ dir: root, download(_run, _artifact, target) {
    writeFileSync(join(target, 'Nyora.apk'), 'original apk', { flag: 'wx' });
    writeFileSync(join(target, 'Nyora.aab'), 'original aab', { flag: 'wx' });
  } });
  original('812', 'Nyora.aab', dest);
  assert.equal(readFileSync(join(dest, 'Nyora.apk'), 'utf8'), 'validated remote apk');
  assert.equal(readFileSync(join(dest, 'Nyora.aab'), 'utf8'), 'original aab');
});
