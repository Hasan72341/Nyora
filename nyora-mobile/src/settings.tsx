import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Alert, View } from "react-native";
import Slider from "@react-native-community/slider";
import { store } from "./device";
import { account, credentials } from "./services";
import { AccountForm } from "./welcome";
import { cacheUsage, clearCache } from "./media";
import { exportBackup, restoreBackup } from "./files";
import { About } from "./shelf";
import { TrackerSettings } from "./tracking";
import type { Open, SettingSection } from "./navigation";
import type { MobilePreferences, ReaderPreferences } from "./parity";
import { bytesLabel } from "./parity";
import {
  Button,
  Field,
  Problem,
  Row,
  Screen,
  SettingLink,
  SwitchRow,
  Words,
  failure,
  s,
  useColors,
  type IconName,
} from "./ui";
const links: Array<[SettingSection, string, string, IconName]> = [
  ["appearance", "Appearance", "Theme, layout and motion", "Palette"],
  ["reader", "Reader", "Reading mode, gestures and display", "Reader"],
  ["downloads", "Downloads", "Queue, storage and export", "Downloads"],
  ["content", "Content", "Languages, sources and search", "Sources"],
  ["sync", "Cloud sync", "Your library on every device", "Cloud"],
  ["tracking", "Tracking", "AniList, MyAnimeList and MangaBaka", "Stats"],
  ["backup", "Backup & data", "Export, restore and manage your data", "Local"],
  ["advanced", "Advanced", "Cache and privacy", "Settings"],
  [
    "experimental",
    "Experimental",
    "Translation, colorization and read aloud",
    "Discover",
  ],
  ["about", "About", "App, engine and source versions", "Reader"],
];
export function Settings({ open }: { open: Open }) {
  const t = useColors();
  return (
    <Screen>
      <Words kind="title">Settings</Words>
      <View
        style={{
          borderWidth: 1,
          borderColor: t.line,
          borderRadius: 10,
          backgroundColor: t.canvas,
          paddingHorizontal: 14,
        }}
      >
        {links.map(([section, title, sub, icon]) => (
          <SettingLink
            key={section}
            title={title}
            sub={sub}
            icon={icon}
            onPress={() => open({ screen: "SettingsSection", section })}
          />
        ))}
      </View>
      <Words kind="small" center>
        Nyora · A quiet place to read.
      </Words>
    </Screen>
  );
}
export function Choices<T extends string | number>({
  label,
  value,
  values,
  change,
}: {
  label: string;
  value: T;
  values: readonly (T | readonly [T, string])[];
  change: (value: T) => void;
}) {
  return (
    <View style={{ gap: 9 }}>
      <Words kind="label">{label}</Words>
      <View style={s.wrap}>
        {values.map((item) => {
          const [id, title] = Array.isArray(item) ? item : [item, String(item)];
          return (
            <Button
              key={String(id)}
              compact
              label={String(title)}
              selected={id === value}
              onPress={() => change(id as T)}
            />
          );
        })}
      </View>
    </View>
  );
}
export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  change: (v: number) => void;
}) {
  const t = useColors();
  return (
    <View style={{ gap: 2 }}>
      <Words kind="small">
        {label} · {Math.round(value * 100) / 100}
      </Words>
      <Slider
        accessibilityLabel={label}
        minimumValue={min}
        maximumValue={max}
        step={step}
        value={value}
        onSlidingComplete={change}
        minimumTrackTintColor={t.rose}
        maximumTrackTintColor={t.line}
        thumbTintColor={t.rose}
      />
    </View>
  );
}
export function ReaderSettings({
  value,
  change,
}: {
  value: ReaderPreferences;
  change: (patch: Partial<ReaderPreferences>) => void;
}) {
  return (
    <View style={{ gap: 17 }}>
      <Choices
        label="Reading mode"
        value={value.mode}
        values={["LTR", "RTL", "Webtoon", "Vertical"]}
        change={(mode) => change({ mode })}
      />
      <Choices
        label="Page fit"
        value={value.fit}
        values={[
          ["width", "Fit width"],
          ["height", "Fit height"],
        ]}
        change={(fit) => change({ fit })}
      />
      <Choices
        label="Background"
        value={value.background}
        values={["paper", "black", "white"]}
        change={(background) => change({ background })}
      />
      <Range
        label="Webtoon width (%)"
        value={value.webtoonWidth}
        min={30}
        max={100}
        step={5}
        change={(webtoonWidth) => change({ webtoonWidth })}
      />
      <Range
        label="Webtoon page gap"
        value={value.gap}
        min={0}
        max={40}
        change={(gap) => change({ gap })}
      />
      <Range
        label="Brightness (%)"
        value={value.brightness}
        min={20}
        max={100}
        step={5}
        change={(brightness) => change({ brightness })}
      />
      <Range
        label="Contrast"
        value={value.contrast}
        min={0.2}
        max={2}
        step={0.1}
        change={(contrast) => change({ contrast })}
      />
      <Range
        label="Saturation"
        value={value.saturation}
        min={0}
        max={3}
        step={0.1}
        change={(saturation) => change({ saturation })}
      />
      <Range
        label="Hue"
        value={value.hue}
        min={-180}
        max={180}
        step={5}
        change={(hue) => change({ hue })}
      />
      <Range
        label="Preload pages"
        value={value.preloadPages}
        min={0}
        max={10}
        change={(preloadPages) => change({ preloadPages })}
      />
      <Range
        label="Auto-scroll speed"
        value={value.autoScrollLevel}
        min={1}
        max={10}
        change={(autoScrollLevel) => change({ autoScrollLevel })}
      />
      <SwitchRow
        title="Keep screen awake"
        value={value.keepAwake}
        change={(keepAwake) => change({ keepAwake })}
      />
      <SwitchRow
        title="Tap zones"
        sub="Tap the page edges to turn pages; centre to show controls."
        value={value.tapZones}
        change={(tapZones) => change({ tapZones })}
      />
      <SwitchRow
        title="Swipe between pages"
        value={value.edgeGestures}
        change={(edgeGestures) => change({ edgeGestures })}
      />
      <SwitchRow
        title="Page numbers"
        value={value.pageNumbers}
        change={(pageNumbers) => change({ pageNumbers })}
      />
    </View>
  );
}
function CloudSync() {
  useSyncExternalStore(account.subscribe, account.snapshot);
  const status = account.status(),
    [error, setError] = useState("");
  return (
    <View style={{ gap: 16 }}>
      {status.isAuthenticated ? (
        <>
          <Row
            title={status.email}
            sub={
              status.lastSync
                ? "Last synced " + new Date(status.lastSync).toLocaleString()
                : "Not synced yet"
            }
          />
          <Button
            label={status.syncing ? "Syncing…" : "Sync now"}
            primary
            disabled={status.syncing}
            onPress={async () => {
              setError("");
              try {
                await account.sync();
              } catch (e) {
                setError(failure(e));
              }
            }}
          />
          <SwitchRow
            title="Automatic sync"
            sub="Sync on opening the app and after library changes."
            value={store.preferences.autoSync}
            change={(autoSync) => store.setPreferences({ autoSync })}
          />
          <Button
            label="Sign out"
            onPress={() =>
              Alert.alert(
                "Sign out?",
                "Your local library stays on this device.",
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Sign out",
                    onPress: () =>
                      account.signOut().catch((e) => setError(failure(e))),
                  },
                ],
              )
            }
          />
        </>
      ) : (
        <AccountForm />
      )}
      {!!(error || status.error) && <Problem message={error || status.error} />}
      <Words kind="small">
        Your shelf, progress, bookmarks, categories, source preferences and
        tracking links sync with Nyora Web. Downloads, local comic files and
        account credentials stay on this device.
      </Words>
    </View>
  );
}
export function SettingsSection({
  section,
  open,
}: {
  section: SettingSection;
  open: Open;
}) {
  const prefs = store.preferences,
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [bytes, setBytes] = useState(cacheUsage),
    [key, setKey] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    if (section === "translation")
      credentials
        .get("nyora.ai-key")
        .then((v) => setKey(v || ""))
        .catch((e) => setError(failure(e)));
  }, [section]);
  const patch = (p: Partial<MobilePreferences>) => store.setPreferences(p),
    reader = (p: Partial<ReaderPreferences>) =>
      store.setPreferences({ reader: { ...prefs.reader, ...p } });
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  if (section === "about") return <About />;
  const title =
    links.find((v) => v[0] === section)?.[1] ||
    (section === "translation" ? "Translation & read aloud" : "Colorization");
  return (
    <Screen>
      <Words kind="title">{title}</Words>
      {section === "appearance" && (
        <>
          <Choices
            label="Theme"
            value={prefs.theme}
            values={["System", "Light", "Dark"]}
            change={(theme) => patch({ theme })}
          />
          <Choices
            label="Library cover size"
            value={prefs.gridSize}
            values={[
              ["S", "Small"],
              ["M", "Medium"],
              ["L", "Large"],
            ]}
            change={(gridSize) => patch({ gridSize })}
          />
          <Choices
            label="Text size"
            value={prefs.uiScale}
            values={[
              ["S", "Small"],
              ["M", "Default"],
              ["L", "Large"],
            ]}
            change={(uiScale) => patch({ uiScale })}
          />
          <SwitchRow
            title="Show cover titles"
            value={prefs.showCardTitles}
            change={(showCardTitles) => patch({ showCardTitles })}
          />
          <SwitchRow
            title="Reduce motion"
            value={prefs.reduceMotion}
            change={(reduceMotion) => patch({ reduceMotion })}
          />
        </>
      )}
      {section === "reader" && (
        <ReaderSettings value={prefs.reader} change={reader} />
      )}
      {section === "downloads" && (
        <>
          <Button
            label="Open download manager"
            primary
            onPress={() => open({ screen: "Downloads" })}
          />
          <Range
            label="Simultaneous chapters"
            value={prefs.download.chapters}
            min={1}
            max={4}
            change={(chapters) =>
              patch({ download: { ...prefs.download, chapters } })
            }
          />
          <Range
            label="Pages per chapter"
            value={prefs.download.pages}
            min={1}
            max={4}
            change={(pages) =>
              patch({ download: { ...prefs.download, pages } })
            }
          />
          <Range
            label="Retry attempts"
            value={prefs.download.retries}
            min={0}
            max={5}
            change={(retries) =>
              patch({ download: { ...prefs.download, retries } })
            }
          />
          <Choices
            label="Comic export format"
            value={prefs.download.format}
            values={["cbz", "zip"]}
            change={(format) =>
              patch({ download: { ...prefs.download, format } })
            }
          />
          <Words kind="small">
            Completed downloads are available offline. Pause, resume, retry or
            export chapters from the download manager.
          </Words>
        </>
      )}
      {section === "content" && (
        <>
          <Choices
            label="Reading language"
            value={prefs.lang}
            values={[
              ["", "All languages"],
              ["en", "English"],
              ["auto", "Auto (source language)"],
              ["ja", "Japanese"],
              ["ko", "Korean"],
              ["zh", "Chinese"],
              ["es", "Spanish"],
              ["pt", "Portuguese"],
              ["fr", "French"],
            ]}
            change={(lang) => patch({ lang })}
          />
          <SwitchRow
            title="Adult sources"
            value={prefs.adult}
            change={(adult) => patch({ adult })}
          />
          <Choices
            label="Search sources"
            value={prefs.searchScope}
            values={[
              ["installed", "Installed"],
              ["pinned", "Pinned"],
              ["all", "All sources"],
            ]}
            change={(searchScope) => patch({ searchScope })}
          />
          <SwitchRow
            title="Check library updates automatically"
            value={prefs.autoUpdates}
            change={(autoUpdates) => patch({ autoUpdates })}
          />
          <Words kind="label">Favourite genres</Words>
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
                selected={prefs.genres.includes(genre)}
                onPress={() =>
                  patch({
                    genres: prefs.genres.includes(genre)
                      ? prefs.genres.filter((g) => g !== genre)
                      : [...prefs.genres, genre],
                  })
                }
              />
            ))}
          </View>
          <Button
            label="Manage sources"
            onPress={() => open({ screen: "Sources" })}
          />
        </>
      )}
      {section === "sync" && <CloudSync />}
      {section === "tracking" && <TrackerSettings />}
      {section === "backup" && (
        <>
          <Words>
            Keep a portable copy of your library, progress, bookmarks,
            categories and preferences. Backups also open in Nyora Web.
          </Words>
          <Button
            label="Export backup"
            primary
            disabled={busy}
            onPress={() => run(exportBackup)}
          />
          <Button
            label="Restore & merge backup"
            disabled={busy}
            onPress={() => run(() => restoreBackup())}
          />
          <Button
            label="Replace library from backup"
            disabled={busy}
            onPress={() =>
              Alert.alert(
                "Replace library?",
                "The selected backup replaces synced library data. Downloaded files stay on this device.",
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Choose backup",
                    onPress: () => run(() => restoreBackup(true)),
                  },
                ],
              )
            }
          />
          <Button
            label="Import local comics"
            onPress={() => open({ screen: "Local" })}
          />
        </>
      )}
      {section === "advanced" && (
        <>
          <SwitchRow
            title="Incognito reading"
            sub="Do not record new reading history or send tracker progress."
            value={prefs.incognito}
            change={(incognito) => patch({ incognito })}
          />
          <SwitchRow
            title="Do not save adult reading history"
            value={prefs.noNsfwHistory}
            change={(noNsfwHistory) => patch({ noNsfwHistory })}
          />
          <Row
            title="Reading cache"
            sub={bytesLabel(bytes) + " · 128 MB limit"}
            tail={
              <Button
                compact
                label="Clear"
                onPress={() => {
                  clearCache();
                  setBytes(cacheUsage());
                }}
              />
            }
          />
          <Button
            label="Clear reading history"
            onPress={() =>
              Alert.alert(
                "Clear history?",
                "This removes reading progress on this device and syncs the deletion when signed in.",
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Clear",
                    style: "destructive",
                    onPress: () => store.clear("history"),
                  },
                ],
              )
            }
          />
          <Button
            label="Reset preferences"
            onPress={() =>
              Alert.alert(
                "Reset preferences?",
                "Restore default appearance and reading settings.",
                [
                  { text: "Cancel", style: "cancel" },
                  { text: "Reset", onPress: () => store.resetPreferences() },
                ],
              )
            }
          />
        </>
      )}
      {section === "experimental" && (
        <>
          <SwitchRow
            title="Experimental features"
            sub="Optional translation, colorization and read aloud. Models download when first used."
            value={prefs.experimental}
            change={(experimental) => patch({ experimental })}
          />
          <SettingLink
            title="Translation & read aloud"
            icon="Reader"
            sub="Languages, lettering and speech"
            onPress={() =>
              open({ screen: "SettingsSection", section: "translation" })
            }
          />
          <SettingLink
            title="Colorization"
            icon="Palette"
            sub="On-device black-and-white page colorization"
            onPress={() =>
              open({ screen: "SettingsSection", section: "colorization" })
            }
          />
        </>
      )}
      {section === "translation" && (
        <>
          <Words kind="small">
            Enable Experimental features to use these options in the reader.
            Image recognition runs on your device; translated text uses the web
            translator’s service.
          </Words>
          <SwitchRow
            title="Translate pages"
            value={prefs.reader.translate}
            change={(translate) => reader({ translate })}
          />
          <Choices
            label="Source language"
            value={prefs.reader.translateFrom}
            values={[
              ["ja", "Japanese"],
              ["ko", "Korean"],
              ["zh", "Chinese"],
              ["en", "English"],
            ]}
            change={(translateFrom) => reader({ translateFrom })}
          />
          <Choices
            label="Translate to"
            value={prefs.reader.translateTo}
            values={[
              ["en", "English"],
              ["es", "Spanish"],
              ["fr", "French"],
              ["pt", "Portuguese"],
              ["hi", "Hindi"],
              ["ar", "Arabic"],
              ["ja", "Japanese"],
            ]}
            change={(translateTo) => reader({ translateTo })}
          />
          <SwitchRow
            title="Letter translated text"
            value={prefs.reader.lettering}
            change={(lettering) => reader({ lettering })}
          />
          <Words kind="label">Optional AI refinement</Words>
          <Words kind="small">
            Uses your provider’s API key to improve page translations. The key
            stays in secure storage on this device and is excluded from backups.
          </Words>
          <Choices
            label="Provider"
            value={prefs.aiProvider}
            values={[
              ["openai", "OpenAI compatible"],
              ["anthropic", "Anthropic compatible"],
            ]}
            change={(aiProvider) => patch({ aiProvider })}
          />
          <Field
            placeholder="HTTPS API endpoint (blank for provider default)"
            value={prefs.aiEndpoint}
            change={(aiEndpoint) => patch({ aiEndpoint })}
          />
          <Field
            placeholder="Model (blank for provider default)"
            value={prefs.aiModel}
            change={(aiModel) => patch({ aiModel })}
          />
          <Field
            placeholder="API key"
            secure
            value={key}
            change={(value) => {
              setKey(value);
              setNotice("");
            }}
          />
          <Button
            label="Save API key"
            disabled={busy}
            onPress={() =>
              run(async () => {
                if (key.trim())
                  await credentials.set("nyora.ai-key", key.trim());
                else await credentials.remove("nyora.ai-key");
                setNotice(
                  key.trim()
                    ? "API key saved on this device."
                    : "API key removed.",
                );
              })
            }
          />
          <SwitchRow
            title="Fetch series context"
            sub="Use public series metadata and character names to help translation."
            value={prefs.aiFandom}
            change={(aiFandom) => patch({ aiFandom })}
          />
          <Field
            placeholder="Speech language (for example en-US)"
            value={prefs.reader.speechLanguage}
            change={(speechLanguage) => reader({ speechLanguage })}
          />
          <Range
            label="Speech rate"
            min={0.5}
            max={2}
            step={0.1}
            value={prefs.reader.speechRate}
            change={(speechRate) => reader({ speechRate })}
          />
          <SwitchRow
            title="Read next page automatically"
            value={prefs.reader.speechAutoAdvance}
            change={(speechAutoAdvance) => reader({ speechAutoAdvance })}
          />
        </>
      )}
      {section === "colorization" && (
        <>
          <Words>
            Colorize black-and-white pages on your device. The first use
            downloads the model. The original page remains available.
          </Words>
          <SwitchRow
            title="Colorize pages"
            value={prefs.reader.colorize}
            change={(colorize) => reader({ colorize })}
          />
        </>
      )}
      {!!notice && <Words kind="small">{notice}</Words>}
      {!!error && <Problem message={error} />}
    </Screen>
  );
}
