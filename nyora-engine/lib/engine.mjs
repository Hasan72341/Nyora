import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitState, run } from './workspace.mjs';

/**
 * Inspection of one nyora-data-driven tree: what the registry compiles, what the catalogue needs,
 * and the per-platform audit. The gate here is a line-for-line port of
 * `app.nyora.data.catalogue.CatalogueGate` (the Kotlin is the authority; `tests/gate.test.mjs`
 * pins both to the same expectations).
 */

/** The only per-platform fact: whether the client clears a Cloudflare JavaScript interstitial. */
export const PLATFORMS = {
  desktop: { solvesCloudflare: true, how: 'Chromium session in the Electron shell' },
  android: { solvesCloudflare: true, how: 'WebView CloudflareInterceptor' },
  ios: { solvesCloudflare: true, how: 'hidden WKWebView (NyoraCloudflareSolver) feeding the on-device engine' },
  web: { solvesCloudflare: false, how: 'shared cloud helper; no per-user cf_clearance' },
  aidoku: { solvesCloudflare: false, how: 'shared cloud helper' },
};

/** Engine keys a host renders with a native adapter rather than a bundled data engine. */
export const NATIVELY_SERVED = new Set(); // every live engine is bundled since the MangaFire port; a host may still add natively served keys here

export const VERDICT = Object.freeze({
  VISIBLE: 'VISIBLE', HIDDEN_BROKEN: 'HIDDEN_BROKEN', HIDDEN_DEAD: 'HIDDEN_DEAD', HIDDEN_WALL_B: 'HIDDEN_WALL_B', UNSUPPORTED: 'UNSUPPORTED',
});

export function verdict(row, platform, policy) {
  const engine = String(row.engine || '').trim().toLowerCase();
  const id = String(row.id || '').trim();
  const native = policy.nativelyServed.has(engine);
  if (policy.deadIds.has(id.toUpperCase())) return VERDICT.HIDDEN_DEAD;
  if (row.broken === true && !native) return VERDICT.HIDDEN_BROKEN;
  if (!policy.supported(engine) && !native) return VERDICT.UNSUPPORTED;
  if (!PLATFORMS[platform].solvesCloudflare && String(row.cfWall || '').toUpperCase() === 'B') return VERDICT.HIDDEN_WALL_B;
  return VERDICT.VISIBLE;
}

export function audit(rows, platform, policy) {
  const out = { platform, visible: 0, hiddenBroken: 0, hiddenDead: 0, hiddenWallB: 0, unsupported: {} };
  for (const row of rows) {
    switch (verdict(row, platform, policy)) {
      case VERDICT.VISIBLE: out.visible++; break;
      case VERDICT.HIDDEN_BROKEN: out.hiddenBroken++; break;
      case VERDICT.HIDDEN_DEAD: out.hiddenDead++; break;
      case VERDICT.HIDDEN_WALL_B: out.hiddenWallB++; break;
      default: {
        const key = String(row.engine || '').trim().toLowerCase() || '<blank>';
        (out.unsupported[key] ||= []).push(String(row.id).trim());
      }
    }
  }
  out.unsupported = Object.fromEntries(Object.entries(out.unsupported).sort(([a], [b]) => a.localeCompare(b)));
  out.unsupportedRows = Object.values(out.unsupported).reduce((n, ids) => n + ids.length, 0);
  out.complete = out.unsupportedRows === 0;
  return out;
}

export const summarize = (a) => `${a.platform}: ${a.visible} visible, hidden broken=${a.hiddenBroken} dead=${a.hiddenDead} wallB=${a.hiddenWallB}`
  + (a.complete ? '' : `, UNSUPPORTED ${a.unsupportedRows} rows: ${Object.entries(a.unsupported).map(([k, v]) => `${k}(${v.length})`).join(', ')}`);

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function readRegistry(dir) {
  const source = readFileSync(join(dir, 'engine', 'EngineRegistry.kt'), 'utf8');
  const keys = [];
  for (const m of source.matchAll(/^\s*(?:"([a-z0-9_-]+)"|EngineId\.([A-Z_]+)\.key)\s+to\s+Creator/gm)) keys.push((m[1] || m[2]).toLowerCase());
  return { source, keys };
}

export function readFactories(dir) {
  const engineDir = join(dir, 'engine');
  const factories = [];
  for (const name of readdirSync(engineDir).sort()) {
    if (!name.endsWith('.kt') || name === 'EngineRegistry.kt') continue;
    const text = readFileSync(join(engineDir, name), 'utf8');
    for (const m of text.matchAll(/^(?:object|class)\s+(\w+EngineFactory)\b/gm)) factories.push({ name: m[1], file: name });
  }
  return factories;
}

export function readRepoRows(dir) {
  const repo = join(dir, 'repo');
  const rows = [];
  for (const name of readdirSync(repo).sort()) {
    if (!name.endsWith('.json')) continue;
    for (const row of JSON.parse(readFileSync(join(repo, name), 'utf8'))) rows.push({ ...row, _file: name });
  }
  return rows;
}

export function readCatalogue(dir) {
  const file = join(dir, 'catalogue.json');
  const bytes = readFileSync(file);
  const doc = JSON.parse(bytes.toString('utf8'));
  return { doc, rows: doc.sources || [], sha256: sha256(bytes), hash: doc.hash || null, bytes: bytes.length };
}

export function readDeadIds(dir) {
  const file = join(dir, 'blocked-sources.json');
  if (!existsSync(file)) return new Set();
  return new Set((JSON.parse(readFileSync(file, 'utf8')).deadSourceIds || []).map((s) => String(s).toUpperCase()));
}

export function readSchemaEngines(dir) {
  const schema = JSON.parse(readFileSync(join(dir, 'schema', 'SourceDef.schema.json'), 'utf8'));
  return schema?.properties?.engine?.enum || [];
}

/** Static inspection; `problems` is empty when the tree is release-ready. */
export async function inspect(dir, { python = 'python3' } = {}) {
  const registry = readRegistry(dir);
  const supportedSet = new Set(registry.keys);
  const factories = readFactories(dir);
  const rows = readRepoRows(dir);
  const catalogue = readCatalogue(dir);
  const deadIds = readDeadIds(dir);
  const schemaEngines = readSchemaEngines(dir);
  const policy = { deadIds, nativelyServed: NATIVELY_SERVED, supported: (k) => supportedSet.has(k) };
  const problems = [];

  const unregistered = factories.filter((f) => !registry.source.includes(f.name));
  for (const f of unregistered) problems.push(`engine/${f.file} declares ${f.name} but EngineRegistry.kt does not register it`);

  const live = rows.filter((r) => r.broken !== true);
  const unknown = new Map();
  for (const r of live) {
    const k = String(r.engine || '').toLowerCase();
    if (!supportedSet.has(k) && !NATIVELY_SERVED.has(k)) unknown.set(k, (unknown.get(k) || 0) + 1);
  }
  for (const [k, n] of unknown) problems.push(`${n} live row${n === 1 ? '' : 's'} use engine "${k}", which the registry does not provide`);

  const referenced = new Set(rows.map((r) => String(r.engine || '').toLowerCase()));
  for (const k of registry.keys) if (!referenced.has(k)) problems.push(`engine "${k}" is registered but no repo/*.json row uses it, so no client can reach it`);

  for (const k of registry.keys) if (!schemaEngines.includes(k)) problems.push(`schema/SourceDef.schema.json engine enum lacks "${k}"`);

  const repoIds = new Set(rows.map((r) => r.id));
  const catIds = new Set(catalogue.rows.map((r) => r.id));
  if (repoIds.size !== catIds.size || [...repoIds].some((id) => !catIds.has(id))) {
    problems.push(`catalogue.json is stale: ${repoIds.size} repo rows vs ${catIds.size} catalogue rows (run python3 tools/build-catalogue.py)`);
  } else if (python) {
    const check = await run(python, ['tools/build-catalogue.py', '--check'], { cwd: dir, allowFailure: true });
    if (check.code === 127 || /not found|No such file/i.test(check.stderr) && !check.stdout) { /* no python: skip */ }
    else if (check.code !== 0) problems.push(`tools/build-catalogue.py --check failed: ${(check.stdout || check.stderr).split('\n').pop()}`);
  }

  const audits = Object.fromEntries(Object.keys(PLATFORMS).map((p) => [p, audit(catalogue.rows, p, policy)]));
  for (const [p, a] of Object.entries(audits)) if (!a.complete) problems.push(`catalogue incomplete for ${p}: ${summarize(a)}`);

  const engineCounts = {};
  for (const r of live) engineCounts[String(r.engine).toLowerCase()] = (engineCounts[String(r.engine).toLowerCase()] || 0) + 1;

  return {
    dir,
    git: await gitState(dir),
    registry: registry.keys,
    factories,
    // `live` follows the generated catalogue (liveness + patches folded in), not the raw repo flag.
    rows: { total: rows.length, live: catalogue.rows.filter((r) => r.broken !== true).length, repoNotBroken: live.length, byEngine: engineCounts },
    catalogue: { rows: catalogue.rows.length, sha256: catalogue.sha256, hash: catalogue.hash },
    deadIds: deadIds.size,
    schemaEngines: schemaEngines.length,
    audits,
    problems,
  };
}
