import React, { useMemo, useState } from "react";
import { Alert, FlatList, Pressable, View } from "react-native";
import { store } from "./device";
import {
  selectShelf,
  sourceLabel,
  statuses,
  type ShelfOptions,
} from "./parity";
import { localBook, importComics } from "./local-books";
import type { Open } from "./navigation";
import type { Title } from "./reading";
import {
  Button,
  Cover,
  Empty,
  Field,
  Icon,
  IconButton,
  Loading,
  Problem,
  Row,
  Sheet,
  Tile,
  Words,
  failure,
  s,
  useColors,
} from "./ui";
export function openTitle(open: Open, manga: Title) {
  const local = localBook(manga);
  open(local ? { screen: "Reader", ref: local } : { screen: "Details", manga });
}
export function Library({ open }: { open: Open }) {
  const t = useColors(),
    prefs = store.preferences,
    all = store.list("library"),
    categories = store.list("category"),
    history = store.list("history"),
    resume = history[0];
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [sort, setSort] = useState<ShelfOptions["sort"]>("added"),
    [status, setStatus] = useState(""),
    [source, setSource] = useState(""),
    [list, setList] = useState(false),
    [filters, setFilters] = useState(false),
    [manage, setManage] = useState(false),
    [name, setName] = useState(""),
    [editId, setEditId] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [bulk, setBulk] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const latest = new Map<string, typeof resume>();
  for (const h of history) {
    const id = store.titleId(h.manga);
    if (!latest.has(id)) latest.set(id, h);
  }
  const titles = selectShelf(all, {
      query,
      category,
      source,
      status,
      sort,
    }).sort((a, b) =>
      sort === "recent"
        ? (latest.get(store.titleId(b.manga))?.updatedAt || 0) -
          (latest.get(store.titleId(a.manga))?.updatedAt || 0)
        : 0,
    ),
    columns = list
      ? 1
      : prefs.gridSize === "S"
        ? 3
        : prefs.gridSize === "L"
          ? 1
          : 2;
  const chosen = all.filter((item) =>
    selected.includes(store.titleId(item.manga)),
  );
  function toggle(manga: Title) {
    const id = store.titleId(manga);
    setSelected((old) =>
      old.includes(id) ? old.filter((x) => x !== id) : [...old, id],
    );
  }
  async function importing() {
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
  function removeSelected() {
    Alert.alert(
      "Remove selected titles?",
      `${chosen.length} titles will be removed from your library. Downloads are kept.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            chosen.forEach((item) => store.favourite(item.manga, false));
            setSelected([]);
            setBulk(false);
          },
        },
      ],
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        key={columns}
        data={titles}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? { gap: 12 } : undefined}
        contentContainerStyle={s.page}
        keyExtractor={(item) => store.titleId(item.manga)}
        ListHeaderComponent={
          <View style={{ gap: 18, paddingBottom: 16 }}>
            <View style={[s.inline, { justifyContent: "space-between" }]}>
              <Words kind="title">
                Library <Words kind="small">{all.length} titles</Words>
              </Words>
              {all.length > 0 && (
                <IconButton
                  name="More"
                  label="Library actions"
                  onPress={() => setBulk(true)}
                />
              )}
            </View>
            <View style={s.wrap}>
              {(["History", "Bookmarks", "Stats"] as const).map((screen) => (
                <Button
                  key={screen}
                  label={screen}
                  compact
                  onPress={() => open({ screen })}
                />
              ))}
            </View>
            {busy && <Loading label="Importing comics…" />}
            {error && <Problem message={error} />}{" "}
            {resume && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={"Continue " + resume.manga.title}
                onPress={() =>
                  open({ screen: "Reader", ref: resume, page: resume.page })
                }
                style={[
                  s.panel,
                  {
                    backgroundColor: t.canvas,
                    borderColor: t.line,
                    flexDirection: "row",
                    gap: 14,
                  },
                ]}
              >
                <Cover manga={resume.manga} style={{ width: 54 }} />
                <View style={{ flex: 1, gap: 5 }}>
                  <Words kind="label">Continue reading</Words>
                  <Words lines={1}>{resume.manga.title}</Words>
                  <Words kind="small" lines={1}>
                    {resume.chapter.title} · Page {resume.page + 1}
                  </Words>
                  <View
                    style={{
                      height: 3,
                      backgroundColor: t.tint,
                      borderRadius: 3,
                    }}
                  >
                    <View
                      style={{
                        height: 3,
                        width: `${Math.round(resume.percent * 100)}%`,
                        backgroundColor: t.rose,
                      }}
                    />
                  </View>
                </View>
                <Icon name="Play" color={t.rose} />
              </Pressable>
            )}
            {all.length > 0 && (
              <>
                <View style={s.inline}>
                  <View style={{ flex: 1 }}>
                    <Field
                      value={query}
                      change={setQuery}
                      placeholder="Search your library"
                    />
                  </View>
                  <IconButton
                    name="Filter"
                    label="Library filters and sort"
                    selected={!!status || !!source}
                    onPress={() => setFilters(true)}
                  />
                  <IconButton
                    name={list ? "Sources" : "Menu"}
                    label={list ? "Grid view" : "List view"}
                    onPress={() => setList(!list)}
                  />
                </View>
                <FlatList
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  data={[{ id: "", name: "All" }, ...categories]}
                  keyExtractor={(c) => c.id}
                  contentContainerStyle={{ gap: 8 }}
                  renderItem={({ item }) => (
                    <Button
                      compact
                      label={item.name}
                      selected={category === item.id}
                      onPress={() => setCategory(item.id)}
                    />
                  )}
                  ListFooterComponent={
                    <Button
                      compact
                      label="Manage categories"
                      onPress={() => setManage(true)}
                    />
                  }
                />
              </>
            )}
            {selected.length > 0 && (
              <View style={s.wrap}>
                <Words>{selected.length} selected</Words>
                <Button compact label="Actions" onPress={() => setBulk(true)} />
                <Button
                  compact
                  label="Select all"
                  onPress={() =>
                    setSelected(titles.map((item) => store.titleId(item.manga)))
                  }
                />
                <Button
                  compact
                  label="Cancel"
                  onPress={() => setSelected([])}
                />
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          <Empty
            title={
              all.length ? "No matching titles" : "Your library starts here"
            }
            description={
              all.length
                ? "Change the library filters or try another title."
                : "Save a title from a source, or bring your own comics. Your next chapter will be waiting here."
            }
            action={{
              label: all.length ? "Clear filters" : "Browse sources",
              onPress: () =>
                all.length
                  ? (setQuery(""),
                    setStatus(""),
                    setSource(""),
                    setCategory(""))
                  : open({ screen: "Sources" }),
            }}
            secondary={{ label: "Import comics", onPress: importing }}
          />
        }
        renderItem={({ item }) => {
          const isSelected = selected.includes(store.titleId(item.manga)),
            progress = latest.get(store.titleId(item.manga));
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.manga.title}
              accessibilityState={{ selected: isSelected }}
              onLongPress={() => toggle(item.manga)}
              onPress={() =>
                selected.length
                  ? toggle(item.manga)
                  : openTitle(open, item.manga)
              }
              style={{
                flex: 1,
                maxWidth: columns > 1 ? `${100 / columns}%` : "100%",
                paddingBottom: 18,
              }}
            >
              {list ? (
                <View
                  style={[
                    s.inline,
                    {
                      borderBottomWidth: 1,
                      borderColor: t.line,
                      paddingBottom: 12,
                    },
                  ]}
                >
                  <Cover manga={item.manga} style={{ width: 60 }} />
                  <View style={{ flex: 1, gap: 5 }}>
                    <Words lines={2}>{item.manga.title}</Words>
                    <Words kind="small">
                      {sourceLabel(item.manga.sourceId)}
                    </Words>
                    <Words kind="small">
                      {progress
                        ? "Page " + (progress.page + 1)
                        : statuses.find(([key]) => key === item.status)?.[1] ||
                          "Plan to read"}
                    </Words>
                  </View>
                  {isSelected && <Icon name="Check" color={t.rose} />}
                </View>
              ) : (
                <View style={{ gap: 7 }}>
                  <Cover manga={item.manga} />
                  {prefs.showCardTitles && (
                    <Words kind="small" color={t.ink} lines={2}>
                      {item.manga.title}
                    </Words>
                  )}
                  {isSelected && (
                    <View
                      style={{
                        position: "absolute",
                        top: 5,
                        left: 5,
                        backgroundColor: t.rose,
                        borderRadius: 4,
                        padding: 5,
                      }}
                    >
                      <Icon name="Check" color={t.paper} size={17} />
                    </View>
                  )}
                  {progress && (
                    <View style={{ height: 3, backgroundColor: t.tint }}>
                      <View
                        style={{
                          height: 3,
                          width: `${Math.round(progress.percent * 100)}%`,
                          backgroundColor: t.rose,
                        }}
                      />
                    </View>
                  )}
                </View>
              )}
            </Pressable>
          );
        }}
      />
      <Sheet
        title="Library filters & sort"
        visible={filters}
        close={() => setFilters(false)}
      >
        <Words kind="label">Sort by</Words>
        <View style={s.wrap}>
          {(
            [
              ["added", "Recently added"],
              ["title", "Title A–Z"],
              ["recent", "Recently read"],
              ["source", "Source"],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              label={label}
              selected={sort === key}
              onPress={() => setSort(key)}
            />
          ))}
        </View>
        <Words kind="label">Reading status</Words>
        <View style={s.wrap}>
          <Button
            label="All"
            selected={!status}
            onPress={() => setStatus("")}
          />
          {statuses.map(([key, label]) => (
            <Button
              key={key}
              label={label}
              selected={status === key}
              onPress={() => setStatus(key)}
            />
          ))}
        </View>
        <Words kind="label">Source</Words>
        <View style={s.wrap}>
          <Button
            label="All sources"
            selected={!source}
            onPress={() => setSource("")}
          />
          {[...new Set(all.map((item) => item.manga.sourceId))].map((id) => (
            <Button
              key={id}
              label={sourceLabel(id)}
              selected={source === id}
              onPress={() => setSource(id)}
            />
          ))}
        </View>
        <Button label="Done" primary onPress={() => setFilters(false)} />
      </Sheet>
      <Sheet title="Categories" visible={manage} close={() => setManage(false)}>
        {categories.map((c) => (
          <Row
            key={c.id}
            title={c.name}
            action={() => {
              setEditId(c.id);
              setName(c.name);
            }}
            tail={
              <Button
                compact
                label="Delete"
                onPress={() =>
                  Alert.alert(
                    "Delete category?",
                    c.name +
                      " will be removed. Your titles stay in the library.",
                    [
                      { text: "Cancel" },
                      {
                        text: "Delete",
                        style: "destructive",
                        onPress: () => {
                          store.removeCategory(c.id);
                          if (category === c.id) setCategory("");
                        },
                      },
                    ],
                  )
                }
              />
            }
          />
        ))}
        <Field
          value={name}
          change={setName}
          placeholder={editId ? "Category name" : "New category name"}
        />
        <Button
          label={editId ? "Save category" : "Create category"}
          disabled={!name.trim()}
          primary
          onPress={() => {
            if (editId) store.renameCategory(editId, name);
            else store.addCategory(name);
            setName("");
            setEditId("");
          }}
        />
        {editId && (
          <Button
            label="Cancel edit"
            onPress={() => {
              setEditId("");
              setName("");
            }}
          />
        )}
      </Sheet>
      <Sheet
        title={
          selected.length ? selected.length + " selected" : "Library actions"
        }
        visible={bulk}
        close={() => setBulk(false)}
      >
        {!selected.length ? (
          <>
            <Button
              label="Select titles"
              onPress={() => {
                if (titles[0]) setSelected([store.titleId(titles[0].manga)]);
                setBulk(false);
              }}
            />
            <Button
              label="Manage categories"
              onPress={() => {
                setBulk(false);
                setManage(true);
              }}
            />
            <Button
              label="Import comics"
              onPress={() => {
                setBulk(false);
                void importing();
              }}
            />
            <Button
              label="Downloads"
              onPress={() => {
                setBulk(false);
                open({ screen: "Downloads" });
              }}
            />
          </>
        ) : (
          <>
            <Words kind="label">Set reading status</Words>
            <View style={s.wrap}>
              {statuses.map(([key, label]) => (
                <Button
                  key={key}
                  label={label}
                  onPress={() => {
                    chosen.forEach((item) => store.setStatus(item.manga, key));
                    setSelected([]);
                    setBulk(false);
                  }}
                />
              ))}
            </View>
            <Words kind="label">Add to category</Words>
            {categories.map((c) => (
              <Button
                key={c.id}
                label={c.name}
                onPress={() => {
                  chosen.forEach((item) => {
                    if (!item.categories.includes(c.id))
                      store.assignCategory(item.manga, c.id);
                  });
                  setSelected([]);
                  setBulk(false);
                }}
              />
            ))}
            <Button label="Remove from library" onPress={removeSelected} />
          </>
        )}
      </Sheet>
    </View>
  );
}
