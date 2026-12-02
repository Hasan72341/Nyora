import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { recordAndroidBuild, verifyAndroidBuild } from '../scripts/native-build.mjs';

const commit = 'a'.repeat(40), buildNumber = '96250001';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
function zip(path, bytes) {
  execFileSync('python3', ['-c',
    'import zipfile,sys\nwith zipfile.ZipFile(sys.argv[1],"w") as z:z.writestr("assets/nyora-sdk/manifest.json",sys.stdin.buffer.read())',
    path], { input: bytes });
}
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'nyora-native-build-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const apk = join(root, 'input.apk'), lock = join(root, 'input-lock.json'), dir = join(root, 'handoff');
  const manifest = Buffer.from(JSON.stringify({ schemaVersion: 1, provenance: { sourceCommit: 'b'.repeat(40) } }));
  zip(apk, manifest);
  writeFileSync(lock, JSON.stringify({ manifestUrl: 'https://example.test/manifest.json', manifestSha256: hash(manifest) }));
  const options = { apk, lock, dir, appCommit: commit, buildNumber };
  const receipt = recordAndroidBuild(options);
  return { ...options, receipt, manifest };
}
test('native build handoff binds the exact APK, embedded SDK, app commit and native build number', (t) => {
  const f = fixture(t);
  const r = verifyAndroidBuild(f);
  assert.equal(r.appCommit, commit);
  assert.equal(r.buildNumber, buildNumber);
  assert.equal(r.apkSha256, hash(readFileSync(f.apk)));
  assert.equal(r.sdkManifestSha256, hash(f.manifest));
});
test('a native build from another app revision or build number is rejected before installation', (t) => {
  const f = fixture(t);
  assert.throws(() => verifyAndroidBuild({ ...f, appCommit: 'c'.repeat(40) }), /commit|revision/i);
  assert.throws(() => verifyAndroidBuild({ ...f, buildNumber: '96250002' }), /build number/i);
  assert.throws(() => verifyAndroidBuild({ ...f, sdkManifestSha256: 'f'.repeat(64) }), /SDK/i);
});
test('changed APK bytes and a coherently rehashed APK with a different embedded SDK are rejected', (t) => {
  const f = fixture(t), path = join(f.dir, 'Nyora.apk');
  writeFileSync(path, 'corrupt');
  assert.throws(() => verifyAndroidBuild(f), /checksum|APK/i);
  zip(path, Buffer.from('{"source":"different SDK"}'));
  const receipt = { ...f.receipt, apkSha256: hash(readFileSync(path)) };
  writeFileSync(join(f.dir, 'build-receipt.json'), JSON.stringify(receipt));
  assert.throws(() => verifyAndroidBuild(f), /SDK|embedded|manifest/i);
});
test('partial native handoffs are rejected', (t) => {
  const f = fixture(t);
  rmSync(join(f.dir, 'engine-sdk.lock.json'));
  assert.throws(() => verifyAndroidBuild(f));
});
