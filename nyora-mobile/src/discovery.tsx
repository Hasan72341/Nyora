import React, { useEffect, useState } from "react";
import { FlatList, Pressable, View, useWindowDimensions } from "react-native";
import { store } from "./device";
import {
  discoveryFeed,
  discoveryPage,
  discoveryTitle,
  feedSections,
  type DiscoveryItem,
  type Feed,
} from "./discovery-service";
import type { Open } from "./navigation";
import {
  Button,
  Empty,
  Loading,
  Problem,
  PublicCover,
  Screen,
  Words,
  failure,
  s,
  useColors,
} from "./ui";
function MetadataTile({ item, open }: { item: DiscoveryItem; open: Open }) {
  const t = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={discoveryTitle(item)}
      onPress={() => open({ screen: "Search", query: discoveryTitle(item) })}
      style={{
        width: 116,
        borderWidth: 1,
        borderColor: t.line,
        borderRadius: 6,
        backgroundColor: t.canvas,
        overflow: "hidden",
      }}
    >
      <PublicCover
        uri={item.coverImage.extraLarge || item.coverImage.large}
        width={114}
        height={164}
      />
      <View style={{ padding: 8, minHeight: 50 }}>
        <Words kind="small" color={t.ink} lines={2}>
          {discoveryTitle(item)}
        </Words>
      </View>
    </Pressable>
  );
}
export function Discover({ open }: { open: Open }) {
  const t = useColors(),
    [feed, setFeed] = useState<Feed | undefined>(
      () => store.get("cache", "discover")?.value as Feed,
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    const cached = store.get("cache", "discover");
    if (!attempt && cached && Date.now() - cached.at < 3600000) return;
    setBusy(true);
    discoveryFeed(c.signal)
      .then(
        (f) => {
          if (c.signal.aborted) return;
          setFeed(f);
          store.save("cache", "discover", { value: f, at: Date.now() });
          setError("");
        },
        (e) => {
          if (!c.signal.aborted) setError(failure(e));
        },
      )
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [attempt]);
  const hero = feed?.trending?.[0];
  const genres = store.preferences.genres;
  const pool: DiscoveryItem[] = feed ? Object.values(feed).flat() : [];
  const picks = [
    ...new Map(
      pool
        .filter((item) =>
          (item.genres || []).some((genre) =>
            genres.some(
              (selected) => selected.toLowerCase() === genre.toLowerCase(),
            ),
          ),
        )
        .map((item) => [item.id, item] as const),
    ).values(),
  ].slice(0, 24);

  return (
    <Screen>
      <View style={[s.inline, { justifyContent: "space-between" }]}>
        <Words kind="title">Discover</Words>
        <Button
          compact
          label="Browse manga catalogue"
          onPress={() =>
            open({
              screen: "Catalogue",
              section: "trending",
              title: "Manga catalogue",
            })
          }
        />
      </View>
      {hero && (
        <View
          style={[
            s.panel,
            {
              backgroundColor: t.canvas,
              borderColor: t.line,
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 16,
            },
          ]}
        >
          <PublicCover
            uri={hero.coverImage.extraLarge || hero.coverImage.large}
            width={88}
            height={134}
          />
          <View style={{ flex: 1, gap: 9 }}>
            <Words kind="label">Trending</Words>
            <Words kind="subtitle" lines={3}>
              {discoveryTitle(hero)}
            </Words>
            <Words kind="small">
              {hero.averageScore ? "Rated " + hero.averageScore + "% · " : ""}
              {hero.genres?.slice(0, 2).join(" · ")}
            </Words>
            <View style={{ alignSelf: "flex-start" }}>
              <Button
                label="▷ Read"
                primary
                onPress={() =>
                  open({ screen: "Search", query: discoveryTitle(hero) })
                }
              />
            </View>
          </View>
        </View>
      )}
      {!!genres.length && !!feed && (
        <View style={{ gap: 12, marginTop: 8 }}>
          <Words kind="label">For your genres</Words>
          <Words kind="small">{genres.join(" · ")}</Words>
          {picks.length ? (
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={picks}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ gap: 12 }}
              renderItem={({ item }) => (
                <MetadataTile item={item} open={open} />
              )}
            />
          ) : (
            <Words kind="small">
              No matching picks in today’s feed. Browse the catalogue or search
              your sources to find more.
            </Words>
          )}
        </View>
      )}
      {!feed && busy && <Loading label="Finding your next read…" />}
      {error && <Problem message={error} retry={() => retry((n) => n + 1)} />}
      {feedSections.map(([key, label]) =>
        feed?.[key]?.length ? (
          <View key={key} style={{ gap: 13, marginTop: 14 }}>
            <View style={[s.inline, { justifyContent: "space-between" }]}>
              <Words kind="label">{label}</Words>
              <Button
                compact
                label="Show all"
                onPress={() =>
                  open({ screen: "Catalogue", section: key, title: label })
                }
              />
            </View>
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={feed[key]}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ gap: 12 }}
              renderItem={({ item }) => (
                <MetadataTile item={item} open={open} />
              )}
            />
          </View>
        ) : null,
      )}
      {!busy && !feed && !error && (
        <Empty
          title="Find your next read"
          description="Explore real manga, manhwa and manhua from AniList."
          action={{
            label: "Refresh Discover",
            onPress: () => retry((n) => n + 1),
          }}
        />
      )}
    </Screen>
  );
}
export function Catalogue({
  section,
  title,
  open,
}: {
  section: string;
  title: string;
  open: Open;
}) {
  const { width } = useWindowDimensions(),
    cardWidth = Math.max(70, Math.floor((width - 52) / 3));
  const [entries, setEntries] = useState<DiscoveryItem[]>([]),
    [page, setPage] = useState(1),
    [next, setNext] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function load(n: number) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await discoveryPage(section, n);
      setEntries((old) =>
        n === 1
          ? data.entries
          : [
              ...old,
              ...data.entries.filter(
                (item) => !old.some((x) => x.id === item.id),
              ),
            ],
      );
      setPage(n);
      setNext(data.hasNextPage);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    load(1);
  }, [section]);
  return (
    <FlatList
      data={entries}
      numColumns={3}
      columnWrapperStyle={{ gap: 10 }}
      contentContainerStyle={s.page}
      keyExtractor={(item) => String(item.id)}
      ListHeaderComponent={
        <View style={{ gap: 14 }}>
          <Words kind="title">{title}</Words>
          {!!error && <Problem message={error} retry={() => load(page)} />}
        </View>
      }
      renderItem={({ item }) => (
        <View style={{ flex: 1, maxWidth: "33.3%", paddingBottom: 15 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={discoveryTitle(item)}
            onPress={() =>
              open({ screen: "Search", query: discoveryTitle(item) })
            }
          >
            <View style={{ alignItems: "center" }}>
              <PublicCover
                uri={item.coverImage.extraLarge || item.coverImage.large}
                width={cardWidth}
                height={Math.round(cardWidth * 1.5)}
              />
            </View>
            <Words kind="small" lines={2}>
              {discoveryTitle(item)}
            </Words>
          </Pressable>
        </View>
      )}
      ListFooterComponent={
        busy ? (
          <Loading />
        ) : next ? (
          <Button label="Load more" onPress={() => load(page + 1)} />
        ) : undefined
      }
    />
  );
}
