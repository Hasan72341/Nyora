import React, { useEffect, useRef, useState } from "react";
import {
  FlatList,
  Image,
  Pressable,
  View,
  useWindowDimensions,
} from "react-native";
import { finishImage, resolveImage, type ImageCells } from "./decode";
import { store } from "./device";
import {
  openChapter,
  readPage,
  invalidatePage,
  repairChapter,
  type ChapterPages,
} from "./media";
import { hydrateWindow, type ChapterRef, type Mode } from "./reading";
import { useLoad } from "./content";
import {
  Button,
  VerifySource,
  Loading,
  Problem,
  Words,
  failure,
  s,
  useColors,
} from "./ui";

export function Reader({
  chapter,
  start,
  back,
}: {
  chapter: ChapterRef;
  start?: number;
  back: () => void;
}) {
  const [resume, setResume] = useState(start);
  const result = useLoad(store.chapterId(chapter), () => openChapter(chapter));
  if (result.error)
    return (
      <View style={s.page}>
        <Button label="Back" onPress={back} />
        <Problem message={result.error} retry={result.retry} />
        <VerifySource
          sourceId={chapter.manga.sourceId}
          onVerified={result.retry}
        />
      </View>
    );
  if (!result.data)
    return (
      <View style={s.page}>
        <Button label="Back" onPress={back} />
        <Loading label="Opening chapter…" />
      </View>
    );
  const previous = store.get("history", store.chapterId(chapter));
  return (
    <Pages
      chapter={chapter}
      pages={result.data}
      initial={Math.min(
        result.data.total - 1,
        Math.max(0, resume ?? previous?.page ?? 0),
      )}
      back={back}
      reopen={(page) => {
        setResume(page);
        result.retry();
      }}
    />
  );
}
function Pages({
  chapter,
  pages,
  reopen,
  initial,
  back,
}: {
  chapter: ChapterRef;
  pages: ChapterPages;
  reopen: (page: number) => void;
  initial: number;
  back: () => void;
}) {
  const t = useColors(),
    { width, height } = useWindowDimensions();
  const [frame, setFrame] = useState({ width, height: height * 0.75 });
  const [mode, setMode] = useState<Mode>(store.preferences.mode);
  const [index, setIndex] = useState(initial),
    [chrome, setChrome] = useState(true);
  const [repairing, setRepairing] = useState(false);
  const [cells, setCells] = useState<ImageCells>({});
  const [requestError, setError] = useState("");
  const visibleCell = cells[index];
  const displayed = visibleCell?.ratio ? index : undefined;
  const error =
    requestError ||
    (visibleCell?.failed ? "This page could not be displayed." : "");
  const list = useRef<FlatList<number>>(null),
    startIndex = useRef(initial),
    current = useRef(index),
    generation = useRef(0);
  const webtoon = mode === "Webtoon",
    total = pages.total;
  const indices = React.useMemo(
    () => Array.from({ length: total }, (_, i) => i),
    [total],
  );
  const viewability = useRef({
    itemVisiblePercentThreshold: 1,
    minimumViewTime: 75,
  }).current;
  const onViewable = useRef(
    ({
      viewableItems,
    }: {
      viewableItems: { index?: number | null; isViewable: boolean }[];
    }) => {
      const first = viewableItems.find((item) => item.isViewable);
      if (first?.index != null && current.current !== first.index) {
        current.current = first.index;
        setIndex(first.index);
      }
    },
  ).current;
  useEffect(() => {
    let live = true;
    const epoch = ++generation.current;
    setError("");
    readPage(chapter, pages, index)
      .then((uri) => {
        if (live && generation.current === epoch)
          setCells((prior) => resolveImage(prior, index, uri));
      })
      .catch((e) => {
        if (live) setError(failure(e));
      });
    return () => {
      live = false;
    };
  }, [index, chapter, pages]);
  useEffect(() => {
    if (displayed !== index) return;
    store.record(chapter, index, total);
    let live = true;
    hydrateWindow(
      index,
      total,
      async (n) => {
        if (n === index) return;
        const uri = await readPage(chapter, pages, n, true);
        if (live) setCells((prior) => resolveImage(prior, n, uri));
      },
      () => live && current.current === index,
    ).catch(() => {});
    return () => {
      live = false;
    };
  }, [index, displayed, total, chapter, pages]);
  const measurements = React.useMemo(() => {
    let offset = 0;
    return indices.map((i) => {
      const length = webtoon
        ? Math.round(frame.width / (cells[i]?.ratio ?? 0.7))
        : frame.width;
      const item = { length, index: i, offset };
      offset += length;
      return item;
    });
  }, [indices, frame.width, webtoon, cells]);
  function jump(i: number) {
    if (i < 0 || i >= total) return;
    current.current = i;
    setIndex(i);
    list.current?.scrollToIndex({ index: i, animated: false });
  }
  function changeMode(next: Mode) {
    startIndex.current = index;
    setMode(next);
    store.setPreferences({ mode: next });
  }
  const downloaded = !!store.get("download", store.chapterId(chapter));
  function refresh() {
    if (error && !downloaded) invalidatePage(chapter, pages, index);
    reopen(index);
  }
  async function repair() {
    setRepairing(true);
    try {
      await repairChapter(chapter, (done, total) =>
        setError("Repairing download · " + done + " / " + total),
      );
      reopen(index);
    } catch (e) {
      setError(failure(e));
    } finally {
      setRepairing(false);
    }
  }
  const marked = store
    .list("bookmark")
    .some(
      (b) =>
        store.chapterId(b) === store.chapterId(chapter) && b.page === index,
    );
  return (
    <View style={{ flex: 1, backgroundColor: t.paper }}>
      {chrome && (
        <View style={{ paddingHorizontal: 14, paddingVertical: 8, gap: 3 }}>
          <View style={s.inline}>
            <Button label="Back" onPress={back} />
            <View style={{ flex: 1 }}>
              <Words kind="small" lines={1}>
                {chapter.manga.title}
              </Words>
              <Words lines={1}>{chapter.chapter.title}</Words>
              {downloaded && <Words kind="label">Downloaded chapter</Words>}
            </View>
            <VerifySource
              sourceId={chapter.manga.sourceId}
              onVerified={refresh}
            />
          </View>
        </View>
      )}
      <View
        onLayout={(event) => {
          const { width: w, height: h } = event.nativeEvent.layout;
          setFrame((old) =>
            old.width === w && old.height === h ? old : { width: w, height: h },
          );
        }}
        style={{ flex: 1 }}
      >
        <FlatList
          key={mode}
          ref={list}
          data={indices}
          horizontal={!webtoon}
          inverted={mode === "RTL"}
          pagingEnabled={!webtoon}
          initialScrollIndex={startIndex.current}
          getItemLayout={(_, i) => measurements[i]}
          viewabilityConfig={viewability}
          onViewableItemsChanged={onViewable}
          showsHorizontalScrollIndicator={false}
          initialNumToRender={2}
          maxToRenderPerBatch={4}
          windowSize={5}
          keyExtractor={(n) => String(n)}
          extraData={[cells, frame, index]}
          renderItem={({ item: n }) => {
            const uri = cells[n]?.uri;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={"Page " + (n + 1) + ", toggle controls"}
                onPress={() => setChrome((v) => !v)}
                style={{
                  width: frame.width,
                  height: webtoon ? measurements[n].length : frame.height,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {uri ? (
                  <Image
                    key={uri}
                    testID={"page-image-" + n}
                    source={{ uri }}
                    resizeMode={webtoon ? "stretch" : "contain"}
                    style={{ width: "100%", height: "100%" }}
                    onLoad={({ nativeEvent }) => {
                      const { width: w, height: h } = nativeEvent.source;
                      setCells((previous) =>
                        finishImage(previous, n, {
                          uri,
                          ratio: w && h ? w / h : 0.7,
                        }),
                      );
                    }}
                    onError={() =>
                      setCells((previous) =>
                        finishImage(previous, n, { uri, failed: true }),
                      )
                    }
                  />
                ) : n === index && !error ? (
                  <Loading label={"Page " + (n + 1)} />
                ) : null}
              </Pressable>
            );
          }}
        />
        {!!error && (
          <View style={{ position: "absolute", top: 12, left: 14, right: 14 }}>
            <Problem message={error} retry={downloaded ? undefined : refresh} />
            {downloaded && (
              <Button
                label="Repair download"
                disabled={repairing}
                onPress={repair}
              />
            )}
            {!chrome && (
              <VerifySource
                sourceId={chapter.manga.sourceId}
                onVerified={refresh}
              />
            )}
          </View>
        )}
      </View>
      {chrome && (
        <View
          style={{
            gap: 6,
            padding: 8,
            borderTopWidth: 1,
            borderColor: t.line,
            backgroundColor: t.canvas,
          }}
        >
          <View style={[s.inline, { justifyContent: "space-between" }]}>
            <Button
              label="Previous"
              disabled={index === 0}
              onPress={() => jump(index - 1)}
            />
            <View
              testID={displayed === index ? "reader-loaded" : undefined}
              collapsable={false}
            >
              <Words kind="label">
                {index + 1} / {total}
              </Words>
            </View>
            <Button
              label="Next"
              id="next-page"
              disabled={index + 1 === total}
              onPress={() => jump(index + 1)}
            />
          </View>
          <View style={[s.wrap, { justifyContent: "center" }]}>
            {(["LTR", "RTL", "Webtoon"] as const).map((v) => (
              <Button
                key={v}
                label={v}
                selected={v === mode}
                onPress={() => changeMode(v)}
              />
            ))}
            <Button
              label={marked ? "Bookmarked" : "Bookmark"}
              selected={marked}
              onPress={() => store.bookmark(chapter, index)}
            />
          </View>
        </View>
      )}
    </View>
  );
}
