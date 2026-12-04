import React, { useState } from "react";
import { Alert, FlatList, Pressable, View } from "react-native";
import { store } from "./device";
import { downloadQueue } from "./downloads";
import { removeChapter } from "./media";
import { exportComic, importComics, removeLocalBook } from "./local-books";
import { refreshLibraryUpdates } from "./updates-service";
import { sourceLabel } from "./parity";
import type { Open } from "./navigation";
import type { ChapterRef } from "./reading";
import {
  Button,
  Cover,
  Empty,
  Field,
  Icon,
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
export function Collections({
  screen,
  open,
}: {
  screen: "History" | "Bookmarks" | "Downloads";
  open: Open;
}) {
  const t = useColors(),
    [query, setQuery] = useState(""),
    [queueView, setQueueView] = useState(false),
    [error, setError] = useState(""),
    [note, setNote] = useState(""),
    [editing, setEditing] = useState("");
  const records =
      screen === "History"
        ? store.list("history")
        : screen === "Bookmarks"
          ? store.list("bookmark")
          : store.list("download"),
    filtered = records.filter((r) =>
      (r.manga.title + " " + r.chapter.title)
        .toLowerCase()
        .includes(query.toLowerCase()),
    ),
    tasks = downloadQueue.items();
  const askClear = () =>
    Alert.alert(
      "Clear " + screen.toLowerCase() + "?",
      screen === "Downloads"
        ? "Saved chapter files will be removed. Library titles and bookmarks are kept."
        : "Your other library data will be kept.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          style: "destructive",
          onPress: () => {
            try {
              if (screen === "Downloads")
                store.list("download").forEach(removeChapter);
              else store.clear(screen === "History" ? "history" : "bookmark");
            } catch (e) {
              setError(failure(e));
            }
          },
        },
      ],
    );
  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={[s.inline, { justifyContent: "space-between" }]}>
          <Words kind="title">{screen}</Words>
          {records.length > 0 && (
            <Button compact label="Clear" onPress={askClear} />
          )}
        </View>
        {screen === "Downloads" && (
          <View style={s.wrap}>
            <Button
              label={"Downloaded · " + records.length}
              selected={!queueView}
              onPress={() => setQueueView(false)}
            />
            <Button
              label={
                "Queue · " + tasks.filter((t) => t.state !== "completed").length
              }
              selected={queueView}
              onPress={() => setQueueView(true)}
            />
          </View>
        )}
        {error && <Problem message={error} />}
        <Field
          value={query}
          change={setQuery}
          placeholder={"Search " + screen.toLowerCase()}
        />
        {screen === "Downloads" && queueView ? (
          <>
            <View style={s.wrap}>
              <Button
                compact
                label="Pause all"
                onPress={downloadQueue.pauseAll}
              />
              <Button
                compact
                label="Resume all"
                onPress={downloadQueue.resumeAll}
              />
              <Button
                compact
                label="Clear completed"
                onPress={() =>
                  tasks
                    .filter((t) => t.state === "completed")
                    .forEach((t) => store.forget("queue", t.id))
                }
              />
            </View>
            {tasks.length ? (
              tasks
                .filter((task) =>
                  (task.manga.title + " " + task.chapter.title)
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .map((task) => (
                  <View
                    key={task.id}
                    style={[
                      s.panel,
                      { backgroundColor: t.canvas, borderColor: t.line },
                    ]}
                  >
                    <Words>{task.manga.title}</Words>
                    <Words kind="small">
                      {task.chapter.title} · {task.state} · {task.done} /{" "}
                      {task.total || "…"} pages
                    </Words>
                    {!!task.error && (
                      <Words kind="small" color={t.danger}>
                        {task.error}
                      </Words>
                    )}
                    <View style={s.wrap}>
                      {["queued", "downloading"].includes(task.state) ? (
                        <Button
                          compact
                          label="Pause"
                          onPress={() => downloadQueue.pause(task.id)}
                        />
                      ) : (
                        task.state !== "completed" && (
                          <Button
                            compact
                            label={task.state === "failed" ? "Retry" : "Resume"}
                            onPress={() => downloadQueue.resume(task.id)}
                          />
                        )
                      )}
                      <Button
                        compact
                        label="Cancel"
                        onPress={() => downloadQueue.cancel(task.id)}
                      />
                    </View>
                  </View>
                ))
            ) : (
              <Empty
                title="Nothing in the queue"
                description="Choose a chapter's download button to keep it offline."
              />
            )}
          </>
        ) : filtered.length ? (
          filtered.map((entry, index) => {
            const page = "page" in entry ? entry.page : undefined,
              percent = "percent" in entry ? entry.percent : undefined;
            return (
              <View
                key={"id" in entry ? entry.id : store.chapterId(entry)}
                style={[
                  s.panel,
                  {
                    backgroundColor: t.canvas,
                    borderColor: t.line,
                    padding: 12,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  testID={screen.toLowerCase() + "-" + index}
                  accessibilityLabel={[
                    entry.manga.title,
                    entry.chapter.title,
                    page !== undefined
                      ? "Page " + (page + 1)
                      : "total" in entry
                        ? entry.total + " pages"
                        : "",
                    sourceLabel(entry.manga.sourceId),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  onPress={() => open({ screen: "Reader", ref: entry, page })}
                  style={[s.inline, { alignItems: "flex-start", gap: 13 }]}
                >
                  <Cover manga={entry.manga} style={{ width: 60 }} />
                  <View style={{ flex: 1, gap: 5 }}>
                    <Words lines={2}>{entry.manga.title}</Words>
                    <Words kind="small" lines={1}>
                      {entry.chapter.title}
                    </Words>
                    <Words kind="small">
                      {page !== undefined
                        ? "Page " + (page + 1)
                        : "total" in entry
                          ? entry.total + " pages"
                          : ""}{" "}
                      · {sourceLabel(entry.manga.sourceId)}
                    </Words>
                    {percent !== undefined && (
                      <View style={{ height: 3, backgroundColor: t.tint }}>
                        <View
                          style={{
                            height: 3,
                            backgroundColor: t.rose,
                            width: `${Math.round(percent * 100)}%`,
                          }}
                        />
                      </View>
                    )}
                  </View>
                </Pressable>
                <View style={[s.wrap, { justifyContent: "flex-end" }]}>
                  {screen === "Downloads" && (
                    <Button
                      compact
                      label="Export CBZ / ZIP"
                      onPress={async () => {
                        try {
                          await exportComic(entry);
                        } catch (e) {
                          setError(failure(e));
                        }
                      }}
                    />
                  )}{" "}
                  {screen === "Bookmarks" && (
                    <Button
                      compact
                      label="Edit note"
                      onPress={() => {
                        if ("id" in entry) {
                          setEditing(entry.id);
                          setNote("note" in entry ? entry.note || "" : "");
                        }
                      }}
                    />
                  )}
                  <Button
                    compact
                    label="Remove"
                    onPress={() => {
                      if (screen === "Downloads")
                        Alert.alert("Remove download?", entry.chapter.title, [
                          { text: "Cancel" },
                          {
                            text: "Remove",
                            style: "destructive",
                            onPress: () => {
                              try {
                                removeChapter(entry);
                              } catch (e) {
                                setError(failure(e));
                              }
                            },
                          },
                        ]);
                      else if (screen === "Bookmarks" && "id" in entry)
                        store.forget("bookmark", entry.id);
                      else store.forget("history", store.chapterId(entry));
                    }}
                  />
                </View>
              </View>
            );
          })
        ) : (
          <Empty
            title={"No " + screen.toLowerCase() + " yet"}
            description={
              screen === "Bookmarks"
                ? "Save a page from the reader and find it here."
                : screen === "Downloads"
                  ? "Keep chapters on this device to read them without a connection."
                  : "Your reading history will gather here as you open chapters."
            }
            action={{
              label: "Browse sources",
              onPress: () => open({ screen: "Sources" }),
            }}
          />
        )}
      </Screen>
      <Sheet
        visible={!!editing}
        close={() => setEditing("")}
        title="Bookmark note"
      >
        <Field
          value={note}
          change={setNote}
          placeholder="Add a note"
          multiline
        />
        <Button
          label="Save note"
          primary
          onPress={() => {
            const b = store.get("bookmark", editing);
            if (b) store.save("bookmark", editing, { ...b, note });
            setEditing("");
          }}
        />
      </Sheet>
    </View>
  );
}
export function Stats() {
  const t = useColors(),
    stats = store.stats(),
    max = Math.max(1, ...stats.bySource.map(([, count]) => count));
  return (
    <Screen>
      <Words kind="title">Stats</Words>
      {!stats.chapters && !stats.favourites ? (
        <Empty
          title="No statistics yet"
          description="Start reading and your stats will gather here."
          icon="Stats"
        />
      ) : (
        <>
          <View style={s.wrap}>
            {[
              [stats.chapters, "Chapters read"],
              [stats.manga, "Manga"],
              [stats.favourites, "In library"],
              [stats.sources, "Sources"],
            ].map(([n, label]) => (
              <View
                key={String(label)}
                style={[
                  s.panel,
                  {
                    width: "48%",
                    backgroundColor: t.canvas,
                    borderColor: t.line,
                  },
                ]}
              >
                <Words kind="title">{n}</Words>
                <Words kind="small">{label}</Words>
              </View>
            ))}
          </View>
          <Words kind="subtitle">By source</Words>
          {stats.bySource.map(([id, count]) => (
            <View key={id} style={{ gap: 8 }}>
              <View style={[s.inline, { justifyContent: "space-between" }]}>
                <Words>{sourceLabel(id)}</Words>
                <Words kind="small">{count} chapters</Words>
              </View>
              <View
                style={{ height: 5, backgroundColor: t.tint, borderRadius: 3 }}
              >
                <View
                  style={{
                    height: 5,
                    width: `${Math.round((count / max) * 100)}%`,
                    backgroundColor: t.rose,
                    borderRadius: 3,
                  }}
                />
              </View>
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}
export function UpdatesScreen({ open }: { open: Open }) {
  const t = useColors(),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState({ done: 0, total: 0 }),
    [errors, setErrors] = useState<Array<{ title: string; message: string }>>(
      [],
    );
  const updates = store
    .list("updates")
    .filter((item) => item.chapters.length || item.pendingCount);
  async function refresh() {
    setBusy(true);
    try {
      setErrors(
        await refreshLibraryUpdates((done, total) =>
          setProgress({ done, total }),
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <View style={[s.inline, { justifyContent: "space-between" }]}>
        <Words kind="title">Updates</Words>
        <Button compact label="Refresh" disabled={busy} onPress={refresh} />
      </View>
      {busy && (
        <Loading
          label={`Checking ${progress.done} / ${progress.total} titles…`}
        />
      )}{" "}
      {!!updates.length && (
        <Button label="Mark all seen" onPress={() => store.markUpdatesSeen()} />
      )}{" "}
      {errors.map((e) => (
        <Problem
          key={e.title}
          message={e.title + ": " + e.message}
          retry={refresh}
        />
      ))}
      {!updates.length && !busy && (
        <Empty
          title={
            store.list("library").length
              ? "You're all caught up"
              : "Keep up with your library"
          }
          description="New chapters for your saved titles appear here when you refresh."
          action={{
            label: store.list("library").length
              ? "Check for updates"
              : "Browse sources",
            onPress: () =>
              store.list("library").length
                ? void refresh()
                : open({ screen: "Sources" }),
          }}
        />
      )}
      {updates.map((item) => (
        <Pressable
          key={store.titleId(item.manga)}
          accessibilityRole="button"
          onPress={() => {
            store.markUpdatesSeen(item.manga);
            open({ screen: "Details", manga: item.manga });
          }}
          style={[
            s.panel,
            {
              backgroundColor: t.canvas,
              borderColor: t.line,
              flexDirection: "row",
            },
          ]}
        >
          <Cover manga={item.manga} style={{ width: 65 }} />
          <View style={{ flex: 1, gap: 7 }}>
            <Words>{item.manga.title}</Words>
            <Words kind="small" color={t.rose}>
              {Math.max(item.chapters.length, item.pendingCount || 0)} new
              chapters
            </Words>
            <Words kind="small" lines={2}>
              {item.chapters
                .slice(-2)
                .map((c) => c.title)
                .join(" · ")}
            </Words>
            <Words kind="label">
              {new Date(item.checkedAt).toLocaleDateString()}
            </Words>
          </View>
          <Icon name="Next" color={t.muted} />
        </Pressable>
      ))}
    </Screen>
  );
}
export function LocalLibrary({ open }: { open: Open }) {
  const t = useColors(),
    books = store.list("local"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function add() {
    setBusy(true);
    setError("");
    try {
      await importComics();
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <View style={[s.inline, { justifyContent: "space-between" }]}>
        <Words kind="title">Local</Words>
        <Button compact label="Import comics" disabled={busy} onPress={add} />
      </View>
      <Words kind="small">
        Read CBZ, ZIP and image files on this device. Files stay in Nyora until
        you remove them.
      </Words>
      {busy && <Loading label="Importing…" />}
      {error && <Problem message={error} />}{" "}
      {!books.length && !busy && (
        <Empty
          title="Bring your own comics"
          description="Choose a CBZ, ZIP, or images from Files and keep reading offline."
          action={{ label: "Import comics", onPress: add }}
          icon="Local"
        />
      )}
      {books.map((book) => (
        <View
          key={book.id}
          style={[s.panel, { backgroundColor: t.canvas, borderColor: t.line }]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => open({ screen: "Reader", ref: book })}
            style={s.inline}
          >
            <Cover manga={book.manga} style={{ width: 65 }} />
            <View style={{ flex: 1, gap: 6 }}>
              <Words>{book.manga.title}</Words>
              <Words kind="small">{book.pages.length} pages</Words>
            </View>
          </Pressable>
          <View style={[s.wrap, { justifyContent: "flex-end" }]}>
            <Button
              compact
              label="Export"
              onPress={async () => {
                try {
                  await exportComic(book);
                } catch (e) {
                  setError(failure(e));
                }
              }}
            />
            <Button
              compact
              label="Remove"
              onPress={() =>
                Alert.alert("Remove local comic?", book.manga.title, [
                  { text: "Cancel" },
                  {
                    text: "Remove",
                    style: "destructive",
                    onPress: () => removeLocalBook(book),
                  },
                ])
              }
            />
          </View>
        </View>
      ))}
    </Screen>
  );
}
