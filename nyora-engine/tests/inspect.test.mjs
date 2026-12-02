import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { inspect } from '../lib/engine.mjs';

function fixture({ registerFuture = false, futureRow = true, orphan = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'nyora-engine-fixture-'));
  for (const d of ['engine', 'repo', 'schema']) mkdirSync(join(dir, d));
  writeFileSync(join(dir, 'engine', 'MadaraEngine.kt'), 'object MadaraEngineFactory : EngineFactory {}\n');
  writeFileSync(join(dir, 'engine', 'FutureEngine.kt'), 'object FutureEngineFactory {}\n');
  const registry = [
    'private val creators = linkedMapOf(',
    '    EngineId.MADARA.key       to Creator(MadaraEngineFactory::create),',
    registerFuture ? '    "future"         to Creator(FutureEngineFactory::create),' : '',
    orphan ? '    "lonely"         to Creator(LonelyEngineFactory::create),' : '',
    ')',
  ].join('\n');
  writeFileSync(join(dir, 'engine', 'EngineRegistry.kt'), registry);
  const rows = [
    { id: 'A', engine: 'madara', domain: 'a.example', broken: false },
    { id: 'B', engine: 'madara', domain: 'b.example', broken: false, cfWall: 'B', antiBot: 'cloudflare' },
    { id: 'C', engine: 'madara', domain: 'c.example', broken: true },
  ];
  if (futureRow) rows.push({ id: 'F', engine: 'future', domain: 'f.example', broken: false });
  writeFileSync(join(dir, 'repo', 'madara.json'), JSON.stringify(rows.filter((r) => r.engine === 'madara')));
  if (futureRow) writeFileSync(join(dir, 'repo', 'future.json'), JSON.stringify(rows.filter((r) => r.engine === 'future')));
  writeFileSync(join(dir, 'catalogue.json'), JSON.stringify({ count: rows.length, hash: 'x', sources: rows }));
  writeFileSync(join(dir, 'blocked-sources.json'), JSON.stringify({ deadSourceIds: [] }));
  writeFileSync(join(dir, 'schema', 'SourceDef.schema.json'), JSON.stringify({ properties: { engine: { enum: ['madara', ...(registerFuture ? ['future'] : [])] } } }));
  execSync('git init -q && git add -A && git -c user.name=t -c user.email=t@t commit -qm fixture', { cwd: dir });
  return dir;
}

test('a factory without a registry line, and a live row on a missing engine, are problems', async () => {
  const report = await inspect(fixture(), { python: null });
  assert.ok(report.problems.some((p) => p.includes('FutureEngineFactory')), report.problems.join('\n'));
  assert.ok(report.problems.some((p) => p.includes('use engine "future"')), report.problems.join('\n'));
  assert.ok(report.problems.some((p) => p.includes('catalogue incomplete for ios')), report.problems.join('\n'));
  assert.equal(report.audits.web.hiddenWallB, 1);
  assert.equal(report.audits.ios.hiddenWallB, 0);
});

test('a registered engine with no row is a problem; a complete tree has none', async () => {
  const lonely = await inspect(fixture({ registerFuture: true, orphan: true }), { python: null });
  assert.ok(lonely.problems.some((p) => p.includes('"lonely"')), lonely.problems.join('\n'));
  const clean = await inspect(fixture({ registerFuture: true }), { python: null });
  assert.deepEqual(clean.problems, []);
  assert.deepEqual(clean.registry, ['madara', 'future']);
  assert.equal(clean.rows.live, 3);
  assert.equal(clean.audits.web.visible, 2);
  assert.equal(clean.audits.desktop.visible, 3);
});

test('check --data runs the selected checkout overlay check and rejects a stale blocked list', async () => {
  const dir = fixture({registerFuture: true});
  mkdirSync(join(dir, 'tools'));
  writeFileSync(join(dir, 'patches.json'), JSON.stringify({deadSources: []}));
  writeFileSync(join(dir, 'blocked-sources.json'), JSON.stringify({deadSourceIds: ['RESTORED']}));
  writeFileSync(join(dir, 'tools/generate-overlays.py'), [
    'import json, sys, pathlib',
    'assert sys.argv[1:] == ["--check"]',
    'if json.load(open("patches.json"))["deadSources"] != json.load(open("blocked-sources.json"))["deadSourceIds"]:',
    '    print("STALE\\n  " + str(pathlib.Path("blocked-sources.json").resolve()))',
    '    sys.exit(1)',
  ].join('\n'));
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const cli = fileURLToPath(new URL('../bin/nyora-engine.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [cli, 'check', '--allow-dirty', '--data', dir],
    {env: {...process.env, NYORA_WORKSPACE: tmpdir()}, encoding: 'utf8'});
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /overlays lag patches.json.*blocked-sources\.json/);
});
