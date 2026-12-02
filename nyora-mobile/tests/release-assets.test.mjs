import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recoverAppAssets } from '../scripts/release-assets.mjs';

const commit = '1'.repeat(40),
  sha = 'a'.repeat(64);
const original = {
  'Nyora.apk': 'signed apk 1',
  'Nyora.aab': 'signed play bundle 1',
  'Nyora.ipa': 'signed ipa 1',
  'engine-sdk.lock.json': '{"manifestSha256":"' + sha + '"}',
};
const sums =
  Object.entries(original)
    .map(([name, bytes]) => createHash('sha256').update(bytes).digest('hex') + '  ' + name)
    .join('\n') + '\n';
const body =
  'App commit: ' + commit + '\nSDK manifest: ' + sha + '\nOriginal workflow run: 812\n' + sums;
function fixture({ corrupt = false, draft = true, notes = body } = {}) {
  const remote = new Map([
    ['Nyora.apk', original['Nyora.apk']],
    ['Nyora.ipa', null],
    ['SHA256SUMS', null],
  ]);
  const calls = [],
    dir = mkdtempSync(join(tmpdir(), 'signed-retry-'));
  const lock = join(dir, 'current-lock');
  writeFileSync(lock, original['engine-sdk.lock.json']);
  function recover() {
    return recoverAppAssets({
      dir,
      commit,
      sha,
      lock,
      api: {
        inspect: () => ({
          body: notes,
          isDraft: draft,
          assets: [...remote].map(([name, value]) => ({
            name,
            state: value === null ? 'STARTER' : 'UPLOADED',
          })),
        }),
        download: (name, dest) => writeFileSync(join(dest, name), remote.get(name)),
        remove: (name) => {
          calls.push(['remove', name]);
          remote.delete(name);
        },
        original: (run, name, dest) => {
          calls.push(['original', run, name]);
          writeFileSync(join(dest, name), original[name]);
        },
        upload: (name, path) => {
          assert.ok(!remote.has(name));
          remote.set(name, corrupt && name === 'Nyora.ipa' ? 'changed' : readFileSync(path, 'utf8'));
        },
      },
    });
  }
  return { recover, remote, calls };
}
test('an owned draft with starter assets recovers checksummed bytes from the original signed run', async () => {
  const { recover, remote, calls } = fixture();
  await recover();
  assert.deepEqual(Object.fromEntries(remote), { ...original, SHA256SUMS: sums });
  assert.deepEqual(
    calls
      .filter((c) => c[0] === 'remove')
      .map((c) => c[1])
      .sort(),
    ['Nyora.ipa', 'SHA256SUMS'],
  );
  assert.ok(calls.some((c) => c[0] === 'original' && c[1] === '812' && c[2] === 'Nyora.ipa'));
});
test('draft recovery rejects changed round-trip bytes, published placeholders and other receipts', async () => {
  await assert.rejects(async () => fixture({ corrupt: true }).recover(), /checksum|changed|mismatch/i);
  for (const f of [
    fixture({ draft: false }),
    fixture({ notes: body.replace(commit, '2'.repeat(40)) }),
  ]) {
    await assert.rejects(async () => f.recover());
    assert.deepEqual(f.calls, []);
  }
});
