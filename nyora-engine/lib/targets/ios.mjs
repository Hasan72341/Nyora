import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { sha256 } from '../engine.mjs';
import { gradle } from '../jdk.mjs';
import { hostDir, run } from '../workspace.mjs';

/** The Objective-C class every slice must export: the Swift app's entry point into the engine. */
export const IOS_ENTRY_CLASS = 'NyoraNativeEngine';

/** The framework slices the app needs: devices, and the simulator for arm64 and x86_64 Macs. */
export const IOS_SLICES = ['ios-arm64', 'ios-arm64_x86_64-simulator'];

/** Gradle tasks per stage. The JVM parity suite runs everywhere; the rest needs Xcode. */
export const IOS_TASKS = {
  jvm: ['jvmTest', '--tests', 'com.nyora.ios.engine.*', '--tests', 'app.nyora.data.engine.JavaApiParityTest'],
  native: ['linkDebugTestIosSimulatorArm64', 'assembleNyoraEngineReleaseXCFramework'],
};

/** Where the simulator test binary links, and the fixtures it reads (the simulator shares the disk). */
export const IOS_TEST_BINARY = ['build', 'bin', 'iosSimulatorArm64', 'debugTest', 'test.kexe'];

/** Match the native test executable to the Mac runner, without removing any release slice. */
export function simulatorTestTarget(arch) {
  if (arch === 'arm64') return { task: 'linkDebugTestIosSimulatorArm64', binary: IOS_TEST_BINARY };
  if (arch === 'x64') return { task: 'linkDebugTestIosX64', binary: ['build', 'bin', 'iosX64', 'debugTest', 'test.kexe'] };
  throw new Error('Unsupported Mac CPU architecture: ' + arch);
}

/** Kotlin/Native's test runner output: "[  PASSED  ] 3 tests." and "[  FAILED  ] 1 test, listed below:". */
export function parseNativeTestOutput(text) {
  const passed = Number(text.match(/\[ {2}PASSED {2}\] (\d+) tests?/)?.[1] || 0);
  const failed = Number(text.match(/\[ {2}FAILED {2}\] (\d+) tests?, listed below/)?.[1] || 0);
  const failures = [...text.matchAll(/^\[ {2}FAILED {2}\] ([\w.$]+)$/gm)].map((m) => m[1]);
  return { tests: passed + failed, failures: failed, failed: [...new Set(failures)] };
}

/** An available iPhone simulator, booted. Gradle's own simulator test task only runs on an arm64 JVM. */
async function bootSimulator() {
  const list = JSON.parse((await run('xcrun', ['simctl', 'list', 'devices', 'available', '-j'])).stdout);
  const devices = Object.entries(list.devices).filter(([runtime]) => runtime.includes('iOS')).flatMap(([, d]) => d);
  const device = devices.find((d) => d.state === 'Booted' && d.name.startsWith('iPhone')) || devices.find((d) => d.name.startsWith('iPhone'));
  if (!device) throw new Error('no iPhone simulator is available (xcrun simctl list devices)');
  if (device.state !== 'Booted') await run('xcrun', ['simctl', 'boot', device.udid], { allowFailure: true });
  return device;
}

function testCount(dir) {
  let tests = 0;
  let failures = 0;
  if (!existsSync(dir)) return { tests, failures };
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.xml')) continue;
    const head = readFileSync(join(dir, f), 'utf8').slice(0, 600);
    tests += Number(head.match(/tests="(\d+)"/)?.[1] || 0);
    failures += Number(head.match(/failures="(\d+)"/)?.[1] || 0) + Number(head.match(/errors="(\d+)"/)?.[1] || 0);
  }
  return { tests, failures };
}

/**
 * The engine is a Kotlin Multiplatform library in the helper checkout: its iOS targets compile the
 * same engine sources with Kotlin/Native. Stage one runs the shared engine and compat tests on the JVM
 * (real Jsoup, org.json and java.*, so the recorded-fixture goldens stay honest). Stage two, on a Mac
 * with Xcode, runs the same tests on the iOS simulator and assembles NyoraEngine.xcframework, which
 * lands in nyora-ios/vendor/nyora-engine where the app's Xcode project links it.
 */
export async function build(ctx, { native = 'auto', outDir, fixtureZone } = {}) {
  const host = hostDir(ctx.workspace, 'ios');
  const quiet = ctx.quiet ? ['-q'] : [];
  ctx.log.step('ios: engine + compat tests on the JVM (helper checkout)');
  const fixtureEnv = fixtureZone ? {
    TZ: fixtureZone,
    JAVA_TOOL_OPTIONS: [process.env.JAVA_TOOL_OPTIONS, '-Duser.timezone=' + fixtureZone].filter(Boolean).join(' '),
  } : {};
  await gradle(host, IOS_TASKS.jvm, { jdk: ctx.jdk, extraArgs: quiet, env: fixtureEnv });
  const jvm = testCount(join(host, 'build', 'test-results', 'jvmTest'));
  ctx.log.ok(`${jvm.tests} JVM tests, ${jvm.failures} failures`);

  const xcode = process.platform === 'darwin' && (await run('xcrun', ['--find', 'xcodebuild'], { allowFailure: true })).code === 0;
  const wantNative = native === true || (native === 'auto' && xcode);
  const manifest = { host: 'ios', dataCommit: ctx.engine.git.commit, artifacts: [], checks: { jvmTests: jvm, xcode } };
  if (!wantNative) {
    const why = native === false ? 'skipped (--no-native)' : 'Xcode not available (Kotlin/Native iOS targets build on macOS only)';
    ctx.log.warn(`ios: xcframework not built here: ${why}.`);
    manifest.notes = ['xcframework skipped: ' + why];
    return manifest;
  }
  if (!xcode) throw new Error('--native requested but xcodebuild is not available (Kotlin/Native iOS targets need macOS with Xcode)');

  ctx.log.step('ios: link the simulator tests and assembleNyoraEngineReleaseXCFramework (Kotlin/Native)');
  const simulator = simulatorTestTarget(process.arch);
  await gradle(host, [simulator.task, ...IOS_TASKS.native.slice(1)], { jdk: ctx.jdk, extraArgs: quiet });
  const device = await bootSimulator();
  ctx.log.step(`ios: the same tests on the ${device.name} simulator`);
  const sim = await run('xcrun', ['simctl', 'spawn', device.udid, join(host, ...simulator.binary)], {
    allowFailure: true,
    env: { SIMCTL_CHILD_NYORA_FIXTURES: join(host, 'testdata'), ...(fixtureZone && { SIMCTL_CHILD_TZ: fixtureZone }) },
  });
  manifest.checks.simulatorTests = { device: device.name, ...parseNativeTestOutput(sim.stdout + '\n' + sim.stderr) };
  if (sim.code !== 0 || manifest.checks.simulatorTests.failures || !manifest.checks.simulatorTests.tests) {
    throw new Error(`simulator tests failed (exit ${sim.code}): ${manifest.checks.simulatorTests.failed.join(', ') || (sim.stdout + sim.stderr).split('\n').slice(-15).join('\n')}`);
  }
  ctx.log.ok(`${manifest.checks.simulatorTests.tests} simulator tests passed on ${device.name}`);

  const built = join(host, 'build', 'XCFrameworks', 'release', 'NyoraEngine.xcframework');
  const out = outDir || join(ctx.workspace, 'nyora-ios', 'vendor', 'nyora-engine');
  const target = join(out, 'NyoraEngine.xcframework');
  rmSync(target, { recursive: true, force: true });
  // dSYMs stay in the build: the app does not need them and they would double the LFS upload.
  cpSync(built, target, { recursive: true, verbatimSymlinks: true, filter: (src) => basename(src) !== 'dSYMs' });
  const plist = join(target, 'Info.plist');
  for (let i = IOS_SLICES.length - 1; i >= 0; i--) {
    await run('/usr/libexec/PlistBuddy', ['-c', `Delete :AvailableLibraries:${i}:DebugSymbolsPath`, plist], { allowFailure: true });
  }

  const slices = [];
  for (const slice of IOS_SLICES) {
    const binary = join(target, slice, 'NyoraEngine.framework', 'NyoraEngine');
    if (!existsSync(binary)) throw new Error(`NyoraEngine.xcframework has no ${slice} slice`);
    const archs = (await run('lipo', ['-archs', binary], { allowFailure: true })).stdout.split(/\s+/).filter(Boolean);
    const symbols = (await run('nm', ['-gU', binary], { allowFailure: true })).stdout;
    if (!new RegExp(`_OBJC_CLASS_\\$_\\w*${IOS_ENTRY_CLASS}\\b`).test(symbols)) {
      throw new Error(`${slice}: ${IOS_ENTRY_CLASS} is not exported`);
    }
    slices.push({ slice, archs, bytes: statSync(binary).size, sha256: sha256(readFileSync(binary)) });
    ctx.log.ok(`${slice}: ${archs.join('+')} ${(statSync(binary).size / 1e6).toFixed(1)} MB, exports ${IOS_ENTRY_CLASS}`);
  }
  manifest.artifacts.push({ path: target, slices });
  manifest.checks.entryClass = IOS_ENTRY_CLASS;
  manifest.notes = ['commit nyora-ios/vendor/nyora-engine (the binaries are in git LFS) so its CI builds against it'];
  return manifest;
}
