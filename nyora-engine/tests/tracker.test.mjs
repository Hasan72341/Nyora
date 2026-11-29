import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generate } from '../lib/sync.mjs';
import { TRACKER_SOURCES, TRACKER_TARGETS, lintTrackerClient, operations, readTrackerSchema, renderTracker, validateTrackerSchema } from '../lib/tracker.mjs';

const schema = readTrackerSchema();
const ops = Object.fromEntries(operations(schema).map((op) => [op.key, op]));

test('every AniList document is a named, parameterised operation matching its declaration', () => {
  assert.deepEqual(validateTrackerSchema(schema), []);
  assert.deepEqual(Object.keys(ops), ['viewer', 'search', 'media', 'saveEntry']);
  assert.match(ops.viewer.text, /^query NyoraViewer \{ Viewer \{/, 'the documented current-user query');
  assert.ok(!JSON.stringify(schema).includes('AniChartUser'));
  for (const op of Object.values(ops)) assert.ok(!/\s{2}|\n/.test(op.text), `${op.key} is sent as one line`);
});

test('the validator rejects a renamed operation, an undeclared variable and a wrong root', () => {
  const broken = structuredClone(schema);
  broken.anilist.operations.viewer.name = 'Other';
  broken.anilist.operations.media.variables = { id: 'Int', extra: 'Int' };
  broken.anilist.operations.search.root = 'Media';
  assert.deepEqual(validateTrackerSchema(broken).map((p) => p.split(':')[0]), ['viewer', 'search', 'media']);
});

// The fields each client parses today; the shared selection must keep all of them.
const READS = {
  viewer: ['id', 'name', 'avatar { medium }', 'mediaListOptions { scoreFormat }'],
  search: ['id', 'title { userPreferred native }', 'description', 'status', 'format', 'coverImage { medium }', 'siteUrl', 'mediaListEntry { id }', 'sort: $sort', 'isAdult: $isAdult', 'page: $page', 'perPage: $perPage'],
  media: ['id', 'title { userPreferred native }', 'description', 'status', 'format', 'chapters', 'volumes', 'coverImage { medium large }', 'siteUrl', 'score(format: POINT_100)', 'userScore: score', 'progressVolumes', 'notes', 'startedAt { year month day }', 'completedAt { year month day }', 'type: MANGA'],
  saveEntry: ['id: $id', 'mediaId: $mediaId', 'status: $status', 'progress: $progress', 'progressVolumes: $progressVolumes', 'scoreRaw: $scoreRaw', 'notes: $notes', 'startedAt: $startedAt', 'completedAt: $completedAt', 'score(format: POINT_100)', 'userScore: score'],
};

test('each selection set is the union of the fields any client reads', () => {
  for (const [key, fields] of Object.entries(READS)) for (const f of fields) assert.ok(ops[key].text.includes(f), `${key} selects ${f}`);
  const entry = (text) => text.slice(text.lastIndexOf('{ id mediaId'));
  assert.equal(entry(ops.media.text), entry(ops.saveEntry.text).replace(/ \} \}$/, ' } } }'), 'media and save return the same list-entry selection');
});

test('MAL uses the documented PATCH update, the 64-character search limit and is_rereading', () => {
  const e = schema.mal.endpoints;
  assert.equal(e.updateListStatus.method, 'PATCH');
  assert.equal(e.updateListStatus.contentType, 'application/x-www-form-urlencoded');
  assert.ok(e.updateListStatus.form.includes('is_rereading'));
  assert.equal(schema.mal.isRereading, 'is_rereading');
  assert.equal(e.search.queryMaxLength, 64);
  assert.equal(e.me.path, '/users/@me');
  for (const f of ['id', 'title', 'main_picture', 'synopsis', 'status', 'media_type', 'start_date', 'num_volumes', 'num_chapters', 'my_list_status']) assert.ok(e.manga.fields.split(',').includes(f), `manga fields include ${f}`);
});

test('no client id or secret is in the contract or any generated copy', () => {
  const text = JSON.stringify(schema) + Object.keys(TRACKER_TARGETS).map((t) => renderTracker(t)).join('');
  assert.ok(!/client_?id|client_?secret|46413|f3fec032/i.test(text));
});

test('the CommonJS copy drops unset variables, rejects unknown ones and fills MAL paths', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nyora-tracker-gen-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'contract.cjs'), renderTracker('desktop-tracker'));
  const c = createRequire(import.meta.url)(join(dir, 'contract.cjs'));
  assert.deepEqual(c.anilistBody('saveEntry', { mediaId: 7, progress: 3, status: undefined, scoreRaw: null }), { query: ops.saveEntry.text, variables: { mediaId: 7, progress: 3 } });
  assert.throws(() => c.anilistBody('media', { mediaId: 1 }), /NyoraMedia has no variable mediaId/);
  assert.throws(() => c.anilistBody('nope'), /unknown AniList operation/);
  assert.equal(c.ANILIST.GRAPHQL_URL, 'https://graphql.anilist.co');
  assert.equal(c.malPath(c.MAL.UPDATE_LIST_STATUS, 12), '/manga/12/my_list_status');
  assert.equal(c.malSearchQuery('x'.repeat(100)).length, 64);
  assert.ok(Object.isFrozen(c.ANILIST.OPERATIONS.viewer));
});

test('Kotlin escapes GraphQL variables and Swift fills paths by interpolation', () => {
  const kt = renderTracker('android-tracker');
  assert.match(kt, /^package com\.nyora\.hasan72341\.scrobbling$/m);
  assert.ok(kt.includes('query NyoraMedia(\\$id: Int)'), 'a Kotlin string must not interpolate $id');
  assert.ok(kt.includes('fun mangaPath(id: Long): String = "/manga/$id"'));
  assert.match(renderTracker('helper-tracker'), /^package com\.nyora\.hasan72341\.shared\.scrobbling$/m);
  const sw = renderTracker('ios-tracker');
  assert.ok(sw.includes('static func listStatusPath(_ id: Int) -> String { "/manga/\\(id)/my_list_status" }'));
  assert.ok(sw.includes(`document: ${JSON.stringify(ops.viewer.text)}`));
  for (const t of Object.keys(TRACKER_TARGETS)) assert.equal(renderTracker(t), renderTracker(t));
});

test('check reports a stale tracker copy, and the lint flags inline queries and endpoints', (t) => {
  const ws = mkdtempSync(join(tmpdir(), 'nyora-tracker-ws-'));
  t.after(() => rmSync(ws, { recursive: true, force: true }));
  const targets = Object.keys(TRACKER_TARGETS);
  assert.ok(generate(ws, { targets }).every((r) => r.written));
  assert.ok(generate(ws, { targets, check: true }).every((r) => r.state === 'current'));
  const [desktop] = generate(ws, { targets: ['desktop-tracker'], check: true });
  writeFileSync(desktop.file, "'use strict';\n");
  assert.equal(generate(ws, { targets: ['desktop-tracker'], check: true })[0].state, 'stale');

  const root = join(ws, 'nyora-desktop');
  mkdirSync(join(root, 'electron'), { recursive: true });
  const file = join(root, TRACKER_SOURCES['desktop-tracker'][0]);
  writeFileSync(file, "const { ANILIST, anilistBody } = require('./tracker-contract.cjs');\nfetch(ANILIST.GRAPHQL_URL, { body: JSON.stringify(anilistBody('viewer')) });\n");
  assert.deepEqual(lintTrackerClient('desktop-tracker', ws), []);
  writeFileSync(file, "fetch('https://graphql.anilist.co', { body: JSON.stringify({ query: 'query Me { AniChartUser { user { id } } }' }) });\n");
  assert.deepEqual(lintTrackerClient('desktop-tracker', ws).map((p) => p.replace(/^.*has (.*);.*$/, '$1')), ['the AniList GraphQL endpoint', 'the deprecated AniChartUser query', 'an inline GraphQL operation']);
});
