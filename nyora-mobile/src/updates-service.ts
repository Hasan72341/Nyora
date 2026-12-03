import { store } from "./device";
import { engine } from "./engine";
import { fromSource, handle } from "./reading";
let current: Promise<Array<{ title: string; message: string }>> | undefined;
export function refreshLibraryUpdates(
  progress?: (done: number, total: number) => void,
) {
  if (current) return current;
  current = (async () => {
    const entries = store
        .list("library")
        .filter((item) => !item.manga.sourceId.startsWith("local:")),
      errors: Array<{ title: string; message: string }> = [];
    let index = 0,
      done = 0;
    progress?.(0, entries.length);
    async function worker() {
      while (index < entries.length) {
        const { manga } = entries[index++];
        try {
          const data = await engine.details(manga.sourceId, handle(manga));
          store.refreshChapters({
            manga: fromSource(manga.sourceId, {
              ...manga,
              ...data.manga,
              url: manga.url,
            }),
            chapters: data.chapters,
          });
        } catch (e) {
          errors.push({
            title: manga.title,
            message: e instanceof Error ? e.message : String(e),
          });
        }
        progress?.(++done, entries.length);
      }
    }
    await Promise.all([worker(), worker()]);
    return errors;
  })().finally(() => {
    current = undefined;
  });
  return current;
}
