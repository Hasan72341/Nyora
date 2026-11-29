import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit, NATIVELY_SERVED, readCatalogue, readDeadIds, summarize } from '../engine.mjs';
import { buildDir } from '../manifest.mjs';
import { dataDir, exists } from '../workspace.mjs';

/**
 * The web app has no engine of its own: it browses through the cloud helper, which serves the web
 * tier (Cloudflare Wall-B hidden because the shared helper cannot clear a per-user challenge). This
 * target therefore produces the web-tier catalogue report and the deploy pointer; the jar itself
 * is the helper target's artifact.
 */
export async function build(ctx, { helperManifest } = {}) {
  const data = dataDir(ctx.workspace, 'helper');
  const catalogue = readCatalogue(data);
  const supported = new Set(ctx.engine.registry);
  const policy = { deadIds: readDeadIds(data), nativelyServed: NATIVELY_SERVED, supported: (k) => supported.has(k) };
  const web = audit(catalogue.rows, 'web', policy);
  const desktop = audit(catalogue.rows, 'desktop', policy);
  const hiddenWallB = catalogue.rows.filter((r) => r.broken !== true && String(r.cfWall || '').toUpperCase() === 'B' && !policy.deadIds.has(String(r.id).toUpperCase()))
    .map((r) => ({ id: r.id, name: r.name, domain: r.domain, engine: r.engine }));
  const report = join(buildDir(ctx.workspace), 'web-catalogue.json');
  writeFileSync(report, JSON.stringify({ dataCommit: ctx.engine.git.commit, web, desktop, hiddenOnWeb: hiddenWallB }, null, 2) + '\n');
  ctx.log.ok(summarize(web));
  ctx.log.info(`${hiddenWallB.length} Cloudflare Wall-B sources are shown to the apps and hidden from the web (list in ${report})`);

  const webRepo = join(ctx.workspace, 'nyora-web');
  const notes = [];
  if (exists(join(webRepo, 'web', 'core', 'api.js'))) {
    const api = readFileSync(join(webRepo, 'web', 'core', 'api.js'), 'utf8');
    notes.push(api.includes('/sources/catalog') ? 'nyora-web reads the catalogue from the helper at runtime; no web rebuild is needed for a source change' : 'nyora-web does not reference /sources/catalog; check how it lists sources');
  }
  return {
    host: 'helper',
    dataCommit: ctx.engine.git.commit,
    artifacts: [{ path: report }],
    checks: { webVisible: web.visible, webHiddenWallB: web.hiddenWallB, desktopVisible: desktop.visible, complete: web.complete },
    notes,
    deploy: helperManifest?.deploy || 'deploy the helper jar; the web app picks the new catalogue up on its next /sources/catalog call',
  };
}
