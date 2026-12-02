import { mkdirSync, readFileSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { archiveFramework, installSdk, packageSdk, readPins, sealArtifact } from './mobile-sdk.mjs';
import { run } from './workspace.mjs';
import { resolveJdk } from './jdk.mjs';
import { log } from './log.mjs';
import { build as buildIos } from './targets/ios.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
export async function mobileCli(opts) {
  const [command, platform] = opts._;
  if (command === 'resolve') {
    if (!opts.lock) throw Error('mobile resolve requires --lock FILE');
    await installSdk(JSON.parse(readFileSync(opts.lock)), opts.vendor || join(root, 'packages/nyora-engine/vendor'));
    return;
  }
  if (!opts.out) throw Error('mobile build/package requires --out DIR');
  const out = resolve(opts.out);
  if (command === 'package') {
    if (!opts['base-url']) throw Error('mobile package requires --base-url ending in /');
    const lock = packageSdk({ android: resolve(opts.android), ios: resolve(opts.ios), out, baseUrl: opts['base-url'],
      expectedPins: { sourceCommit: opts['source-commit'], hostCommit: opts['host-commit'], compilerCommit: opts['compiler-commit'] } });
    console.log(JSON.stringify(lock));
    return;
  }
  if (command !== 'build' || !['android','ios'].includes(platform) || !opts.host) throw Error('Expected mobile build android|ios --host DIR --out DIR');
  const host = resolve(opts.host);
  const pins = readPins(host, root);
  mkdirSync(out, { recursive: true });
  let file;
  if (platform === 'android') {
    const project = join(root, 'nyora-engine/mobile/android');
    await run(join(host, 'gradlew'), ['-p',project,'-Phost=' + host,'testReleaseUnitTest','assembleRelease'], { cwd: host, capture: false });
    file = join(out, 'nyora-engine.aar');
    copyFileSync(join(project, 'build/outputs/aar/nyora-mobile-engine-release.aar'), file);
  } else {
    const workspace = dirname(host);
    if (!host.endsWith('/nyora-shared-datadriven')) throw Error('iOS compiler expects a checkout named nyora-shared-datadriven');
    const testBinary = join(out, 'source-profile-test');
    await run('xcrun', ['swiftc', join(root, 'packages/nyora-engine/ios/SourceProfile.swift'), join(root, 'nyora-engine/mobile/apple-test/main.swift'), '-o', testBinary], { capture: false });
    await run(testBinary, [], { capture: false });
    const fixtureRoot = join(host, 'testdata/fixtures');
    const { sources } = JSON.parse(readFileSync(join(fixtureRoot, 'index.json')));
    const zones = new Set(sources.map(id => JSON.parse(readFileSync(join(fixtureRoot, id.replace(/^data:/, ''), 'fixture.json'))).timeZone));
    if (zones.size !== 1 || typeof [...zones][0] !== 'string') throw Error('Expected one recording time zone for the native fixture suite');
    const [fixtureZone] = zones;
    new Intl.DateTimeFormat('en', { timeZone: fixtureZone }); // Check the zone before passing it to the test runtime.
    await buildIos({ workspace, jdk: resolveJdk(workspace, opts.jdk), quiet: false, log, engine: { git: { commit: pins.sourceCommit } } }, { native: true, outDir: out, fixtureZone });
    file = join(out, 'NyoraEngine.xcframework.zip');
    archiveFramework(join(out, 'NyoraEngine.xcframework'), file);
  }
  if (JSON.stringify(readPins(host, root)) !== JSON.stringify(pins)) throw Error('Build inputs changed during compilation');
  sealArtifact({ platform, file, pins });
}
