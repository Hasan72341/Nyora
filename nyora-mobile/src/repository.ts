import type { Chapter } from '@nyora/engine';
import { handle, progressAt, type Title, type ChapterRef, type Mode } from './reading.ts';

export interface Database {
  execSync(sql: string): void;
  runSync(sql: string, ...params: (string | number)[]): unknown;
  getFirstSync<T>(sql: string, ...params: (string | number)[]): T | null;
  getAllSync<T>(sql: string, ...params: (string | number)[]): T[];
}
export type Preferences = {
  onboarded: boolean;
  theme: 'System' | 'Dark' | 'Light';
  mode: Mode;
  lang: string;
  adult: boolean;
  pins: string[];
};
export type Details = { manga: Title; chapters: Chapter[] };
export type Checkpoint = ChapterRef & { page: number; total: number; percent: number };
export type Category = { id: string; name: string };
export type LibraryItem = { manga: Title; categories: string[] };
export type Bookmark = ChapterRef & { id: string; page: number };
export type Download = ChapterRef & { total: number; folder?: string };
type Entities = {
  preferences: Preferences;
  details: Details;
  history: Checkpoint;
  category: Category;
  library: LibraryItem;
  bookmark: Bookmark;
  download: Download;
};
const defaults: Preferences = {
  onboarded: false,
  theme: 'System',
  mode: 'LTR',
  lang: '',
  adult: false,
  pins: [],
};

export class Repository {
  private listeners = new Set<() => void>();
  private revision = 0;
  private db: Database;
  private hash: (input: string) => string;
  private uuid: () => string;
  constructor(db: Database, hash: (input: string) => string, uuid: () => string) {
    this.db = db;
    this.hash = hash;
    this.uuid = uuid;
    db.execSync(`CREATE TABLE IF NOT EXISTS records (
      kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, updated_at TEXT NOT NULL,
      deleted_at TEXT, PRIMARY KEY(kind,id));
      CREATE INDEX IF NOT EXISTS by_kind_time ON records(kind, updated_at DESC);`);
  }
  titleId(manga: Title) {
    return this.hash(manga.sourceId + '\0' + handle(manga));
  }
  chapterId(ref: ChapterRef) {
    return this.hash(this.titleId(ref.manga) + '\0' + handle(ref.chapter));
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
  get<K extends keyof Entities>(kind: K, id: string): Entities[K] | undefined {
    const row = this.db.getFirstSync<{ body: string }>(
      'SELECT body FROM records WHERE kind=? AND id=? AND deleted_at IS NULL',
      kind,
      id,
    );
    return row ? JSON.parse(row.body) : undefined;
  }
  list<K extends keyof Entities>(kind: K): Entities[K][] {
    return this.db
      .getAllSync<{
        body: string;
      }>('SELECT body FROM records WHERE kind=? AND deleted_at IS NULL ORDER BY updated_at DESC,rowid DESC', kind)
      .map((row) => JSON.parse(row.body));
  }
  private put<K extends keyof Entities>(kind: K, id: string, value: Entities[K]) {
    this.db.runSync(
      `INSERT INTO records(kind,id,body,updated_at) VALUES(?,?,?,?)
      ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at,deleted_at=NULL`,
      kind,
      id,
      JSON.stringify(value),
      new Date().toISOString(),
    );
  }
  private remove(kind: keyof Entities, id: string) {
    const at = new Date().toISOString();
    this.db.runSync(
      'UPDATE records SET updated_at=?,deleted_at=? WHERE kind=? AND id=? AND deleted_at IS NULL',
      at,
      at,
      kind,
      id,
    );
  }
  get preferences() {
    return { ...defaults, ...this.get('preferences', 'device') };
  }
  setPreferences(patch: Partial<Preferences>) {
    this.put('preferences', 'device', { ...this.preferences, ...patch });
    this.changed();
  }
  saveDetails(value: Details) {
    this.put('details', this.titleId(value.manga), value);
    this.changed();
  }
  favourite(manga: Title, enabled: boolean) {
    const id = this.titleId(manga);
    if (enabled)
      this.put('library', id, { manga, categories: this.get('library', id)?.categories ?? [] });
    else this.remove('library', id);
    this.changed();
  }
  addCategory(name: string) {
    const title = name.trim();
    if (!title) return;
    const id = this.uuid();
    this.put('category', id, { id, name: title });
    this.changed();
  }
  assignCategory(manga: Title, category: string) {
    if (!this.get('category', category)) return;
    const id = this.titleId(manga),
      existing = this.get('library', id)?.categories ?? [];
    this.put('library', id, {
      manga,
      categories: existing.includes(category)
        ? existing.filter((c) => c !== category)
        : [...existing, category],
    });
    this.changed();
  }
  record(ref: ChapterRef, page: number, total: number) {
    const point = progressAt(page, total);
    if (point) {
      this.put('history', this.chapterId(ref), { manga: ref.manga, chapter: ref.chapter, ...point });
      this.changed();
    }
  }
  bookmark(ref: ChapterRef, page: number) {
    const id = this.chapterId(ref);
    const found = this.list('bookmark').find((b) => this.chapterId(b) === id && b.page === page);
    if (found) this.remove('bookmark', found.id);
    else {
      const key = this.uuid();
      this.put('bookmark', key, { ...ref, id: key, page });
    }
    this.changed();
  }
  saveDownload(value: Download) {
    this.put('download', this.chapterId(value), value);
    this.changed();
  }
  removeDownload(ref: ChapterRef) {
    this.remove('download', this.chapterId(ref));
    this.changed();
  }
}
