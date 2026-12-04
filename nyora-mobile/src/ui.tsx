import { engine } from "./engine";
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Modal,
  Switch,
  useWindowDimensions,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import { cover } from "./media";
import type { Title } from "./reading";
import { mark } from "./mark";

export const dark = {
  paper: "#161112",
  canvas: "#20191A",
  ink: "#F5ECE6",
  muted: "#BAA9A4",
  line: "#362B2C",
  strong: "#524445",
  rose: "#F1CCC6",
  tint: "#392B2C",
  danger: "#EF8492",
};
export const light = {
  paper: "#F7F0E9",
  canvas: "#FFFAF4",
  ink: "#241C1B",
  muted: "#74635E",
  line: "#E7D8D0",
  strong: "#CFBBB3",
  rose: "#98515E",
  tint: "#F1E3DE",
  danger: "#8F2F43",
};
export const Theme = createContext(dark);
export const TextScale = createContext(1);
export const useColors = () => useContext(Theme);
const serif = Platform.select({ ios: "Georgia", default: "serif" });
const mono = Platform.select({ ios: "Menlo", default: "monospace" });

export function Words({
  children,
  kind = "body",
  color,
  lines,
  center = false,
  style,
}: {
  children: ReactNode;
  kind?: "hero" | "title" | "subtitle" | "body" | "label" | "small";
  color?: string;
  lines?: number;
  center?: boolean;
  style?: import("react-native").StyleProp<import("react-native").TextStyle>;
}) {
  const t = useColors(),
    scale = useContext(TextScale);
  return (
    <Text
      numberOfLines={lines}
      style={[
        text[kind],
        {
          fontSize: text[kind].fontSize * scale,
          lineHeight: text[kind].lineHeight * scale,
        },
        {
          color:
            color ?? (kind === "small" || kind === "label" ? t.muted : t.ink),
          textAlign: center ? "center" : "auto",
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
const text = StyleSheet.create({
  hero: {
    fontFamily: serif,
    fontSize: 38,
    lineHeight: 43,
    letterSpacing: -0.8,
  },
  title: {
    fontFamily: serif,
    fontSize: 23,
    lineHeight: 29,
    letterSpacing: -0.4,
  },
  subtitle: { fontFamily: serif, fontSize: 20, lineHeight: 26 },
  body: { fontSize: 14, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 19 },
  label: {
    fontFamily: mono,
    fontSize: 10,
    lineHeight: 16,
    textTransform: "uppercase",
    letterSpacing: 1.1,
  },
});
export function Brand({ size = 28 }: { size?: number }) {
  const t = useColors();
  return (
    <View accessible accessibilityLabel="Nyora" style={s.inline}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path fill={t.rose} fillRule="evenodd" d={mark} />
      </Svg>
      <Text style={{ fontFamily: serif, fontSize: size, color: t.ink }}>
        nyora
      </Text>
    </View>
  );
}
const paths = {
  Library: "M3 4h4v16H3z M10 4h3v16h-3z M15 5l3-1 4 15-3 1z",
  Discover: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M16 8l-3 5-5 3 3-5z",
  Sources: "M3 7l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4",
  Settings: "M4 6h7m5 0h4M4 12h3m5 0h8M4 18h9m5 0h2 M11 4v4m-4 2v4m6 2v4",
  Back: "M15 4l-8 8 8 8",
  Next: "M9 5l7 7-7 7",
  Search: "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0z",
  Menu: "M4 6h16 M4 12h16 M4 18h16",
  Close: "M6 6l12 12 M18 6L6 18",
  Updates: "M5 17V10a7 7 0 0 1 14 0v7l2 2H3z M9 22h6",
  History: "M3 11a9 9 0 1 1 2 7 M3 4v7h7 M12 7v5l3 2",
  Bookmarks: "M6 3h12v19l-6-4-6 4z",
  Downloads: "M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4",
  Local: "M3 6h7l2 2h9v12H3z",
  Stats: "M5 20V10 M12 20V4 M19 20V7",
  Heart: "M12 21S2 15 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 7-10 13-10 13z",
  Pin: "M8 3h8l-1 6 4 4H5l4-4z M12 13v9",
  Download: "M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4",
  Check: "M4 12l5 5L20 6",
  More: "M5 12h.01 M12 12h.01 M19 12h.01",
  Play: "M7 4l14 8-14 8z",
  Refresh: "M20 7a9 9 0 1 0 1 8 M20 2v6h-6",
  Filter: "M4 4h16l-6 8v7l-4 2v-9z",
  Cloud: "M7 19a5 5 0 1 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1 0 8z",
  Palette:
    "M12 3a9 9 0 1 0 0 18c3 0 1-4 4-4h2a5 5 0 0 0 0-10z M7 9h.01 M10 6h.01 M15 7h.01",
  Reader: "M3 5c4-1 7 0 9 2 2-2 5-3 9-2v13c-4-1-7 0-9 2-2-2-5-3-9-2z M12 7v13",
};
export type IconName = keyof typeof paths;
export function Icon({
  name,
  color,
  size = 21,
}: {
  name: IconName;
  color: string;
  size?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        fill="none"
        stroke={color}
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
export function Button({
  label,
  onPress,
  primary,
  selected,
  disabled,
  id,
  compact = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  selected?: boolean;
  disabled?: boolean;
  id?: string;
  compact?: boolean;
}) {
  const t = useColors();
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        compact && { minHeight: 32, paddingHorizontal: 10, paddingVertical: 5 },
        {
          opacity: disabled ? 0.45 : pressed ? 0.72 : 1,
          backgroundColor: primary ? t.ink : selected ? t.tint : t.canvas,
          borderColor: primary ? t.ink : selected ? t.rose : t.line,
        },
      ]}
    >
      <Text
        style={{
          fontFamily: mono,
          textTransform: "uppercase",
          letterSpacing: 0.8,
          fontWeight: "600",
          fontSize: 10,
          color: primary ? t.paper : selected ? t.rose : t.ink,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function VerifySource({
  sourceId,
  onVerified,
}: {
  sourceId: string;
  onVerified: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function verify() {
    setBusy(true);
    setError("");
    try {
      await engine.verifySource(sourceId);
      await onVerified();
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 4 }}>
      <Button label="Verify source" disabled={busy} onPress={verify} />
      {!!error && <Words kind="small">{error}</Words>}
    </View>
  );
}
export function Field({
  value,
  change,
  placeholder,
  submit,
  id,
  secure = false,
  keyboardType,
  multiline = false,
}: {
  value: string;
  change: (v: string) => void;
  placeholder: string;
  submit?: () => void;
  id?: string;
  secure?: boolean;
  keyboardType?: import("react-native").KeyboardTypeOptions;
  multiline?: boolean;
}) {
  const t = useColors();
  return (
    <TextInput
      keyboardAppearance={t === dark ? "dark" : "light"}
      testID={id}
      accessibilityLabel={placeholder}
      value={value}
      secureTextEntry={secure}
      keyboardType={keyboardType}
      multiline={multiline}
      onChangeText={change}
      onSubmitEditing={submit}
      returnKeyType={submit ? "search" : "done"}
      placeholder={placeholder}
      placeholderTextColor={t.muted}
      autoCapitalize="none"
      style={[
        s.field,
        { backgroundColor: t.canvas, borderColor: t.strong, color: t.ink },
      ]}
    />
  );
}
export function Screen({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
      contentContainerStyle={s.page}
    >
      {children}
    </ScrollView>
  );
}
export function Row({
  title,
  sub,
  action,
  id,
  tail,
}: {
  title: string;
  sub?: string;
  action?: () => void;
  id?: string;
  tail?: ReactNode;
}) {
  const t = useColors();
  return (
    <View style={[s.row, { borderBottomColor: t.line }]}>
      <Pressable
        testID={id}
        disabled={!action}
        accessibilityRole={action ? "button" : undefined}
        onPress={action}
        style={{ flex: 1, gap: 2, paddingVertical: 10 }}
      >
        <Words>{title}</Words>
        {sub && <Words kind="small">{sub}</Words>}
      </Pressable>
      {tail ?? (action && <Icon name="Next" size={16} color={t.muted} />)}
    </View>
  );
}
export function Loading({ label = "Loading…" }: { label?: string }) {
  const t = useColors();
  return (
    <View style={s.inline}>
      <ActivityIndicator color={t.rose} />
      <Words kind="small">{label}</Words>
    </View>
  );
}
export function failure(error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "ENGINE_UNAVAILABLE"
  )
    return "This build is missing its native reading engine.";
  return error instanceof Error ? error.message : String(error);
}
export function Problem({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  const t = useColors();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[s.panel, { backgroundColor: t.canvas, borderColor: t.line }]}
    >
      <Words color={t.danger}>{message}</Words>
      {retry && <Button label="Try again" onPress={retry} />}
    </View>
  );
}
export function Cover({
  manga,
  style,
}: {
  manga: Title;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useColors();
  const [uri, setUri] = useState<string>();
  useEffect(() => {
    let current = true;
    setUri(undefined);
    cover(manga)
      .then((local) => {
        if (current) setUri(local);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [manga.id, manga.url, manga.sourceId, manga.coverUrl]);
  return (
    <View
      style={[s.cover, { backgroundColor: t.tint, borderColor: t.line }, style]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <Words kind="subtitle" color={t.rose} center lines={2}>
          {manga.title.slice(0, 1)}
        </Words>
      )}
    </View>
  );
}
export function Tile({
  manga,
  open,
  id,
}: {
  manga: Title;
  open: () => void;
  id?: string;
}) {
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityLabel={manga.title}
      onPress={open}
      style={{ flex: 1, gap: 7, width: "100%" }}
    >
      <Cover manga={manga} />
      <Words lines={2}>{manga.title}</Words>
    </Pressable>
  );
}
export const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 24, gap: 18 },
  inline: { flexDirection: "row", alignItems: "center", gap: 9 },
  wrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  panel: { borderWidth: 1, borderRadius: 10, padding: 16, gap: 10 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 50,
  },
  button: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 3,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  field: {
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 13,
    paddingVertical: 10,
    minHeight: 46,
    fontSize: 14,
  },
  cover: {
    width: "100%",
    aspectRatio: 0.7,
    borderRadius: 8,
    borderWidth: 1,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
});

export function IconButton({
  name,
  label,
  onPress,
  selected,
  id,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  selected?: boolean;
  id?: string;
}) {
  const t = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={id}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 42,
        minHeight: 42,
        borderWidth: 1,
        borderRadius: 6,
        borderColor: t.line,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected ? t.tint : "transparent",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon name={name} color={selected ? t.rose : t.ink} size={19} />
    </Pressable>
  );
}
export function Empty({
  title,
  description,
  action,
  secondary,
  icon = "Reader",
}: {
  title: string;
  description: string;
  action?: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
  icon?: IconName;
}) {
  const t = useColors();
  return (
    <View
      style={[
        s.panel,
        {
          backgroundColor: t.canvas,
          borderColor: t.line,
          alignItems: "center",
          paddingVertical: 30,
          paddingHorizontal: 20,
          gap: 18,
        },
      ]}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: t.tint,
        }}
      >
        <Icon name={icon} color={t.rose} size={26} />
      </View>
      <Words kind="subtitle" center>
        {title}
      </Words>
      <Words center color={t.muted}>
        {description}
      </Words>
      {action && (
        <View style={{ alignSelf: "stretch" }}>
          <Button label={action.label} onPress={action.onPress} primary />
        </View>
      )}
      {secondary && (
        <Button label={secondary.label} onPress={secondary.onPress} />
      )}
    </View>
  );
}
export function SwitchRow({
  title,
  sub,
  value,
  change,
}: {
  title: string;
  sub?: string;
  value: boolean;
  change: (value: boolean) => void;
}) {
  const t = useColors();
  return (
    <View style={[s.row, { borderBottomColor: t.line, paddingVertical: 10 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <Words>{title}</Words>
        {sub && <Words kind="small">{sub}</Words>}
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        onValueChange={change}
        trackColor={{ false: t.strong, true: t.rose }}
        thumbColor={t.canvas}
      />
    </View>
  );
}
export function Sheet({
  visible,
  close,
  title,
  children,
}: {
  visible: boolean;
  close: () => void;
  title: string;
  children: ReactNode;
}) {
  const t = useColors(),
    { height } = useWindowDimensions();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={close}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "flex-end",
          backgroundColor: "#00000066",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close dialog"
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          style={{
            maxHeight: height * 0.88,
            flexShrink: 1,
            backgroundColor: t.paper,
            borderTopLeftRadius: 18,
            borderTopRightRadius: 18,
            padding: 18,
            paddingBottom: 30,
            gap: 16,
          }}
        >
          <View style={[s.inline, { justifyContent: "space-between" }]}>
            <Words kind="subtitle">{title}</Words>
            <IconButton name="Close" label="Close" onPress={close} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ gap: 15 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
export function SettingLink({
  title,
  sub,
  icon,
  onPress,
}: {
  title: string;
  sub?: string;
  icon: IconName;
  onPress: () => void;
}) {
  const t = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={[
        s.row,
        { borderBottomColor: t.line, paddingVertical: 12, gap: 12 },
      ]}
    >
      <View
        style={{
          width: 32,
          height: 32,
          backgroundColor: t.tint,
          borderRadius: 7,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={icon} size={17} color={t.rose} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Words>{title}</Words>
        {sub && <Words kind="small">{sub}</Words>}
      </View>
      <Icon name="Next" size={16} color={t.muted} />
    </Pressable>
  );
}
export function PublicCover({
  uri,
  width = 110,
  height = 164,
}: {
  uri?: string;
  width?: number;
  height?: number;
}) {
  const t = useColors();
  return (
    <View
      style={{
        width,
        height,
        backgroundColor: t.tint,
        borderRadius: 5,
        overflow: "hidden",
      }}
    >
      {uri ? (
        <Image
          source={{ uri }}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View
          style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="Reader" color={t.rose} />
        </View>
      )}
    </View>
  );
}
