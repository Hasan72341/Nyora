import { engine as native, type Browse, type SourceRepositoryAction } from "@nyora/engine";
import { requireApi } from "./compatibility";
export type SourceConstraint = {
  typeName: string;
  value?: string;
  values?: string[];
};
export type SourceOptions = {
  filters: Array<{
    name: string;
    typeName: string;
    values: string[];
    multiple?: boolean;
  }>;
  tags: Array<{ key: string; title: string }>;
  multipleTags?: boolean;
  tagsExclusion?: boolean;
  searchWithFilters?: boolean;
  tagsUnavailable?: boolean;
};
const metadata = requireApi(native.metadata);
function checked<Args extends unknown[], Result>(
  call: (...args: Args) => Promise<Result>,
) {
  return async (...args: Args) => {
    await metadata();
    return call(...args);
  };
}
const repositoryListeners = new Set<() => void>();
let repositoryRevision = 0;
let repositoryIdentity = "";
export const sourceRepositoryChanges = {
  subscribe(listener: () => void) {
    repositoryListeners.add(listener);
    return () => { repositoryListeners.delete(listener); };
  },
  snapshot: () => repositoryRevision,
};
const sourceRepository = checked(async (action: SourceRepositoryAction = "status", url?: string) => {
  const state = await native.sourceRepository(action, url);
  const identity = JSON.stringify(state);
  if (action !== "status" && identity !== repositoryIdentity) {
    repositoryIdentity = identity;
    repositoryRevision++;
    for (const listener of repositoryListeners) listener();
  }
  return state;
});

export const engine = {
  metadata,
  sourceRepository,
  catalogue: checked(native.catalogue),
  popular: checked(native.popular),
  latest: checked(native.latest),
  search: checked(
    (id: string, q: string, page = 1, filters: SourceConstraint[] = []) =>
      native.request<Browse>("sources/search", {
        id,
        q,
        page: String(page),
        ...(filters.length ? { f: JSON.stringify(filters) } : {}),
      }),
  ),
  filters: checked((id: string) =>
    native.request<SourceOptions>("sources/filters", { id }),
  ),
  details: checked(native.details),
  pages: checked(native.pages),
  downloadImage: checked(native.downloadImage),
  verifySource: checked(native.verifySource),
};
