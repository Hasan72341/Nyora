export const trackers = [
  { slug: "anilist", name: "AniList" },
  { slug: "myanimelist", name: "MyAnimeList" },
  { slug: "mangabaka", name: "MangaBaka" },
] as const;
export type TrackerSlug = (typeof trackers)[number]["slug"];
export function parseTrackerCallback(
  url: string,
  slug: string,
): { access_token: string; refresh_token: string } | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }
  if (
    parsed.origin !== "https://web.nyora.xyz" ||
    parsed.pathname !== "/oauth.html"
  )
    return;
  const params = new URLSearchParams(parsed.hash.slice(1));
  if (params.get("slug") !== slug || !trackers.some((t) => t.slug === slug))
    return;
  const error = params.get("error");
  if (error)
    throw Error(
      error === "access_denied"
        ? "You declined authorization."
        : "Tracker sign-in failed. Please retry.",
    );
  const access_token = params.get("access_token");
  if (!access_token) throw Error("The tracker did not return an access token.");
  return { access_token, refresh_token: params.get("refresh_token") || "" };
}
export type TrackerResult = {
  id: string | number;
  title: string;
  coverUrl?: string;
  url?: string;
};
export function createTrackerClient(options: {
  token: (slug: string) => Promise<string | null>;
  fetch?: typeof fetch;
}) {
  const request = options.fetch || fetch;
  async function call(slug: string, path: string, method = "GET") {
    if (!trackers.some((t) => t.slug === slug))
      throw Error("Unsupported tracker.");
    const token = await options.token(slug);
    if (!token) throw Error("Connect this tracker in Settings first.");
    const response = await request(
      "https://api.nyora.xyz/tracker/" + slug + "/" + path,
      { method, headers: { Authorization: "Bearer " + token } },
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false)
      throw Error(
        response.status === 401
          ? "Tracker session expired. Reconnect in Settings."
          : data.error || "Tracker request failed (" + response.status + ").",
      );
    return data;
  }
  return {
    search: async (slug: string, title: string): Promise<TrackerResult[]> => {
      const data = await call(
        slug,
        "search?title=" + encodeURIComponent(title),
      );
      return Array.isArray(data.results) ? data.results : [];
    },
    update: async (
      slug: string,
      id: string,
      patch: { progress?: number; status?: string; score?: number },
    ) => {
      if (
        patch.progress != null &&
        (!Number.isFinite(patch.progress) || patch.progress < 0)
      )
        throw Error("Enter valid chapter progress.");
      if (
        patch.score != null &&
        (!Number.isFinite(patch.score) || patch.score < 0 || patch.score > 1)
      )
        throw Error("Enter a score between 0 and 10.");
      const params = new URLSearchParams({ mediaId: id });
      if (patch.progress != null)
        params.set("progress", String(Math.max(0, patch.progress)));
      if (patch.status) params.set("status", patch.status);
      if (patch.score != null) params.set("rating", String(patch.score));
      await call(slug, "scrobble?" + params, "POST");
    },
    state: (slug: string, id: string) =>
      call(slug, "state?mediaId=" + encodeURIComponent(id)),
  };
}
