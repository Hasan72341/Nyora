import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  Pressable,
  StatusBar,
  StyleSheet,
  View,
  useColorScheme,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { store } from "./src/device";
import { BrowseSource, Discover, Sources } from "./src/content";
import {
  About,
  Collections,
  Library,
  Settings,
  TitleDetails,
} from "./src/shelf";
import { Reader } from "./src/reader";
import {
  Brand,
  Button,
  Icon,
  Screen,
  Theme,
  Words,
  dark,
  light,
  s,
  useColors,
} from "./src/ui";
import type { Route, Tab } from "./src/navigation";

const tabs: Tab[] = ["Library", "Discover", "Sources", "Settings"];
function Welcome() {
  const t = useColors(),
    slide = useRef(new Animated.Value(0)).current;
  const [motion, setMotion] = useState(false);
  useEffect(() => {
    let current = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (current) setMotion(!reduce);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (v) =>
      setMotion(!v),
    );
    return () => {
      current = false;
      sub.remove();
    };
  }, []);
  useEffect(() => {
    if (!motion) return;
    const animation = Animated.loop(
      Animated.timing(slide, {
        toValue: 1,
        duration: 4600,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [motion, slide]);
  return (
    <View style={{ flex: 1, justifyContent: "center" }}>
      {motion && (
        <View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={StyleSheet.absoluteFill}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              {
                transform: [
                  {
                    translateY: slide.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-90, 30],
                    }),
                  },
                ],
              },
            ]}
          >
            {Array.from({ length: 22 }, (_, i) => (
              <View
                key={i}
                style={{
                  position: "absolute",
                  width: 1,
                  height: 14 + (i % 4) * 5,
                  left: (((i * 37) % 100) + "%") as `${number}%`,
                  top: (((i * 13) % 100) + "%") as `${number}%`,
                  backgroundColor: t.rose,
                  opacity: 0.13,
                }}
              />
            ))}
          </Animated.View>
        </View>
      )}
      <Screen>
        <View style={{ paddingTop: 46, gap: 22 }}>
          <Brand size={34} />
          <Words kind="hero">Read like the world can wait.</Words>
          <Words color={t.muted}>
            Find a title, keep it on your shelf, and pick up where you left off.
          </Words>
        </View>
        <View
          style={[
            s.panel,
            { marginTop: 25, borderColor: t.line, backgroundColor: t.canvas },
          ]}
        >
          <Words kind="subtitle">Your reading shelf</Words>
          <Words kind="small">
            Favourites, bookmarks and downloaded chapters stay on this device.
          </Words>
          <Button
            id="continue-guest"
            label="Continue as guest"
            primary
            onPress={() => store.setPreferences({ onboarded: true })}
          />
        </View>
      </Screen>
    </View>
  );
}
function Shell() {
  useSyncExternalStore(store.subscribe, store.snapshot);
  const scheme = useColorScheme(),
    prefs = store.preferences;
  const t = (
    prefs.theme === "System" ? scheme === "dark" : prefs.theme === "Dark"
  )
    ? dark
    : light;
  const [routes, setRoutes] = useState<Route[]>([{ screen: "Library" }]);
  const route = routes[routes.length - 1];
  const open = useCallback((next: Route) => {
    if (tabs.includes(next.screen as Tab)) setRoutes([next]);
    else setRoutes((stack) => [...stack, next]);
  }, []);
  const back = useCallback(
    () => setRoutes((stack) => (stack.length > 1 ? stack.slice(0, -1) : stack)),
    [],
  );
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (routes.length === 1) return false;
      back();
      return true;
    });
    return () => sub.remove();
  }, [routes.length, back]);
  function content(route: Route) {
    switch (route.screen) {
      case "Library":
        return <Library open={open} />;
      case "Discover":
        return <Discover open={open} />;
      case "Sources":
        return <Sources open={open} />;
      case "Settings":
        return <Settings open={open} />;
      case "About":
        return <About />;
      case "History":
      case "Bookmarks":
      case "Downloads":
        return <Collections screen={route.screen} open={open} />;
      case "Browse":
        return (
          <BrowseSource
            key={route.source.id}
            source={route.source}
            open={open}
          />
        );
      case "Details":
        return (
          <TitleDetails
            key={store.titleId(route.manga)}
            manga={route.manga}
            open={open}
          />
        );
      case "Reader":
        return (
          <Reader
            key={store.chapterId(route.ref)}
            chapter={route.ref}
            start={route.page}
            back={back}
          />
        );
    }
  }
  const shell = prefs.onboarded && route.screen !== "Reader";
  return (
    <Theme.Provider value={t}>
      <SafeAreaView style={{ flex: 1, backgroundColor: t.paper }}>
        <StatusBar barStyle={t === dark ? "light-content" : "dark-content"} />
        {shell && (
          <View
            style={[
              s.inline,
              {
                height: 50,
                borderBottomWidth: 1,
                borderColor: t.line,
                paddingHorizontal: 18,
                justifyContent: "space-between",
              },
            ]}
          >
            {routes.length > 1 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                hitSlop={12}
                onPress={back}
              >
                <Icon name="Back" color={t.ink} />
              </Pressable>
            ) : null}
            <Brand size={24} />
            {routes.length > 1 && <View style={{ width: 20 }} />}
          </View>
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
              padding: 6,
              marginHorizontal: 12,
              marginVertical: 6,
              borderRadius: 12,
              borderWidth: 1,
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
                    minHeight: 48,
                    gap: 2,
                    justifyContent: "center",
                    alignItems: "center",
                    borderRadius: 7,
                    backgroundColor: selected ? t.tint : t.canvas,
                  }}
                >
                  <Icon name={tab} color={selected ? t.rose : t.muted} />
                  <Words kind="label" color={selected ? t.ink : t.muted}>
                    {tab}
                  </Words>
                </Pressable>
              );
            })}
          </View>
        )}
      </SafeAreaView>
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
