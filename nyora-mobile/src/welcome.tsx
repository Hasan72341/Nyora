import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Linking,
  ScrollView,
  View,
} from "react-native";
import { account } from "./services";
import { store } from "./device";
import { engine } from "./engine";
import { restoreBackup } from "./files";
import {
  Brand,
  Button,
  Field,
  Loading,
  Problem,
  SwitchRow,
  Words,
  s,
  useColors,
  failure,
} from "./ui";
const languages = [
  ["en", "English"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["zh", "Chinese"],
  ["es", "Spanish"],
  ["pt", "Portuguese"],
  ["fr", "French"],
  ["", "All languages"],
] as const;
export function AccountForm({ done }: { done?: (created: boolean) => void }) {
  useSyncExternalStore(account.subscribe, account.snapshot);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(created: boolean) {
    setBusy(true);
    setError("");
    try {
      if (created) await account.register(email, password);
      else await account.signIn(email, password);
      setPassword("");
      done?.(created);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <Field
        id="account-email"
        value={email}
        change={setEmail}
        placeholder="Email"
        keyboardType="email-address"
      />
      <Field
        id="account-password"
        value={password}
        change={setPassword}
        placeholder="Password"
        secure
        submit={() => submit(false)}
      />
      <Button
        id="account-sign-in"
        label="Sign in"
        primary
        disabled={busy}
        onPress={() => submit(false)}
      />
      <Button
        label="Create account"
        disabled={busy}
        onPress={() => submit(true)}
      />
      {busy && <Loading label="Signing in and syncing your library…" />}
      {!!error && <Problem message={error} />}
    </View>
  );
}
function Preferences() {
  const t = useColors(),
    [lang, setLang] = useState("en"),
    [adult, setAdult] = useState(false),
    [genres, setGenres] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function finish() {
    setBusy(true);
    setError("");
    try {
      const catalogue = await engine.catalogue(),
        matching = catalogue.entries.filter(
          (s) =>
            (!s.isNsfw || adult) &&
            (!lang || s.lang === lang || s.lang === "all"),
        );
      const ids = [...new Set(["data:mangadex", ...matching.map((s) => s.id)])]
        .filter((id) => catalogue.entries.some((s) => s.id === id))
        .slice(0, 12);
      store.setPreferences({
        onboarded: true,
        lang,
        adult,
        genres,
        installedSources: ids,
        pins: ids.includes("data:mangadex") ? ["data:mangadex"] : [],
      });
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
      contentContainerStyle={[s.page, { paddingTop: 28, gap: 20 }]}
    >
      <Brand size={25} />
      <Words kind="title">Make yourself at home.</Words>
      <Words color={t.muted}>
        A few reading preferences. You can change these anytime in Settings.
      </Words>
      <Words kind="label">Reading language</Words>
      <View style={s.wrap}>
        {languages.map(([id, label]) => (
          <Button
            key={id}
            label={label}
            compact
            selected={lang === id}
            onPress={() => setLang(id)}
          />
        ))}
      </View>
      <SwitchRow
        title="Include adult sources"
        sub="Off by default. Only enable this if you are an adult."
        value={adult}
        change={setAdult}
      />
      <Words kind="label">What do you like to read?</Words>
      <View style={s.wrap}>
        {[
          "Action",
          "Adventure",
          "Comedy",
          "Drama",
          "Fantasy",
          "Romance",
          "Slice of Life",
          "Horror",
          "Mystery",
          "Sports",
        ].map((genre) => (
          <Button
            key={genre}
            compact
            label={genre}
            selected={genres.includes(genre)}
            onPress={() =>
              setGenres(
                genres.includes(genre)
                  ? genres.filter((g) => g !== genre)
                  : [...genres, genre],
              )
            }
          />
        ))}
      </View>
      <Button
        id="start-reading"
        label={busy ? "Preparing your sources…" : "Start reading"}
        primary
        disabled={busy}
        onPress={finish}
      />
      {error && (
        <>
          <Problem message={error} retry={finish} />
          <Button
            label="Continue and choose sources later"
            onPress={() =>
              store.setPreferences({ onboarded: true, lang, adult, genres })
            }
          />
        </>
      )}
    </ScrollView>
  );
}
export function Welcome() {
  const t = useColors(),
    [preferences, setPreferences] = useState(false),
    [error, setError] = useState(""),
    [restoreBusy, setRestoreBusy] = useState(false),
    [reduced, setReduced] = useState(true);
  const [rain] = useState(() => new Animated.Value(0));
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (reduced || store.preferences.reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(rain, {
        toValue: 1,
        duration: 4600,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, rain]);
  if (preferences) return <Preferences />;
  return (
    <View style={{ flex: 1 }}>
      {!reduced && !store.preferences.reduceMotion && (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            position: "absolute",
            inset: 0,
            transform: [
              {
                translateY: rain.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-60, 40],
                }),
              },
            ],
          }}
        >
          {Array.from({ length: 14 }, (_, i) => (
            <View
              key={i}
              style={{
                position: "absolute",
                left: `${(i * 37) % 100}%`,
                top: `${(i * 17) % 100}%`,
                height: 16 + (i % 3) * 6,
                width: 1,
                backgroundColor: t.rose,
                opacity: 0.12,
              }}
            />
          ))}
        </Animated.View>
      )}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        contentContainerStyle={[s.page, { paddingTop: 16, gap: 18 }]}
      >
        <Brand size={25} />
        <Words kind="hero">Read like the world can wait.</Words>
        <Words color={t.muted}>
          Nyora pulls hundreds of sources into one quiet shelf and remembers
          exactly where you stopped — on your phone, your tablet, your desk.
          Sign in to sync and back it up, or just start reading.
        </Words>
        <View style={{ gap: 7 }}>
          {[
            "Hundreds of sources",
            "Picks up on every device",
            "No ads, ever",
          ].map((label) => (
            <View
              key={label}
              style={{
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderWidth: 1,
                borderColor: t.line,
                borderRadius: 6,
                backgroundColor: t.canvas,
              }}
            >
              <Words kind="label" color={t.ink}>
                ● {label}
              </Words>
            </View>
          ))}
        </View>
        <Button
          label="Join the Nyora Discord ↗"
          onPress={() => Linking.openURL("https://discord.gg/3ZBHA8RtbR")}
        />
        <View
          style={[
            s.panel,
            {
              backgroundColor: t.canvas,
              borderColor: t.line,
              padding: 18,
              gap: 16,
            },
          ]}
        >
          <Words kind="label">Start reading</Words>
          <AccountForm
            done={(created) =>
              created
                ? setPreferences(true)
                : store.setPreferences({ onboarded: true })
            }
          />
          <Words kind="label" center>
            or
          </Words>
          <Button
            id="continue-guest"
            label="Continue as guest"
            onPress={() => setPreferences(true)}
          />
          <Button
            label="Restore backup"
            disabled={restoreBusy}
            onPress={async () => {
              setRestoreBusy(true);
              setError("");
              try {
                if (await restoreBackup())
                  store.setPreferences({ onboarded: true });
              } catch (e) {
                setError(failure(e));
              } finally {
                setRestoreBusy(false);
              }
            }}
          />
          {!!error && <Problem message={error} />}
          <Words kind="small">
            No account needed — go in as a guest and sync whenever you like.
          </Words>
        </View>
      </ScrollView>
    </View>
  );
}
