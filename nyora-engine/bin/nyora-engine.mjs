#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, inspect, NATIVELY_SERVED, PLATFORMS, readCatalogue, readDeadIds, summarize } from '../lib/engine.mjs';
import { gradle, resolveJdk } from '../lib/jdk.mjs';
import { CheckFailed, log, UsageError } from '../lib/log.mjs';
import { writeLock, writeManifest } from '../lib/manifest.mjs';
import { syncOverlays } from '../lib/overlays.mjs';
import { pin } from '../lib/pin.mjs';
import { VENDORED, vendorDesktop } from '../lib/vendor.mjs';
import { ALL_TARGETS, SERVER_DUMP, SYNC_TARGETS, compareServer, generate, lintClient, readSchema } from '../lib/sync.mjs';
import { lintTrackerClient } from '../lib/tracker.mjs';
import { HOSTS, TARGETS, dataDir, findWorkspace, gitState, hostDir, run } from '../lib/workspace.mjs';

const here = dirname(fileURLToPath(import.meta.url));

const HELP = `nyora-engine — one engine commit, every host.

Usage: nyora-engine <command> [options]

  mobile build|package|resolve  Build a platform SDK, assemble matched artifacts, or install a pinned SDK.
  status                      Where each host's data submodule points, how dirty it is, and the
                              per-platform audit of the helper checkout's catalogue.
  check [--data <dir>] [--jvm] [--allow-dirty]
                              Release gate for one engine tree: registry <-> factories <-> rows,
                              schema enum, catalogue freshness, per-platform completeness; --jvm
                              also runs ./gradlew test there.
  audit --platform <p> [--data <dir>] [--json]
                              What that client shows and hides (desktop|android|ios|web|aidoku).
  pin <ref> [--hosts a,b] [--stash]
                              Point every host's data submodule at the same engine commit.
  build --target <t,...|all> [--native] [--apk] [--package] [--jdk <home>] [--quiet]
                              Run each host's own build glue: helper, web, desktop, android, ios.
  release --ref <ref> [--targets <t,...|all>] [--stash] [--native] [--apk] [--jdk <home>]
                              pin -> check --jvm -> build, then write engine-lock.json.
  vendor-desktop [--web <ref>] [--helper <ref>] [--data <ref>] [--only web,helper,data] [--desktop <dir>]
                              Re-vendor nyora-desktop/vendor/{web,helper/src,helper/data} from pushed
                              commits (web defaults to the recorded commit, else origin/main) and
                              record commit + tree hash in vendor/provenance.json.
  sync gen|check [--targets web,helper,android,ios,helper-tracker,android-tracker,ios-tracker,desktop-tracker] [--server]
                              Generate the manga sync contract (sync/nyora-sync.schema.json) and the
                              AniList/MAL tracker contract (sync/nyora-tracker.schema.json) into every
                              client, or fail while a copy is stale; --server also compares
                              the schema with the live sync server's models over ssh.
  new-engine <key> --class <Name> --domain <host> [--name <Site>] [--lang en] [--nsfw] [--data <dir>]
                              Scaffold engine file + registry line + repo row + schema entry.

Options: --jdk <home> (else NYORA_JDK_DIR, the desktop's verified JDK 17, or JAVA_HOME), --json.
`;

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = { _: [] };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = rest[i + 1];
      if (key.startsWith('no-')) opts[key.slice(3)] = false;
      else if (next !== undefined && !next.startsWith('--')) { opts[key] = next; i++; }
      else opts[key] = true;
    } else opts._.push(a);
  }
  return { command, opts };
}

const fmt = (n) => String(n).padStart(4);

async function cmdStatus(ws, opts) {
  const rows = [];
  for (const [host, meta] of Object.entries(HOSTS)) {
    const dir = dataDir(ws, host);
    if (!existsSync(join(dir, 'engine'))) { rows.push({ host, missing: true }); continue; }
    const state = await gitState(dir);
    let behind = null;
    if (opts.fetch) {
      await run('git', ['fetch', '--quiet', 'origin'], { cwd: dir, allowFailure: true });
      behind = (await run('git', ['rev-list', '--count', `HEAD..origin/main`], { cwd: dir, allowFailure: true })).stdout || null;
    }
    rows.push({ host, repo: meta.repo, ...state, behind });
  }
  const commits = new Set(rows.filter((r) => !r.missing).map((r) => r.commit));
  console.log('host      data pin   dirty  checkout');
  for (const r of rows) {
    if (r.missing) { console.log(`${r.host.padEnd(9)} MISSING    submodule not initialised`); continue; }
    console.log(`${r.host.padEnd(9)} ${r.short}    ${fmt(r.dirty)}   ${r.repo}/data${r.branch ? ` (${r.branch})` : ''}${r.behind !== null ? `  ${r.behind} behind origin/main` : ''}`);
  }
  console.log(commits.size === 1 ? `all hosts build engine ${[...commits][0].slice(0, 7)}` : `HOSTS DISAGREE: ${rows.map((r) => `${r.host}=${r.short}`).join(' ')}`);
  const report = await inspect(dataDir(ws, 'helper'));
  console.log(`\nengine ${report.git.short}: ${report.registry.length} engines, ${report.rows.total} rows (${report.rows.live} live), catalogue ${report.catalogue.hash}`);
  for (const a of Object.values(report.audits)) console.log('  ' + summarize(a));
  const overlays = await syncOverlays(ws, { check: true });
  console.log(overlays.ok ? 'host overlays (SourcePatches.kt, blocked-sources.json) match patches.json' : `HOST OVERLAYS STALE (nyora-engine pin regenerates them):\n  ${overlays.stale.join('\n  ')}`);
  if (report.problems.length) { console.log('\nproblems:'); report.problems.forEach((p) => console.log('  - ' + p)); }
  if (opts.json) console.log(JSON.stringify({ hosts: rows, engine: report, overlays }, null, 2));
  return commits.size === 1 && report.problems.length === 0 && overlays.ok ? 0 : 1;
}

async function cmdCheck(ws, opts, { jdk } = {}) {
  const dir = resolve(opts.data || dataDir(ws, 'helper'));
  log.step(`check ${dir}`);
  const report = await inspect(dir);
  const problems = [...report.problems];
  if (report.git.dirty && !opts['allow-dirty']) problems.push(`${report.git.dirty} uncommitted change(s) in ${dir}; a release builds committed engine code only (use --allow-dirty to inspect anyway)`);
  log.info(`engine ${report.git.short}${report.git.branch ? ` (${report.git.branch})` : ''}: ${report.registry.length} engines, ${report.factories.length} factories, ${report.rows.total} rows / ${report.rows.live} live, schema enum ${report.schemaEngines}`);
  for (const a of Object.values(report.audits)) (a.complete ? log.ok : log.fail)(summarize(a));
  if (dir === dataDir(ws, 'helper')) {
    const overlays = await syncOverlays(ws, { check: true });
    if (overlays.ok) log.ok('host overlays match patches.json');
    else problems.push(`host overlays lag patches.json (run \`nyora-engine pin\` or tools/generate-overlays.py): ${overlays.stale.join(', ')}`);
  }
  if (opts.jvm) {
    const j = jdk || resolveJdk(ws, opts.jdk);
    log.step(`./gradlew test (${j.source})`);
    try { await gradle(dir, ['test'], { jdk: j, extraArgs: ['-q'] }); log.ok('engine test suite passed'); }
    catch (error) { problems.push(`./gradlew test failed in ${dir}: ${error.message.split('\n').slice(-6).join(' | ')}`); }
  }
  if (problems.length) { problems.forEach((p) => log.fail(p)); throw new CheckFailed(problems); }
  log.ok('engine tree is release-ready');
  return report;
}

async function cmdAudit(ws, opts) {
  const platform = String(opts.platform || '').toLowerCase();
  if (!PLATFORMS[platform]) throw new UsageError(`--platform must be one of ${Object.keys(PLATFORMS).join(', ')}`);
  const dir = resolve(opts.data || dataDir(ws, 'helper'));
  const report = await inspect(dir, { python: null });
  const supported = new Set(report.registry);
  const policy = { deadIds: readDeadIds(dir), nativelyServed: NATIVELY_SERVED, supported: (k) => supported.has(k) };
  const result = audit(readCatalogue(dir).rows, platform, policy);
  if (opts.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(summarize(result));
    console.log(`  ${PLATFORMS[platform].solvesCloudflare ? 'solves Cloudflare on the device' : 'cannot solve Cloudflare'}: ${PLATFORMS[platform].how}`);
    for (const [engine, ids] of Object.entries(result.unsupported)) console.log(`  unsupported ${engine}: ${ids.join(', ')}`);
  }
  return 0;
}

async function cmdPin(ws, opts) {
  const ref = opts._[0];
  if (!ref) throw new UsageError('pin needs a ref (commit, branch or tag of nyora-data-driven)');
  const hosts = opts.hosts ? String(opts.hosts).split(',') : Object.keys(HOSTS);
  for (const h of hosts) if (!HOSTS[h]) throw new UsageError(`unknown host "${h}"`);
  log.step(`pin ${ref} -> ${hosts.join(', ')}`);
  const result = await pin(ws, ref, { hosts, stash: Boolean(opts.stash), log });
  const overlays = await syncOverlays(ws);
  if (overlays.stale.length) log.ok(`host overlays regenerated from patches.json: ${overlays.stale.map((f) => f.replace(ws + '/', '')).join(', ')}`);
  else log.ok('host overlays already matched patches.json');
  for (const r of result.results) if (r.changed) log.info(`now commit the pointer: git -C ${hostDir(ws, r.host)} add data`);
  return result;
}

const BUILD_ORDER = ['helper', 'web', 'desktop', 'android', 'ios'];

async function cmdBuild(ws, opts, { engine } = {}) {
  const wanted = !opts.target || opts.target === 'all' || opts.targets === 'all' ? BUILD_ORDER : String(opts.target || opts.targets).split(',').map((s) => s.trim());
  for (const t of wanted) if (!TARGETS[t]) throw new UsageError(`unknown target "${t}" (${Object.keys(TARGETS).join(', ')})`);
  const order = BUILD_ORDER.filter((t) => wanted.includes(t));
  const jdk = resolveJdk(ws, opts.jdk);
  log.info(`JDK ${jdk.version} from ${jdk.source}`);
  const report = engine || await inspect(dataDir(ws, 'helper'), { python: null });
  const pins = new Set();
  for (const t of order) pins.add((await gitState(dataDir(ws, TARGETS[t].host))).commit);
  if (pins.size > 1) throw new Error(`the hosts for ${order.join(', ')} are pinned to different engine commits; run \`nyora-engine pin <ref>\` first`);
  const ctx = { workspace: ws, jdk, log, engine: report, quiet: Boolean(opts.quiet) };
  const manifests = {};
  for (const t of order) {
    const mod = await import(`../lib/targets/${t}.mjs`);
    const extra = t === 'web' ? { helperManifest: manifests.helper } : t === 'desktop' ? { packageApp: Boolean(opts.package) } : t === 'android' ? { apk: Boolean(opts.apk) } : t === 'ios' ? { native: opts.native === true ? true : opts.native === false ? false : 'auto', outDir: opts['ios-out'] } : {};
    manifests[t] = await mod.build(ctx, extra);
    const file = writeManifest(ws, t, manifests[t]);
    log.ok(`${t}: manifest ${file}`);
  }
  return { jdk, manifests, engine: report };
}

async function cmdRelease(ws, opts) {
  const ref = opts.ref || opts._[0];
  if (!ref) throw new UsageError('release needs --ref <engine commit|branch|tag>');
  const pinned = await cmdPin(ws, { _: [ref], stash: opts.stash });
  const report = await cmdCheck(ws, { ...opts, jvm: true, data: dataDir(ws, 'helper') });
  const built = await cmdBuild(ws, { ...opts, target: opts.targets || opts.target || 'all' }, { engine: report });
  const hosts = {};
  for (const host of Object.keys(HOSTS)) hosts[host] = { repo: HOSTS[host].repo, dataCommit: (await gitState(dataDir(ws, host))).commit };
  const lock = writeLock(ws, {
    engine: { repository: 'Nyora-Manga/nyora-data-driven', commit: pinned.sha, ref, catalogueHash: report.catalogue.hash, catalogueSha256: report.catalogue.sha256, engines: report.registry, rows: report.rows },
    platforms: Object.fromEntries(Object.entries(report.audits).map(([p, a]) => [p, { visible: a.visible, hiddenBroken: a.hiddenBroken, hiddenDead: a.hiddenDead, hiddenWallB: a.hiddenWallB, unsupported: a.unsupported }])),
    hosts,
    targets: Object.fromEntries(Object.entries(built.manifests).map(([t, m]) => [t, { artifacts: m.artifacts, checks: m.checks }])),
    jdk: { version: built.jdk.version, source: built.jdk.source },
  });
  log.step('release summary');
  log.ok(`engine ${pinned.sha.slice(0, 7)} pinned in ${Object.keys(hosts).join(', ')}; lock ${lock}`);
  for (const [t, m] of Object.entries(built.manifests)) { log.info(`${t}: ${m.artifacts.map((a) => a.path).join(', ') || 'no artifact'}`); if (m.deploy) log.info(`   deploy: ${m.deploy}`); (m.notes || []).forEach((n) => log.info(`   note: ${n}`)); }
  return 0;
}

async function cmdVendorDesktop(ws, opts) {
  const only = opts.only ? String(opts.only).split(',') : undefined;
  for (const k of only || []) if (!VENDORED[k]) throw new UsageError(`unknown vendored source "${k}" (${Object.keys(VENDORED).join(', ')})`);
  const refs = Object.fromEntries(Object.keys(VENDORED).filter((k) => typeof opts[k] === 'string').map((k) => [k, opts[k]]));
  const desktop = opts.desktop ? resolve(String(opts.desktop)) : undefined;
  const { provenanceFile, provenance } = await vendorDesktop(ws, { refs, only, log, ...(desktop ? { desktop } : {}) });
  for (const [k, v] of Object.entries(provenance)) if (v?.commit) log.info(`${k}: ${v.repository}@${v.commit.slice(0, 7)} tree ${v.tree.slice(0, 12)}`);
  log.ok(`${provenanceFile} written; commit it together with nyora-desktop/vendor`);
  return 0;
}

async function cmdSync(ws, opts) {
  const mode = opts._[0];
  if (mode !== 'gen' && mode !== 'check') throw new UsageError('usage: nyora-engine sync gen|check [--targets a,b] [--server]');
  const targets = opts.targets ? String(opts.targets).split(',') : Object.keys(ALL_TARGETS);
  for (const t of targets) if (!ALL_TARGETS[t]) throw new UsageError(`unknown sync target "${t}" (${Object.keys(ALL_TARGETS).join(', ')})`);
  const failed = [];
  for (const r of generate(ws, { targets, check: mode === 'check' })) {
    const where = `${ALL_TARGETS[r.target].repo}/${ALL_TARGETS[r.target].path}`;
    if (r.state === 'current') log.ok(`${r.target}: ${where} current`);
    else if (r.written) log.ok(`${r.target}: ${where} ${r.state === 'missing' ? 'created' : 'regenerated'}`);
    else { failed.push(`${where} ${r.state}`); log.fail(`${r.target}: ${where} ${r.state}; run \`nyora-engine sync gen\``); }
  }
  if (mode === 'check') {
    for (const target of targets) {
      const tracker = !SYNC_TARGETS[target];
      const problems = tracker ? lintTrackerClient(target, ws) : lintClient(target, ws);
      for (const p of problems) log.fail(`${target}: ${p}`);
      if (!problems.length) log.ok(tracker ? `${target}: tracker sources take every query and endpoint from the contract` : `${target}: sync source uses only contract columns and tables`);
      failed.push(...problems);
    }
  }
  if (opts.server) {
    const host = typeof opts.server === 'string' ? opts.server : 'nyora';
    const dump = await run('ssh', [host, 'cd /home/ubuntu/nyora-sync-server && .venv/bin/python -'], { input: SERVER_DUMP });
    const problems = compareServer(readSchema(), JSON.parse(dump.stdout));
    for (const p of problems) log.fail(`server: ${p}`);
    if (!problems.length) log.ok(`server (${host}): every table, column and key matches the schema`);
    failed.push(...problems);
  }
  if (failed.length) throw new CheckFailed(failed);
  return 0;
}

function cmdNewEngine(ws, opts) {
  const key = String(opts._[0] || '').toLowerCase();
  const className = opts.class;
  const domain = opts.domain;
  if (!/^[a-z][a-z0-9]*$/.test(key)) throw new UsageError('new-engine needs a key: lowercase letters and digits (the catalogue "engine" value)');
  if (!className || !/^[A-Z]\w*$/.test(className)) throw new UsageError('--class <PascalCaseName> is required (file becomes engine/<Name>Engine.kt)');
  if (!domain) throw new UsageError('--domain <live host> is required');
  const dir = resolve(opts.data || dataDir(ws, 'helper'));
  const engineFile = join(dir, 'engine', `${className}Engine.kt`);
  const repoFile = join(dir, 'repo', `${key}.json`);
  if (existsSync(engineFile)) throw new Error(`${engineFile} exists`);
  if (existsSync(repoFile)) throw new Error(`${repoFile} exists`);
  const registryFile = join(dir, 'engine', 'EngineRegistry.kt');
  const registry = readFileSync(registryFile, 'utf8');
  if (new RegExp(`"${key}"\\s+to\\s+Creator`).test(registry)) throw new Error(`engine key "${key}" is already registered`);

  const template = readFileSync(join(here, '..', 'templates', 'BespokeEngine.kt.tmpl'), 'utf8');
  const name = opts.name || className;
  writeFileSync(engineFile, template.replaceAll('{{ClassName}}', className).replaceAll('{{key}}', key).replaceAll('{{domain}}', domain).replaceAll('{{Name}}', name));

  const anchor = registry.lastIndexOf(' to Creator(');
  const lineEnd = registry.indexOf('\n', anchor);
  const indent = registry.slice(registry.lastIndexOf('\n', anchor) + 1).match(/^\s*/)[0];
  const line = `\n${indent}${JSON.stringify(key).padEnd(18)}to Creator(${className}EngineFactory::create),`;
  writeFileSync(registryFile, registry.slice(0, lineEnd) + line + registry.slice(lineEnd));

  const row = { id: key.toUpperCase(), name, lang: opts.lang || 'en', nsfw: Boolean(opts.nsfw), contentType: 'MANGA', engine: key, domain, needsCustomLogic: false, config: {}, pageSize: 20, broken: false };
  writeFileSync(repoFile, JSON.stringify([row], null, 1) + '\n');

  const schemaFile = join(dir, 'schema', 'SourceDef.schema.json');
  const schemaText = readFileSync(schemaFile, 'utf8');
  const m = schemaText.match(/("engine"\s*:\s*\{[\s\S]*?"enum"\s*:\s*\[)([\s\S]*?)(\])/);
  if (!m) throw new Error('could not find the engine enum in SourceDef.schema.json');
  const items = [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  if (!items.includes(key)) {
    const sep = m[2].match(/"\s*,(\s*)"/)?.[1] ?? ' ';
    const lead = m[2].match(/^\s*/)[0];
    const trail = m[2].match(/\s*$/)[0];
    const body = lead + [...items, key].sort().map((k) => `"${k}"`).join(',' + sep) + trail;
    writeFileSync(schemaFile, schemaText.slice(0, m.index + m[1].length) + body + schemaText.slice(m.index + m[1].length + m[2].length));
  }
  log.ok(`engine/${className}Engine.kt, EngineRegistry.kt line, repo/${key}.json, schema enum`);
  log.info('next: implement the TODOs, then');
  log.info(`  (cd ${dir} && python3 tools/build-catalogue.py && ./gradlew test && ./gradlew verifyAll --args="2 20000 ${key}")`);
  return 0;
}

async function main(argv) {
  const { command, opts } = parseArgs(argv);
  if (!command || command === 'help' || command === '--help' || command === '-h') { console.log(HELP); return 0; }
  if (command === 'mobile') {
    const { mobileCli } = await import('../lib/mobile-cli.mjs');
    await mobileCli(opts);
    return 0;
  }
  const ws = findWorkspace();
  switch (command) {
    case 'status': return cmdStatus(ws, opts);
    case 'check': await cmdCheck(ws, opts); return 0;
    case 'audit': return cmdAudit(ws, opts);
    case 'pin': await cmdPin(ws, opts); return 0;
    case 'build': await cmdBuild(ws, opts); return 0;
    case 'release': return cmdRelease(ws, opts);
    case 'sync': return cmdSync(ws, opts);
    case 'vendor-desktop': return cmdVendorDesktop(ws, opts);
    case 'new-engine': return cmdNewEngine(ws, opts);
    default: throw new UsageError(`unknown command "${command}"\n${HELP}`);
  }
}

main(process.argv.slice(2)).then((code) => process.exit(code || 0), (error) => {
  if (error instanceof UsageError) { console.error(error.message); process.exit(64); }
  if (error instanceof CheckFailed) { log.fail(`check failed: ${error.message}`); process.exit(1); }
  log.fail(error.message); if (process.env.NYORA_ENGINE_DEBUG) console.error(error.stack); process.exit(1);
});
