export type DiscoveryItem = {
  id: number;
  title: { english?: string; romaji?: string; native?: string };
  coverImage: { large?: string; extraLarge?: string };
  bannerImage?: string;
  genres: string[];
  averageScore?: number;
  countryOfOrigin?: string;
};
export type Feed = Record<string, DiscoveryItem[]>;
export const feedSections = [
  ["trending", "Trending now"],
  ["manhwa", "Popular manhwa"],
  ["manhua", "Popular manhua"],
  ["manga", "Popular manga"],
  ["action", "Action"],
  ["romance", "Romance"],
  ["fantasy", "Fantasy"],
] as const;
const fields =
  "id title { romaji english native } coverImage { large extraLarge } bannerImage genres averageScore countryOfOrigin";
const filters: Record<string, string> = {
  trending: "",
  manhwa: "countryOfOrigin: KR, ",
  manhua: "countryOfOrigin: CN, ",
  manga: "countryOfOrigin: JP, ",
  action: 'genre: "Action", ',
  romance: 'genre: "Romance", ',
  fantasy: 'genre: "Fantasy", ',
};
const sort = (key: string) =>
  ["manhwa", "manhua", "manga"].includes(key)
    ? "POPULARITY_DESC"
    : "TRENDING_DESC";
export const discoveryTitle = (item: DiscoveryItem) =>
  item.title?.english || item.title?.romaji || item.title?.native || "Untitled";
export async function discoveryFeed(signal?: AbortSignal): Promise<Feed> {
  const query =
    "query { " +
    feedSections
      .map(
        ([key]) =>
          `${key}: Page(perPage: 30) { media(type: MANGA, isAdult: false, ${filters[key]}sort: ${sort(key)}) { ${fields} } }`,
      )
      .join("\n") +
    " }";
  const response = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query }),
    signal,
  });
  if (!response.ok)
    throw Error("Discover could not refresh (" + response.status + ").");
  const data = await response.json();
  if (data.errors?.length) throw Error(String(data.errors[0].message));
  const feed = Object.fromEntries(
    feedSections.map(([key]) => [
      key,
      (data.data?.[key]?.media || []).filter(
        (m: DiscoveryItem) => m.coverImage?.extraLarge || m.coverImage?.large,
      ),
    ]),
  );
  if (!Object.values(feed).some((rows) => rows.length))
    throw Error("Discover returned no titles. Try again.");
  return feed;
}
export async function discoveryPage(
  section: string,
  page = 1,
): Promise<{ entries: DiscoveryItem[]; hasNextPage: boolean }> {
  const key = section in filters ? section : "trending";
  const query = `query { Page(page:${Math.max(1, Math.floor(page))}, perPage:30) { pageInfo { hasNextPage } media(type:MANGA, isAdult:false, ${filters[key]}sort:${sort(key)}) { ${fields} } } }`;
  const response = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!response.ok) throw Error("Could not load titles.");
  const data = await response.json();
  if (data.errors?.length) throw Error(String(data.errors[0].message));
  return {
    entries: data.data?.Page?.media || [],
    hasNextPage: !!data.data?.Page?.pageInfo?.hasNextPage,
  };
}
