import React, { useState } from "react";
import { Alert, FlatList, View } from "react-native";
import type { Chapter } from "@nyora/engine";
import { engine } from "./engine";
import { store } from "./device";
import { fromSource, handle, type ChapterRef, type Title } from "./reading";
import { cacheUsage, clearCache, removeChapter, saveChapter } from "./media";
import { useLoad } from "./content";
import type { Open } from "./navigation";
import {
  Button,
  VerifySource,
  Cover,
  Field,
  Loading,
  Problem,
  Row,
  Screen,
  Tile,
  Words,
  failure,
  s,
} from "./ui";

export function Library({ open }: { open: Open }) {
  const [category, setCategory] = useState(""),
    [adding, setAdding] = useState(false),
    [name, setName] = useState("");
  const categories = store.list("category"),
    titles = store
      .list("library")
      .filter((item) => !category || item.categories.includes(category));
  const resume = store.list("history")[0];
  return (
    <FlatList
      data={titles}
      numColumns={2}
      columnWrapperStyle={{ gap: 12 }}
      keyExtractor={(r) => store.titleId(r.manga)}
      contentContainerStyle={s.page}
      ListHeaderComponent={
        <View style={{ gap: 15 }}>
          <Words kind="title">Library</Words>
          {resume && (
            <View style={{ gap: 6 }}>
              <Words kind="label">Continue reading</Words>
              <Row
                title={resume.manga.title}
                sub={resume.chapter.title + " · Page " + (resume.page + 1)}
                action={() =>
                  open({ screen: "Reader", ref: resume, page: resume.page })
                }
              />
            </View>
          )}
          <View style={s.wrap}>
            {(["History", "Bookmarks", "Downloads"] as const).map((screen) => (
              <Button
                key={screen}
                label={screen}
                onPress={() => open({ screen })}
              />
            ))}
          </View>
          <Words kind="subtitle">Favourites</Words>
          <View style={s.wrap}>
            <Button
              label="All"
              selected={!category}
              onPress={() => setCategory("")}
            />
            {categories.map((c) => (
              <Button
                key={c.id}
                label={c.name}
                selected={category === c.id}
                onPress={() => setCategory(c.id)}
              />
            ))}
            <Button label="New category" onPress={() => setAdding((v) => !v)} />
          </View>
          {adding && (
            <View style={{ gap: 8 }}>
              <Field
                placeholder="Category name"
                value={name}
                change={setName}
              />
              <Button
                label="Create category"
                disabled={!name.trim()}
                onPress={() => {
                  store.addCategory(name);
                  setName("");
                  setAdding(false);
                }}
              />
            </View>
          )}
        </View>
      }
      ListEmptyComponent={
        <View style={{ gap: 10 }}>
          <Words kind="subtitle">
            {category ? "This category is empty" : "Your shelf is empty"}
          </Words>
          <Words kind="small">
            Add a favourite from a title’s chapter list.
          </Words>
          <Button
            label="Browse sources"
            onPress={() => open({ screen: "Sources" })}
          />
        </View>
      }
      renderItem={({ item }) => (
        <Tile
          manga={item.manga}
          open={() => open({ screen: "Details", manga: item.manga })}
        />
      )}
    />
  );
}
export function Collections({
  screen,
  open,
}: {
  screen: "History" | "Bookmarks" | "Downloads";
  open: Open;
}) {
  const items =
    screen === "History"
      ? store.list("history")
      : screen === "Bookmarks"
        ? store.list("bookmark")
        : store.list("download");
  return (
    <FlatList
      contentContainerStyle={s.page}
      data={
        items as Array<
          ChapterRef & { page?: number; id?: string; total?: number }
        >
      }
      keyExtractor={(r) => r.id ?? store.chapterId(r)}
      ListHeaderComponent={<Words kind="title">{screen}</Words>}
      ListEmptyComponent={
        <Words>
          {screen === "Bookmarks"
            ? "Bookmark a page from the reader."
            : screen === "Downloads"
              ? "Download a chapter from its title page to read offline."
              : "Open a chapter to start your reading history."}
        </Words>
      }
      renderItem={({ item: r, index }) => (
        <Row
          id={screen.toLowerCase() + "-" + index}
          title={r.manga.title}
          sub={
            r.chapter.title +
            " · " +
            (r.page !== undefined ? "Page " + (r.page + 1) : r.total + " pages")
          }
          action={() => open({ screen: "Reader", ref: r, page: r.page })}
          tail={
            screen === "Downloads" ? (
              <Button
                label="Remove"
                onPress={() =>
                  Alert.alert("Remove download?", r.chapter.title, [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Remove",
                      style: "destructive",
                      onPress: () => removeChapter(r),
                    },
                  ])
                }
              />
            ) : undefined
          }
        />
      )}
    />
  );
}
export function TitleDetails({ manga, open }: { manga: Title; open: Open }) {
  const id = store.titleId(manga);
  const result = useLoad(id, async () => {
    const response = await engine.details(manga.sourceId, handle(manga));
    const details = {
      manga: fromSource(manga.sourceId, {
        ...manga,
        ...response.manga,
        url: manga.url,
      }),
      chapters: response.chapters,
    };
    store.saveDetails(details);
    return details;
  });
  const details = result.data ?? store.get("details", id),
    title = details?.manga ?? manga;
  const favourite = store.get("library", id),
    categories = store.list("category");
  const [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const [failedDownload, setFailedDownload] = useState<Chapter>();
  const history = store
    .list("history")
    .find((entry) => store.titleId(entry.manga) === id);
  const [filter, setFilter] = useState("");
  const firstReadable = details?.chapters.find((chapter) => chapter.url);
  const chapters = (details?.chapters ?? []).filter((c) =>
    c.title.toLowerCase().includes(filter.toLowerCase()),
  );
  const go = (c: Chapter) =>
    open({ screen: "Reader", ref: { manga: title, chapter: c } });
  async function download(chapter: Chapter) {
    setBusy(true);
    setFailedDownload(undefined);
    setStatus("Starting download…");
    try {
      await saveChapter({ manga: title, chapter }, (n, total) =>
        setStatus(chapter.title + " · " + n + " / " + total),
      );
      setStatus("Available offline");
    } catch (e) {
      setFailedDownload(chapter);
      setStatus(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <FlatList
      contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled"
      data={chapters}
      keyExtractor={(c) => c.id}
      ListHeaderComponent={
        <View style={{ gap: 14 }}>
          <View style={[s.inline, { alignItems: "flex-start" }]}>
            <Cover manga={title} style={{ width: 104 }} />
            <View style={{ flex: 1, gap: 7 }}>
              <Words kind="label">{title.sourceId.slice(5)}</Words>
              <Words kind="title">{title.title}</Words>
              {!!title.authors?.length && (
                <Words kind="small">{title.authors.join(", ")}</Words>
              )}
              {title.state && <Words kind="label">{title.state}</Words>}
            </View>
          </View>
          <View style={s.wrap}>
            {(history || firstReadable) && (
              <Button
                id="read-title"
                label={history ? "Resume reading" : "Read"}
                primary
                onPress={() =>
                  history
                    ? open({
                        screen: "Reader",
                        ref: history,
                        page: history.page,
                      })
                    : firstReadable && go(firstReadable)
                }
              />
            )}
            <Button
              label={favourite ? "Remove favourite" : "Add favourite"}
              selected={!!favourite}
              onPress={() => store.favourite(title, !favourite)}
            />
          </View>
          {favourite && categories.length > 0 && (
            <View style={s.wrap}>
              {categories.map((c) => (
                <Button
                  key={c.id}
                  label={c.name}
                  selected={favourite.categories.includes(c.id)}
                  onPress={() => store.assignCategory(title, c.id)}
                />
              ))}
            </View>
          )}
          {!!title.description && (
            <Words>{title.description.replace(/<[^>]*>/g, " ").trim()}</Words>
          )}
          {!!title.tags?.length && (
            <Words kind="small">
              {title.tags.map((t) => t.title).join(" · ")}
            </Words>
          )}
          <VerifySource
            sourceId={title.sourceId}
            onVerified={() =>
              failedDownload ? download(failedDownload) : result.retry()
            }
          />
          <Words kind="subtitle">
            Chapters{details ? " · " + details.chapters.length : ""}
          </Words>
          {!result.data && !result.error && (
            <Loading
              label={details ? "Refreshing chapters…" : "Loading chapters…"}
            />
          )}
          {result.error && (
            <Problem message={result.error} retry={result.retry} />
          )}
          {details && details.chapters.length > 12 && (
            <Field
              placeholder="Find a chapter"
              value={filter}
              change={setFilter}
            />
          )}
          {!!status && <Words kind="small">{status}</Words>}
        </View>
      }
      ListEmptyComponent={
        details ? <Words>No chapters found.</Words> : undefined
      }
      renderItem={({ item, index }) => {
        if (!item.url)
          return <Row title={item.title} sub="Reading link unavailable" />;
        const ref = { manga: title, chapter: item },
          saved = store.get("download", store.chapterId(ref)),
          progress = store.get("history", store.chapterId(ref));
        return (
          <Row
            id={"chapter-" + index}
            title={item.title}
            sub={[
              item.branch,
              item.scanlator,
              progress && "Page " + (progress.page + 1),
            ]
              .filter(Boolean)
              .join(" · ")}
            action={() => go(item)}
            tail={
              <Button
                id={"save-" + index}
                label={saved ? "Offline" : "Download"}
                disabled={!!saved || busy}
                onPress={() => download(item)}
              />
            }
          />
        );
      }}
    />
  );
}
export function Settings({ open }: { open: Open }) {
  const prefs = store.preferences,
    [bytes, setBytes] = useState(cacheUsage);
  return (
    <Screen>
      <Words kind="title">Settings</Words>
      <Words kind="label">Appearance</Words>
      <View style={s.wrap}>
        {(["System", "Light", "Dark"] as const).map((theme) => (
          <Button
            key={theme}
            label={theme}
            selected={prefs.theme === theme}
            onPress={() => store.setPreferences({ theme })}
          />
        ))}
      </View>
      <Words kind="label">Reader layout</Words>
      <View style={s.wrap}>
        {(["LTR", "RTL", "Webtoon"] as const).map((mode) => (
          <Button
            key={mode}
            label={mode}
            selected={mode === prefs.mode}
            onPress={() => store.setPreferences({ mode })}
          />
        ))}
      </View>
      <Words kind="label">On this device</Words>
      <Row
        title="Reading cache"
        sub={(bytes / 1048576).toFixed(1) + " MB · 128 MB limit"}
        tail={
          <Button
            label="Clear"
            onPress={() => {
              clearCache();
              setBytes(cacheUsage());
            }}
          />
        }
      />
      <Row
        title="Downloaded chapters"
        sub={store.list("download").length + " saved"}
        action={() => open({ screen: "Downloads" })}
      />
      <Row
        title="About Nyora"
        sub="App and engine versions"
        action={() => open({ screen: "About" })}
      />
    </Screen>
  );
}
export function About() {
  const result = useLoad("metadata", engine.metadata),
    catalogue = useLoad("catalogue", engine.catalogue);
  return (
    <Screen>
      <Words kind="title">About Nyora</Words>
      <Row title="Nyora Mobile" sub="1.0.0" />
      {result.error && <Problem message={result.error} retry={result.retry} />}
      {!result.data && !result.error && <Loading />}
      {result.data && (
        <>
          <Row title="Engine API" sub={String(result.data.apiVersion)} />
          {Object.entries(result.data.provenance).map(([key, value]) => (
            <Row key={key} title={key} sub={value} />
          ))}
        </>
      )}
      {catalogue.error && (
        <Problem message={catalogue.error} retry={catalogue.retry} />
      )}
      {catalogue.data && (
        <Row
          title="Catalogue"
          sub={catalogue.data.entries.length + " available sources"}
        />
      )}
    </Screen>
  );
}
