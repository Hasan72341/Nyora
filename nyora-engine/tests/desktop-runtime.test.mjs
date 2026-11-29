import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jdkMatchesPin, pinnedDesktopRuntime } from '../lib/targets/desktop.mjs';

const fakeJdk = (dir, implementor, runtimeVersion) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'release'), `IMPLEMENTOR="${implementor}"\nJAVA_VERSION="17.0.20.1"\nJAVA_RUNTIME_VERSION="${runtimeVersion}"\n`);
  return dir;
};

test('the desktop runtime pin is read for this platform only', () => {
  const desktop = mkdtempSync(join(tmpdir(), 'nyora-desktop-'));
  assert.equal(pinnedDesktopRuntime(desktop), null, 'no lock file, no pin');
  const key = `${process.platform}-${process.arch}`;
  writeFileSync(join(desktop, 'runtime-lock.json'), JSON.stringify({ schema: 1, runtimes: { [key]: { vendor: 'Azul Systems, Inc.', version: '17.0.20.1+1-LTS', distribution: 'Azul Zulu CA' }, 'other-arch': { vendor: 'x', version: 'y' } } }));
  assert.equal(pinnedDesktopRuntime(desktop)?.version, '17.0.20.1+1-LTS');
});

test('an explicit JDK is forwarded only when it is the pinned vendor and runtime version', () => {
  const root = mkdtempSync(join(tmpdir(), 'nyora-jdk-'));
  const pin = { vendor: 'Azul Systems, Inc.', version: '17.0.20.1+1-LTS' };
  assert.equal(jdkMatchesPin(fakeJdk(join(root, 'zulu-pinned'), 'Azul Systems, Inc.', '17.0.20.1+1-LTS'), pin), true);
  assert.equal(jdkMatchesPin(fakeJdk(join(root, 'zulu-newer'), 'Azul Systems, Inc.', '17.0.21.1+1-LTS'), pin), false, 'same vendor, newer patch');
  assert.equal(jdkMatchesPin(fakeJdk(join(root, 'temurin'), 'Eclipse Adoptium', '17.0.20.1+1-LTS'), pin), false, 'other vendor');
  assert.equal(jdkMatchesPin(join(root, 'missing'), pin), false, 'no release file');
  assert.equal(jdkMatchesPin(join(root, 'missing'), null), true, 'no pin accepts any JDK 17 (package-helper checks the major)');
});
