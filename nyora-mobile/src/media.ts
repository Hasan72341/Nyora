import * as filesystem from 'expo-file-system';
import { engine } from './engine';
import { store } from './device';
import { createMediaStore } from './media-store';
export type { ChapterPages } from './media-store';
export const { cacheUsage, clearCache, cover, openChapter, readPage, saveChapter, removeChapter } =
  createMediaStore(filesystem, engine, store);
