import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
import { ALL_TARGETS, SYNC_TARGETS, compareServer, generate, lintClient, readSchema, render } from '../lib/sync.mjs';

const schema = readSchema();

test('the schema keys every table, tombstones exactly the tables with deleted_at, and pushes manga first', () => {
  assert.equal(schema.tables[0].name, 'nyora_manga');
  for (const t of schema.tables) {
    assert.ok(t.columns.some((c) => c.key), `${t.name} has a primary key`);
    assert.ok(t.columns.some((c) => c.name === 'updated_at'), `${t.name} has the LWW clock`);
    assert.equal(t.tombstone, t.columns.some((c) => c.name === 'deleted_at'), t.name);
  }
});

test('the generated JS normalises rows to server columns and defaults and applies LWW', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nyora-sync-gen-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'schema.mjs'), render('web'));
  const m = await import(pathToFileURL(join(dir, 'schema.mjs')).href);
  assert.deepEqual(m.syncRow('nyora_favourite', { manga_id: 'm', bogus: 1 }), { manga_id: 'm', added_at: '', sort_key: 0, deleted_at: null, updated_at: '' });
  assert.equal(m.supersedes({ updated_at: '2026-01-02T00:00:00Z' }, { updated_at: '2026-01-01T00:00:00Z' }), true);
  assert.equal(m.supersedes({ updated_at: '2026-01-01T00:00:00Z' }, { updated_at: '2026-01-01T00:00:00Z' }), false, 'ties keep the stored row, as the server does');
  assert.throws(() => m.syncTable('nyora_nope'), /unknown sync table/);
  const reread = m.TRACKING_STATUS.find((s) => s.app === 'RE_READING');
  assert.deepEqual([reread.anilist, reread.mal, reread.malRereading], ['REPEATING', 'reading', true]);
});

test('every target renders deterministically and check reports stale copies without writing', (t) => {
  for (const target of Object.keys(SYNC_TARGETS)) assert.equal(render(target), render(target));
  const ws = mkdtempSync(join(tmpdir(), 'nyora-sync-ws-'));
  t.after(() => rmSync(ws, { recursive: true, force: true }));
  assert.deepEqual(generate(ws, { check: true }).map((r) => r.state), Object.keys(ALL_TARGETS).map(() => 'missing'));
  assert.equal(Object.keys(ALL_TARGETS).length, 8, 'four sync copies and four tracker copies');
  assert.ok(generate(ws).every((r) => r.written));
  assert.ok(generate(ws, { check: true }).every((r) => r.state === 'current'));
  writeFileSync(generate(ws, { check: true, targets: ['web'] })[0].file, '// hand edit\n');
  assert.equal(generate(ws, { check: true, targets: ['web'] })[0].state, 'stale');
});

test('server comparison names missing tables, extra tables and column or key drift', () => {
  const dump = Object.fromEntries(schema.tables.map((t) => [t.name, { columns: t.columns.map((c) => c.name), key: t.columns.filter((c) => c.key).map((c) => c.name) }]));
  assert.deepEqual(compareServer(schema, dump), []);
  dump.nyora_new = { columns: ['id'], key: ['id'] };
  dump.nyora_history.columns.push('extra');
  delete dump.nyora_update;
  assert.deepEqual(compareServer(schema, dump).map((p) => p.split(':')[0].split(' ').slice(0, 3).join(' ')), ['server table nyora_new', 'nyora_history', 'schema table nyora_update']);
});

test('the client lint flags a key the server would drop and a table it does not have', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'nyora-sync-lint-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'iOS', 'Sync'), { recursive: true });
  const file = join(root, 'iOS', 'Sync', 'NyoraSyncClient.swift');
  writeFileSync(file, 'let row: [String: Any] = ["manga_id": id, "sort_key": 0, "grant_type": "password"]\nupsert(table: "nyora_favourite", rows: [row])\n');
  assert.deepEqual(lintClient('ios', '.', { root }), []);
  writeFileSync(file, 'let row: [String: Any] = ["manga_idd": id]\nupsert(table: "nyora_favourites", rows: [row])\n');
  assert.deepEqual(lintClient('ios', '.', { root }), ['iOS/Sync/NyoraSyncClient.swift: key "manga_idd" is not a server column', 'iOS/Sync/NyoraSyncClient.swift: table "nyora_favourites" is not on the server']);
});
