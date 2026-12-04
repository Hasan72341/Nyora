import React, { useEffect, useState } from "react";
import { Modal, SafeAreaView, View } from "react-native";
import { WebView } from "react-native-webview";
import { credentials } from "./services";
import { store } from "./device";
import {
  trackers,
  parseTrackerCallback,
  createTrackerClient,
  type TrackerResult,
} from "./tracking-service";
import type { Title, ChapterRef } from "./reading";
import {
  Button,
  Field,
  Loading,
  Problem,
  Row,
  Sheet,
  SwitchRow,
  Words,
  failure,
  s,
  useColors,
} from "./ui";
const tokenKey = (slug: string) => "nyora.tracker." + slug;
export const trackerClient = createTrackerClient({
  token: async (slug) => {
    const data = JSON.parse((await credentials.get(tokenKey(slug))) || "{}");
    return data.enabled === false ? null : data.access_token || null;
  },
});
export async function scrobbleChapter(ref: ChapterRef) {
  if (store.preferences.incognito) return;
  const progress = Number(ref.chapter.number);
  if (!Number.isFinite(progress) || progress <= 0) return;
  const id = store.titleId(ref.manga);
  for (const link of store
    .list("tracking")
    .filter((l) => store.titleId(l.manga) === id)) {
    try {
      await trackerClient.update(link.tracker, link.remoteId, {
        progress: Math.floor(progress),
        status: "reading",
      });
      store.save("tracking", link.tracker + "|" + id, { ...link, progress });
    } catch (e) {
      store.save("cache", "tracker-error", {
        at: Date.now(),
        value: failure(e),
      });
    }
  }
}
export function TrackerSettings() {
  const t = useColors(),
    [states, setStates] = useState<
      Record<string, { access_token?: string; enabled?: boolean }>
    >({}),
    [connecting, setConnecting] = useState(""),
    [error, setError] = useState("");
  async function load() {
    const pairs = await Promise.all(
      trackers.map(async (tracker) => [
        tracker.slug,
        JSON.parse((await credentials.get(tokenKey(tracker.slug))) || "{}"),
      ]),
    );
    setStates(Object.fromEntries(pairs));
  }
  useEffect(() => {
    load().catch((e) => setError(failure(e)));
  }, []);
  async function save(slug: string, data: object) {
    await credentials.set(tokenKey(slug), JSON.stringify(data));
    await load();
  }
  function navigate(url: string) {
    if (!connecting) return false;
    try {
      const data = parseTrackerCallback(url, connecting);
      if (data) {
        save(connecting, { ...data, enabled: true }).catch((e) =>
          setError(failure(e)),
        );
        setConnecting("");
        return false;
      }
    } catch (e) {
      setError(failure(e));
      setConnecting("");
      return false;
    }
    return /^https:\/\//.test(url) || url === "about:blank";
  }
  return (
    <View style={{ gap: 14 }}>
      {trackers.map((tracker) => {
        const state = states[tracker.slug] || {};
        return (
          <View
            key={tracker.slug}
            style={{
              gap: 8,
              padding: 14,
              borderWidth: 1,
              borderColor: t.line,
              borderRadius: 8,
              backgroundColor: t.canvas,
            }}
          >
            <Words kind="subtitle">{tracker.name}</Words>
            {state.access_token ? (
              <>
                <SwitchRow
                  title="Sync reading progress"
                  value={state.enabled !== false}
                  change={(enabled) =>
                    save(tracker.slug, { ...state, enabled }).catch((e) =>
                      setError(failure(e)),
                    )
                  }
                />
                <Button
                  compact
                  label="Disconnect"
                  onPress={async () => {
                    try {
                      await credentials.remove(tokenKey(tracker.slug));
                      await load();
                    } catch (e) {
                      setError(failure(e));
                    }
                  }}
                />
              </>
            ) : (
              <Button
                label={"Connect " + tracker.name}
                onPress={() => {
                  setError("");
                  setConnecting(tracker.slug);
                }}
              />
            )}
          </View>
        );
      })}
      <Words kind="small">
        Link a title from its detail page. Nyora updates progress after you
        finish a chapter. Tokens are stored securely on this device.
      </Words>
      {!!error && <Problem message={error} />}
      <Modal visible={!!connecting} onRequestClose={() => setConnecting("")}>
        <SafeAreaView style={{ flex: 1, backgroundColor: t.paper }}>
          <View style={{ padding: 12 }}>
            <Button label="Cancel sign-in" onPress={() => setConnecting("")} />
          </View>
          {!!connecting && (
            <WebView
              source={{
                uri:
                  "https://api.nyora.xyz/tracker/" +
                  connecting +
                  "/authorize?ro=" +
                  encodeURIComponent("https://web.nyora.xyz"),
              }}
              onShouldStartLoadWithRequest={(r) => navigate(r.url)}
              onNavigationStateChange={(r) => navigate(r.url)}
              setSupportMultipleWindows={false}
              startInLoadingState
              renderLoading={() => <Loading label="Connecting tracker…" />}
              onError={() => {
                setError(
                  "Could not open tracker sign-in. Check your connection and retry.",
                );
                setConnecting("");
              }}
            />
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}
export function TitleTracking({ manga }: { manga: Title }) {
  const [slug, setSlug] = useState(""),
    [query, setQuery] = useState(manga.title),
    [results, setResults] = useState<TrackerResult[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [progress, setProgress] = useState(""),
    [score, setScore] = useState("");
  const links = store
    .list("tracking")
    .filter((l) => store.titleId(l.manga) === store.titleId(manga));
  async function search(target: string) {
    setSlug(target);
    setBusy(true);
    setError("");
    try {
      setResults(await trackerClient.search(target, query));
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <Words kind="label">Tracking</Words>
      {links.map((link) => (
        <View key={link.tracker} style={{ gap: 8 }}>
          <Row
            title={
              trackers.find((t) => t.slug === link.tracker)?.name ||
              link.tracker
            }
            sub={link.title || link.remoteId}
            tail={
              <Button
                compact
                label="Unlink"
                onPress={() =>
                  store.forget(
                    "tracking",
                    link.tracker + "|" + store.titleId(manga),
                  )
                }
              />
            }
          />
          <Field
            value={progress}
            change={setProgress}
            placeholder={"Progress: " + (link.progress || 0)}
            keyboardType="numeric"
          />
          <Field
            value={score}
            change={setScore}
            placeholder={"Score (0–10): " + (link.score || 0) * 10}
            keyboardType="numeric"
          />
          <Button
            compact
            label="Refresh tracker state"
            onPress={async () => {
              try {
                const state = await trackerClient.state(
                  link.tracker,
                  link.remoteId,
                );
                if (!state.linked)
                  throw Error(
                    "Choose a reading status to add this title to your tracker.",
                  );
                store.save(
                  "tracking",
                  link.tracker + "|" + store.titleId(manga),
                  {
                    ...link,
                    status: state.status,
                    progress: state.progress,
                    score: state.score,
                  },
                );
                setError("");
              } catch (e) {
                setError(failure(e));
              }
            }}
          />
          <View style={s.wrap}>
            {["reading", "completed", "on_hold", "dropped", "plan_to_read"].map(
              (status) => (
                <Button
                  key={status}
                  compact
                  label={status.replace(/_/g, " ")}
                  selected={link.status === status}
                  onPress={async () => {
                    try {
                      await trackerClient.update(link.tracker, link.remoteId, {
                        status,
                        ...(score !== "" ? { score: Number(score) / 10 } : {}),
                        ...(progress !== ""
                          ? { progress: Number(progress) }
                          : {}),
                      });
                      store.save(
                        "tracking",
                        link.tracker + "|" + store.titleId(manga),
                        {
                          ...link,
                          status,
                          ...(score !== ""
                            ? { score: Number(score) / 10 }
                            : {}),
                          ...(progress !== ""
                            ? { progress: Number(progress) }
                            : {}),
                        },
                      );
                    } catch (e) {
                      setError(failure(e));
                    }
                  }}
                />
              ),
            )}
          </View>
        </View>
      ))}
      <View style={s.wrap}>
        {trackers
          .filter((t) => !links.some((l) => l.tracker === t.slug))
          .map((t) => (
            <Button
              compact
              key={t.slug}
              label={"Link " + t.name}
              onPress={() => search(t.slug)}
            />
          ))}
      </View>
      {!!error && !slug && <Problem message={error} />}
      <Sheet
        visible={!!slug}
        close={() => setSlug("")}
        title="Link tracker title"
      >
        <Field
          value={query}
          change={setQuery}
          placeholder="Search tracker"
          submit={() => search(slug)}
        />
        <Button label="Search" disabled={busy} onPress={() => search(slug)} />
        {busy && <Loading />}
        {!!error && <Problem message={error} />}
        {!busy && !error && !results.length && (
          <Words>No matching titles. Try another name.</Words>
        )}
        {results.map((result) => (
          <Row
            key={String(result.id)}
            title={result.title}
            action={() => {
              store.save("tracking", slug + "|" + store.titleId(manga), {
                manga,
                tracker: slug,
                remoteId: String(result.id),
                title: result.title,
              });
              setSlug("");
            }}
          />
        ))}
      </Sheet>
    </View>
  );
}
