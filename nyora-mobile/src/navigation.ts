import type { Source } from "@nyora/engine";
import type { ChapterRef, Title } from "./reading";
export type Tab = "Library" | "Discover" | "Sources" | "Updates" | "Settings";
export type SettingSection =
  | "appearance"
  | "reader"
  | "downloads"
  | "content"
  | "sync"
  | "tracking"
  | "backup"
  | "advanced"
  | "experimental"
  | "translation"
  | "colorization"
  | "about";
export type Route =
  | {
      screen:
        | Tab
        | "History"
        | "Bookmarks"
        | "Downloads"
        | "About"
        | "Stats"
        | "Local";
    }
  | { screen: "SettingsSection"; section: SettingSection }
  | { screen: "Search"; query?: string; sourceIds?: string[] }
  | { screen: "Catalogue"; section: string; title: string }
  | { screen: "Browser"; url?: string }
  | { screen: "Browse"; source: Source; query?: string }
  | { screen: "Details"; manga: Title }
  | { screen: "Reader"; ref: ChapterRef; page?: number };
export type Open = (route: Route) => void;
