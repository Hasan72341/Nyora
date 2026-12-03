import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HOSTS, TARGETS, dataDir, findWorkspace, hostDir } from '../lib/workspace.mjs';
import { IOS_ENTRY_CLASS, IOS_SLICES, IOS_TASKS, parseNativeTestOutput } from '../lib/targets/ios.mjs';

test('iOS compiles in the helper checkout, with no host or data pin of its own', () => {
  assert.deepEqual(Object.keys(HOSTS).sort(), ['android', 'helper']);
  assert.equal(TARGETS.ios.host, 'helper');
  assert.equal(hostDir('/ws', 'ios'), hostDir('/ws', 'helper'));
  assert.equal(dataDir('/ws', 'ios'), join('/ws', 'nyora-shared-datadriven', 'data'));
});

test('a workspace needs both hosts and the iOS app, not the retired nyora-ios/engine', () => {
  const ws = mkdtempSync(join(tmpdir(), 'nyora-ws-'));
  for (const repo of ['nyora-shared-datadriven', 'nyora-android']) mkdirSync(join(ws, repo));
  const saved = process.env.NYORA_WORKSPACE;
  delete process.env.NYORA_WORKSPACE;
  try {
    assert.throws(() => findWorkspace(ws), /nyora-ios/);
    mkdirSync(join(ws, 'nyora-ios'));
    assert.equal(findWorkspace(ws), ws);
  } finally {
    if (saved !== undefined) process.env.NYORA_WORKSPACE = saved;
  }
});

test('the iOS build runs the parity suite on both platforms and ships device and simulator slices', () => {
  assert.ok(IOS_TASKS.jvm.includes('jvmTest'));
  assert.ok(IOS_TASKS.jvm.includes('com.nyora.ios.engine.*'));
  assert.ok(IOS_TASKS.jvm.includes('app.nyora.data.engine.JavaApiParityTest'));
  assert.deepEqual(IOS_TASKS.native, ['linkDebugTestIosSimulatorArm64', 'assembleNyoraEngineReleaseXCFramework']);
  assert.deepEqual(IOS_SLICES, ['ios-arm64', 'ios-arm64_x86_64-simulator']);
  assert.equal(IOS_ENTRY_CLASS, 'NyoraNativeEngine');
});

test('the simulator test runner output is read for passes and named failures', () => {
  const ok = '[ RUN      ] a.B.c\n[       OK ] a.B.c (3 ms)\n[==========] 3 tests from 2 test cases ran. (10 ms total)\n[  PASSED  ] 3 tests.\n';
  assert.deepEqual(parseNativeTestOutput(ok), { tests: 3, failures: 0, failed: [] });
  const bad = '[  FAILED  ] x.Y.z (2 ms)\n[  PASSED  ] 2 tests.\n[  FAILED  ] 1 test, listed below:\n[  FAILED  ] x.Y.z\n\n1 FAILED TEST\n';
  assert.deepEqual(parseNativeTestOutput(bad), { tests: 3, failures: 1, failed: ['x.Y.z'] });
});

test('simulator test binaries match the cloud runner CPU while keeping all release slices', async () => {
  const { simulatorTestTarget } = await import('../lib/targets/ios.mjs');
  assert.deepEqual(simulatorTestTarget('arm64'), { task:'linkDebugTestIosSimulatorArm64', binary:['build','bin','iosSimulatorArm64','debugTest','test.kexe'] });
  assert.deepEqual(simulatorTestTarget('x64'), { task:'linkDebugTestIosX64', binary:['build','bin','iosX64','debugTest','test.kexe'] });
  assert.throws(()=>simulatorTestTarget('unsupported'),/Unsupported/);
});
