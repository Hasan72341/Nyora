import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { packageSdk, installSdk, sha256, sealArtifact } from '../lib/mobile-sdk.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nyora-sdk-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pins = { sourceCommit: 'a'.repeat(40), hostCommit: 'b'.repeat(40), compilerCommit: 'c'.repeat(40),
    catalogueSha256: sha256('fixture'), blockedSha256: sha256('fixture'), patchesSha256: '3'.repeat(64) };
  const out = join(dir, 'release');
  const vendor = join(dir, 'vendor');
  mkdirSync(out);
  const archive = (name, entries) => {
    const path = join(dir, name);
    execFileSync('python3', ['-c', [
      'import json,sys,zipfile',
      'with zipfile.ZipFile(sys.argv[1],"w") as archive:',
      ' for entry in json.loads(sys.argv[2]): archive.writestr(entry,"fixture")',
    ].join('\n'), path, JSON.stringify(entries)]);
    return path;
  };
  const classes = archive('classes.jar', ['xyz/nyora/mobile/MobileEngine.class','com/nyora/ios/engine/DataDrivenEngine.class','app/nyora/data/engine/EngineRegistry.class']);
  const android = archive('nyora-engine.aar', ['AndroidManifest.xml','assets/nyora/catalogue.json','assets/nyora/blocked-sources.json']);
  execFileSync('python3', ['-c','import zipfile,sys; zipfile.ZipFile(sys.argv[1],"a").write(sys.argv[2],"classes.jar")', android, classes]);
  const ios = archive('NyoraEngine.xcframework.zip', [
    'NyoraEngine.xcframework/Info.plist', ...['ios-arm64','ios-arm64_x86_64-simulator'].map(s =>
      'NyoraEngine.xcframework/' + s + '/NyoraEngine.framework/NyoraEngine'),
  ]);
  const seal = (platform, file, provenance = pins) => sealArtifact({ platform, file, pins: provenance });
  const bundle = () => packageSdk({ android, ios, out, baseUrl: pathToFileURL(out + '/').href });
  seal('android', android);
  seal('ios', ios);
  return { dir, out, vendor, pins, android, ios, archive, seal, bundle };
}

test('complete immutable release installs both artifacts and exact metadata; resolving twice is safe', async t => {
  const f = fixture(t);
  const lock = f.bundle();
  assert.deepEqual(f.bundle(), lock);
  await installSdk(lock, f.vendor);
  const initial = realpathSync(f.vendor);
  await installSdk(lock, f.vendor);
  assert.equal(realpathSync(f.vendor), initial);
  const meta = JSON.parse(readFileSync(join(f.vendor, 'manifest.json')));
  assert.deepEqual(meta.provenance, f.pins);
  assert.equal(meta.apiVersion, 1);
  const version = meta.artifacts.android.sha256;
  const module = join(f.vendor, 'maven/xyz/nyora/mobile-engine', version, 'mobile-engine-' + version);
  assert.match(readFileSync(module + '.pom', 'utf8'), /<artifactId>jsoup<\/artifactId>/);
  assert.deepEqual(readFileSync(module + '.aar'), readFileSync(f.android));
  assert.ok(meta.androidDependencies.some(dep => dep.startsWith('org.jsoup:jsoup:')));
  assert.deepEqual(readFileSync(join(f.vendor, 'nyora-engine.aar')), readFileSync(f.android));
  assert.equal(readFileSync(join(f.vendor,'NyoraEngine.xcframework/ios-arm64/NyoraEngine.framework/NyoraEngine'),'utf8'), 'fixture');
});

test('packaging refuses missing and mixed provenance before producing a lock', t => {
  const f = fixture(t);
  f.seal('ios', f.ios, { ...f.pins, hostCommit: 'd'.repeat(40) });
  assert.throws(f.bundle, /provenance/i);
  assert.throws(() => f.seal('android', f.android, { ...f.pins, catalogueSha256: '0'.repeat(64) }), /resource checksum/);
  rmSync(f.ios + '.json');
  assert.throws(f.bundle);
  assert.throws(() => f.seal('android', f.android, { ...f.pins, compilerCommit: 'main' }), /compilerCommit/);
});

test('failed manifest and artifact verification preserve current installation', async t => {
  const f = fixture(t);
  const lock = f.bundle();
  await installSdk(lock, f.vendor);
  const original = readFileSync(join(f.vendor, 'manifest.json'));
  await assert.rejects(installSdk({ ...lock, manifestSha256: 'f'.repeat(64) }, f.vendor), /manifest/i);
  writeFileSync(join(f.out, 'nyora-engine.aar'), 'corrupt');
  await assert.rejects(installSdk(lock, f.vendor), /android|nyora-engine.aar/i);
  assert.deepEqual(readFileSync(join(f.vendor, 'manifest.json')), original);
  assert.deepEqual(readFileSync(join(f.vendor, 'nyora-engine.aar')), readFileSync(f.android));
});

test('missing simulator slice and unsafe archive paths fail before install', async t => {
  const f = fixture(t);
  const lock = f.bundle();
  await installSdk(lock, f.vendor);
  // Model a corrupt publisher with a valid checksum, including after archive extraction.
  for (const entries of [['NyoraEngine.xcframework/Info.plist'], ['../escaped']]) {
    const file = f.archive('bad.zip', entries);
    const changed = JSON.parse(readFileSync(join(f.out, 'manifest.json')));
    changed.artifacts.ios.sha256 = sha256(readFileSync(file));
    changed.artifacts.ios.bytes = readFileSync(file).length;
    writeFileSync(join(f.out, changed.artifacts.ios.name), readFileSync(file));
    const manifest = JSON.stringify(changed);
    writeFileSync(join(f.out, 'manifest.json'), manifest);
    await assert.rejects(installSdk({ ...lock, manifestSha256: sha256(manifest) }, f.vendor));
    assert.deepEqual(JSON.parse(readFileSync(join(f.vendor, 'manifest.json'))).provenance, f.pins);
  }
});
