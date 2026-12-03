import type { Chapter } from "@nyora/engine";
import type { Mode, Title } from "./reading";
export type ReaderPreferences = {
  mode: Mode;
  fit: "width" | "height";
  webtoonWidth: number;
  gap: number;
  background: "paper" | "black" | "white";
  contrast: number;
  saturation: number;
  hue: number;
  brightness: number;
  autoScrollLevel: number;
  keepAwake: boolean;
  tapZones: boolean;
  edgeGestures: boolean;
  pageNumbers: boolean;
  preloadPages: number;
  translate: boolean;
  colorize: boolean;
  translateFrom: string;
  translateTo: string;
  speechLanguage: string;
  speechRate: number;
  speechAutoAdvance: boolean;
  lettering: boolean;
};
export type MobilePreferences = {
  onboarded: boolean;
  theme: "System" | "Dark" | "Light";
  mode: Mode;
  lang: string;
  adult: boolean;
  pins: string[];
  installedSources: string[];
  genres: string[];
  gridSize: "S" | "M" | "L";
  uiScale: "S" | "M" | "L";
  showCardTitles: boolean;
  reduceMotion: boolean;
  incognito: boolean;
  noNsfwHistory: boolean;
  experimental: boolean;
  searchScope: "installed" | "pinned" | "all";
  reader: ReaderPreferences;
  download: {
    chapters: number;
    pages: number;
    retries: number;
    format: "cbz" | "zip";
  };
  autoSync: boolean;
  autoUpdates: boolean;
  aiFandom: boolean;
  aiProvider: "openai" | "anthropic";
  aiEndpoint: string;
  aiModel: string;
};
export const defaultReader: ReaderPreferences = {
  mode: "LTR",
  fit: "width",
  webtoonWidth: 100,
  gap: 8,
  background: "paper",
  contrast: 1,
  saturation: 1,
  hue: 0,
  brightness: 100,
  autoScrollLevel: 4,
  keepAwake: true,
  tapZones: true,
  edgeGestures: true,
  pageNumbers: true,
  preloadPages: 5,
  translate: false,
  colorize: false,
  translateFrom: "ja",
  translateTo: "en",
  speechLanguage: "en",
  speechRate: 1,
  speechAutoAdvance: false,
  lettering: true,
};
export const defaultPreferences: MobilePreferences = {
  onboarded: false,
  theme: "System",
  mode: "LTR",
  lang: "",
  adult: false,
  pins: [],
  installedSources: [],
  genres: [],
  gridSize: "M",
  uiScale: "M",
  showCardTitles: true,
  reduceMotion: false,
  incognito: false,
  noNsfwHistory: false,
  experimental: false,
  searchScope: "installed",
  reader: defaultReader,
  download: { chapters: 2, pages: 2, retries: 2, format: "cbz" },
  autoSync: false,
  autoUpdates: false,
  aiFandom: false,
  aiProvider: "openai",
  aiEndpoint: "",
  aiModel: "",
};
const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  Number.isFinite(Number(v))
    ? Math.max(min, Math.min(max, Number(v)))
    : fallback;
export function mergePreferences(
  ...patches: Array<Record<string, unknown>>
): MobilePreferences {
  let out: MobilePreferences = {
    ...defaultPreferences,
    reader: { ...defaultReader },
    download: { ...defaultPreferences.download },
  };
  for (const patch of patches) {
    if (!patch || typeof patch !== "object") continue;
    out = {
      ...out,
      ...patch,
      reader: {
        ...out.reader,
        ...((patch.reader as Partial<ReaderPreferences>) || {}),
      },
      download: {
        ...out.download,
        ...((patch.download as Partial<MobilePreferences["download"]>) || {}),
      },
    } as MobilePreferences;
    if (patch.mode && !(patch.reader as Partial<ReaderPreferences>)?.mode)
      out.reader.mode = patch.mode as Mode;
  }
  if (!["LTR", "RTL", "Webtoon", "Vertical"].includes(out.reader.mode))
    out.reader.mode = "LTR";
  out.mode = out.reader.mode;
  if (!["System", "Dark", "Light"].includes(out.theme)) out.theme = "System";
  if (!["width", "height"].includes(out.reader.fit)) out.reader.fit = "width";
  if (!["paper", "black", "white"].includes(out.reader.background))
    out.reader.background = "paper";
  if (!["S", "M", "L"].includes(out.gridSize)) out.gridSize = "M";
  if (!["S", "M", "L"].includes(out.uiScale)) out.uiScale = "M";
  out.reader.webtoonWidth = clamp(out.reader.webtoonWidth, 30, 100, 100);
  out.reader.autoScrollLevel = clamp(out.reader.autoScrollLevel, 1, 10, 4);
  out.reader.brightness = clamp(out.reader.brightness, 20, 100, 100);
  out.reader.gap = clamp(out.reader.gap, 0, 40, 8);
  out.reader.contrast = clamp(out.reader.contrast, 0.2, 2, 1);
  out.reader.saturation = clamp(out.reader.saturation, 0, 3, 1);
  out.reader.hue = clamp(out.reader.hue, -180, 180, 0);
  out.reader.preloadPages = Math.round(
    clamp(out.reader.preloadPages, 0, 10, 5),
  );
  out.reader.speechRate = clamp(out.reader.speechRate, 0.5, 2, 1);
  out.download.chapters = Math.round(clamp(out.download.chapters, 1, 4, 2));
  out.download.pages = Math.round(clamp(out.download.pages, 1, 4, 2));
  out.download.retries = Math.round(clamp(out.download.retries, 0, 5, 2));
  for (const key of ["pins", "installedSources", "genres"] as const)
    out[key] = Array.isArray(out[key])
      ? [...new Set(out[key].filter((v) => typeof v === "string"))]
      : [];
  return out;
}
export type ShelfEntry = {
  manga: Title;
  categories: string[];
  status?: string;
  addedAt?: number;
};
export type ShelfOptions = {
  query?: string;
  category?: string;
  source?: string;
  status?: string;
  sort?: "title" | "recent" | "source" | "added";
};
export function selectShelf<T extends ShelfEntry>(
  items: readonly T[],
  options: ShelfOptions = {},
): T[] {
  const q = options.query?.trim().toLocaleLowerCase() || "";
  return items
    .filter(
      (item) =>
        (!q ||
          (item.manga.title + " " + (item.manga.authors || []).join(" "))
            .toLocaleLowerCase()
            .includes(q)) &&
        (!options.category || item.categories.includes(options.category)) &&
        (!options.source || item.manga.sourceId === options.source) &&
        (!options.status || (item.status || "PLANNED") === options.status),
    )
    .sort((a, b) =>
      options.sort === "title"
        ? a.manga.title.localeCompare(b.manga.title)
        : options.sort === "source"
          ? a.manga.sourceId.localeCompare(b.manga.sourceId)
          : options.sort === "added"
            ? (b.addedAt || 0) - (a.addedAt || 0)
            : 0,
    );
}
export function chapterList(
  chapters: readonly Chapter[],
  options: {
    query?: string;
    branch?: string;
    descending?: boolean;
    unread?: boolean;
    isRead?: (chapter: Chapter) => boolean;
  } = {},
): Chapter[] {
  const q = options.query?.trim().toLowerCase() || "";
  const list = chapters.filter(
    (c) =>
      (!q || c.title.toLowerCase().includes(q)) &&
      (!options.branch || c.branch === options.branch) &&
      (!options.unread || !options.isRead?.(c)),
  );
  return options.descending ? list.reverse() : list;
}
export function adjacentChapter(
  chapters: readonly Chapter[],
  current: Chapter,
  direction: -1 | 1,
): Chapter | undefined {
  const list = chapters.filter(
    (c) => !!c.url && (c.branch || "") === (current.branch || ""),
  );
  const i = list.findIndex(
    (c) => c.url === current.url && c.branch === current.branch,
  );
  return i < 0 ? undefined : list[i + direction];
}
export const statuses = [
  ["PLANNED", "Plan to read"],
  ["READING", "Reading"],
  ["COMPLETED", "Completed"],
  ["ON_HOLD", "On hold"],
  ["DROPPED", "Dropped"],
  ["RE_READING", "Re-reading"],
] as const;
export const cleanText = (v: string) =>
  v
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();
export function sourceLabel(id: string) {
  if (id.startsWith("local:")) return "Local comics";
  return id
    .replace(/^data:/, "")
    .split(/[-_]/)
    .map((v) => v.charAt(0).toUpperCase() + v.slice(1))
    .join(" ");
}
export function bytesLabel(bytes: number) {
  if (!bytes) return "0 B";
  const i = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  return (
    (bytes / 1024 ** i).toFixed(i ? 1 : 0) + " " + ["B", "KB", "MB", "GB"][i]
  );
}
