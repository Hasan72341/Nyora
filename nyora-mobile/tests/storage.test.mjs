import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Repository } from '../src/repository.ts';
import { requireApi } from '../src/compatibility.ts';
const hash = (text) => createHash('sha256').update(text).digest('hex');
function open(path) {
  const db = new DatabaseSync(path);
  return {
    db,
    store: new Repository(
      {
        execSync: (sql) => db.exec(sql),
        runSync: (sql, ...params) => db.prepare(sql).run(...params),
        getAllSync: (sql, ...params) => db.prepare(sql).all(...params),
        getFirstSync: (sql, ...params) => db.prepare(sql).get(...params),
      },
      hash,
      () => '4f56ea24-7bcd-47d7-8695-802d1dc71c7e',
    ),
  };
}
test('guest progress, bookmarked pages, category IDs and offline metadata survive SQLite reopen and rereads', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nyora-mobile-')),
    path = join(dir, 'reader.db');
  const manga = { sourceId: 'data:example', url: '/one', id: '9223372036854775807', title: 'One' },
    chapter = { url: '/c', id: '-234', title: 'Chapter One' },
    ref = { manga, chapter };
  try {
    let { db, store } = open(path);
    store.setPreferences({ onboarded: true });
    store.addCategory('To read');
    store.favourite(manga, true);
    store.assignCategory(manga, store.list('category')[0].id);
    store.record(ref, 8, 10);
    store.record(ref, 1, 10);
    store.bookmark(ref, 1);
    store.saveDownload({ ...ref, total: 10 });
    db.close();
    ({ db, store } = open(path));
    assert.equal(store.list('history')[0].page, 1);
    assert.equal(store.list('history')[0].manga.id, manga.id);
    assert.equal(store.preferences.onboarded, true);
    assert.equal(store.list('library')[0].categories[0], store.list('category')[0].id);
    assert.equal(store.list('bookmark')[0].page, 1);
    assert.notEqual(store.titleId(manga), store.titleId({ ...manga, sourceId: 'data:other' }));
    store.favourite(manga, false);
    store.bookmark(ref, 1);
    assert.equal(store.list('bookmark').length, 0);
    assert.equal(store.list('library').length, 0);
    assert.equal(
      db.prepare('SELECT count(*) AS n FROM records WHERE deleted_at IS NOT NULL').get().n,
      2,
    );
    assert.equal(store.list('download')[0].total, 10);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('unavailable native module and incompatible API are surfaced, and a compatible retry is shared', async () => {
  const unavailable = Object.assign(Error('Engine missing'), { code: 'ENGINE_UNAVAILABLE' });
  let calls = 0;
  const ready = requireApi(async () => {
    calls++;
    if (calls === 1) throw unavailable;
    return { schemaVersion: 1, apiVersion: calls === 2 ? 2 : 1 };
  });
  await assert.rejects(ready, (error) => error === unavailable);
  await assert.rejects(ready, /different version/);
  await Promise.all([ready(), ready()]);
  assert.equal(calls, 3);
});
