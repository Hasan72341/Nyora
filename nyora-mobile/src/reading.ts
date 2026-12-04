import type { Chapter, Manga, Source } from "@nyora/engine";

export type Title = Manga & { sourceId: string };
export type ChapterRef = { manga: Title; chapter: Chapter };
export type Mode = "LTR" | "RTL" | "Webtoon" | "Vertical";

export function requireSourceId(id: string) {
  if (!/^data:[a-z0-9][a-z0-9._-]*$/.test(id))
    throw Error("Refresh the source catalogue to find this source.");
  return id;
}
export function fromSource(sourceId: string, manga: Manga): Title {
  return { ...manga, sourceId: requireSourceId(sourceId) };
}
export function handle(item: Manga | Chapter) {
  if (!item.url) throw Error("The source omitted the reading link.");
  return item.url;
}
export function filterSources(
  sources: Source[],
  options: { lang: string; adult: boolean; query: string; pins: string[] },
) {
  const query = options.query.trim().toLowerCase();
  return sources
    .filter(
      (s) =>
        /^data:[a-z0-9][a-z0-9._-]*$/.test(s.id) &&
        (!s.isNsfw || options.adult) &&
        (!options.lang || s.lang === "all" || options.lang === s.lang) &&
        (s.name + " " + s.id).toLowerCase().includes(query),
    )
    .sort(
      (a, b) =>
        Number(options.pins.includes(b.id)) -
          Number(options.pins.includes(a.id)) || a.name.localeCompare(b.name),
    );
}
export function windowAfter(index: number, total: number) {
  const next: number[] = [];
  for (let i = index + 1; i < total && i <= index + 5; i++) next.push(i);
  return next;
}
export async function hydrateWindow(
  index: number,
  total: number,
  load: (index: number) => Promise<void>,
  current: () => boolean,
) {
  if (!current() || index < 0 || index >= total) return;
  await load(index);
  const ahead = windowAfter(index, total);
  async function worker() {
    while (current() && ahead.length) {
      const next = ahead.shift()!;
      try {
        await load(next);
      } catch {
        /* The visible-page request retries in the foreground. */
      }
    }
  }
  await Promise.all([worker(), worker()]);
}
export function progressAt(index: number, total: number) {
  if (total <= 0) return null;
  const page = Math.min(Math.max(0, Math.floor(index)), total - 1);
  return { page, total, percent: (page + 1) / total };
}
