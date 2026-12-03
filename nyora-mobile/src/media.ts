import { randomUUID } from "expo-crypto";
import * as filesystem from "expo-file-system";
import { engine } from "./engine";
import { store } from "./device";
import type { Title, ChapterRef } from "./reading";
import { createMediaStore, type ChapterPages } from "./media-store";
export type { ChapterPages } from "./media-store";
const media = createMediaStore(
  filesystem,
  engine,
  store,
  undefined,
  randomUUID,
);
export const {
  cacheUsage,
  clearCache,
  invalidatePage,
  repairChapter,
  saveChapter,
  removeChapter,
} = media;
export async function cover(manga: Title) {
  if (manga.sourceId.startsWith("local:") && manga.coverUrl)
    return manga.coverUrl;
  return media.cover(manga);
}
export async function openChapter(ref: ChapterRef): Promise<ChapterPages> {
  if (ref.manga.sourceId.startsWith("local:")) {
    const book = store.get("local", ref.manga.id);
    if (!book) throw Error("This local comic was removed.");
    return { total: book.pages.length };
  }
  return media.openChapter(ref);
}
export async function readPage(
  ref: ChapterRef,
  pages: ChapterPages,
  index: number,
  ahead = false,
) {
  if (ref.manga.sourceId.startsWith("local:")) {
    const uri = store.get("local", ref.manga.id)?.pages[index];
    if (!uri || !new filesystem.File(uri).exists)
      throw Error("This local page is missing. Import the comic again.");
    return uri;
  }
  return media.readPage(ref, pages, index, ahead);
}
