import type { Chapter } from "@nyora/engine";
import { handle, progressAt, type Title, type ChapterRef } from "./reading.ts";
import {
  mergePreferences,
  defaultPreferences,
  type MobilePreferences,
  type ReaderPreferences,
} from "./parity.ts";
import {
  decodeBackup,
  encodeBackup,
  type Snapshot,
  type StoredRecord,
} from "./portable.ts";
export interface Database {
  execSync(sql: string): void;
  runSync(sql: string, ...params: (string | number | null)[]): unknown;
  getFirstSync<T>(sql: string, ...params: (string | number | null)[]): T | null;
  getAllSync<T>(sql: string, ...params: (string | number | null)[]): T[];
}
export type Preferences = MobilePreferences;
export type Details = { manga: Title; chapters: Chapter[] };
export type Checkpoint = ChapterRef & {
  page: number;
  total: number;
  percent: number;
  updatedAt?: number;
};
export type Category = { id: string; name: string };
export type LibraryItem = {
  manga: Title;
  categories: string[];
  status?: string;
  addedAt?: number;
};
export type Bookmark = ChapterRef & {
  id: string;
  page: number;
  note?: string;
  createdAt?: number;
};
export type Download = ChapterRef & { total: number; folder?: string };
export type DownloadTask = ChapterRef & {
  id: string;
  state:
    | "queued"
    | "downloading"
    | "paused"
    | "failed"
    | "completed"
    | "cancelled";
  done: number;
  total: number;
  error?: string;
  createdAt: number;
};
export type LocalBook = {
  id: string;
  manga: Title;
  chapter: Chapter;
  pages: string[];
  createdAt: number;
};
export type Updates = {
  pendingCount?: number;
  knownCount?: number;
  latestTitle?: string;
  manga: Title;
  known: string[];
  chapters: Chapter[];
  checkedAt: number;
};
export type TrackerLink = {
  manga: Title;
  tracker: string;
  remoteId: string;
  title?: string;
  status?: string;
  progress?: number;
  score?: number;
};
export type Entities = {
  preferences: Preferences;
  details: Details;
  history: Checkpoint;
  category: Category;
  library: LibraryItem;
  bookmark: Bookmark;
  download: Download;
  titlePrefs: { manga: Title; preferences: Partial<ReaderPreferences> };
  sourcePrefs: { pinned: boolean; enabled: boolean };
  membership: { manga: Title; category: string };
  updates: Updates;
  queue: DownloadTask;
  local: LocalBook;
  chapterRead: ChapterRef & { read: boolean };
  tracking: TrackerLink;
  cache: { value: unknown; at: number };
};
export class Repository {
  private listeners = new Set<() => void>();
  private revision = 0;
  private db: Database;
  private hash: (s: string) => string;
  private uuid: () => string;
  private owner = "";
  private clockOffset = 0;
  constructor(
    db: Database,
    hash: (input: string) => string,
    uuid: () => string,
  ) {
    this.db = db;
    this.hash = hash;
    this.uuid = uuid;
    db.execSync(
      `CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,updated_at TEXT NOT NULL,deleted_at TEXT,PRIMARY KEY(kind,id));CREATE INDEX IF NOT EXISTS by_kind_time ON records(kind,updated_at DESC);`,
    );
    const legacy = this.get("preferences", "device") as
      | Partial<Preferences>
      | undefined;
    if (legacy?.onboarded && !("installedSources" in legacy))
      this.setPreferences({
        installedSources: [
          ...new Set(["data:mangadex", ...(legacy.pins || [])]),
        ],
        pins: legacy.pins?.length ? legacy.pins : ["data:mangadex"],
      });
  }
  titleId(manga: Title) {
    return this.hash(manga.sourceId + "\0" + handle(manga));
  }
  chapterId(ref: ChapterRef) {
    return this.hash(this.titleId(ref.manga) + "\0" + handle(ref.chapter));
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  snapshot = () => this.revision;
  private changed() {
    this.revision++;
    this.listeners.forEach((fn) => fn());
  }
  setAccountOwner(owner: string) {
    this.owner = owner;
  }
  setServerClockOffset(offset: number) {
    if (Number.isFinite(offset)) this.clockOffset = offset;
  }
  private now(kind: string, id: string) {
    const prev = this.db.getFirstSync<{ updated_at: string }>(
      "SELECT updated_at FROM records WHERE kind=? AND id=?",
      kind,
      id,
    );
    return new Date(
      Math.max(
        Date.now() + this.clockOffset,
        (Date.parse(prev?.updated_at || "") || 0) + 1,
      ),
    ).toISOString();
  }
  private atomic<T>(fn: () => T): T {
    this.db.execSync("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.execSync("COMMIT");
      return result;
    } catch (e) {
      this.db.execSync("ROLLBACK");
      throw e;
    }
  }
  get<K extends keyof Entities>(kind: K, id: string): Entities[K] | undefined {
    const row = this.db.getFirstSync<{ body: string }>(
      "SELECT body FROM records WHERE kind=? AND id=? AND deleted_at IS NULL",
      kind,
      id,
    );
    return row ? JSON.parse(row.body) : undefined;
  }
  list<K extends keyof Entities>(kind: K): Entities[K][] {
    return this.db
      .getAllSync<{
        body: string;
      }>(
        "SELECT body FROM records WHERE kind=? AND deleted_at IS NULL ORDER BY updated_at DESC,rowid DESC",
        kind,
      )
      .map((r) => JSON.parse(r.body));
  }
  private put<K extends keyof Entities>(
    kind: K,
    id: string,
    value: Entities[K],
  ) {
    this.db.runSync(
      `INSERT INTO records(kind,id,body,updated_at) VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at,deleted_at=NULL`,
      kind,
      id,
      JSON.stringify(value),
      this.now(kind, id),
    );
  }
  private remove(kind: keyof Entities, id: string) {
    const row = this.get(kind, id);
    if (!row) return;
    const at = this.now(kind, id);
    this.db.runSync(
      "UPDATE records SET body=?,updated_at=?,deleted_at=? WHERE kind=? AND id=?",
      JSON.stringify({
        ...row,
        ...(this.owner ? { deletedFor: this.owner } : {}),
      }),
      at,
      at,
      kind,
      id,
    );
  }
  save<K extends keyof Entities>(kind: K, id: string, value: Entities[K]) {
    this.put(kind, id, value);
    this.changed();
  }
  forget(kind: keyof Entities, id: string) {
    this.remove(kind, id);
    this.changed();
  }
  clear(kind: keyof Entities) {
    const rows = this.db.getAllSync<{ id: string }>(
      "SELECT id FROM records WHERE kind=? AND deleted_at IS NULL",
      kind,
    );
    this.atomic(() => rows.forEach((r) => this.remove(kind, r.id)));
    this.changed();
  }
  get preferences() {
    const prefs = mergePreferences(
      (this.get("preferences", "device") || {}) as unknown as Record<
        string,
        unknown
      >,
    );
    const sourceRows = this.db.getAllSync<{ id: string; body: string }>(
      "SELECT id,body FROM records WHERE kind=? AND deleted_at IS NULL",
      "sourcePrefs",
    );
    for (const row of sourceRows) {
      const state = JSON.parse(row.body);
      prefs.pins = prefs.pins.filter((id) => id !== row.id);
      if (state.pinned) prefs.pins.push(row.id);
      prefs.installedSources = prefs.installedSources.filter(
        (id) => id !== row.id,
      );
      if (state.enabled) prefs.installedSources.push(row.id);
    }
    return prefs;
  }
  setPreferences(patch: Partial<Preferences> | Record<string, unknown>) {
    const previous = this.preferences,
      next = mergePreferences(
        previous as unknown as Record<string, unknown>,
        patch as Record<string, unknown>,
      );
    this.atomic(() => {
      this.put("preferences", "device", next);
      for (const key of ["pins", "installedSources"] as const) {
        if (!(key in patch)) continue;
        for (const id of new Set([...previous[key], ...next[key]])) {
          const existing = this.get("sourcePrefs", id) || {
            enabled: previous.installedSources.includes(id),
            pinned: previous.pins.includes(id),
          };
          this.put("sourcePrefs", id, {
            ...existing,
            [key === "pins" ? "pinned" : "enabled"]: next[key].includes(id),
          });
        }
      }
    });
    this.changed();
  }
  resetPreferences() {
    this.setPreferences({ ...defaultPreferences, onboarded: true });
  }
  readerPreferences(manga: Title): ReaderPreferences {
    const global = this.preferences,
      local = this.get("titlePrefs", this.titleId(manga));
    return mergePreferences(global as unknown as Record<string, unknown>, {
      reader: local?.preferences || {},
    }).reader;
  }
  setTitlePreferences(manga: Title, patch: Partial<ReaderPreferences>) {
    const id = this.titleId(manga),
      old = this.get("titlePrefs", id);
    this.put("titlePrefs", id, {
      manga,
      preferences: { ...old?.preferences, ...patch },
    });
    this.changed();
  }
  saveDetails(value: Details) {
    const id = this.titleId(value.manga);
    this.atomic(() => {
      this.put("details", id, value);
      const old = this.get("updates", id);
      if (!old)
        this.put("updates", id, {
          manga: value.manga,
          known: value.chapters.filter((c) => c.url).map(handle),
          chapters: [],
          checkedAt: Date.now(),
        });
    });
    this.changed();
  }
  refreshChapters(value: Details) {
    const id = this.titleId(value.manga),
      old = this.get("updates", id),
      prior = this.get("details", id);
    const known = new Set(
        old?.known || prior?.chapters.filter((c) => c.url).map(handle) || [],
      ),
      fresh =
        (old || prior) && !(old?.pendingCount && !old.known.length && !prior)
          ? value.chapters.filter((c) => !!c.url && !known.has(c.url))
          : [];
    const notifications = new Map((old?.chapters || []).map((c) => [c.url, c]));
    fresh.forEach((c) => notifications.set(c.url, c));
    this.atomic(() => {
      this.put("details", id, value);
      this.put("updates", id, {
        manga: value.manga,
        known: value.chapters.filter((c) => c.url).map(handle),
        chapters: [...notifications.values()],
        pendingCount: old?.pendingCount || 0,
        latestTitle: old?.latestTitle || "",
        checkedAt: Date.now(),
      });
    });
    this.changed();
  }
  markUpdatesSeen(manga?: Title) {
    const items = manga
      ? [this.get("updates", this.titleId(manga))]
      : this.list("updates");
    this.atomic(() => {
      for (const old of items)
        if (old)
          this.put("updates", this.titleId(old.manga), {
            ...old,
            chapters: [],
            pendingCount: 0,
            latestTitle: "",
          });
    });
    this.changed();
  }
  favourite(manga: Title, enabled: boolean) {
    const id = this.titleId(manga);
    if (enabled) {
      const old = this.get("library", id);
      this.put("library", id, {
        manga,
        categories: old?.categories || [],
        status: old?.status || "PLANNED",
        addedAt: old?.addedAt || Date.now(),
      });
    } else this.remove("library", id);
    this.changed();
  }
  setStatus(manga: Title, status: string) {
    const id = this.titleId(manga),
      old = this.get("library", id);
    if (old) this.put("library", id, { ...old, status });
    this.changed();
  }
  addCategory(name: string) {
    const title = name.trim();
    if (!title) return;
    const id = this.uuid();
    this.put("category", id, { id, name: title });
    this.changed();
    return id;
  }
  renameCategory(id: string, name: string) {
    if (!this.get("category", id) || !name.trim()) return;
    this.put("category", id, { id, name: name.trim() });
    this.changed();
  }
  removeCategory(id: string) {
    this.atomic(() => {
      for (const item of this.list("library"))
        if (item.categories.includes(id)) {
          this.put("library", this.titleId(item.manga), {
            ...item,
            categories: item.categories.filter((c) => c !== id),
          });
          this.remove("membership", id + "|" + this.titleId(item.manga));
        }
      this.remove("category", id);
    });
    this.changed();
  }
  assignCategory(manga: Title, category: string) {
    if (!this.get("category", category)) return;
    const id = this.titleId(manga),
      old = this.get("library", id) || {
        manga,
        categories: [],
        status: "PLANNED",
        addedAt: Date.now(),
      },
      on = !old.categories.includes(category);
    this.atomic(() => {
      this.put("library", id, {
        ...old,
        categories: on
          ? [...old.categories, category]
          : old.categories.filter((c) => c !== category),
      });
      const key = category + "|" + id;
      if (on) this.put("membership", key, { manga, category });
      else {
        if (!this.get("membership", key))
          this.put("membership", key, { manga, category });
        this.remove("membership", key);
      }
    });
    this.changed();
  }
  record(ref: ChapterRef, page: number, total: number) {
    if (
      this.preferences.incognito ||
      (this.preferences.noNsfwHistory && ref.manga.isNsfw)
    )
      return;
    const point = progressAt(page, total);
    if (!point) return;
    this.put("history", this.chapterId(ref), {
      ...ref,
      ...point,
      updatedAt: Date.now(),
    });
    const saved = this.get("library", this.titleId(ref.manga));
    if (saved && saved.status === "PLANNED")
      this.put("library", this.titleId(ref.manga), {
        ...saved,
        status: "READING",
      });
    this.changed();
  }
  setRead(ref: ChapterRef, read: boolean) {
    this.put("chapterRead", this.chapterId(ref), { ...ref, read });
    this.changed();
  }
  isRead(ref: ChapterRef) {
    return (
      this.get("chapterRead", this.chapterId(ref))?.read ??
      (this.get("history", this.chapterId(ref))?.percent || 0) >= 0.98
    );
  }
  bookmark(ref: ChapterRef, page: number) {
    const id = this.chapterId(ref),
      found = this.list("bookmark").find(
        (b) => this.chapterId(b) === id && b.page === page,
      );
    if (found) this.remove("bookmark", found.id);
    else {
      const key = this.uuid();
      this.put("bookmark", key, {
        ...ref,
        id: key,
        page,
        createdAt: Date.now(),
      });
    }
    this.changed();
  }
  saveDownload(value: Download) {
    this.put("download", this.chapterId(value), value);
    this.changed();
  }
  removeDownload(ref: ChapterRef) {
    this.remove("download", this.chapterId(ref));
    this.changed();
  }
  stats() {
    const history = this.list("history"),
      bySource = new Map<string, number>();
    history.forEach((h) =>
      bySource.set(h.manga.sourceId, (bySource.get(h.manga.sourceId) || 0) + 1),
    );
    return {
      chapters: history.length,
      manga: new Set(history.map((h) => this.titleId(h.manga))).size,
      favourites: this.list("library").length,
      sources: bySource.size,
      bySource: [...bySource].sort((a, b) => b[1] - a[1]),
    };
  }
  snapshotData(): Snapshot {
    return {
      schemaVersion: 1,
      records: this.db
        .getAllSync<{
          kind: string;
          id: string;
          body: string;
          updated_at: string;
          deleted_at: string | null;
        }>("SELECT kind,id,body,updated_at,deleted_at FROM records")
        .map((r) => ({ ...r, body: JSON.parse(r.body) })),
    };
  }
  backup() {
    return encodeBackup(this.snapshotData());
  }
  restore(input: string, replace = false) {
    const data = decodeBackup(input);
    this.mergeRecords(data, replace);
    return data.records.length;
  }
  mergeRecords(snapshot: Snapshot, replace = false) {
    const allowed = new Set([
      "preferences",
      "library",
      "history",
      "bookmark",
      "category",
      "membership",
      "titlePrefs",
      "updates",
      "sourcePrefs",
      "tracking",
      "chapterRead",
    ]);
    const rows = snapshot.records.filter((r) => allowed.has(r.kind));
    this.atomic(() => {
      if (replace)
        for (const kind of allowed)
          this.db.runSync("DELETE FROM records WHERE kind=?", kind);
      for (const row of rows) {
        let id = row.id;
        const body = row.body,
          manga = body.manga as Title | undefined,
          chapter = body.chapter as Chapter | undefined;
        if (manga) {
          if (["library", "titlePrefs", "updates"].includes(row.kind))
            id = this.titleId(manga);
          if (["history", "chapterRead"].includes(row.kind) && chapter)
            id = this.chapterId({ manga, chapter });
          if (row.kind === "membership")
            id = String(body.category) + "|" + this.titleId(manga);
          if (row.kind === "tracking")
            id = String(body.tracker) + "|" + this.titleId(manga);
        }
        const old = this.db.getFirstSync<{ updated_at: string }>(
          "SELECT updated_at FROM records WHERE kind=? AND id=?",
          row.kind,
          id,
        );
        if (!replace && old && old.updated_at >= row.updated_at) continue;
        this.db.runSync(
          `INSERT INTO records(kind,id,body,updated_at,deleted_at) VALUES(?,?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at`,
          row.kind,
          id,
          JSON.stringify(body),
          row.updated_at,
          row.deleted_at || null,
        );
      }
      // Membership has its own clock. Updating a favourite/status never undoes a category deletion.
      const memberships = this.db.getAllSync<{
        body: string;
        deleted_at: string | null;
      }>("SELECT body,deleted_at FROM records WHERE kind=?", "membership");
      for (const item of this.list("library")) {
        let cats = [...item.categories];
        for (const row of memberships) {
          const b = JSON.parse(row.body);
          if (!b.manga || this.titleId(b.manga) !== this.titleId(item.manga))
            continue;
          cats = cats.filter((id) => id !== b.category);
          if (!row.deleted_at && this.get("category", b.category))
            cats.push(b.category);
        }
        this.db.runSync(
          "UPDATE records SET body=? WHERE kind=? AND id=?",
          JSON.stringify({ ...item, categories: [...new Set(cats)] }),
          "library",
          this.titleId(item.manga),
        );
      }
    });
    this.changed();
  }
}
