import { createDownloadQueue } from "./download-queue-core";
import { store } from "./device";
import { saveChapter } from "./media";
export const downloadQueue = createDownloadQueue({
  read: () => store.list("queue"),
  write: (task) => store.save("queue", task.id, task),
  id: (ref) => store.chapterId(ref),
  concurrency: () => store.preferences.download.chapters,
  download: (ref, progress, signal) =>
    saveChapter(ref, progress, {
      signal,
      retries: store.preferences.download.retries,
      concurrency: store.preferences.download.pages,
    }),
});
