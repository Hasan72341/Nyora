import test from 'node:test';
import assert from 'node:assert/strict';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createMediaStore } from '../src/media-store.ts';

// These file adapters exercise the production media manager against real temporary files.
// Only the Expo filesystem boundary and SDK network responses are substituted.
class Entry {
  constructor(base, ...parts) {
    const path =
      base instanceof Entry ? base.path : base.startsWith('file://') ? fileURLToPath(base) : base;
    this.path = join(path, ...parts);
  }
  get uri() {
    return pathToFileURL(this.path).href;
  }
  get exists() {
    return existsSync(this.path);
  }
  get name() {
    return basename(this.path);
  }
  get size() {
    return statSync(this.path).size;
  }
  get modificationTime() {
    return statSync(this.path).mtimeMs;
  }
  delete() {
    rmSync(this.path, { recursive: true });
  }
  async move(to) {
    renameSync(this.path, to.path);
    this.path = to.path;
  }
  async copy(to) {
    copyFileSync(this.path, to.path);
  }
}
class File extends Entry {}
class Directory extends Entry {
  create() {
    mkdirSync(this.path, { recursive: true });
  }
  list() {
    return readdirSync(this.path, { withFileTypes: true }).map((d) =>
      d.isDirectory() ? new Directory(this, d.name) : new File(this, d.name),
    );
  }
}
test('session image calls, cache eviction, failed download cleanup and complete offline restart', async () => {
  const root = mkdtempSync(join(tmpdir(), 'nyora-media-'));
  const fs = { File, Directory, Paths: { cache: join(root, 'cache'), document: join(root, 'data') } };
  const ref = {
    manga: { id: '-4', sourceId: 'data:sample', title: 'Book', url: '/book' },
    chapter: { id: '9', title: 'One', url: '/chapter', branch: 'Main' },
  };
  const rows = new Map(),
    store = {
      chapterId: () => 'chapter',
      titleId: () => 'book',
      get: (kind, id) => rows.get(kind + id),
      saveDownload: (r) => rows.set('downloadchapter', r),
      removeDownload: () => rows.delete('downloadchapter'),
    };
  const pages = [
    { url: 'https://reader.invalid/p/1', headers: { Referer: 'https://reader.invalid/' } },
    { url: 'https://reader.invalid/p/2' },
  ];
  let sequence = 0,
    offline = false,
    fail = true,
    requests = [];
  const engine = {
    pages: async (id, url, branch) => {
      assert.equal(id, 'data:sample');
      assert.equal(url, '/chapter');
      assert.equal(branch, 'Main');
      if (offline) throw Error('offline');
      return { pages };
    },
    downloadImage: async (id, url, headers) => {
      requests.push([id, url, headers]);
      if (offline || (fail && url === pages[1].url)) throw Error('image failed');
      const file = new File(root, 'native-' + sequence++);
      writeFileSync(file.path, 'image');
      return file.uri;
    },
  };
  try {
    const media = createMediaStore(fs, engine, store, 5);
    const list = await media.openChapter(ref);
    const [a, b] = await Promise.all([media.readPage(ref, list, 0), media.readPage(ref, list, 0)]);
    assert.equal(a, b);
    assert.deepEqual(requests, [['data:sample', pages[0].url, pages[0].headers]]);
    await assert.rejects(
      media.saveChapter(ref, () => {}),
      /image failed/,
    );
    assert.equal(rows.has('downloadchapter'), false);
    assert.deepEqual(readdirSync(join(root, 'data', 'chapters')), []);
    fail = false;
    await media.saveChapter(ref, () => {});
    assert.equal(media.cacheUsage(), 5);
    const offlinePath = await media.readPage(ref, list, 0);
    assert.ok(offlinePath.includes('/data/chapters/chapter/'));
    media.clearCache();
    offline = true;
    requests = [];
    const restart = createMediaStore(fs, engine, store, 5);
    assert.equal((await restart.openChapter(ref)).total, 2);
    assert.equal(await restart.readPage(ref, { total: 2 }, 0), offlinePath);
    assert.deepEqual(requests, []);
    restart.removeChapter(ref);
    assert.equal(existsSync(fileURLToPath(offlinePath)), false);
    assert.equal(rows.size, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
