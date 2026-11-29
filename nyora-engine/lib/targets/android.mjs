import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sha256 } from '../engine.mjs';
import { gradle } from '../jdk.mjs';
import { dataDir, hostDir } from '../workspace.mjs';
import { zipEntry, zipList } from './helper.mjs';

/** The :engine library module compiles data/engine + data/src and bundles the catalogue as an asset. */
export async function build(ctx, { apk = false } = {}) {
  const host = hostDir(ctx.workspace, 'android');
  const data = dataDir(ctx.workspace, 'android');
  const tasks = apk ? [':engine:assembleRelease', ':app:assembleRelease'] : [':engine:assembleRelease'];
  ctx.log.step(`android: ./gradlew ${tasks.join(' ')}`);
  await gradle(host, tasks, { jdk: ctx.jdk, extraArgs: ['-Dorg.gradle.jvmargs=-Xmx4g', ...(ctx.quiet ? ['-q'] : [])] });
  const aar = join(host, 'engine', 'build', 'outputs', 'aar', 'engine-release.aar');
  const size = statSync(aar).size;

  ctx.log.step('android: verifying the AAR');
  const bundled = await zipEntry(ctx.jdk, aar, 'assets/nyora/catalogue.json');
  const expected = readFileSync(join(data, 'catalogue.json'));
  if (sha256(bundled) !== sha256(expected)) throw new Error('engine-release.aar bundles a catalogue.json that differs from data/catalogue.json');
  const classesJar = await zipEntry(ctx.jdk, aar, 'classes.jar');
  const tmp = join(host, 'engine', 'build', 'nyora-engine-classes.jar');
  (await import('node:fs')).writeFileSync(tmp, classesJar);
  const factories = (await zipList(ctx.jdk, tmp)).filter((e) => /^app\/nyora\/data\/engine\/\w+EngineFactory\.class$/.test(e)).length;
  if (factories < ctx.engine.registry.length) throw new Error(`AAR holds ${factories} engine factories but the registry names ${ctx.engine.registry.length}`);
  ctx.log.ok(`engine-release.aar ${(size / 1e6).toFixed(1)} MB, ${factories} engine factories, catalogue bundled`);

  const artifacts = [{ path: aar, sha256: sha256(readFileSync(aar)), bytes: size }];
  if (apk) {
    const apkDir = join(host, 'app', 'build', 'outputs', 'apk', 'release');
    artifacts.push({ path: apkDir, note: 'signed only when the keystore env is present (see release.yml)' });
  }
  return {
    host: 'android',
    dataCommit: ctx.engine.git.commit,
    artifacts,
    checks: { bundledCatalogueMatches: true, engineFactoriesInAar: factories },
    notes: ['commit the nyora-android data submodule pointer; release.yml builds from the pinned commit via .github/scripts/init-data-submodule.sh'],
  };
}
