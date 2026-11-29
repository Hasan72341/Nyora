import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256 } from '../engine.mjs';
import { gradle } from '../jdk.mjs';
import { dataDir, hostDir, run } from '../workspace.mjs';

/** Pull one entry out of a jar/zip with the JDK's own `jar` tool (no zip library needed). */
export async function zipEntry(jdk, archive, entry) {
  const scratch = mkdtempSync(join(tmpdir(), 'nyora-engine-'));
  try {
    await run(join(jdk.home, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar'), ['xf', archive, entry], { cwd: scratch });
    return readFileSync(join(scratch, entry));
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}

export async function zipList(jdk, archive) {
  const out = await run(join(jdk.home, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar'), ['tf', archive]);
  return out.stdout.split('\n').filter(Boolean);
}

/** nyora-helper.jar: the fat jar the cloud nodes run and the desktop bundles. */
export async function build(ctx) {
  const host = hostDir(ctx.workspace, 'helper');
  const data = dataDir(ctx.workspace, 'helper');
  ctx.log.step('helper: ./gradlew helperJar in nyora-shared-datadriven');
  await gradle(host, ['helperJar'], { jdk: ctx.jdk, extraArgs: ctx.quiet ? ['-q'] : [] });
  const jar = join(host, 'build', 'libs', 'nyora-helper.jar');
  const size = statSync(jar).size;
  const jarSha = sha256(readFileSync(jar));

  ctx.log.step('helper: verifying what the jar carries');
  const bundled = await zipEntry(ctx.jdk, jar, 'nyora/catalogue.json');
  const expected = readFileSync(join(data, 'catalogue.json'));
  if (sha256(bundled) !== sha256(expected)) throw new Error('nyora-helper.jar bundles a catalogue.json that differs from data/catalogue.json');
  const entries = await zipList(ctx.jdk, jar);
  const factories = entries.filter((e) => /^app\/nyora\/data\/engine\/\w+EngineFactory\.class$/.test(e)).length;
  if (factories < ctx.engine.registry.length) throw new Error(`jar holds ${factories} engine factories but the registry names ${ctx.engine.registry.length}`);
  ctx.log.ok(`nyora-helper.jar ${(size / 1e6).toFixed(1)} MB, ${factories} engine factories, catalogue ${sha256(expected).slice(0, 12)}`);
  return {
    host: 'helper',
    dataCommit: ctx.engine.git.commit,
    artifacts: [{ path: jar, sha256: jarSha, bytes: size }],
    checks: { bundledCatalogueMatches: true, engineFactoriesInJar: factories },
    deploy: 'push nyora-shared-datadriven main (or dispatch deploy-helper.yml) to roll the jar to the api.nyora.xyz nodes',
  };
}
