import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitState, run } from '../workspace.mjs';
import { vendorDesktop } from '../vendor.mjs';

/**
 * nyora-desktop bundles the helper from `vendor/helper`. Its `data/` (the pinned engine commit) and
 * `src/` (the helper's committed HEAD) are re-vendored by lib/vendor.mjs with `git archive` and
 * recorded in vendor/provenance.json; the rest (Gradle wrapper, build scripts, settings) is the
 * desktop's own. Then the desktop's package-helper.mjs runs the vendored helper's jvmTest +
 * helperJar and jlinks the JRE.
 */
export async function build(ctx, { packageApp = false } = {}) {
  const desktop = join(ctx.workspace, 'nyora-desktop');
  const commit = ctx.engine.git.commit;

  // data <- the pinned engine commit; src <- the helper's committed HEAD (never its working tree).
  await vendorDesktop(ctx.workspace, { refs: { data: commit, helper: 'HEAD' }, only: ['helper', 'data'], log: ctx.log });

  ctx.log.step('desktop: npm run build:helper (package-helper.mjs: gradle helperJar + jlink JRE 17)');
  const pin = pinnedDesktopRuntime(desktop);
  const forwardJdk = jdkMatchesPin(ctx.jdk.home, pin);
  if (!forwardJdk) ctx.log.warn(`desktop: ${ctx.jdk.home} is not the ${pin.distribution || pin.vendor} ${pin.version} that runtime-lock.json pins for ${process.platform}-${process.arch}; package-helper fetches the pinned archive instead`);
  await run('npm', ['run', 'build:helper'], { cwd: desktop, capture: false, env: { NYORA_JDK_DIR: forwardJdk ? ctx.jdk.home : undefined } });
  const manifest = JSON.parse(readFileSync(join(desktop, 'resources', 'helper', 'manifest.json'), 'utf8'));
  ctx.log.ok(`resources/helper ready: jar ${manifest.jarSha256.slice(0, 12)}, catalogue ${manifest.catalogueSha256.slice(0, 12)}, ${manifest.platform}/${manifest.arch}`);

  const artifacts = [{ path: join(desktop, 'resources', 'helper'), jarSha256: manifest.jarSha256, catalogueSha256: manifest.catalogueSha256 }];
  if (packageApp) {
    const script = { darwin: 'package:mac', win32: 'package:win', linux: 'package:linux' }[process.platform];
    const arch = process.arch === 'x64' ? ':x64' : '';
    ctx.log.step(`desktop: npm run ${script}${arch}`);
    await run('npm', ['run', `${script}${arch}`], { cwd: desktop, capture: false });
    artifacts.push({ path: join(desktop, 'dist'), note: 'electron-builder output' });
  }
  const vendorState = await gitState(desktop);
  return {
    host: 'helper',
    dataCommit: commit,
    artifacts,
    checks: { helperManifest: manifest.validation || null, vendorDirty: vendorState.status.filter((l) => l.includes('vendor/')).length },
    notes: ['commit nyora-desktop vendor/helper/{data,src} + vendor/provenance.json so the release workflow builds the same helper and engine'],
  };
}

/** The runtime nyora-desktop pins for this platform/arch in runtime-lock.json, or null when it pins none. */
export function pinnedDesktopRuntime(desktop) {
  const file = join(desktop, 'runtime-lock.json');
  if (!existsSync(file)) return null;
  const lock = JSON.parse(readFileSync(file, 'utf8'));
  return lock.runtimes?.[`${process.platform}-${process.arch}`] || null;
}

/**
 * package-helper.mjs rejects an explicit NYORA_JDK_DIR whose vendor/version differ from the pin
 * (release.yml therefore only sets it on unpinned platforms). Without a pin any JDK 17 is accepted.
 */
export function jdkMatchesPin(jdkHome, pin) {
  if (!pin) return true;
  let release = '';
  try { release = readFileSync(join(jdkHome, 'release'), 'utf8'); } catch { return false; }
  const field = (name) => release.match(new RegExp(`^${name}="([^"]*)"`, 'm'))?.[1];
  return field('IMPLEMENTOR') === pin.vendor && field('JAVA_RUNTIME_VERSION') === pin.version;
}
