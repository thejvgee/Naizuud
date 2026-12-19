// Апп-ын нийтлэг UI: өнгө, карт, товч, талбар, тэмдэг, сонголт.
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator, Alert, FlatList, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput,
  ToastAndroid, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

export const C = {
  brand: "#0b3d91",
  brand900: "#072a66",
  brandSoft: "#e8eefb",
  accent: "#ff7a1a",
  accentSoft: "#fff1e6",
  bg: "#f4f6fb",
  panel: "#ffffff",
  line: "#e3e8f0",
  ink: "#0f172a",
  mut: "#64748b",
  green: "#059669",
  greenSoft: "#e7f7f0",
  red: "#dc2626",
  redSoft: "#fdecec",
  gray: "#94a3b8",
};

export type IconName = keyof typeof Ionicons.glyphMap;
export const Icon = ({ name, size = 20, color = C.ink }: { name: IconName; size?: number; color?: string }) =>
  <Ionicons name={name} size={size} color={color} />;

export function toast(msg: string) {
  if (Platform.OS === "android") ToastAndroid.show(msg, msg.length > 60 ? ToastAndroid.LONG : ToastAndroid.SHORT);
  else Alert.alert("", msg);
}

export function confirm(title: string, message: string, okText = "Тийм"): Promise<boolean> {
  return new Promise((res) => {
    Alert.alert(title, message, [
      { text: "Үгүй", style: "cancel", onPress: () => res(false) },
      { text: okText, style: "destructive", onPress: () => res(true) },
    ], { cancelable: true, onDismiss: () => res(false) });
  });
}

/** Гүйлгэдэг дэлгэц, доош татаж шинэчлэх */
export function Screen({ children, onRefresh, refreshing = false, style, footer }: {
  children: ReactNode; onRefresh?: () => void; refreshing?: boolean; style?: StyleProp<ViewStyle>; footer?: ReactNode;
}) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: footer ? 140 : 40 }, style]}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.brand]} /> : undefined}
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

export const SafeScreen = ({ children }: { children: ReactNode }) =>
  <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top", "bottom"]}>{children}</SafeAreaView>;

export function Card({ children, style, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: "accent" | "red" | "brand" }) {
  const t = tone === "accent" ? { backgroundColor: C.accentSoft, borderColor: "#ffd2b0" }
    : tone === "red" ? { backgroundColor: C.redSoft, borderColor: "#f8c4c4" }
      : tone === "brand" ? { backgroundColor: C.brandSoft, borderColor: "#c9d6f2" } : null;
  return <View style={[s.card, t, style]}>{children}</View>;
}

export const H = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) =>
  <Text style={[s.h, style]}>{children}</Text>;
export const T = ({ children, style, mut, bold, mono, size, color, center, selectable, numberOfLines }: {
  children: ReactNode; style?: StyleProp<TextStyle>; mut?: boolean; bold?: boolean; mono?: boolean; size?: number; color?: string; center?: boolean; selectable?: boolean; numberOfLines?: number;
}) => (
  <Text selectable={selectable} numberOfLines={numberOfLines} style={[
    { color: color ?? (mut ? C.mut : C.ink), fontSize: size ?? 14, lineHeight: (size ?? 14) * 1.4 },
    bold && { fontWeight: "700" }, mono && { fontFamily: Platform.OS === "android" ? "monospace" : "Menlo" }, center && { textAlign: "center" }, style,
  ]}>{children}</Text>
);

type Variant = "primary" | "accent" | "outline" | "ghost" | "danger";
export function Button({ title, onPress, variant = "primary", icon, disabled, loading, small, style }: {
  title: string; onPress?: () => void; variant?: Variant; icon?: IconName; disabled?: boolean; loading?: boolean; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const bg = variant === "primary" ? C.brand : variant === "accent" ? C.accent : variant === "danger" ? C.red : "transparent";
  const fg = variant === "outline" ? C.brand : variant === "ghost" ? C.brand : "#fff";
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [
        s.btn, small && s.btnSm, { backgroundColor: bg },
        variant === "outline" && { borderWidth: 1.5, borderColor: C.brand },
        (pressed || off) && { opacity: off ? 0.5 : 0.85 }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <Text style={{ color: fg, fontWeight: "700", fontSize: small ? 13 : 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: C.ink }}>{label}</Text>
      {children}
      {hint ? <Text style={{ fontSize: 12, color: C.mut }}>{hint}</Text> : null}
    </View>
  );
}

export function Input(props: TextInputProps & { mono?: boolean; big?: boolean }) {
  const { mono, big, style, ...rest } = props;
  return (
    <TextInput
      placeholderTextColor={C.gray}
      {...rest}
      style={[s.input, rest.multiline && { minHeight: 90, textAlignVertical: "top", paddingTop: 10 },
        mono && { fontFamily: Platform.OS === "android" ? "monospace" : "Menlo" }, big && { fontSize: 20, height: 56 },
        rest.editable === false && { backgroundColor: "#eef1f6", color: C.mut }, style]}
    />
  );
}

export type Tone = "blue" | "green" | "orange" | "red" | "gray";
export function Badge({ children, tone = "blue" }: { children: ReactNode; tone?: Tone }) {
  const m: Record<Tone, [string, string]> = {
    blue: [C.brandSoft, C.brand], green: [C.greenSoft, C.green], orange: [C.accentSoft, "#c2530a"], red: [C.redSoft, C.red], gray: ["#eef1f6", C.mut],
  };
  const [bg, fg] = m[tone];
  return <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ color: fg, fontSize: 12, fontWeight: "700" }}>{children}</Text></View>;
}

export function Check({ checked, onToggle, children, disabled }: { checked: boolean; onToggle: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <Pressable onPress={disabled ? undefined : onToggle} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }}
      style={[s.check, checked && { borderColor: C.brand, backgroundColor: C.brandSoft }, disabled && { opacity: 0.5 }]}>
      <Icon name={checked ? "checkbox" : "square-outline"} size={22} color={checked ? C.brand : C.gray} />
      <View style={{ flex: 1 }}>{typeof children === "string" ? <T>{children}</T> : children}</View>
    </Pressable>
  );
}

export function Segmented<K extends string>({ value, options, onChange }: { value: K; options: [K, string][]; onChange: (k: K) => void }) {
  return (
    <View style={s.seg}>
      {options.map(([k, l]) => (
        <Pressable key={k} onPress={() => onChange(k)} style={[s.segItem, value === k && s.segOn]} accessibilityRole="tab" accessibilityState={{ selected: value === k }}>
          <Text style={{ fontWeight: "700", fontSize: 13, color: value === k ? C.ink : C.mut, textAlign: "center" }}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Chips<K extends string>({ value, options, onChange }: { value: K; options: [K, string][]; onChange: (k: K) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {options.map(([k, l]) => (
        <Pressable key={k} onPress={() => onChange(k)} style={[s.chip, value === k && { backgroundColor: C.brand, borderColor: C.brand }]}>
          <Text style={{ fontWeight: "700", fontSize: 13, color: value === k ? "#fff" : C.ink }}>{l}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Жагсаалтаас сонгох (модал) */
export function Select({ value, options, onChange, placeholder = "Сонгох", title }: {
  value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; placeholder?: string; title?: string;
}) {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.value === value);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[s.input, { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }]} accessibilityRole="button">
        <Text style={{ color: cur ? C.ink : C.gray, fontSize: 15, flex: 1 }} numberOfLines={1}>{cur?.label ?? placeholder}</Text>
        <Icon name="chevron-down" size={18} color={C.mut} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={s.sheet} onPress={() => {}}>
            {title ? <Text style={[s.h, { marginBottom: 8 }]}>{title}</Text> : null}
            <FlatList
              data={options}
              keyExtractor={(o) => o.value}
              renderItem={({ item }) => (
                <Pressable onPress={() => { onChange(item.value); setOpen(false); }} style={[s.opt, item.value === value && { backgroundColor: C.brandSoft }]}>
                  <Text style={{ fontSize: 15, color: C.ink, flex: 1 }}>{item.label}</Text>
                  {item.value === value ? <Icon name="checkmark" color={C.brand} /> : null}
                </Pressable>
              )}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

export function Row({ label, value, strong, color }: { label: string; value: ReactNode; strong?: boolean; color?: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 4 }}>
      <Text style={{ color: C.mut, fontSize: 14 }}>{label}</Text>
      {typeof value === "string" || typeof value === "number"
        ? <Text style={{ color: color ?? C.ink, fontSize: 14, fontWeight: strong ? "800" : "500", flexShrink: 1, textAlign: "right" }}>{value}</Text>
        : value}
    </View>
  );
}

export function Empty({ icon = "cube-outline", text }: { icon?: IconName; text: string }) {
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 36, paddingHorizontal: 20 }}>
      <Icon name={icon} size={44} color={C.gray} />
      <T mut center>{text}</T>
    </View>
  );
}

export const Loading = ({ text = "Ачаалж байна…" }: { text?: string }) => (
  <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 30, backgroundColor: C.bg }}>
    <ActivityIndicator color={C.brand} size="large" />
    <T mut>{text}</T>
  </View>
);

export const Divider = () => <View style={{ height: 1, backgroundColor: C.line, marginVertical: 4 }} />;

export const s = StyleSheet.create({
  card: { backgroundColor: C.panel, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16, gap: 10 },
  h: { fontSize: 18, fontWeight: "800", color: C.ink },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 50, borderRadius: 12, paddingHorizontal: 18 },
  btnSm: { height: 38, borderRadius: 10, paddingHorizontal: 12 },
  input: { height: 50, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, fontSize: 15, color: C.ink, backgroundColor: "#fff" },
  check: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, backgroundColor: "#fff" },
  seg: { flexDirection: "row", backgroundColor: "#e9edf4", borderRadius: 12, padding: 4, gap: 4 },
  segItem: { flex: 1, paddingVertical: 10, borderRadius: 9 },
  segOn: { backgroundColor: "#fff", elevation: 2, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: "75%" },
  opt: { flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 12, borderRadius: 10 },
});
