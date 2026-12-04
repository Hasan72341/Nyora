import React, { useState } from "react";
import { FlatList, Linking, Pressable, Share, View } from "react-native";
import type { Chapter } from "@nyora/engine";
import { engine } from "./engine";
import { store } from "./device";
import { fromSource, handle, type Title } from "./reading";
import { chapterList, cleanText, sourceLabel, statuses } from "./parity";
import { downloadQueue } from "./downloads";
import { useLoad } from "./content";
import { TitleTracking } from "./tracking";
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
  Sheet,
  Words,
  failure,
  s,
  useColors,
} from "./ui";
export function TitleDetails({ manga, open }: { manga: Title; open: Open }) {
  const t = useColors(),
    id = store.titleId(manga),
    result = useLoad(id, async () => {
      const response = await engine.details(manga.sourceId, handle(manga)),
        details = {
          manga: fromSource(manga.sourceId, {
            ...manga,
            ...response.manga,
            url: manga.url,
          }),
          chapters: response.chapters,
        };
      store.refreshChapters(details);
      return details;
    });
  const details = result.data ?? store.get("details", id),
    title = details?.manga ?? manga,
    favourite = store.get("library", id),
    categories = store.list("category");
  const [query, setQuery] = useState(""),
    [branch, setBranch] = useState(""),
    [descending, setDescending] = useState(false),
    [unread, setUnread] = useState(false),
    [expanded, setExpanded] = useState(false),
    [manage, setManage] = useState(false),
    [tracking, setTracking] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [notice, setNotice] = useState("");
  const history = store
      .list("history")
      .find((h) => store.titleId(h.manga) === id),
    all = details?.chapters || [],
    chapters = chapterList(all, {
      query,
      branch,
      descending,
      unread,
      isRead: (chapter) => store.isRead({ manga: title, chapter }),
    }),
    branches = [
      ...new Set(all.map((c) => c.branch).filter(Boolean)),
    ] as string[];
  const go = (chapter: Chapter) =>
      open({ screen: "Reader", ref: { manga: title, chapter } }),
    first = all.find((c) => !!c.url),
    selection = all.filter((c) => selected.includes(c.id));
  function queue(list: Chapter[]) {
    let count = 0;
    for (const chapter of list)
      if (
        chapter.url &&
        !store.get("download", store.chapterId({ manga: title, chapter }))
      ) {
        downloadQueue.enqueue({ manga: title, chapter });
        count++;
      }
    setNotice(
      count
        ? count + " chapters added to downloads."
        : "These chapters are already offline.",
    );
    setManage(false);
  }
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={chapters}
        contentContainerStyle={s.page}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 15, paddingBottom: 12 }}>
            <View style={[s.inline, { alignItems: "flex-start", gap: 16 }]}>
              <Cover manga={title} style={{ width: 110 }} />
              <View style={{ flex: 1, gap: 7 }}>
                <Words kind="label">{sourceLabel(title.sourceId)}</Words>
                <Words kind="title">{title.title}</Words>
                {!!title.authors?.length && (
                  <Words kind="small">{title.authors.join(", ")}</Words>
                )}
                <Words kind="label">
                  {[
                    title.state,
                    title.rating != null && title.rating >= 0
                      ? "★ " + Math.round(title.rating * 100) / 10
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Words>
                {!!title.altTitles?.length && (
                  <Words kind="small" lines={2}>
                    {title.altTitles.join(" · ")}
                  </Words>
                )}
              </View>
            </View>
            <View style={s.wrap}>
              {(history || first) && (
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
                      : first && go(first)
                  }
                />
              )}
              <Button
                label={favourite ? "In library" : "Add to library"}
                selected={!!favourite}
                onPress={() => store.favourite(title, !favourite)}
              />
              <Button label="Download" onPress={() => setManage(true)} />
            </View>
            {favourite && (
              <View style={{ gap: 9 }}>
                <View style={s.wrap}>
                  {statuses.map(([value, label]) => (
                    <Button
                      key={value}
                      compact
                      label={label}
                      selected={favourite.status === value}
                      onPress={() => store.setStatus(title, value)}
                    />
                  ))}
                </View>
                {!!categories.length && (
                  <View style={s.wrap}>
                    {categories.map((c) => (
                      <Button
                        key={c.id}
                        compact
                        label={c.name}
                        selected={favourite.categories.includes(c.id)}
                        onPress={() => store.assignCategory(title, c.id)}
                      />
                    ))}
                  </View>
                )}
              </View>
            )}
            {!!title.description && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  expanded ? "Collapse synopsis" : "Expand synopsis"
                }
                onPress={() => setExpanded(!expanded)}
              >
                <Words lines={expanded ? undefined : 5}>
                  {cleanText(title.description)}
                </Words>
                <Words kind="small" color={t.rose}>
                  {expanded ? "Show less" : "Read more"}
                </Words>
              </Pressable>
            )}
            {!!title.tags?.length && (
              <View style={s.wrap}>
                {title.tags.map((tag) => (
                  <View
                    key={tag.key}
                    style={{
                      paddingHorizontal: 9,
                      paddingVertical: 5,
                      borderWidth: 1,
                      borderColor: t.line,
                      borderRadius: 5,
                    }}
                  >
                    <Words kind="small">{tag.title}</Words>
                  </View>
                ))}
              </View>
            )}
            <View style={s.wrap}>
              <Button
                compact
                label="Tracking"
                onPress={() => setTracking(!tracking)}
              />
              <Button
                compact
                label="Open on source"
                onPress={() =>
                  title.url &&
                  Linking.openURL(title.url).catch((e) => setNotice(failure(e)))
                }
              />
              <Button
                compact
                label="Share"
                onPress={() =>
                  Share.share({
                    message: title.title + "\n" + title.url,
                  }).catch((e) => setNotice(failure(e)))
                }
              />
            </View>
            {tracking && <TitleTracking manga={title} />}
            <VerifySource sourceId={title.sourceId} onVerified={result.retry} />
            <View style={[s.inline, { justifyContent: "space-between" }]}>
              <Words kind="subtitle">Chapters · {all.length}</Words>
              <Button compact label="Refresh" onPress={result.retry} />
            </View>
            {!result.data && !result.error && (
              <Loading
                label={details ? "Refreshing chapters…" : "Loading chapters…"}
              />
            )}
            {result.error && (
              <Problem message={result.error} retry={result.retry} />
            )}
            <Field
              placeholder="Find a chapter"
              value={query}
              change={setQuery}
            />
            <View style={s.wrap}>
              <Button
                compact
                label={descending ? "Newest first" : "Oldest first"}
                onPress={() => setDescending(!descending)}
              />
              <Button
                compact
                label="Unread only"
                selected={unread}
                onPress={() => setUnread(!unread)}
              />
              <Button
                compact
                label={selected.length ? "Clear selection" : "Select all shown"}
                onPress={() =>
                  setSelected(selected.length ? [] : chapters.map((c) => c.id))
                }
              />
            </View>
            {branches.length > 1 && (
              <View style={s.wrap}>
                <Button
                  compact
                  label="All groups"
                  selected={!branch}
                  onPress={() => setBranch("")}
                />
                {branches.map((b) => (
                  <Button
                    key={b}
                    compact
                    label={b}
                    selected={branch === b}
                    onPress={() => setBranch(b)}
                  />
                ))}
              </View>
            )}
            {selected.length > 0 && (
              <View style={{ gap: 8 }}>
                <Words kind="small">{selected.length} selected</Words>
                <View style={s.wrap}>
                  <Button
                    compact
                    label="Download selected"
                    onPress={() => queue(selection)}
                  />
                  <Button
                    compact
                    label="Mark read"
                    onPress={() => {
                      selection.forEach((chapter) =>
                        store.setRead({ manga: title, chapter }, true),
                      );
                      setSelected([]);
                    }}
                  />
                  <Button
                    compact
                    label="Mark unread"
                    onPress={() => {
                      selection.forEach((chapter) =>
                        store.setRead({ manga: title, chapter }, false),
                      );
                      setSelected([]);
                    }}
                  />
                </View>
              </View>
            )}
            {!!notice && <Words kind="small">{notice}</Words>}
          </View>
        }
        ListEmptyComponent={
          details ? <Words>No matching chapters.</Words> : undefined
        }
        renderItem={({ item, index }) => {
          const ref = { manga: title, chapter: item },
            saved = store.get("download", store.chapterId(ref)),
            task = store.get("queue", store.chapterId(ref)),
            read = store.isRead(ref);
          return (
            <Pressable
              onLongPress={() =>
                setSelected(
                  selected.includes(item.id)
                    ? selected.filter((v) => v !== item.id)
                    : [...selected, item.id],
                )
              }
              style={{
                backgroundColor: selected.includes(item.id)
                  ? t.tint
                  : "transparent",
                opacity: read ? 0.65 : 1,
              }}
            >
              <Row
                id={"chapter-" + index}
                title={item.title}
                sub={[
                  item.branch,
                  item.scanlator,
                  item.uploadDate
                    ? new Date(item.uploadDate).toLocaleDateString()
                    : null,
                  read ? "Read" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                action={
                  item.url
                    ? () =>
                        selected.length
                          ? setSelected(
                              selected.includes(item.id)
                                ? selected.filter((v) => v !== item.id)
                                : [...selected, item.id],
                            )
                          : go(item)
                    : undefined
                }
                tail={
                  <Button
                    compact
                    id={"save-" + index}
                    label={
                      saved
                        ? "Offline"
                        : task &&
                            ["queued", "downloading", "paused"].includes(
                              task.state,
                            )
                          ? task.state
                          : "Download"
                    }
                    disabled={
                      !item.url ||
                      !!saved ||
                      task?.state === "downloading" ||
                      task?.state === "queued"
                    }
                    onPress={() => queue([item])}
                  />
                }
              />
            </Pressable>
          );
        }}
      />
      <Sheet
        visible={manage}
        close={() => setManage(false)}
        title="Download chapters"
      >
        <Button
          label="Next unread chapter"
          onPress={() =>
            queue(
              all
                .filter((c) => !store.isRead({ manga: title, chapter: c }))
                .slice(0, 1),
            )
          }
        />
        <Button
          label="Next 5 unread"
          onPress={() =>
            queue(
              all
                .filter((c) => !store.isRead({ manga: title, chapter: c }))
                .slice(0, 5),
            )
          }
        />
        <Button
          label="Next 10 unread"
          onPress={() =>
            queue(
              all
                .filter((c) => !store.isRead({ manga: title, chapter: c }))
                .slice(0, 10),
            )
          }
        />
        <Button
          label="All unread chapters"
          onPress={() =>
            queue(
              all.filter((c) => !store.isRead({ manga: title, chapter: c })),
            )
          }
        />
        <Button label="All chapters" onPress={() => queue(all)} />
        <Button
          label="Open download manager"
          onPress={() => {
            setManage(false);
            open({ screen: "Downloads" });
          }}
        />
      </Sheet>
    </View>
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
