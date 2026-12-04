import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import * as SystemUI from "expo-system-ui";
import {
  AppState,
  BackHandler,
  Pressable,
  Platform,
  StatusBar,
  View,
  useColorScheme,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { store } from "./src/device";
import { engine } from "./src/engine";
import { BrowseSource, GlobalSearch, Sources } from "./src/content";
import { Discover, Catalogue } from "./src/discovery";
import { Library } from "./src/library";
import {
  Collections,
  LocalLibrary,
  Stats,
  UpdatesScreen,
} from "./src/collections";
import { TitleDetails, About } from "./src/shelf";
import { Settings, SettingsSection } from "./src/settings";
import { Reader } from "./src/reader";
import { Welcome } from "./src/welcome";
import { Browser } from "./src/browser";
import { account } from "./src/services";
import { refreshLibraryUpdates } from "./src/updates-service";
import "./src/downloads";
import {
  Brand,
  Button,
  Icon,
  Sheet,
  TextScale,
  Theme,
  Words,
  dark,
  light,
  s,
} from "./src/ui";
import type { Route, Tab } from "./src/navigation";
const tabs: Tab[] = ["Library", "Discover", "Sources", "Updates", "Settings"];
function Shell() {
  const revision = useSyncExternalStore(store.subscribe, store.snapshot);
  useSyncExternalStore(account.subscribe, account.snapshot);
  const scheme = useColorScheme(),
    prefs = store.preferences,
    t = (prefs.theme === "System" ? scheme === "dark" : prefs.theme === "Dark")
      ? dark
      : light;
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(t.paper).catch(() => {});
  }, [t.paper]);
  const [routes, setRoutes] = useState<Route[]>([{ screen: "Library" }]),
    [drawer, setDrawer] = useState(false);
  const route = routes[routes.length - 1],
    syncTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    ready = useRef(false);
  const open = useCallback((next: Route) => {
      if (tabs.includes(next.screen as Tab)) setRoutes([next]);
      else
        setRoutes((stack) =>
          next.screen === "Reader" && stack.at(-1)?.screen === "Reader"
            ? [...stack.slice(0, -1), next]
            : [...stack, next],
        );
    }, []),
    back = useCallback(
      () =>
        setRoutes((stack) => (stack.length > 1 ? stack.slice(0, -1) : stack)),
      [],
    );
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (drawer) {
        setDrawer(false);
        return true;
      }
      if (routes.length === 1) return false;
      back();
      return true;
    });
    return () => sub.remove();
  }, [routes.length, drawer, back]);
  useEffect(() => {
    async function activate() {
      if (Platform.OS === "android") await engine.sourceRepository("sync").catch(() => {});
      if (store.preferences.autoSync && account.status().isAuthenticated)
        await account.sync().catch(() => {});
      if (store.preferences.autoUpdates)
        await refreshLibraryUpdates().catch(() => {});
    }
    account.load().then(() => {
      ready.current = true;
      activate();
    });
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && ready.current) activate();
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (
      !ready.current ||
      !prefs.autoSync ||
      !account.status().isAuthenticated ||
      account.status().syncing
    )
      return;
    clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => account.sync().catch(() => {}), 5000);
    return () => clearTimeout(syncTimer.current);
  }, [revision, prefs.autoSync]);
  function content(item: Route) {
    switch (item.screen) {
      case "Library":
        return <Library open={open} />;
      case "Discover":
        return <Discover open={open} />;
      case "Sources":
        return <Sources open={open} />;
      case "Updates":
        return <UpdatesScreen open={open} />;
      case "Settings":
        return <Settings open={open} />;
      case "SettingsSection":
        return <SettingsSection section={item.section} open={open} />;
      case "About":
        return <About />;
      case "Stats":
        return <Stats />;
      case "Local":
        return <LocalLibrary open={open} />;
      case "History":
      case "Bookmarks":
      case "Downloads":
        return <Collections screen={item.screen} open={open} />;
      case "Browse":
        return (
          <BrowseSource
            key={item.source.id}
            source={item.source}
            initialQuery={item.query}
            open={open}
          />
        );
      case "Search":
        return (
          <GlobalSearch
            key={(item.query || "") + (item.sourceIds || []).join()}
            initialQuery={item.query}
            sourceIds={item.sourceIds}
            open={open}
          />
        );
      case "Catalogue":
        return (
          <Catalogue section={item.section} title={item.title} open={open} />
        );
      case "Browser":
        return <Browser initialURL={item.url} />;
      case "Details":
        return (
          <TitleDetails
            key={store.titleId(item.manga)}
            manga={item.manga}
            open={open}
          />
        );
      case "Reader":
        return (
          <Reader
            key={store.chapterId(item.ref)}
            chapter={item.ref}
            start={item.page}
            back={back}
            open={open}
          />
        );
    }
  }
  const shell = prefs.onboarded && route.screen !== "Reader",
    unseen = store
      .list("updates")
      .reduce(
        (n, u) => n + Math.max(u.chapters.length, u.pendingCount || 0),
        0,
      );
  return (
    <Theme.Provider value={t}>
      <TextScale.Provider
        value={prefs.uiScale === "S" ? 0.92 : prefs.uiScale === "L" ? 1.12 : 1}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: t.paper }}>
          <StatusBar barStyle={t === dark ? "light-content" : "dark-content"} />
          {shell && (
            <View
              style={[
                s.inline,
                {
                  height: 56,
                  borderBottomWidth: 1,
                  borderColor: t.line,
                  paddingHorizontal: 16,
                  justifyContent: "space-between",
                },
              ]}
            >
              <View style={[s.inline, { flex: 1 }]}>
                {routes.length > 1 && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    hitSlop={12}
                    onPress={back}
                  >
                    <Icon name="Back" color={t.ink} />
                  </Pressable>
                )}
                <Brand size={23} />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Search"
                testID="open-search"
                hitSlop={10}
                onPress={() => open({ screen: "Search" })}
              >
                <Icon name="Search" color={t.ink} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Menu"
                testID="open-menu"
                hitSlop={10}
                onPress={() => setDrawer(true)}
              >
                <Icon name="Menu" color={t.ink} />
              </Pressable>
            </View>
          )}
          {shell &&
            account.status().isAuthenticated &&
            !!account.status().error && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Sync needs attention"
                onPress={() =>
                  open({ screen: "SettingsSection", section: "sync" })
                }
                style={{ padding: 10, backgroundColor: t.tint }}
              >
                <Words kind="small" color={t.rose} lines={2}>
                  Sync needs attention · {account.status().error}
                </Words>
              </Pressable>
            )}
          <View style={{ flex: 1 }}>
            {prefs.onboarded ? (
              routes.map((item, index) => (
                <View
                  key={index + "-" + item.screen}
                  style={{
                    flex: 1,
                    display: index === routes.length - 1 ? "flex" : "none",
                  }}
                  accessibilityElementsHidden={index !== routes.length - 1}
                  importantForAccessibility={
                    index === routes.length - 1 ? "auto" : "no-hide-descendants"
                  }
                >
                  {content(item)}
                </View>
              ))
            ) : (
              <Welcome />
            )}
          </View>
          {shell && (
            <View
              style={{
                flexDirection: "row",
                paddingTop: 5,
                borderTopWidth: 1,
                borderColor: t.line,
                backgroundColor: t.canvas,
              }}
            >
              {tabs.map((tab) => {
                const selected = routes[0].screen === tab;
                return (
                  <Pressable
                    key={tab}
                    accessibilityRole="tab"
                    accessibilityLabel={tab}
                    accessibilityState={{ selected }}
                    testID={"tab-" + tab}
                    onPress={() => setRoutes([{ screen: tab }])}
                    style={{
                      flex: 1,
                      minHeight: 54,
                      gap: 4,
                      justifyContent: "center",
                      alignItems: "center",
                    }}
                  >
                    <View>
                      <Icon
                        name={tab}
                        color={selected ? t.rose : t.muted}
                        size={19}
                      />
                      {tab === "Updates" && unseen > 0 && (
                        <View
                          style={{
                            position: "absolute",
                            right: -7,
                            top: -4,
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: t.rose,
                          }}
                        />
                      )}
                    </View>
                    <Words
                      kind="small"
                      color={selected ? t.rose : t.muted}
                      style={{ fontSize: 10 }}
                    >
                      {tab}
                    </Words>
                  </Pressable>
                );
              })}
            </View>
          )}
          <Sheet visible={drawer} close={() => setDrawer(false)} title="Nyora">
            <Words kind="small">
              {account.status().isAuthenticated
                ? account.status().email
                : "Reading as a guest"}
            </Words>
            {(
              [
                "Library",
                "Discover",
                "Sources",
                "Updates",
                "History",
                "Bookmarks",
                "Downloads",
                "Stats",
                "Local",
                "Browser",
                "Settings",
              ] as const
            ).map((screen) => (
              <Button
                key={screen}
                label={
                  screen === "Local"
                    ? "Local library"
                    : screen === "Browser"
                      ? "Explore the web"
                      : screen
                }
                onPress={() => {
                  setDrawer(false);
                  open({ screen });
                }}
              />
            ))}
          </Sheet>
        </SafeAreaView>
      </TextScale.Provider>
    </Theme.Provider>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Shell />
    </SafeAreaProvider>
  );
}
