import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AppState,
  FlatList,
  Image,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import Slider from "@react-native-community/slider";
import * as Speech from "expo-speech";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { finishImage, resolveImage, type ImageCells } from "./decode";
import { store } from "./device";
import {
  openChapter,
  readPage,
  invalidatePage,
  repairChapter,
  type ChapterPages,
} from "./media";
import { type ChapterRef } from "./reading";
import { adjacentChapter, type ReaderPreferences } from "./parity";
import { useLoad } from "./content";
import { ReaderSettings } from "./settings";
import { ZoomPage } from "./zoom-page";
import { AIPage } from "./ai-page";
import { scrobbleChapter } from "./tracking";
import type { Open } from "./navigation";
import {
  Button,
  VerifySource,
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
export function Reader({
  chapter,
  start,
  back,
  open,
}: {
  chapter: ChapterRef;
  start?: number;
  back: () => void;
  open: Open;
}) {
  const [resume, setResume] = useState(start),
    result = useLoad(store.chapterId(chapter), () => openChapter(chapter));
  if (result.error)
    return (
      <View style={s.page}>
        <Button label="Back" onPress={back} />
        <Problem message={result.error} retry={result.retry} />
        {!chapter.manga.sourceId.startsWith("local:") && (
          <VerifySource
            sourceId={chapter.manga.sourceId}
            onVerified={result.retry}
          />
        )}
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
      key={result.data.total}
      chapter={chapter}
      pages={result.data}
      initial={Math.min(
        result.data.total - 1,
        Math.max(0, resume ?? previous?.page ?? 0),
      )}
      back={back}
      open={open}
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
  open,
}: {
  chapter: ChapterRef;
  pages: ChapterPages;
  reopen: (page: number) => void;
  initial: number;
  back: () => void;
  open: Open;
}) {
  const t = useColors(),
    { width, height } = useWindowDimensions();
  const [frame, setFrame] = useState({ width, height: height * 0.75 }),
    [prefs, setPrefs] = useState(() => store.readerPreferences(chapter.manga)),
    [index, setIndex] = useState(initial),
    [chrome, setChrome] = useState(true),
    [repairing, setRepairing] = useState(false),
    [cells, setCells] = useState<ImageCells>({}),
    [requestError, setError] = useState(""),
    [settings, setSettings] = useState(false),
    [chaptersOpen, setChaptersOpen] = useState(false),
    [global, setGlobal] = useState(false),
    [zoomed, setZoomed] = useState(false),
    [auto, setAuto] = useState(false),
    [speaking, setSpeaking] = useState(false),
    [ocr, setOCR] = useState(false),
    [aiStatus, setAIStatus] = useState("");
  const list = useRef<FlatList<number>>(null),
    startIndex = useRef(initial),
    current = useRef(index),
    generation = useRef(0),
    layoutAnchor = useRef<number | undefined>(undefined),
    scrollOffset = useRef(0),
    speechRequested = useRef(false),
    scrobbled = useRef(false),
    autoRef = useRef(auto);
  autoRef.current = auto;
  const total = pages.total,
    mode = prefs.mode,
    webtoon = mode === "Webtoon",
    vertical = webtoon || mode === "Vertical",
    visibleCell = cells[index],
    displayed = visibleCell?.ratio ? index : undefined,
    error =
      requestError ||
      (visibleCell?.failed ? "This page could not be displayed." : ""),
    background =
      prefs.background === "black"
        ? "#000"
        : prefs.background === "white"
          ? "#FFF"
          : t.paper,
    indices = React.useMemo(
      () => Array.from({ length: total }, (_, i) => i),
      [total],
    );
  const viewability = useRef({
      itemVisiblePercentThreshold: 1,
      minimumViewTime: 75,
    }).current,
    onViewable = useRef(
      ({
        viewableItems,
      }: {
        viewableItems: { index?: number | null; isViewable: boolean }[];
      }) => {
        if (layoutAnchor.current !== undefined) return;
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
    if (index === total - 1 && !scrobbled.current) {
      scrobbled.current = true;
      scrobbleChapter(chapter).catch(() => {});
    }
    let live = true,
      cursor = index + 1;
    const end = Math.min(total, index + 1 + prefs.preloadPages);
    Promise.all(
      Array.from({ length: Math.min(2, prefs.preloadPages) }, async () => {
        while (live && cursor < end) {
          const n = cursor++;
          try {
            const uri = await readPage(chapter, pages, n, true);
            if (live) setCells((prior) => resolveImage(prior, n, uri));
          } catch {
            /* visible page supplies retry */
          }
        }
      }),
    ).catch(() => {});
    return () => {
      live = false;
    };
  }, [index, displayed, total, chapter, pages, prefs.preloadPages]);
  useEffect(() => {
    if (prefs.keepAwake) activateKeepAwakeAsync("nyora-reader").catch(() => {});
    else deactivateKeepAwake("nyora-reader").catch(() => {});
    return () => {
      deactivateKeepAwake("nyora-reader").catch(() => {});
    };
  }, [prefs.keepAwake]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        setAuto(false);
        setSpeaking(false);
        speechRequested.current = false;
        Speech.stop();
      }
    });
    return () => {
      sub.remove();
      Speech.stop();
    };
  }, []);
  useEffect(() => {
    Speech.stop();
    if (speechRequested.current) {
      setOCR(true);
      setSpeaking(true);
    } else setOCR(false);
  }, [index]);
  const measurements = React.useMemo(() => {
    let offset = 0;
    return indices.map((i) => {
      const length = webtoon
        ? Math.round(
            (frame.width * prefs.webtoonWidth) / 100 / (cells[i]?.ratio ?? 0.7),
          ) + prefs.gap
        : vertical
          ? frame.height
          : frame.width;
      const item = { length, index: i, offset };
      offset += length;
      return item;
    });
  }, [indices, frame, webtoon, vertical, cells, prefs.webtoonWidth, prefs.gap]);
  useLayoutEffect(() => {
    const target = layoutAnchor.current;
    if (target === undefined) return;
    list.current?.scrollToOffset({
      offset: measurements[target]?.offset || 0,
      animated: false,
    });
    const animation = requestAnimationFrame(() => {
      current.current = target;
      setIndex(target);
      layoutAnchor.current = undefined;
    });
    return () => cancelAnimationFrame(animation);
  }, [mode, frame.width, frame.height, prefs.webtoonWidth, prefs.gap]);
  useEffect(() => {
    if (!auto || !vertical || zoomed) return;
    const timer = setInterval(() => {
      const max = Math.max(
        0,
        (measurements.at(-1)?.offset || 0) +
          (measurements.at(-1)?.length || 0) -
          frame.height,
      );
      scrollOffset.current = Math.min(
        max,
        scrollOffset.current + prefs.autoScrollLevel * 0.8,
      );
      list.current?.scrollToOffset({
        offset: scrollOffset.current,
        animated: false,
      });
      if (scrollOffset.current >= max) setAuto(false);
    }, 32);
    return () => clearInterval(timer);
  }, [
    auto,
    vertical,
    zoomed,
    measurements,
    frame.height,
    prefs.autoScrollLevel,
  ]);
  function jump(i: number) {
    if (i < 0 || i >= total) return;
    current.current = i;
    setZoomed(false);
    setIndex(i);
    list.current?.scrollToIndex({ index: i, animated: false });
  }
  function change(patch: Partial<ReaderPreferences>) {
    const next = { ...prefs, ...patch };
    if (
      patch.mode ||
      patch.webtoonWidth !== undefined ||
      patch.gap !== undefined
    )
      layoutAnchor.current = current.current;
    if (patch.mode) {
      startIndex.current = index;
      setAuto(false);
      setZoomed(false);
    }
    setPrefs(next);
    if (global)
      store.setPreferences({
        reader: { ...store.preferences.reader, ...patch },
      });
    else store.setTitlePreferences(chapter.manga, patch);
  }
  const downloaded = !!store.get("download", store.chapterId(chapter)),
    local = chapter.manga.sourceId.startsWith("local:"),
    details = store.get("details", store.titleId(chapter.manga)),
    chapters = details?.chapters || [],
    previousChapter = adjacentChapter(chapters, chapter.chapter, -1),
    nextChapter = adjacentChapter(chapters, chapter.chapter, 1);
  function goNextChapter() {
    if (nextChapter)
      open({
        screen: "Reader",
        ref: { manga: chapter.manga, chapter: nextChapter },
      });
  }
  function refresh() {
    if (error && !downloaded && !local) invalidatePage(chapter, pages, index);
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
  function tap(x: number) {
    if (prefs.tapZones && !webtoon) {
      if (x < frame.width * 0.28) {
        jump(index + (mode === "RTL" ? 1 : -1));
        return;
      }
      if (x > frame.width * 0.72) {
        jump(index + (mode === "RTL" ? -1 : 1));
        return;
      }
    }
    setChrome((v) => !v);
  }
  function speak(text: string) {
    if (!speechRequested.current) return;
    if (!text.trim()) {
      setAIStatus("No readable text found on this page.");
      setSpeaking(false);
      speechRequested.current = false;
      return;
    }
    Speech.stop();
    Speech.speak(text, {
      language: prefs.speechLanguage,
      rate: prefs.speechRate,
      onDone: () => {
        if (
          speechRequested.current &&
          prefs.speechAutoAdvance &&
          current.current + 1 < total
        )
          jump(current.current + 1);
        else {
          speechRequested.current = false;
          setSpeaking(false);
        }
      },
      onError: () => {
        speechRequested.current = false;
        setSpeaking(false);
        setAIStatus("Read aloud is unavailable for this language.");
      },
    });
  }
  const marked = store
      .list("bookmark")
      .some(
        (b) =>
          store.chapterId(b) === store.chapterId(chapter) && b.page === index,
      ),
    experimental = store.preferences.experimental;
  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      {chrome && (
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 7,
            gap: 3,
            backgroundColor: t.paper,
          }}
        >
          <View style={s.inline}>
            <Button compact label="Back" onPress={back} />
            <View style={{ flex: 1 }}>
              <Words kind="small" lines={1}>
                {chapter.manga.title}
              </Words>
              <Words lines={1}>{chapter.chapter.title}</Words>
              {downloaded && <Words kind="label">Downloaded chapter</Words>}
            </View>
            <Button
              compact
              label="Settings"
              onPress={() => setSettings(true)}
            />
          </View>
        </View>
      )}
      <View
        onLayout={(event) => {
          const { width: w, height: h } = event.nativeEvent.layout;
          if (frame.width !== w || frame.height !== h) {
            if (
              frame.width !== w ||
              (mode === "Vertical" && frame.height !== h)
            )
              layoutAnchor.current = current.current;
            setFrame({ width: w, height: h });
          }
        }}
        style={{ flex: 1 }}
      >
        <FlatList
          key={mode}
          ref={list}
          data={indices}
          horizontal={!vertical}
          inverted={mode === "RTL"}
          pagingEnabled={!webtoon}
          scrollEnabled={(webtoon || prefs.edgeGestures) && !zoomed}
          initialScrollIndex={startIndex.current}
          getItemLayout={(_, i) => measurements[i]}
          viewabilityConfig={viewability}
          onViewableItemsChanged={onViewable}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          initialNumToRender={2}
          maxToRenderPerBatch={4}
          windowSize={5}
          keyExtractor={(n) => String(n)}
          extraData={[cells, frame, index, prefs]}
          onScroll={(e) => {
            scrollOffset.current = vertical
              ? e.nativeEvent.contentOffset.y
              : e.nativeEvent.contentOffset.x;
          }}
          scrollEventThrottle={32}
          onScrollBeginDrag={() => setAuto(false)}
          onScrollToIndexFailed={(info) =>
            list.current?.scrollToOffset({
              offset: measurements[info.index]?.offset || 0,
              animated: false,
            })
          }
          renderItem={({ item: n }) => {
            const uri = cells[n]?.uri,
              pageWidth = webtoon
                ? (frame.width * prefs.webtoonWidth) / 100
                : frame.width,
              pageHeight = webtoon
                ? measurements[n].length - prefs.gap
                : frame.height;
            return (
              <View
                style={{
                  width: frame.width,
                  height: vertical ? measurements[n].length : frame.height,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ZoomPage
                  width={pageWidth}
                  height={pageHeight}
                  tap={tap}
                  onZoom={setZoomed}
                  active={n === index}
                >
                  {uri ? (
                    <ScrollView
                      nestedScrollEnabled
                      scrollEnabled={
                        !webtoon && prefs.fit === "width" && !zoomed
                      }
                      style={{ flex: 1 }}
                      contentContainerStyle={{
                        flexGrow: 1,
                        justifyContent: "center",
                      }}
                    >
                      <View
                        style={{
                          width: pageWidth,
                          height:
                            !webtoon && prefs.fit === "width" && cells[n]?.ratio
                              ? pageWidth / cells[n].ratio!
                              : pageHeight,
                        }}
                      >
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
                        {n === index &&
                          ((experimental &&
                            (prefs.translate || prefs.colorize || ocr)) ||
                            prefs.contrast !== 1 ||
                            prefs.saturation !== 1 ||
                            prefs.hue !== 0) && (
                            <AIPage
                              uri={uri}
                              sourceId={chapter.manga.sourceId}
                              chapterLanguage={chapter.chapter.branch}
                              title={chapter.manga.title}
                              preferences={
                                experimental
                                  ? prefs
                                  : {
                                      ...prefs,
                                      translate: false,
                                      colorize: false,
                                    }
                              }
                              ocr={ocr}
                              fit={webtoon ? "fill" : "contain"}
                              onText={speak}
                              onStatus={setAIStatus}
                            />
                          )}
                      </View>
                    </ScrollView>
                  ) : n === index && !error ? (
                    <Loading label={"Page " + (n + 1)} />
                  ) : null}
                </ZoomPage>
              </View>
            );
          }}
        />
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "#000",
            opacity: 1 - prefs.brightness / 100,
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
            {!local && (
              <VerifySource
                sourceId={chapter.manga.sourceId}
                onVerified={refresh}
              />
            )}
          </View>
        )}
        {!chrome && prefs.pageNumbers && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              bottom: 8,
              right: 10,
              backgroundColor: "#0008",
              padding: 6,
              borderRadius: 4,
            }}
          >
            <Words kind="small" color="#FFF">
              {index + 1} / {total}
            </Words>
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
              compact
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
              compact
              label="Next"
              id="next-page"
              disabled={index + 1 === total}
              onPress={() => jump(index + 1)}
            />
          </View>
          <Slider
            accessibilityLabel="Reading page"
            minimumValue={0}
            maximumValue={Math.max(1, total - 1)}
            step={1}
            value={index}
            onSlidingComplete={jump}
            minimumTrackTintColor={t.rose}
            maximumTrackTintColor={t.line}
            thumbTintColor={t.rose}
          />
          <View style={[s.wrap, { justifyContent: "center" }]}>
            {(["LTR", "RTL", "Webtoon", "Vertical"] as const).map((v) => (
              <Button
                compact
                key={v}
                label={v}
                selected={v === mode}
                onPress={() => change({ mode: v })}
              />
            ))}
            <Button
              compact
              label={marked ? "Bookmarked" : "Bookmark"}
              selected={marked}
              onPress={() => store.bookmark(chapter, index)}
            />
            <Button
              compact
              label="Chapters"
              onPress={() => setChaptersOpen(true)}
            />
            {vertical && (
              <Button
                compact
                label={auto ? "Pause scroll" : "Auto-scroll"}
                selected={auto}
                onPress={() => setAuto(!auto)}
              />
            )}
          </View>
          {!local && (
            <VerifySource
              sourceId={chapter.manga.sourceId}
              onVerified={refresh}
            />
          )}
          {experimental && (
            <View style={s.wrap}>
              <Button
                compact
                label="Translate"
                selected={prefs.translate}
                onPress={() => change({ translate: !prefs.translate })}
              />
              <Button
                compact
                label="Colorize"
                selected={prefs.colorize}
                onPress={() => change({ colorize: !prefs.colorize })}
              />
              <Button
                compact
                label={speaking ? "Stop reading aloud" : "Read aloud"}
                selected={speaking}
                onPress={() => {
                  if (speaking) {
                    Speech.stop();
                    speechRequested.current = false;
                    setSpeaking(false);
                    setOCR(false);
                  } else {
                    speechRequested.current = true;
                    setSpeaking(true);
                    setOCR(true);
                    setAIStatus("Finding page text…");
                  }
                }}
              />
            </View>
          )}
          {!!aiStatus && (
            <Words kind="small" lines={2}>
              {aiStatus}
            </Words>
          )}
          {index === total - 1 && nextChapter && (
            <Button label="Next chapter" primary onPress={goNextChapter} />
          )}
        </View>
      )}
      <Sheet
        visible={settings}
        close={() => setSettings(false)}
        title="Reader settings"
      >
        <SwitchRow
          title="Apply changes globally"
          sub={
            global
              ? "Changes apply to the default reader."
              : "Changes are saved for this title."
          }
          value={global}
          change={setGlobal}
        />
        <ReaderSettings value={prefs} change={change} />
        <Button
          label="Use global defaults for this title"
          onPress={() => {
            store.forget("titlePrefs", store.titleId(chapter.manga));
            const next = store.readerPreferences(chapter.manga);
            startIndex.current = index;
            setPrefs(next);
          }}
        />
      </Sheet>
      <Sheet
        visible={chaptersOpen}
        close={() => setChaptersOpen(false)}
        title="Chapters"
      >
        <View style={s.wrap}>
          <Button
            compact
            label="Previous chapter"
            disabled={!previousChapter}
            onPress={() =>
              previousChapter &&
              open({
                screen: "Reader",
                ref: { manga: chapter.manga, chapter: previousChapter },
              })
            }
          />
          <Button
            compact
            label="Next chapter"
            disabled={!nextChapter}
            onPress={goNextChapter}
          />
        </View>
        {chapters.map((c) => (
          <Row
            key={c.id}
            title={c.title}
            sub={c.branch}
            action={
              c.url
                ? () =>
                    open({
                      screen: "Reader",
                      ref: { manga: chapter.manga, chapter: c },
                    })
                : undefined
            }
          />
        ))}
        {!chapters.length && (
          <Words>
            This title has one local chapter, or its chapter list has not been
            loaded.
          </Words>
        )}
      </Sheet>
    </View>
  );
}
