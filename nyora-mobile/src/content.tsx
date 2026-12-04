import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import type { Source, Browse } from "@nyora/engine";
import { engine, sourceRepositoryChanges, type SourceConstraint } from "./engine";
import { store } from "./device";
import { filterSources, fromSource, type Title } from "./reading";
import type { Open } from "./navigation";
import {
  Button,
  Empty,
  Field,
  Icon,
  IconButton,
  Loading,
  Problem,
  PublicCover,
  Screen,
  Sheet,
  Tile,
  Words,
  failure,
  s,
  useColors,
} from "./ui";
import { SourceRepositoryPanel } from "./source-repository";
export { Discover } from "./discovery";
export function useLoad<T>(key: string, job: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0),
    [result, setResult] = useState<{
      key: string;
      attempt: number;
      data?: T;
      error?: string;
    }>();
  useEffect(() => {
    let current = true;
    Promise.resolve()
      .then(job)
      .then(
        (data) => {
          if (current) setResult({ key, attempt, data });
        },
        (e) => {
          if (current) setResult({ key, attempt, error: failure(e) });
        },
      );
    return () => {
      current = false;
    };
  }, [key, attempt]);
  return {
    ...(result?.key === key && result.attempt === attempt ? result : {}),
    retry: () => setAttempt((n) => n + 1),
  };
}
export function Sources({ open }: { open: Open }) {
  const revision = useSyncExternalStore(sourceRepositoryChanges.subscribe, sourceRepositoryChanges.snapshot);
  const t = useColors(),
    result = useLoad("catalogue:" + revision, engine.catalogue),
    [repositoryOpen, setRepositoryOpen] = useState(false),
    [query, setQuery] = useState(""),
    [languagesOpen, setLanguagesOpen] = useState(false),
    [pinned, setPinned] = useState(false),
    [catalogue, setCatalogue] = useState(true),
    [sourceLanguage, setSourceLanguage] = useState(""),
    prefs = store.preferences,
    all = result.data?.entries || [];
  const available = filterSources(all, { ...prefs, lang: sourceLanguage, query });
  const sources = available.filter(
    (source) =>
      (catalogue || prefs.installedSources.includes(source.id)) &&
      (!pinned || prefs.pins.includes(source.id)),
  );
  const repository = result.data?.repository;
  const languages = [...new Set(all.map((source) => source.lang))]
    .filter(Boolean)
    .sort();
  function browse(source: Source) {
    if (!prefs.installedSources.includes(source.id))
      store.setPreferences({
        installedSources: [...prefs.installedSources, source.id],
      });
    open({ screen: "Browse", source });
  }
  if (!result.data) return <View style={s.page}>{result.error ? <Problem message={result.error} retry={result.retry} /> : <Loading />}</View>;
  if (repository && !repository.active) return (
    <ScrollView contentContainerStyle={s.page}>
      <SourceRepositoryPanel state={repository} />
    </ScrollView>
  );
  return (
    <View style={{ flex: 1 }}>
      {repository && (
        <Sheet visible={repositoryOpen} title="Sources" close={() => setRepositoryOpen(false)}>
          <SourceRepositoryPanel state={repository} />
        </Sheet>
      )}
      <FlatList
        data={sources}
        keyExtractor={(source) => source.id}
        keyboardShouldPersistTaps="handled"
        stickyHeaderIndices={[0]}
        contentContainerStyle={s.page}
        ListHeaderComponent={
          <View
            style={{ gap: 12, paddingBottom: 16, backgroundColor: t.paper }}
          >
            <Words kind="title">
              Sources{" "}
              <Words kind="small">{sources.length}</Words>
            </Words>
            {repository && <Button id="source-repository-open" compact label="Source repository" onPress={() => setRepositoryOpen(true)} />}
            <View style={s.wrap}>
              <Button
                id="source-catalogue-all"
                compact
                label={"All sources (" + available.length + ")"}
                selected={catalogue}
                onPress={() => setCatalogue(true)}
              />
              <Button
                id="source-catalogue-installed"
                compact
                label={
                  "Installed (" +
                  available.filter((source) =>
                    prefs.installedSources.includes(source.id),
                  ).length +
                  ")"
                }
                selected={!catalogue}
                onPress={() => setCatalogue(false)}
              />
            </View>
            <Field
              value={query}
              change={setQuery}
              placeholder="Search sources"
              id="source-query"
            />
            <View style={s.wrap}>
              <Button
                compact
                label={
                  sourceLanguage
                    ? sourceLanguage === "en"
                      ? "English"
                      : sourceLanguage.toUpperCase()
                    : "All languages"
                }
                onPress={() => setLanguagesOpen(true)}
              />
              <Button
                compact
                label="Pinned only"
                selected={pinned}
                onPress={() => setPinned(!pinned)}
              />
              <Button
                compact
                label="Adult sources"
                selected={prefs.adult}
                onPress={() => store.setPreferences({ adult: !prefs.adult })}
              />
            </View>
          </View>
        }
        ListEmptyComponent={
          result.error ? (
            <Problem message={result.error} retry={result.retry} />
          ) : !result.data ? (
            <Loading />
          ) : (
            <Empty
              title="No matching sources"
              description={
                catalogue
                  ? "Try a different name or language, or turn off pinned only."
                  : "Browse all sources to find and install more."
              }
              action={
                !catalogue
                  ? { label: "Browse all sources", onPress: () => setCatalogue(true) }
                  : undefined
              }
            />
          )
        }
        renderItem={({ item }) => (
          <View
            style={{
              borderWidth: 1,
              borderColor: t.line,
              borderRadius: 9,
              backgroundColor: t.canvas,
              marginBottom: 10,
              padding: 12,
            }}
          >
            <View style={[s.inline, { alignItems: "center" }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.name}
                testID={"source-" + item.id}
                onPress={() => browse(item)}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  gap: 12,
                  alignItems: "center",
                }}
              >
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 8,
                    backgroundColor: t.tint,
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <Icon name="Sources" color={t.rose} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Words lines={1}>{item.name}</Words>
                  <Words kind="small" lines={1}>
                    {item.lang === "all"
                      ? "Multilingual"
                      : item.lang.toUpperCase()}
                    {item.domain ? " · " + item.domain : ""}
                  </Words>
                </View>
              </Pressable>
              <IconButton
                name="Pin"
                label={
                  prefs.pins.includes(item.id) ? "Unpin source" : "Pin source"
                }
                selected={prefs.pins.includes(item.id)}
                onPress={() =>
                  store.setPreferences({
                    pins: prefs.pins.includes(item.id)
                      ? prefs.pins.filter((id) => id !== item.id)
                      : [...prefs.pins, item.id],
                  })
                }
              />
            </View>
            <View style={{ alignSelf: "flex-end", marginTop: 6 }}>
              <Button
                compact
                label={
                  prefs.installedSources.includes(item.id)
                    ? "Installed"
                    : "Install"
                }
                selected={prefs.installedSources.includes(item.id)}
                onPress={() =>
                  store.setPreferences({
                    installedSources: prefs.installedSources.includes(item.id)
                      ? prefs.installedSources.filter((id) => id !== item.id)
                      : [...prefs.installedSources, item.id],
                  })
                }
              />
            </View>
          </View>
        )}
      />
      <Sheet
        visible={languagesOpen}
        close={() => setLanguagesOpen(false)}
        title="Source language"
      >
        <View style={s.wrap}>
          {["", ...languages].map((lang) => (
            <Button
              key={lang}
              label={
                lang
                  ? lang === "all"
                    ? "Multilingual"
                    : lang.toUpperCase()
                  : "All languages"
              }
              selected={sourceLanguage === lang}
              onPress={() => {
                setSourceLanguage(lang);
                setLanguagesOpen(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </View>
  );
}
export function BrowseSource({
  source,
  open,
  initialQuery = "",
}: {
  source: Source;
  open: Open;
  initialQuery?: string;
}) {
  const t = useColors(),
    [query, setQuery] = useState(initialQuery),
    [mode, setMode] = useState<"popular" | "latest" | "search">(
      initialQuery ? "search" : "popular",
    ),
    [applied, setApplied] = useState(initialQuery),
    [constraints, setConstraints] = useState<SourceConstraint[]>([]),
    [draft, setDraft] = useState<SourceConstraint[]>([]),
    [filterOpen, setFilterOpen] = useState(false),
    [tagQuery, setTagQuery] = useState(""),
    [page, setPage] = useState(1),
    [entries, setEntries] = useState<Title[]>([]),
    [hasNext, setHasNext] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [attempt, retry] = useState(0);
  const generation = useRef(0),
    options = useLoad("filters:" + source.id, () => engine.filters(source.id));
  const key = JSON.stringify([source.id, mode, applied, constraints, attempt]);
  async function load(n: number, token: number) {
    setBusy(true);
    setError("");
    try {
      const response: Browse =
        mode === "search" || constraints.length
          ? await engine.search(source.id, applied, n, constraints)
          : mode === "latest"
            ? await engine.latest(source.id, n)
            : await engine.popular(source.id, n);
      if (token !== generation.current) return;
      const data = response.entries
        .filter((m) => m.url)
        .map((m) => fromSource(source.id, m));
      setEntries((old) =>
        n === 1
          ? data
          : [...old, ...data.filter((m) => !old.some((x) => x.id === m.id))],
      );
      setHasNext(response.hasNextPage);
      setPage(n);
    } catch (e) {
      if (token === generation.current) setError(failure(e));
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    const token = ++generation.current;
    setEntries([]);
    setPage(1);
    setHasNext(true);
    void load(1, token);
    return () => {
      generation.current++;
    };
  }, [key]);
  const selected = (name: string) => draft.find((f) => f.typeName === name);
  function choose(name: string, value: string, multiple = false) {
    const old = selected(name);
    setDraft((current) => {
      let next: SourceConstraint | undefined;
      if (multiple) {
        const values = old?.values || [];
        next = {
          typeName: name,
          values: values.includes(value)
            ? values.filter((v) => v !== value)
            : [...values, value],
        };
      } else
        next = old?.value === value ? undefined : { typeName: name, value };
      return [
        ...current.filter((f) => f.typeName !== name),
        ...(next && (next.value || next.values?.length) ? [next] : []),
      ];
    });
  }
  const tags = (options.data?.tags || []).filter((tag) =>
    tag.title.toLowerCase().includes(tagQuery.toLowerCase()),
  );
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={entries}
        numColumns={2}
        columnWrapperStyle={{ gap: 12 }}
        keyExtractor={(m) => m.id}
        contentContainerStyle={s.page}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 14, paddingBottom: 15 }}>
            <Words kind="label">
              {source.lang === "all" ? "All" : source.lang.toUpperCase()} ·
              Source
            </Words>
            <Words kind="title">{source.name}</Words>
            <Field
              value={query}
              change={setQuery}
              placeholder={"Search " + source.name}
              submit={() => {
                setApplied(query.trim());
                setMode("search");
              }}
            />
            <View style={s.wrap}>
              <Button
                compact
                label="Verify source"
                onPress={async () => {
                  try {
                    await engine.verifySource(source.id);
                    retry((n) => n + 1);
                  } catch (e) {
                    setError(failure(e));
                  }
                }}
              />
              <Button
                compact
                label="Popular"
                selected={mode === "popular" && !constraints.length}
                onPress={() => {
                  setConstraints([]);
                  setMode("popular");
                  setApplied("");
                }}
              />
              <Button
                compact
                label="Latest"
                selected={mode === "latest" && !constraints.length}
                onPress={() => {
                  setConstraints([]);
                  setMode("latest");
                  setApplied("");
                }}
              />
              <Button
                compact
                label="Search"
                onPress={() => {
                  setApplied(query.trim());
                  setMode("search");
                }}
              />
              <Button
                compact
                id="source-filters"
                label={
                  "Filter & sort" +
                  (constraints.length ? " · " + constraints.length : "")
                }
                selected={!!constraints.length}
                onPress={() => {
                  setDraft(constraints);
                  setFilterOpen(true);
                }}
              />
            </View>
            {constraints.length > 0 && (
              <Button
                compact
                label="Clear filters"
                onPress={() => setConstraints([])}
              />
            )}
            <Words kind="small">{entries.length} titles</Words>
            {error && (
              <Problem message={error} retry={() => retry((n) => n + 1)} />
            )}
          </View>
        }
        ListEmptyComponent={
          busy ? (
            <Loading />
          ) : !error ? (
            <Empty
              title="No titles found"
              description="Try another search or change the source filters."
            />
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <View style={{ flex: 1, maxWidth: "49%", paddingBottom: 18 }}>
            <Tile
              id={"manga-" + index}
              manga={item}
              open={() => open({ screen: "Details", manga: item })}
            />
          </View>
        )}
        ListFooterComponent={
          entries.length > 0 ? (
            busy ? (
              <Loading />
            ) : hasNext ? (
              <Button
                label="Load more"
                onPress={() => load(page + 1, generation.current)}
              />
            ) : (
              <Words kind="small" center>
                You're all caught up.
              </Words>
            )
          ) : undefined
        }
      />
      <Sheet
        visible={filterOpen}
        close={() => setFilterOpen(false)}
        title="Filter & sort"
      >
        {!options.data && !options.error && (
          <Loading label="Loading source options…" />
        )}
        {options.error && (
          <Problem message={options.error} retry={options.retry} />
        )}
        <Button label="Reset" onPress={() => setDraft([])} />
        {options.data?.filters
          .filter(
            (f) =>
              !["Tags", "Excluded tags", "SortTitle", "AuthorName"].includes(
                f.typeName,
              ),
          )
          .map((f) => (
            <View key={f.typeName} style={{ gap: 9 }}>
              <Words kind="label">{f.name}</Words>
              {f.values.length ? (
                <View style={s.wrap}>
                  {f.values.map((value) => (
                    <Button
                      key={value}
                      id={"filter-" + f.typeName + "-" + value}
                      compact
                      label={value.replace(/_/g, " ")}
                      selected={
                        selected(f.typeName)?.value === value ||
                        selected(f.typeName)?.values?.includes(value)
                      }
                      onPress={() => choose(f.typeName, value, !!f.multiple)}
                    />
                  ))}
                </View>
              ) : (
                <Field
                  value={selected(f.typeName)?.value || ""}
                  change={(value) =>
                    setDraft((old) => [
                      ...old.filter((x) => x.typeName !== f.typeName),
                      ...(value ? [{ typeName: f.typeName, value }] : []),
                    ])
                  }
                  placeholder={f.name}
                  keyboardType={
                    f.typeName === "Year" ? "number-pad" : "default"
                  }
                />
              )}
            </View>
          ))}
        {options.data?.tagsUnavailable && (
          <Words kind="small">
            Genre tags could not be loaded. Retry the source options to try
            again.
          </Words>
        )}
        {!!options.data?.tags.length && (
          <>
            <Words kind="label">Genres</Words>
            <Field
              value={tagQuery}
              change={setTagQuery}
              placeholder="Find a genre"
            />
            <View style={s.wrap}>
              {tags.map((tag) => (
                <View
                  key={tag.key}
                  style={[s.inline, { flexWrap: "wrap", maxWidth: "100%" }]}
                >
                  <Button
                    compact
                    label={tag.title}
                    selected={selected("Tags")?.values?.includes(tag.key)}
                    onPress={() =>
                      choose(
                        "Tags",
                        tag.key,
                        options.data?.multipleTags !== false,
                      )
                    }
                  />
                  {options.data?.tagsExclusion && (
                    <Button
                      compact
                      label={"Exclude " + tag.title}
                      selected={selected("Excluded tags")?.values?.includes(
                        tag.key,
                      )}
                      onPress={() => choose("Excluded tags", tag.key, true)}
                    />
                  )}
                </View>
              ))}
            </View>
          </>
        )}
        {applied && options.data && !options.data.searchWithFilters && (
          <Words kind="small">
            This source applies filters separately from text searches. Applying
            these filters clears the text query.
          </Words>
        )}
        <Button
          id="apply-source-filters"
          label="Apply"
          primary
          disabled={!options.data}
          onPress={() => {
            if (!options.data?.searchWithFilters) {
              setApplied("");
              setQuery("");
            }
            setConstraints(draft);
            setMode("search");
            setFilterOpen(false);
          }}
        />
      </Sheet>
    </View>
  );
}
export function GlobalSearch({
  initialQuery = "",
  sourceIds,
  open,
}: {
  initialQuery?: string;
  sourceIds?: string[];
  open: Open;
}) {
  const t = useColors(),
    catalogue = useLoad("search-catalogue", engine.catalogue),
    [query, setQuery] = useState(initialQuery),
    [groups, setGroups] = useState<
      Array<{ source: Source; entries: Title[]; error?: string }>
    >([]),
    [progress, setProgress] = useState({ done: 0, total: 0 }),
    [busy, setBusy] = useState(false),
    [filtersOpen, setFiltersOpen] = useState(false),
    [error, setError] = useState("");
  const token = useRef(0),
    started = useRef(false),
    prefs = store.preferences;
  function candidates() {
    const all = filterSources(catalogue.data?.entries || [], {
      ...prefs,
      query: "",
    });
    const ids =
      sourceIds ||
      (prefs.searchScope === "pinned"
        ? prefs.pins
        : prefs.searchScope === "all"
          ? null
          : prefs.installedSources);
    return ids ? all.filter((s) => ids.includes(s.id)) : all;
  }
  async function search() {
    if (busy) return;
    const q = query.trim(),
      sources = candidates();
    if (!q) return;
    const generation = ++token.current;
    setGroups([]);
    setProgress({ done: 0, total: sources.length });
    setBusy(true);
    setError("");
    let index = 0,
      done = 0;
    async function worker() {
      while (index < sources.length && generation === token.current) {
        const source = sources[index++];
        try {
          const result = await engine.search(source.id, q);
          if (generation !== token.current) return;
          setGroups((old) => [
            ...old,
            {
              source,
              entries: result.entries
                .filter((m) => m.url)
                .map((m) => fromSource(source.id, m)),
            },
          ]);
        } catch (e) {
          if (generation !== token.current) return;
          setGroups((old) => [
            ...old,
            { source, entries: [], error: failure(e) },
          ]);
        }
        if (generation === token.current)
          setProgress({ done: ++done, total: sources.length });
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(3, sources.length) }, () => worker()),
    );
    if (generation === token.current) setBusy(false);
  }
  useEffect(() => {
    if (initialQuery && catalogue.data && !started.current) {
      started.current = true;
      void search();
    }
  }, [catalogue.data]);
  useEffect(
    () => () => {
      token.current++;
    },
    [],
  );
  const resultCount = groups.reduce((n, g) => n + g.entries.length, 0),
    available = candidates();
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Words kind="title">Search</Words>
        <View style={s.inline}>
          <View style={{ flex: 1 }}>
            <Field
              id="global-search"
              value={query}
              change={setQuery}
              placeholder="Search manga across your sources"
              submit={search}
            />
          </View>
          <IconButton
            name="Filter"
            label="Search scope"
            onPress={() => setFiltersOpen(true)}
          />
        </View>
        <View style={s.wrap}>
          <Button
            label="Search"
            primary
            disabled={!query.trim() || busy}
            onPress={search}
          />
          {busy && (
            <Button
              label="Stop"
              onPress={() => {
                token.current++;
                setBusy(false);
              }}
            />
          )}
        </View>
        {catalogue.error && (
          <Problem message={catalogue.error} retry={catalogue.retry} />
        )}
        <Words kind="small">
          {busy
            ? `Searching ${progress.done} / ${progress.total} sources · `
            : ""}
          {resultCount} results · {available.length} {prefs.searchScope} sources
        </Words>
        {busy && <Loading label="Searching on your device…" />}
        {error && <Problem message={error} />}
        <View style={{ gap: 24 }}>
          {groups.map((group) => (
            <View key={group.source.id} style={{ gap: 12 }}>
              <View style={[s.inline, { justifyContent: "space-between" }]}>
                <Words>
                  {group.source.name} · {group.entries.length}
                </Words>
                <Button
                  compact
                  label="Open source"
                  onPress={() =>
                    open({ screen: "Browse", source: group.source, query })
                  }
                />
              </View>
              {group.error ? (
                <Problem
                  message={group.error}
                  retry={async () => {
                    try {
                      await engine.verifySource(group.source.id);
                      void search();
                    } catch (e) {
                      setError(failure(e));
                    }
                  }}
                />
              ) : group.entries.length ? (
                <FlatList
                  horizontal
                  data={group.entries.slice(0, 12)}
                  keyExtractor={(m) => m.id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 12 }}
                  renderItem={({ item }) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={item.title}
                      onPress={() => open({ screen: "Details", manga: item })}
                      style={{ width: 112, gap: 6 }}
                    >
                      <View style={{ width: 112, height: 162 }}>
                        <Tile
                          manga={item}
                          open={() => open({ screen: "Details", manga: item })}
                        />
                      </View>
                      <Words kind="small" lines={2}>
                        {item.title}
                      </Words>
                    </Pressable>
                  )}
                />
              ) : (
                <Words kind="small">No matching titles on this source.</Words>
              )}
            </View>
          ))}
        </View>
        {catalogue.data && !available.length && (
          <Empty
            title="Choose your sources"
            description="Install or pin a source to search it, or change the search scope to all sources."
            action={{
              label: "Browse sources",
              onPress: () => open({ screen: "Sources" }),
            }}
          />
        )}
        {!initialQuery && !groups.length && !busy && available.length > 0 && (
          <Empty
            title="One search, all your sources"
            description="Search by a manga title, then choose the source you want to read from."
          />
        )}
      </Screen>
      <Sheet
        title="Search scope"
        visible={filtersOpen}
        close={() => setFiltersOpen(false)}
      >
        {(["installed", "pinned", "all"] as const).map((scope) => (
          <Button
            key={scope}
            label={scope + " sources"}
            selected={prefs.searchScope === scope}
            onPress={() => {
              store.setPreferences({ searchScope: scope });
              setFiltersOpen(false);
            }}
          />
        ))}
      </Sheet>
    </View>
  );
}
