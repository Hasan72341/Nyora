import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sha256 } from '../engine.mjs';
import { gradle } from '../jdk.mjs';
import { hostDir, run } from '../workspace.mjs';

/** Gluon GraalVM 22.1 (Java 17): the only toolchain Substrate 0.0.69 accepts for the iOS slice. */
function isGluon22(home) {
  return Boolean(home) && home.includes('22.1') && existsSync(join(home, 'bin', 'java')) && existsSync(join(home, 'bin', 'native-image'));
}

function findGluon(log) {
  const fromEnv = process.env.GRAALVM_HOME;
  if (isGluon22(fromEnv)) return fromEnv;
  if (fromEnv) log?.warn(`GRAALVM_HOME=${fromEnv} is not a usable Gluon GraalVM 22.1 (Java 17); looking in ~/.gluon/graalvm instead`);
  const base = join(homedir(), '.gluon', 'graalvm');
  if (!existsSync(base)) return null;
  for (const name of readdirSync(base).sort()) {
    const home = join(base, name, 'Contents', 'Home');
    if (isGluon22(home)) return home;
  }
  return null;
}

async function testCount(host) {
  const dir = join(host, 'build', 'test-results', 'test');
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
 * Two stages, like the repo's own CI: the JVM test suite proves the engine set compiles with the iOS
 * glue and that the bundled catalogue is complete for this framework (DataDrivenCatalogTest), then
 * Gluon Substrate cross-compiles the same classpath into NyoraEngine.xcframework when the toolchain
 * is present (or --native insists). The framework lands in nyora-ios/vendor/nyora-engine, where the
 * app's Xcode project links it.
 */
export async function build(ctx, { native = 'auto', outDir } = {}) {
  const host = hostDir(ctx.workspace, 'ios');
  ctx.log.step('ios: ./gradlew test in nyora-ios-engine (engine + glue on the JVM)');
  await gradle(host, ['test'], { jdk: ctx.jdk, extraArgs: ctx.quiet ? ['-q'] : [] });
  const tests = await testCount(host);
  ctx.log.ok(`${tests.tests} tests, ${tests.failures} failures`);

  const gluon = findGluon(ctx.log);
  const xcode = (await run('xcrun', ['--find', 'xcodebuild'], { allowFailure: true })).code === 0;
  const wantNative = native === true || (native === 'auto' && gluon && xcode && process.platform === 'darwin');
  const manifest = { host: 'ios', dataCommit: ctx.engine.git.commit, artifacts: [], checks: { jvmTests: tests, gluon: gluon || null, xcode } };
  if (!wantNative) {
    const why = !gluon ? 'Gluon GraalVM 22.1 not found (GRAALVM_HOME or ~/.gluon/graalvm)' : !xcode ? 'xcodebuild not available' : 'skipped';
    ctx.log.warn(`ios: xcframework not built here: ${why}. Engine CI (nyora-ios-engine build.yml) publishes it as the engine-latest release.`);
    manifest.notes = ['xcframework skipped: ' + why];
    return manifest;
  }
  if (!gluon) throw new Error('--native requested but no Gluon GraalVM 22.1 found (GRAALVM_HOME)');
  const out = outDir || join(ctx.workspace, 'nyora-ios', 'vendor', 'nyora-engine');
  ctx.log.step(`ios: scripts/buildIosXcframework.sh -> ${out}`);
  await run('bash', ['scripts/buildIosXcframework.sh'], { cwd: host, capture: false, env: { OUT_DIR: out, GRAALVM_HOME: gluon, JAVA_HOME: ctx.jdk.home } });
  const dylib = join(out, 'NyoraEngine.xcframework', 'ios-arm64', 'nyoraengine.dylib');
  const symbols = (await run('nm', ['-gU', dylib], { allowFailure: true })).stdout;
  const exported = ['nyora_request', 'nyora_register_http', 'nyora_free', 'nyora_create_isolate'].filter((s) => symbols.includes(s));
  if (exported.length !== 4) throw new Error(`xcframework exports ${exported.join(', ') || 'none'} of the four nyora_* entry points`);
  const size = statSync(dylib).size;
  ctx.log.ok(`NyoraEngine.xcframework ${(size / 1e6).toFixed(1)} MB, entry points ${exported.join(' ')}`);
  manifest.artifacts.push({ path: join(out, 'NyoraEngine.xcframework'), dylibSha256: sha256(readFileSync(dylib)), bytes: size });
  manifest.checks.entryPoints = exported;
  manifest.notes = ['nyora-ios release.yml downloads engine-latest from nyora-ios-engine; push nyora-ios-engine (data pointer) so CI republishes it'];
  return manifest;
}
