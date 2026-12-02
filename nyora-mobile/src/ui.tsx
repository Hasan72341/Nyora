import { engine } from './engine';
import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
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
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { cover } from './media';
import type { Title } from './reading';
import { mark } from './mark';

export const dark = {
  paper: '#161112',
  canvas: '#20191A',
  ink: '#F5ECE6',
  muted: '#BAA9A4',
  line: '#362B2C',
  strong: '#524445',
  rose: '#F1CCC6',
  tint: '#392B2C',
  danger: '#EF8492',
};
export const light = {
  paper: '#F7F0E9',
  canvas: '#FFFAF4',
  ink: '#241C1B',
  muted: '#74635E',
  line: '#E7D8D0',
  strong: '#CFBBB3',
  rose: '#98515E',
  tint: '#F1E3DE',
  danger: '#8F2F43',
};
export const Theme = createContext(dark);
export const useColors = () => useContext(Theme);
const serif = Platform.select({ ios: 'Georgia', default: 'serif' });
const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

export function Words({
  children,
  kind = 'body',
  color,
  lines,
  center = false,
}: {
  children: ReactNode;
  kind?: 'hero' | 'title' | 'subtitle' | 'body' | 'label' | 'small';
  color?: string;
  lines?: number;
  center?: boolean;
}) {
  const t = useColors();
  return (
    <Text
      numberOfLines={lines}
      style={[
        text[kind],
        {
          color: color ?? (kind === 'small' || kind === 'label' ? t.muted : t.ink),
          textAlign: center ? 'center' : 'auto',
        },
      ]}
    >
      {children}
    </Text>
  );
}
const text = StyleSheet.create({
  hero: { fontFamily: serif, fontSize: 48, lineHeight: 53, letterSpacing: -1.5 },
  title: { fontFamily: serif, fontSize: 34, lineHeight: 40, letterSpacing: -0.7 },
  subtitle: { fontFamily: serif, fontSize: 23, lineHeight: 28 },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 13, lineHeight: 19 },
  label: {
    fontFamily: mono,
    fontSize: 10,
    lineHeight: 16,
    textTransform: 'uppercase',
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
      <Text style={{ fontFamily: serif, fontSize: size, color: t.ink }}>nyora</Text>
    </View>
  );
}
const paths = {
  Library: 'M3 4h4v16H3z M10 4h3v16h-3z M15 5l3-1 4 15-3 1z',
  Discover: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M16 8l-3 5-5 3 3-5z',
  Sources: 'M3 7l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4',
  Settings: 'M4 6h7m5 0h4M4 12h3m5 0h8M4 18h9m5 0h2 M11 4v4m-4 2v4m6 2v4',
  Back: 'M15 4l-8 8 8 8',
  Next: 'M9 5l7 7-7 7',
  Reader: 'M3 5c4-1 7 0 9 2 2-2 5-3 9-2v13c-4-1-7 0-9 2-2-2-5-3-9-2z M12 7v13',
};
export type IconName = keyof typeof paths;
export function Icon({ name, color, size = 21 }: { name: IconName; color: string; size?: number }) {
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
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  selected?: boolean;
  disabled?: boolean;
  id?: string;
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
        {
          opacity: disabled ? 0.45 : pressed ? 0.72 : 1,
          backgroundColor: primary ? t.ink : selected ? t.tint : t.canvas,
          borderColor: primary ? t.ink : selected ? t.rose : t.line,
        },
      ]}
    >
      <Text
        style={{ fontWeight: '600', fontSize: 14, color: primary ? t.paper : selected ? t.rose : t.ink }}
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
    [error, setError] = useState('');
  async function verify() {
    setBusy(true);
    setError('');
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
}: {
  value: string;
  change: (v: string) => void;
  placeholder: string;
  submit?: () => void;
  id?: string;
}) {
  const t = useColors();
  return (
    <TextInput
      testID={id}
      accessibilityLabel={placeholder}
      value={value}
      onChangeText={change}
      onSubmitEditing={submit}
      returnKeyType={submit ? 'search' : 'done'}
      placeholder={placeholder}
      placeholderTextColor={t.muted}
      autoCapitalize="none"
      style={[s.field, { backgroundColor: t.canvas, borderColor: t.strong, color: t.ink }]}
    />
  );
}
export function Screen({ children }: { children: ReactNode }) {
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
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
        accessibilityRole={action ? 'button' : undefined}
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
export function Loading({ label = 'Loading…' }: { label?: string }) {
  const t = useColors();
  return (
    <View style={s.inline}>
      <ActivityIndicator color={t.rose} />
      <Words kind="small">{label}</Words>
    </View>
  );
}
export function failure(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error && error.code === 'ENGINE_UNAVAILABLE')
    return 'This build is missing its native reading engine.';
  return error instanceof Error ? error.message : String(error);
}
export function Problem({ message, retry }: { message: string; retry?: () => void }) {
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
export function Cover({ manga, style }: { manga: Title; style?: StyleProp<ViewStyle> }) {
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
    <View style={[s.cover, { backgroundColor: t.tint, borderColor: t.line }, style]}>
      {uri ? (
        <Image source={{ uri }} resizeMode="cover" style={StyleSheet.absoluteFill} />
      ) : (
        <Words kind="subtitle" color={t.rose} center lines={2}>
          {manga.title.slice(0, 1)}
        </Words>
      )}
    </View>
  );
}
export function Tile({ manga, open, id }: { manga: Title; open: () => void; id?: string }) {
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityLabel={manga.title}
      onPress={open}
      style={{ flex: 1, gap: 7, maxWidth: '49%' }}
    >
      <Cover manga={manga} />
      <Words lines={2}>{manga.title}</Words>
    </Pressable>
  );
}
export const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 30, gap: 16 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  panel: { borderWidth: 1, borderRadius: 10, padding: 16, gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 50,
  },
  button: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  field: {
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 13,
    paddingVertical: 10,
    minHeight: 46,
    fontSize: 16,
  },
  cover: {
    width: '100%',
    aspectRatio: 0.7,
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
