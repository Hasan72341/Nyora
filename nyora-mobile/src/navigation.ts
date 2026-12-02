import type { Source } from '@nyora/engine';
import type { ChapterRef, Title } from './reading';
export type Tab = 'Library' | 'Discover' | 'Sources' | 'Settings';
export type Route =
  | { screen: Tab | 'History' | 'Bookmarks' | 'Downloads' | 'About' }
  | { screen: 'Browse'; source: Source }
  | { screen: 'Details'; manga: Title }
  | { screen: 'Reader'; ref: ChapterRef; page?: number };
export type Open = (route: Route) => void;
