import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { File, Directory, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { zipSync } from "fflate";
import { store } from "./device";
import type { LocalBook } from "./repository";
import { readComicArchive } from "./local-archive";
import type { ChapterRef, Title } from "./reading";
import { openChapter, readPage } from "./media";
const images = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
const root = new Directory(Paths.document, "local-books");
root.create({ idempotent: true });
export async function importComics(): Promise<number> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "*/*",
    multiple: true,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return 0;
  const assets = result.assets,
    archives = assets.filter((a) => /\.(cbz|zip)$/i.test(a.name)),
    photos = assets.filter((a) => images.test(a.name));
  let count = 0;
  async function save(
    name: string,
    pages: Array<{ name: string; bytes?: Uint8Array; uri?: string }>,
  ) {
    const id = randomUUID(),
      dir = new Directory(root, id);
    dir.create();
    try {
      const paths: string[] = [];
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i],
          ext = page.name.match(/\.[a-z0-9]+$/i)?.[0] || ".png",
          dest = new File(dir, String(i).padStart(5, "0") + ext);
        if (page.bytes) dest.write(page.bytes);
        else if (page.uri) await new File(page.uri).copy(dest);
        paths.push(dest.uri);
      }
      const manga: Title = {
          id,
          sourceId: "local:device",
          title: name.replace(/\.(cbz|zip)$/i, ""),
          url: "local://" + id,
          coverUrl: paths[0],
        },
        chapter = {
          id: "local:" + id,
          url: "local://" + id + "/chapter",
          title: "Local comic",
        };
      store.save("local", id, {
        id,
        manga,
        chapter,
        pages: paths,
        createdAt: Date.now(),
      });
      store.favourite(manga, true);
      count++;
    } catch (e) {
      if (dir.exists) dir.delete();
      throw e;
    }
  }
  for (const archive of archives) {
    const file = new File(archive.uri);
    if (file.size > 128 * 1024 * 1024)
      throw Error("Choose a comic smaller than 128 MB.");
    await save(archive.name, readComicArchive(await file.bytes()));
  }
  if (photos.length) {
    photos.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    if (
      photos.length > 1000 ||
      photos.reduce((n, a) => n + (a.size || 0), 0) > 256 * 1024 * 1024
    )
      throw Error("Choose fewer than 1,000 images and 256 MB.");
    const photoBytes = photos.map((a) => new File(a.uri).size);
    if (
      photoBytes.some((n) => n > 25 * 1024 * 1024) ||
      photoBytes.reduce((a, b) => a + b, 0) > 256 * 1024 * 1024
    )
      throw Error("Choose images under 25 MB each and 256 MB total.");
    await save(
      photos.length === 1 ? photos[0].name : "Imported comic",
      photos.map((a) => ({ name: a.name, uri: a.uri })),
    );
  }
  if (!count) throw Error("Choose a CBZ, ZIP, or supported image file.");
  return count;
}
export function localBook(manga: Title) {
  return manga.sourceId.startsWith("local:")
    ? store.get("local", manga.id)
    : undefined;
}
export function removeLocalBook(book: LocalBook) {
  const dir = new Directory(root, book.id);
  store.favourite(book.manga, false);
  for (const item of store.list("history"))
    if (item.manga.id === book.manga.id)
      store.forget("history", store.chapterId(item));
  for (const item of store.list("bookmark"))
    if (item.manga.id === book.manga.id) store.forget("bookmark", item.id);
  store.forget("local", book.id);
  if (dir.exists) dir.delete();
}
export async function exportComic(ref: ChapterRef) {
  if (!localBook(ref.manga) && !store.get("download", store.chapterId(ref)))
    throw Error("Download this chapter before exporting it.");
  const pages = await openChapter(ref);
  if (pages.total > 1000)
    throw Error("This chapter has too many pages for one archive.");
  const entries: Record<string, Uint8Array> = {};
  let bytes = 0;
  for (let i = 0; i < pages.total; i++) {
    const page = new File(await readPage(ref, pages, i));
    const data = await page.bytes();
    bytes += data.byteLength;
    if (bytes > 256 * 1024 * 1024)
      throw Error("This chapter is too large to export as one file.");
    const head = data.subarray(0, 12),
      ext =
        head[0] === 0x89 && head[1] === 0x50
          ? "png"
          : head[0] === 0x47 && head[1] === 0x49
            ? "gif"
            : head[0] === 0x52 && head[1] === 0x49
              ? "webp"
              : "jpg";
    entries[String(i + 1).padStart(4, "0") + "." + ext] = data;
  }
  const format = store.preferences.download.format,
    name = (ref.manga.title + " - " + ref.chapter.title)
      .replace(/[^\p{L}\p{N} ._-]/gu, "_")
      .slice(0, 120),
    file = new File(Paths.cache, name + "." + format);
  file.write(zipSync(entries, { level: 0 }));
  if (!(await Sharing.isAvailableAsync()))
    throw Error("File sharing is unavailable.");
  await Sharing.shareAsync(file.uri, {
    mimeType:
      format === "cbz" ? "application/vnd.comicbook+zip" : "application/zip",
    UTI: "public.zip-archive",
    dialogTitle: "Save comic archive",
  });
}
