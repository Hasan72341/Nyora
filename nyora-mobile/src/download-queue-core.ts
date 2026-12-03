import type { ChapterRef } from "./reading";
import type { DownloadTask } from "./repository";
type Options = {
  read: () => DownloadTask[];
  write: (task: DownloadTask) => void;
  download: (
    ref: ChapterRef,
    progress: (done: number, total: number) => void,
    signal: AbortSignal,
  ) => Promise<unknown>;
  id: (ref: ChapterRef) => string;
  concurrency: () => number;
};
export function createDownloadQueue(options: Options) {
  const active = new Map<string, AbortController>(),
    waiters: Array<() => void> = [];
  const items = () =>
    options
      .read()
      .filter((t) => t.state !== "cancelled")
      .sort((a, b) => a.createdAt - b.createdAt);
  const update = (id: string, patch: Partial<DownloadTask>) => {
    const task = options.read().find((t) => t.id === id);
    if (task) options.write({ ...task, ...patch });
  };
  const settled = () => {
    if (!active.size && !items().some((t) => t.state === "queued"))
      waiters.splice(0).forEach((resolve) => resolve());
  };
  async function start(task: DownloadTask) {
    const controller = new AbortController();
    active.set(task.id, controller);
    update(task.id, { state: "downloading", error: "" });
    try {
      await options.download(
        task,
        (done, total) => {
          if (!controller.signal.aborted) update(task.id, { done, total });
        },
        controller.signal,
      );
      if (!controller.signal.aborted) update(task.id, { state: "completed" });
    } catch (e) {
      if (!controller.signal.aborted)
        update(task.id, {
          state: "failed",
          error: e instanceof Error ? e.message : String(e),
        });
    } finally {
      active.delete(task.id);
      pump();
      settled();
    }
  }
  function pump() {
    const limit = Math.max(
      1,
      Math.min(4, Math.floor(options.concurrency()) || 1),
    );
    for (const task of items()) {
      if (active.size >= limit) break;
      if (task.state === "queued" && !active.has(task.id)) void start(task);
    }
    settled();
  }
  for (const task of items())
    if (task.state === "downloading")
      options.write({
        ...task,
        state: "paused",
        error: "Paused after Nyora restarted. Resume when ready.",
      });
  queueMicrotask(pump);
  return {
    items,
    enqueue: (ref: ChapterRef) => {
      const id = options.id(ref),
        old = options.read().find((t) => t.id === id);
      if (old?.state === "completed" || active.has(id)) return;
      options.write({
        ...ref,
        id,
        state: "queued",
        done: old?.done || 0,
        total: old?.total || 0,
        createdAt: old?.createdAt || Date.now(),
      });
      queueMicrotask(pump);
    },
    pause: (id: string) => {
      active.get(id)?.abort();
      update(id, { state: "paused" });
      settled();
    },
    resume: (id: string) => {
      update(id, { state: "queued", error: "" });
      queueMicrotask(pump);
    },
    cancel: (id: string) => {
      active.get(id)?.abort();
      update(id, { state: "cancelled" });
      queueMicrotask(pump);
    },
    pauseAll: () => {
      for (const t of items())
        if (t.state === "queued" || t.state === "downloading") {
          active.get(t.id)?.abort();
          update(t.id, { state: "paused" });
        }
      settled();
    },
    resumeAll: () => {
      for (const t of items())
        if (["paused", "failed"].includes(t.state))
          update(t.id, { state: "queued", error: "" });
      queueMicrotask(pump);
    },
    idle: () =>
      active.size || items().some((t) => t.state === "queued")
        ? new Promise<void>((resolve) => waiters.push(resolve))
        : Promise.resolve(),
  };
}
