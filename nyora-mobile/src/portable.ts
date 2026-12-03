import type { Title } from "./reading";
import { syncContract } from "./sync-contract.ts";
export type DataObject = Record<string, unknown>;
export type StoredRecord = {
  kind: string;
  id: string;
  body: DataObject;
  updated_at: string;
  deleted_at?: string | null;
};
export type Snapshot = { schemaVersion: 1; records: StoredRecord[] };
export type SyncRows = Record<string, DataObject[]>;
const portableKinds = new Set([
  "library",
  "history",
  "bookmark",
  "category",
  "membership",
  "titlePrefs",
  "updates",
  "sourcePrefs",
  "preferences",
  "tracking",
  "chapterRead",
]);
const obj = (v: unknown): DataObject =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as DataObject) : {};
const array = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown) => (typeof v === "string" ? v : "");
const stamp = (v: unknown) =>
  typeof v === "number"
    ? new Date(v || 1).toISOString()
    : text(v) || "1970-01-01T00:00:00.001Z";
const parse = (v: unknown, fallback: unknown) => {
  try {
    return typeof v === "string" ? JSON.parse(v) : (v ?? fallback);
  } catch {
    return fallback;
  }
};
const sid = (m: DataObject) =>
  text(m.sourceId) || text(obj(m.source).name) || text(m.source);
export const wireMangaId = (m: DataObject) =>
  String(m.id ?? "") || sid(m) + "|" + text(m.url);
function validManga(m: DataObject) {
  return (
    /^data:[a-z0-9][a-z0-9._-]*$/.test(sid(m)) &&
    !!text(m.url) &&
    typeof m.title === "string"
  );
}
function cleanManga(m: DataObject): Title {
  return {
    ...m,
    id: String(m.id ?? ""),
    title: text(m.title),
    url: text(m.url),
    sourceId: sid(m),
  } as Title;
}
function safe(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(safe);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([k]) =>
            !/password|access.?token|refresh.?token|api.?key|secret|session|file.?path|folder/i.test(
              k,
            ),
        )
        .map(([k, v]) => [k, safe(v)])
        .filter(([, v]) => v !== undefined),
    );
  return typeof value === "string" && /^(file|content):\/\//.test(value)
    ? undefined
    : value;
}
export function encodeBackup(snapshot: Snapshot): string {
  const records = snapshot.records
    .filter(
      (r) =>
        portableKinds.has(r.kind) &&
        (!r.body.manga || validManga(obj(r.body.manga))),
    )
    .map((r) => safe(r) as StoredRecord);
  const data: DataObject = {
    favourites: {},
    history: {},
    bookmarks: [],
    categories: {},
    categoryMembers: {},
    prefs: {},
    snapshots: {},
    seq: 1,
  };
  for (const r of records) {
    if (r.deleted_at) continue;
    const b = r.body,
      m = obj(b.manga),
      id = wireMangaId(m),
      at = Date.parse(r.updated_at);
    if (r.kind === "library") {
      obj(data.favourites)[id] = {
        manga: { ...m, source: { name: sid(m) } },
        addedAt: at,
      };
      for (const cat of array(b.categories)) {
        const members = obj(data.categoryMembers);
        members[String(cat)] = { ...obj(members[String(cat)]), [id]: true };
      }
    }
    if (r.kind === "category")
      obj(data.categories)[r.id] = { id: r.id, title: b.name, createdAt: at };
    if (r.kind === "history") {
      const previous = obj(obj(data.history)[id]);
      if (Number(previous.updatedAt || 0) > at) continue;
      obj(data.history)[id] = {
        manga: { ...m, source: { name: sid(m) } },
        sourceId: sid(m),
        chapterId: obj(b.chapter).url,
        chapterUrl: obj(b.chapter).url,
        chapterTitle: obj(b.chapter).title,
        page: b.page,
        total: b.total,
        percent: b.percent,
        updatedAt: at,
      };
    }
    if (r.kind === "bookmark")
      array(data.bookmarks).push({
        id: r.id,
        mangaId: id,
        manga: { ...m, source: { name: sid(m) } },
        sourceId: sid(m),
        chapterId: obj(b.chapter).url,
        chapterUrl: obj(b.chapter).url,
        chapterTitle: obj(b.chapter).title,
        page: b.page,
        createdAt: at,
        note: b.note || "",
      });
    if (r.kind === "titlePrefs") obj(data.prefs)[id] = b.preferences;
  }
  return JSON.stringify(
    {
      schemaVersion: 1,
      format: "nyora-mobile",
      exportedAt: new Date().toISOString(),
      records,
      ...data,
    },
    null,
    2,
  );
}
export function decodeBackup(input: string | unknown): Snapshot {
  if (typeof input === "string" && input.length > 25 * 1024 * 1024)
    throw Error("This backup is too large.");
  let value: unknown;
  try {
    value = typeof input === "string" ? JSON.parse(input) : input;
  } catch {
    throw Error("This file is not valid JSON.");
  }
  const data = obj(value);
  if (data.schemaVersion !== undefined && data.schemaVersion !== 1)
    throw Error("This backup version is not supported.");
  let records: StoredRecord[] = [];
  if (Array.isArray(data.records)) {
    if (data.records.length > 50000)
      throw Error("This backup contains too many records.");
    records = data.records.map((raw) => {
      const r = obj(raw),
        body = obj(r.body),
        kind = text(r.kind),
        id = text(r.id);
      if (!portableKinds.has(kind) || !id || !Object.keys(body).length)
        throw Error("This backup has an invalid record.");
      if (
        [
          "library",
          "history",
          "bookmark",
          "titlePrefs",
          "updates",
          "tracking",
        ].includes(kind) &&
        !validManga(obj(body.manga))
      )
        throw Error("A saved title is missing its source or reading link.");
      if (
        ["history", "bookmark"].includes(kind) &&
        !text(obj(body.chapter).url)
      )
        throw Error("A saved chapter is missing its reading link.");
      const at = stamp(r.updated_at);
      if (!Number.isFinite(Date.parse(at)))
        throw Error("A backup date is invalid.");
      return {
        kind,
        id,
        body: safe(body) as DataObject,
        updated_at: at,
        deleted_at: r.deleted_at ? stamp(r.deleted_at) : null,
      };
    });
  } else if (
    data.favourites &&
    data.categories &&
    Array.isArray(data.bookmarks)
  ) {
    const add = (kind: string, id: string, body: DataObject, at: unknown) =>
      records.push({ kind, id, body, updated_at: stamp(at), deleted_at: null });
    const known = new Map<string, Title>();
    for (const [id, raw] of Object.entries(obj(data.favourites))) {
      const b = obj(raw),
        m = obj(b.manga);
      if (!validManga(m))
        throw Error("A saved title has an unsupported source.");
      const manga = cleanManga(m);
      known.set(id, manga);
      const categories = Object.entries(obj(data.categoryMembers))
        .filter(([, members]) => !!obj(members)[id])
        .map(([cat]) => cat);
      add(
        "library",
        "web:" + id,
        {
          manga,
          categories,
          status: "PLANNED",
          addedAt: Number(b.addedAt) || 0,
        },
        b.addedAt,
      );
    }
    for (const [id, raw] of Object.entries(obj(data.categories))) {
      const c = obj(raw);
      if (c.deletedAt) continue;
      add(
        "category",
        text(c.id) || id,
        {
          id: text(c.id) || id,
          name: text(c.title) || text(c.name) || "Collection",
        },
        c.updatedAt || c.createdAt,
      );
    }
    for (const [id, raw] of Object.entries(obj(data.history))) {
      const h = obj(raw),
        m = obj(h.manga),
        url = text(h.chapterUrl) || text(h.chapterId);
      if (!validManga(m) || !url) continue;
      const manga = cleanManga(m);
      known.set(id, manga);
      add(
        "history",
        "web:" + id + ":" + url,
        {
          manga,
          chapter: { id: url, url, title: text(h.chapterTitle) || "Chapter" },
          page: Number(h.page) || 0,
          total: Number(h.total) || 1,
          percent: Number(h.percent) || 0,
        },
        h.updatedAt,
      );
    }
    for (const raw of array(data.bookmarks)) {
      const b = obj(raw),
        m = obj(b.manga),
        manga = validManga(m) ? cleanManga(m) : known.get(String(b.mangaId)),
        url = text(b.chapterUrl) || text(b.chapterId);
      if (!manga || !url) continue;
      const id = String(
        b.id || "bookmark:" + wireMangaId(manga) + ":" + url + ":" + b.page,
      );
      add(
        "bookmark",
        id,
        {
          id,
          manga,
          chapter: { id: url, url, title: text(b.chapterTitle) || "Chapter" },
          page: Number(b.page) || 0,
          note: text(b.note),
        },
        b.updatedAt || b.createdAt,
      );
    }
    for (const [id, p] of Object.entries(obj(data.prefs))) {
      const manga = known.get(id);
      if (manga)
        add(
          "titlePrefs",
          "web:" + id,
          { manga, preferences: obj(p) },
          new Date().toISOString(),
        );
    }
  } else throw Error("This is not a Nyora backup.");
  return { schemaVersion: 1, records };
}
function schemaRow(table: string, row: DataObject) {
  const contract = syncContract[table];
  if (!contract) throw Error("Unknown sync table.");
  return Object.fromEntries(
    Object.entries(contract.defaults).map(([key, fallback]) => [
      key,
      row[key] === undefined ? fallback : row[key],
    ]),
  );
}
export function toSyncRows(snapshot: Snapshot, owner: string): SyncRows {
  const rows: SyncRows = Object.fromEntries(
    Object.keys(syncContract).map((k) => [k, []]),
  );
  const parents = new Map<string, DataObject>();
  const push = (table: string, row: DataObject) =>
    rows[table].push(schemaRow(table, row));
  for (const r of snapshot.records) {
    const b = r.body,
      m = obj(b.manga);
    if (validManga(m)) parents.set(wireMangaId(m), m);
  }
  for (const [id, m] of parents)
    push("nyora_manga", {
      id,
      title: m.title,
      url: m.url,
      public_url: m.publicUrl || m.url,
      alt_titles: JSON.stringify(m.altTitles || []),
      authors: JSON.stringify(m.authors || []),
      description: m.description || "",
      tags: JSON.stringify(m.tags || []),
      cover_url: m.coverUrl || "",
      large_cover_url: m.coverUrl || "",
      rating: m.rating ?? -1,
      is_nsfw: m.isNsfw === true,
      state: m.state || null,
      source_ref: JSON.stringify({ name: sid(m) }),
      updated_at: snapshot.records
        .filter((r) => wireMangaId(obj(r.body.manga)) === id)
        .map((r) => r.updated_at)
        .sort()
        .at(-1),
    });
  const latestHistory = new Map<string, StoredRecord>();
  for (const r of snapshot.records) {
    const b = r.body,
      m = obj(b.manga),
      id = wireMangaId(m),
      base = { updated_at: r.updated_at, deleted_at: r.deleted_at || null };
    if (r.deleted_at && b.deletedFor !== owner) continue;
    if (r.kind === "category")
      push("nyora_category", {
        ...base,
        id: r.id,
        title: b.name,
        created_at: r.updated_at,
      });
    if (r.kind === "sourcePrefs")
      push("nyora_source_prefs", {
        ...base,
        source_id: r.id,
        is_pinned: b.pinned === true,
        is_enabled: b.enabled !== false,
      });
    if (!parents.has(id)) continue;
    if (r.kind === "library") {
      push("nyora_favourite", {
        ...base,
        manga_id: id,
        added_at: r.updated_at,
      });
      for (const cat of array(b.categories).filter(
        (cat) =>
          !snapshot.records.some(
            (member) =>
              member.kind === "membership" &&
              String(member.body.category) === String(cat) &&
              wireMangaId(obj(member.body.manga)) === id,
          ),
      ))
        push("nyora_manga_category", {
          ...base,
          manga_id: id,
          category_id: String(cat),
        });
    }
    if (r.kind === "membership")
      push("nyora_manga_category", {
        ...base,
        manga_id: id,
        category_id: b.category,
      });
    if (r.kind === "history") {
      const prev = latestHistory.get(id);
      if (!prev || r.updated_at > prev.updated_at) latestHistory.set(id, r);
    }
    if (r.kind === "bookmark")
      push("nyora_bookmark", {
        ...base,
        id: r.id,
        manga_id: id,
        chapter_id: obj(b.chapter).url,
        chapter_title: obj(b.chapter).title,
        page: b.page,
        note: b.note || "",
        created_at: r.updated_at,
      });
    if (r.kind === "titlePrefs") {
      const p = obj(b.preferences);
      push("nyora_manga_prefs", {
        ...base,
        manga_id: id,
        reader_mode:
          (
            {
              LTR: "PAGED",
              RTL: "PAGED_RTL",
              Webtoon: "WEBTOON",
              Vertical: "VERTICAL",
            } as DataObject
          )[String(p.mode)] || "",
        brightness: Number(p.brightness ?? 100) / 100 - 1,
        contrast: p.contrast ?? 1,
        saturation: p.saturation ?? 1,
        hue: p.hue ?? 0,
        palette: p.background || "",
      });
    }
    if (r.kind === "updates")
      push("nyora_update", {
        ...base,
        manga_id: id,
        source_id: sid(m),
        last_chapter_count: array(b.known).length || Number(b.knownCount) || 0,
        new_chapters_count: Math.max(
          array(b.chapters).length,
          Number(b.pendingCount) || 0,
        ),
        latest_chapter_title:
          obj(array(b.chapters).at(-1)).title || b.latestTitle || "",
        last_synced_at: r.updated_at,
      });
    if (r.kind === "tracking")
      push("nyora_tracking", {
        ...base,
        manga_id: id,
        tracker_id: b.tracker,
        remote_id: b.remoteId,
        source_id: sid(m),
        title: m.title,
        status: b.status || "",
        last_read_chapter: b.progress || 0,
        score: b.score || 0,
      });
  }
  for (const [id, r] of latestHistory) {
    const b = r.body;
    push("nyora_history", {
      updated_at: r.updated_at,
      deleted_at: r.deleted_at || null,
      manga_id: id,
      source_id: sid(obj(b.manga)),
      chapter_id: obj(b.chapter).url,
      chapter_title: obj(b.chapter).title,
      page: b.page,
      chapters_count: b.total,
      percent: b.percent,
    });
  }
  // A membership can be present in a live favourite and have a newer explicit deletion.
  for (const [table, list] of Object.entries(rows)) {
    const unique = new Map<string, DataObject>();
    for (const row of list) {
      const key = syncContract[table].keys
          .map((k) => String(row[k]))
          .join("\0"),
        prev = unique.get(key);
      if (!prev || String(row.updated_at) > String(prev.updated_at))
        unique.set(key, row);
    }
    rows[table] = [...unique.values()];
  }
  return rows;
}
export function mergeSyncRows(
  snapshot: Snapshot,
  rows: SyncRows,
  owner: string,
): Snapshot {
  const result = snapshot.records.map((r) => ({ ...r, body: { ...r.body } })),
    manga = new Map<string, Title>();
  for (const r of result) {
    const m = obj(r.body.manga);
    if (validManga(m)) manga.set(wireMangaId(m), cleanManga(m));
  }
  for (const r of rows.nyora_manga || []) {
    const m = {
      id: String(r.id),
      title: text(r.title),
      url: text(r.url),
      sourceId: text(obj(parse(r.source_ref, {})).name),
      coverUrl: text(r.cover_url),
      authors: parse(r.authors, []),
      tags: parse(r.tags, []),
      description: text(r.description),
      state: r.state,
    };
    if (validManga(m)) manga.set(String(r.id), m as Title);
  }
  const merge = (
    kind: string,
    id: string,
    body: DataObject,
    row: DataObject,
  ) => {
    const index = result.findIndex((r) => r.kind === kind && r.id === id),
      prev = result[index];
    if (prev && String(row.updated_at || "") <= prev.updated_at) return;
    const next: StoredRecord = {
      kind,
      id,
      body: { ...body, ...(row.deleted_at ? { deletedFor: owner } : {}) },
      updated_at: stamp(row.updated_at),
      deleted_at: row.deleted_at ? stamp(row.deleted_at) : null,
    };
    if (index < 0) result.push(next);
    else result[index] = next;
  };
  const existing = (kind: string, id: string) =>
    result.find(
      (r) => r.kind === kind && wireMangaId(obj(r.body.manga)) === id,
    );
  for (const r of rows.nyora_category || [])
    merge("category", String(r.id), { id: String(r.id), name: r.title }, r);
  for (const r of rows.nyora_source_prefs || [])
    merge(
      "sourcePrefs",
      String(r.source_id),
      { pinned: r.is_pinned, enabled: r.is_enabled },
      r,
    );
  for (const r of rows.nyora_favourite || []) {
    const m = manga.get(String(r.manga_id));
    if (!m) continue;
    const previous = existing("library", String(r.manga_id));
    merge(
      "library",
      previous?.id || "web:" + r.manga_id,
      {
        manga: m,
        categories: previous?.body.categories || [],
        status: previous?.body.status || "PLANNED",
      },
      r,
    );
  }
  for (const r of rows.nyora_history || []) {
    const m = manga.get(String(r.manga_id)),
      url = text(r.chapter_id);
    if (!m || !url) continue;
    const prev = result.find(
      (v) =>
        v.kind === "history" &&
        wireMangaId(obj(v.body.manga)) === String(r.manga_id) &&
        text(obj(v.body.chapter).url) === url,
    );
    merge(
      "history",
      prev?.id || "web:" + r.manga_id + ":" + url,
      {
        manga: m,
        chapter: { id: url, url, title: r.chapter_title || "Chapter" },
        page: r.page || 0,
        total: r.chapters_count || 1,
        percent: r.percent || 0,
      },
      r,
    );
  }
  for (const r of rows.nyora_bookmark || []) {
    const m = manga.get(String(r.manga_id)),
      url = text(r.chapter_id);
    if (!m || !url) continue;
    merge(
      "bookmark",
      String(r.id),
      {
        id: String(r.id),
        manga: m,
        chapter: { id: url, url, title: r.chapter_title || "Chapter" },
        page: r.page || 0,
        note: r.note || "",
      },
      r,
    );
  }
  for (const r of rows.nyora_manga_category || []) {
    const m = manga.get(String(r.manga_id));
    if (!m) continue;
    const item = existing("library", String(r.manga_id));
    const previous = result.find(
      (v) =>
        v.kind === "membership" &&
        wireMangaId(obj(v.body.manga)) === String(r.manga_id) &&
        String(v.body.category) === String(r.category_id),
    );
    merge(
      "membership",
      previous?.id || String(r.category_id) + "|" + String(r.manga_id),
      { manga: m, category: r.category_id },
      r,
    );
    if (item && (!previous || String(r.updated_at) >= previous.updated_at)) {
      const cats = array(item.body.categories).filter(
        (c) => c !== r.category_id,
      );
      if (!r.deleted_at) cats.push(r.category_id);
      item.body.categories = cats;
    }
  }
  for (const r of rows.nyora_manga_prefs || []) {
    const m = manga.get(String(r.manga_id));
    if (!m) continue;
    merge(
      "titlePrefs",
      existing("titlePrefs", String(r.manga_id))?.id || "web:" + r.manga_id,
      {
        manga: m,
        preferences: {
          mode:
            (
              {
                PAGED: "LTR",
                PAGED_RTL: "RTL",
                WEBTOON: "Webtoon",
                VERTICAL: "Vertical",
              } as DataObject
            )[String(r.reader_mode)] || "LTR",
          brightness: (Number(r.brightness || 0) + 1) * 100,
          contrast: r.contrast,
          saturation: r.saturation,
          hue: r.hue,
          background: r.palette || "paper",
        },
      },
      r,
    );
  }
  for (const r of rows.nyora_update || []) {
    const m = manga.get(String(r.manga_id));
    if (!m) continue;
    const previous = existing("updates", String(r.manga_id));
    merge(
      "updates",
      previous?.id || "web:" + r.manga_id,
      {
        manga: m,
        known: previous?.body.known || [],
        chapters: previous?.body.chapters || [],
        checkedAt: Date.parse(String(r.last_synced_at || r.updated_at)) || 0,
        pendingCount: Number(r.new_chapters_count) || 0,
        knownCount: Number(r.last_chapter_count) || 0,
        latestTitle: r.latest_chapter_title || "",
      },
      r,
    );
  }
  for (const r of rows.nyora_tracking || []) {
    const m = manga.get(String(r.manga_id));
    if (m)
      merge(
        "tracking",
        String(r.tracker_id) + "|" + String(r.manga_id),
        {
          manga: m,
          tracker: r.tracker_id,
          remoteId: r.remote_id,
          status: r.status,
          progress: r.last_read_chapter,
          score: r.score,
        },
        r,
      );
  }
  return { schemaVersion: 1, records: result };
}
