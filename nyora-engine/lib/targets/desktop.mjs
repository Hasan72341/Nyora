import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { dataDir, gitState, hostDir, run } from '../workspace.mjs';

/**
 * nyora-desktop bundles the helper from `vendor/helper`, a vendored snapshot of
 * nyora-shared-datadriven. Two parts of that snapshot are replaced here, the rest (Gradle wrapper,
 * build scripts, settings) stays the desktop's own pinned copy:
 *
 *  - `data/`: a `git archive` of the pinned engine commit (tracked files only, never a working copy);
 *  - `src/`: the shared checkout's helper sources and tests as they stand, because the vendored
 *    copy otherwise drifts (its SourcePatches.kt overlay and its tests lagged the shared tree, so
 *    the desktop's own jvmTest run disagreed with the helper's).
 *
 * Then the desktop's own package-helper.mjs runs the vendored helper's jvmTest + helperJar and
 * jlinks the JRE.
 */
export async function build(ctx, { packageApp = false } = {}) {
  const desktop = join(ctx.workspace, 'nyora-desktop');
  const host = hostDir(ctx.workspace, 'helper');
  const data = dataDir(ctx.workspace, 'helper');
  const vendor = join(desktop, 'vendor', 'helper');
  const vendorData = join(vendor, 'data');
  const commit = ctx.engine.git.commit;

  ctx.log.step(`desktop: vendor/helper/data <- nyora-data-driven ${commit.slice(0, 7)}`);
  const vendorRoot = join(desktop, 'vendor');
  const archive = join(vendorRoot, '.data-archive.tar');
  await run('git', ['archive', '--format=tar', '-o', archive, commit], { cwd: data });
  rmSync(vendorData, { recursive: true, force: true });
  mkdirSync(vendorData, { recursive: true });
  // Paths relative to vendor/: Windows bsdtar reads a drive letter (`D:\...`) as a remote host.
  await run('tar', ['-xf', '.data-archive.tar', '-C', relative(vendorRoot, vendorData)], { cwd: vendorRoot });
  rmSync(archive, { force: true });
  const provenanceFile = join(desktop, 'vendor', 'provenance.json');
  const provenance = JSON.parse(readFileSync(provenanceFile, 'utf8'));
  provenance.data = { ...(provenance.data || {}), repository: 'Nyora-Manga/nyora-data-driven', baseCommit: commit, includesLocalDesktopChanges: false };
  ctx.log.ok('vendor/helper/data replaced');

  const sharedState = await gitState(host);
  ctx.log.step(`desktop: vendor/helper/src <- nyora-shared-datadriven/src (${sharedState.short}${sharedState.dirty ? `, ${sharedState.dirty} uncommitted change(s)` : ''})`);
  rmSync(join(vendor, 'src'), { recursive: true, force: true });
  cpSync(join(host, 'src'), join(vendor, 'src'), { recursive: true, filter: (src) => !/(^|\/)(build|\.gradle|\.kotlin|\.DS_Store)$/.test(src) });
  provenance.helper = {
    ...(provenance.helper || {}),
    repository: 'Nyora-Manga/nyora-shared-datadriven',
    baseCommit: sharedState.commit,
    includesLocalDesktopChanges: false,
    includesUncommittedSharedChanges: sharedState.dirty > 0,
    syncedAt: new Date().toISOString(),
  };
  writeFileSync(provenanceFile, JSON.stringify(provenance, null, 2) + '\n');
  ctx.log.ok('vendor/helper/src replaced and provenance.json updated');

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
