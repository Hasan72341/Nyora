import type {
  Directory as NativeDirectory,
  File as NativeFile,
} from "expo-file-system";
import type { Page, engine as Engine } from "@nyora/engine";
import { hash } from "./hash.ts";
import type { Repository } from "./repository.ts";
import { handle, type ChapterRef, type Title } from "./reading.ts";

export type ChapterPages = { total: number; descriptors?: Page[] };
export function createMediaStore(
  {
    Directory,
    File,
    Paths,
  }: Pick<typeof import("expo-file-system"), "Directory" | "File" | "Paths">,
  engine: Pick<typeof Engine, "downloadImage" | "pages">,
  store: Pick<
    Repository,
    "titleId" | "chapterId" | "get" | "saveDownload" | "removeDownload"
  >,
  limit = 128 * 1024 * 1024,
  generation: () => string = () => globalThis.crypto.randomUUID(),
) {
  const cache = new Directory(Paths.cache, "reading");
  const downloads = new Directory(Paths.document, "chapters");
  cache.create({ idempotent: true });
  downloads.create({ idempotent: true });
  const recent = new Map<string, { bytes: number; used: number }>();
  const pending = new Map<string, Promise<string>>();
  const saving = new Set<string>();
  const files = (id: string) => new Directory(downloads, id);
  const pageFile = (dir: NativeDirectory, page: number) =>
    new File(dir, String(page) + ".img");
  for (const file of cache.list()) {
    if (file instanceof File)
      recent.set(file.name, {
        bytes: file.size,
        used: file.modificationTime ?? 0,
      });
  }
  for (const dir of downloads.list()) {
    if (!(dir instanceof Directory)) continue;
    const id = dir.name.split(".")[0],
      saved = store.get("download", id);
    if (!saved || (saved.folder ?? id) !== dir.name) dir.delete();
  }
  function evict(keep?: string) {
    let bytes = [...recent.values()].reduce((n, r) => n + r.bytes, 0);
    for (const [key, row] of [...recent].sort(
      (a, b) => a[1].used - b[1].used,
    )) {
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
  function descriptorHash(descriptor: Page) {
    const headers = Object.entries(descriptor.headers ?? {}).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return hash(JSON.stringify([descriptor.url, headers]));
  }
  function mostRecent(prefix: string) {
    const matches = [...recent.entries()]
      .filter(([name]) => name.startsWith(prefix))
      .sort((a, b) => b[1].used - a[1].used);
    for (const [name] of matches) {
      const file = new File(cache, name);
      if (file.exists) return file;
      recent.delete(name);
    }
  }
  async function fetchTemporary(source: string, descriptor: Page) {
    const uri = await engine.downloadImage(
      source,
      descriptor.url,
      descriptor.headers,
    );
    if (!uri.startsWith("file://"))
      throw Error("The engine returned an invalid image file.");
    return new File(uri);
  }
  async function image(
    key: string,
    source: string,
    descriptor?: Page,
    priority = 0,
    retries = 1,
  ) {
    const fingerprint = descriptor ? descriptorHash(descriptor) : undefined;
    const prefix = key + "." + (fingerprint ? fingerprint + "." : "");
    const hit = mostRecent(prefix);
    if (hit) {
      recent.set(hit.name, { bytes: hit.size, used: Date.now() });
      return hit.uri;
    }
    if (!descriptor) throw Error("This page needs an internet connection.");
    const existing = pending.get(prefix);
    if (existing) return existing;
    const name = prefix + generation() + ".img",
      target = new File(cache, name);
    const result = lane(priority, async () => {
      let temporary: NativeFile | undefined;
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            temporary = await fetchTemporary(source, descriptor);
            break;
          } catch (error) {
            if (attempt >= retries) throw error;
          }
        }
        await temporary.move(target);
        recent.set(name, { bytes: target.size, used: Date.now() });
        evict(name);
        return target.uri;
      } finally {
        if (temporary && temporary.uri !== target.uri && temporary.exists)
          temporary.delete();
      }
    });
    pending.set(prefix, result);
    try {
      return await result;
    } finally {
      pending.delete(prefix);
    }
  }
  function cover(manga: Title) {
    if (!manga.coverUrl) return Promise.reject(Error("No cover"));
    return image(
      "cover-" + store.titleId(manga),
      manga.sourceId,
      { url: manga.coverUrl },
      5,
    );
  }
  async function openChapter(ref: ChapterRef): Promise<ChapterPages> {
    const id = store.chapterId(ref);
    const saved = store.get("download", id);
    if (saved) return { total: saved.total };
    try {
      const { pages } = await engine.pages(
        ref.manga.sourceId,
        handle(ref.chapter),
        ref.chapter.branch,
      );
      if (!pages.length) throw Error("The source returned an empty chapter.");
      return { total: pages.length, descriptors: pages };
    } catch (error) {
      const previous = store.get("history", id);
      if (previous && mostRecent(id + "-" + previous.page + "."))
        return { total: previous.total };
      throw error;
    }
  }
  async function readPage(
    ref: ChapterRef,
    pages: ChapterPages,
    index: number,
    ahead = false,
  ) {
    const id = store.chapterId(ref),
      saved = store.get("download", id);
    if (saved) {
      const local = pageFile(files(saved.folder ?? id), index);
      if (!local.exists)
        throw Error(
          "The downloaded page is missing. Repair the download to read it.",
        );
      return local.uri;
    }
    return image(
      id + "-" + index,
      ref.manga.sourceId,
      pages.descriptors?.[index],
      ahead ? 3 : 0,
    );
  }
  function invalidatePage(ref: ChapterRef, pages: ChapterPages, index: number) {
    const key = store.chapterId(ref) + "-" + index + ".",
      descriptor = pages.descriptors?.[index];
    const prefix = descriptor ? key + descriptorHash(descriptor) + "." : key;
    for (const name of recent.keys()) {
      if (!name.startsWith(prefix)) continue;
      const file = new File(cache, name);
      if (file.exists) file.delete();
      recent.delete(name);
    }
  }
  type Progress = (completed: number, total: number) => void;
  type SaveOptions = {
    signal?: AbortSignal;
    retries?: number;
    concurrency?: number;
  };
  async function writeChapter(
    ref: ChapterRef,
    onProgress: Progress,
    repair: boolean,
    options: SaveOptions = {},
  ) {
    const check = () => {
      if (options.signal?.aborted) throw Error("Download paused.");
    };
    check();
    const id = store.chapterId(ref),
      previous = store.get("download", id);
    if (saving.has(id)) throw Error("This chapter is already downloading.");
    if (previous && !repair) return;
    const folder = previous ? id + "." + generation() : id,
      stage = files(folder + ".partial"),
      target = files(folder);
    saving.add(id);
    let committed = false;
    try {
      if (stage.exists) stage.delete();
      stage.create();
      const { pages } = await engine.pages(
        ref.manga.sourceId,
        handle(ref.chapter),
        ref.chapter.branch,
      );
      if (!pages.length) throw Error("This chapter has no pages.");
      onProgress(0, pages.length);
      let cursor = 0,
        completed = 0;
      async function worker() {
        while (cursor < pages.length) {
          check();
          const i = cursor++,
            dest = pageFile(stage, i);
          if (repair) {
            await lane(4, async () => {
              let tmp: NativeFile | undefined;
              for (let attempt = 0; ; attempt++) {
                check();
                try {
                  tmp = await fetchTemporary(ref.manga.sourceId, pages[i]);
                  break;
                } catch (error) {
                  if (attempt >= (options.retries ?? 1)) throw error;
                }
              }
              try {
                check();
                await tmp.move(dest);
              } finally {
                if (tmp.uri !== dest.uri && tmp.exists) tmp.delete();
              }
            });
          } else {
            const uri = await image(
              id + "-" + i,
              ref.manga.sourceId,
              pages[i],
              4,
              options.retries ?? 1,
            );
            check();
            await new File(uri).copy(dest);
          }
          check();
          onProgress(++completed, pages.length);
        }
      }
      const workers = Array.from(
        { length: Math.max(1, Math.min(4, options.concurrency ?? 1)) },
        () => worker(),
      );
      const results = await Promise.allSettled(workers);
      const failed = results.find(
        (r): r is PromiseRejectedResult => r.status === "rejected",
      );
      if (failed) throw failed.reason;
      check();
      if (target.exists) target.delete();
      await stage.move(target);
      check();
      store.saveDownload({
        manga: ref.manga,
        chapter: ref.chapter,
        total: pages.length,
        folder,
      });
      committed = true;
      if (previous) {
        const old = files(previous.folder ?? id);
        if (old.exists) old.delete();
      }
    } finally {
      const remaining = files(folder + ".partial");
      if (remaining.exists) remaining.delete();
      if (!committed && target.exists) target.delete();
      saving.delete(id);
    }
  }
  function saveChapter(
    ref: ChapterRef,
    progress: Progress,
    options?: SaveOptions,
  ) {
    return writeChapter(ref, progress, false, options);
  }
  function repairChapter(ref: ChapterRef, progress: Progress) {
    return writeChapter(ref, progress, true);
  }
  function removeChapter(ref: ChapterRef) {
    const id = store.chapterId(ref);
    if (saving.has(id)) throw Error("Wait for the chapter download to finish.");
    const saved = store.get("download", id),
      dir = files(saved?.folder ?? id);
    store.removeDownload(ref);
    if (dir.exists) dir.delete();
  }
  return {
    cacheUsage,
    clearCache,
    cover,
    openChapter,
    readPage,
    invalidatePage,
    saveChapter,
    repairChapter,
    removeChapter,
  };
}
