import type { Directory as NativeDirectory, File as NativeFile } from 'expo-file-system';
import type { Page, engine as Engine } from '@nyora/engine';
import type { Repository } from './repository.ts';
import { handle, type ChapterRef, type Title } from './reading.ts';

export type ChapterPages = { total: number; descriptors?: Page[] };
export function createMediaStore(
  { Directory, File, Paths }: Pick<typeof import('expo-file-system'), 'Directory' | 'File' | 'Paths'>,
  engine: Pick<typeof Engine, 'downloadImage' | 'pages'>,
  store: Pick<Repository, 'titleId' | 'chapterId' | 'get' | 'saveDownload' | 'removeDownload'>,
  limit = 128 * 1024 * 1024,
) {
  const cache = new Directory(Paths.cache, 'reading');
  const downloads = new Directory(Paths.document, 'chapters');
  cache.create({ idempotent: true });
  downloads.create({ idempotent: true });
  const recent = new Map<string, { bytes: number; used: number }>();
  const pending = new Map<string, Promise<string>>();
  const saving = new Set<string>();
  const files = (id: string) => new Directory(downloads, id);
  const pageFile = (dir: NativeDirectory, page: number) => new File(dir, String(page) + '.img');
  for (const file of cache.list()) {
    if (file instanceof File)
      recent.set(file.name, { bytes: file.size, used: file.modificationTime ?? 0 });
  }
  for (const dir of downloads.list()) {
    if (dir instanceof Directory && !store.get('download', dir.name)) dir.delete();
  }
  function evict(keep?: string) {
    let bytes = [...recent.values()].reduce((n, r) => n + r.bytes, 0);
    for (const [key, row] of [...recent].sort((a, b) => a[1].used - b[1].used)) {
      if (bytes <= limit && recent.size <= 900) break;
      if (key === keep) continue;
      const file = new File(cache, key);
      if (file.exists) file.delete();
      recent.delete(key);
      bytes -= row.bytes;
    }
  }
  evict();

  let active = 0;
  const queued: Array<{ priority: number; resume: () => void }> = [];
  async function lane<T>(priority: number, job: () => Promise<T>) {
    if (active >= 3)
      await new Promise<void>((resume) => {
        queued.push({ priority, resume });
        queued.sort((a, b) => a.priority - b.priority);
      });
    else active++;
    try {
      return await job();
    } finally {
      const next = queued.shift();
      if (next) next.resume();
      else active--;
    }
  }

  function cacheUsage() {
    return [...recent.values()].reduce((n, r) => n + r.bytes, 0);
  }
  function clearCache() {
    for (const file of cache.list()) file.delete();
    recent.clear();
  }
  async function image(key: string, source: string, descriptor?: Page, priority = 0) {
    const name = key + '.img',
      target = new File(cache, name);
    if (target.exists) {
      recent.set(name, { bytes: target.size, used: Date.now() });
      return target.uri;
    }
    if (!descriptor) throw Error('This page needs an internet connection.');
    const existing = pending.get(name);
    if (existing) return existing;
    const fetchTemporary = async () => {
      const uri = await engine.downloadImage(source, descriptor.url, descriptor.headers);
      if (!uri.startsWith('file://')) throw Error('The engine returned an invalid image file.');
      return new File(uri);
    };
    const result = lane(priority, async () => {
      let temporary: NativeFile | undefined;
      try {
        try {
          temporary = await fetchTemporary();
        } catch {
          temporary = await fetchTemporary();
        }
        await temporary.move(target);
        recent.set(name, { bytes: target.size, used: Date.now() });
        evict(name);
        return target.uri;
      } finally {
        if (temporary && temporary.uri !== target.uri && temporary.exists) temporary.delete();
      }
    });
    pending.set(name, result);
    try {
      return await result;
    } finally {
      pending.delete(name);
    }
  }
  function cover(manga: Title) {
    if (!manga.coverUrl) return Promise.reject(Error('No cover'));
    return image('cover-' + store.titleId(manga), manga.sourceId, { url: manga.coverUrl }, 5);
  }
  async function openChapter(ref: ChapterRef): Promise<ChapterPages> {
    const id = store.chapterId(ref);
    const saved = store.get('download', id);
    if (saved && files(id).exists) return { total: saved.total };
    try {
      const { pages } = await engine.pages(ref.manga.sourceId, handle(ref.chapter), ref.chapter.branch);
      if (!pages.length) throw Error('The source returned an empty chapter.');
      return { total: pages.length, descriptors: pages };
    } catch (error) {
      const previous = store.get('history', id);
      if (previous && new File(cache, id + '-' + previous.page + '.img').exists)
        return { total: previous.total };
      throw error;
    }
  }
  function readPage(ref: ChapterRef, pages: ChapterPages, index: number, ahead = false) {
    const id = store.chapterId(ref),
      local = pageFile(files(id), index);
    if (local.exists) return Promise.resolve(local.uri);
    return image(id + '-' + index, ref.manga.sourceId, pages.descriptors?.[index], ahead ? 3 : 0);
  }
  async function saveChapter(ref: ChapterRef, onProgress: (done: number, total: number) => void) {
    const id = store.chapterId(ref);
    if (saving.has(id)) throw Error('This chapter is already downloading.');
    if (store.get('download', id) && files(id).exists) return;
    const stage = files(id + '.partial'),
      final = files(id);
    saving.add(id);
    try {
      if (stage.exists) stage.delete();
      stage.create();
      const { pages } = await engine.pages(ref.manga.sourceId, handle(ref.chapter), ref.chapter.branch);
      if (!pages.length) throw Error('This chapter has no pages.');
      onProgress(0, pages.length);
      for (let i = 0; i < pages.length; i++) {
        const source = await image(id + '-' + i, ref.manga.sourceId, pages[i], 4);
        await new File(source).copy(pageFile(stage, i));
        onProgress(i + 1, pages.length);
      }
      if (final.exists) final.delete();
      await stage.move(final);
      store.saveDownload({ ...ref, total: pages.length });
    } finally {
      // The FileSystem object changes URI when moved. Only remove the staging path.
      const remaining = files(id + '.partial');
      if (remaining.exists) remaining.delete();
      saving.delete(id);
    }
  }
  function removeChapter(ref: ChapterRef) {
    const dir = files(store.chapterId(ref));
    store.removeDownload(ref);
    if (dir.exists) dir.delete();
  }
  return { cacheUsage, clearCache, cover, openChapter, readPage, saveChapter, removeChapter };
}
