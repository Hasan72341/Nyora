import { requireOptionalNativeModule } from 'expo-modules-core';

export type Headers = Record<string, string>;
export type Source = { id: string; name: string; lang: string; isNsfw?: boolean; contentType?: string; domain?: string };
export type Manga = {
  id: string; title: string; altTitles?: string[]; url?: string; coverUrl?: string; authors?: string[];
  description?: string; rating?: number; isNsfw?: boolean; contentRating?: string; state?: string;
  tags?: { key?: string; title: string }[];
};
export type Chapter = { id: string; title: string; number?: number; volume?: number; url?: string; scanlator?: string; uploadDate?: number; branch?: string };
export type Page = { url: string; headers?: Headers };
export type Audit = { platform: string; visible: number; hiddenBroken: number; hiddenDead: number;
  hiddenCloudflareWallB: number; unsupportedRows: number; unsupportedEngines: { engine: string; rows: number; ids: string[] }[];
  bundledEngines: string[]; complete: boolean };
export type Metadata = { schemaVersion: 1; apiVersion: 1; sourceDistribution?: {android: "repository-link"; ios: "build-injected-json"}; provenance: {
  sourceCommit: string; hostCommit: string; compilerCommit: string; catalogueSha256: string; blockedSha256: string; patchesSha256: string
}; artifacts: Record<'android' | 'ios', {name: string; bytes: number; sha256: string}> };
export type Browse = { entries: Manga[]; hasNextPage: boolean };
export type SourceRepositoryState = {
  mode: "repository-link"; active: boolean; url?: string; sourceCount?: number;
  catalogueSha256?: string; blockedSha256?: string; checkedAt?: number; warning?: string;
};
export type SourceRepositoryAction = "status" | "activate" | "refresh" | "sync" | "remove";
export type Catalogue = { entries: Source[]; audit?: Audit; repository?: SourceRepositoryState };
export type Details = { manga: Manga; chapters: Chapter[] };
export type Pages = { pages: Page[] };

type NativeEngine = {
  request(path: string, params: Record<string, string>): Promise<string>;
  metadata(): Promise<string>;
  downloadImage(id: string, url: string, headers: Headers): Promise<string>;
  verifySource(id: string): Promise<void>;
};
export class EngineError extends Error {
  readonly code: 'ENGINE_UNAVAILABLE' | 'ENGINE_REQUEST_FAILED';
  constructor(code: EngineError['code'], message: string) {
    super(message);
    this.code = code;
    this.name = 'EngineError';
  }
}
const native = requireOptionalNativeModule<NativeEngine>('NyoraMobileEngine');
async function call<T>(operation: (module: NativeEngine) => Promise<T>): Promise<T> {
  if (!native) throw new EngineError('ENGINE_UNAVAILABLE', 'This build does not contain the Nyora mobile engine.');
  try { return await operation(native); }
  catch (error) {
    throw new EngineError('ENGINE_REQUEST_FAILED', error instanceof Error ? error.message : String(error));
  }
}
export async function request<T = unknown>(path: string, params: Record<string, string> = {}): Promise<T> {
  return call(async module => {
    const response = JSON.parse(await module.request(path, params));
    if (typeof response?.error === 'string') throw Error(response.error);
    return response as T;
  });
}
export const engine = {
  request,
  catalogue: () => request<Catalogue>('sources/catalog'),
  sourceRepository: (action: SourceRepositoryAction = 'status', url?: string) =>
    request<SourceRepositoryState>('sources/repository', {action, ...(url ? {url} : {})}),
  popular: (id: string, page = 1) => request<Browse>('sources/popular', {id, page: String(page)}),
  latest: (id: string, page = 1) => request<Browse>('sources/latest', {id, page: String(page)}),
  search: (id: string, q: string, page = 1) => request<Browse>('sources/search', {id, q, page: String(page)}),
  details: (id: string, url: string) => request<Details>('manga/details', {id, url}),
  pages: (id: string, url: string, branch?: string) => request<Pages>('manga/pages', {id, url, ...(branch ? {branch} : {})}),
  imageHeaders: (id: string) => request<{headers: Headers}>('sources/headers', {id}),
  metadata: () => call(async module => JSON.parse(await module.metadata()) as Metadata),
  downloadImage: (id: string, url: string, headers: Headers = {}) => call(module => module.downloadImage(id, url, headers)),
  verifySource: (id: string) => call(module => module.verifySource(id)),
};
