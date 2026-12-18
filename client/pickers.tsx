import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal, ScrollView, SettingsRow } from "@getpaseo/plugin/client/ui";
import type { ReactNode } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { Press } from "./motion";

type Colors = PluginTheme["colors"];

/** A setting's row naming what it holds now, with a chevron that opens its picker. */
export function OpenRow({ c, label, hint, now, onPress }: { c: Colors; label: string; hint?: string; now: string; onPress: () => void }) {
  return (
    <SettingsRow label={label} {...(hint ? { hint } : {})}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${now}`}
        onPress={onPress}
        hoverStyle={{ backgroundColor: c.surface2 }}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 32, maxWidth: 280, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: c.border }}
      >
        <Text style={{ flexShrink: 1, color: c.foreground, fontSize: 13 }} numberOfLines={1}>
          {now}
        </Text>
        <Icon name="ChevronRight" size={14} color={c.foregroundMuted} />
      </Press>
    </SettingsRow>
  );
}

/**
 * A picker modal's body: its content is bounded by the window so the dialog never outgrows it, and `footer`
 * stays pinned below on a desktop dialog and a phone sheet alike. `scroll={false}` is for content that scrolls its own list.
 */
export function PickerBody({ c, footer, scroll = true, children }: { c: Colors; footer: ReactNode; scroll?: boolean; children: ReactNode }) {
  const { height } = useWindowDimensions();
  const maxHeight = pickerListHeight(height);
  return (
    <Modal.Content scrollable={false} contentContainerStyle={{ padding: 0, gap: 0 }}>
      {scroll ? (
        <ScrollView style={{ maxHeight }} contentContainerStyle={{ padding: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={{ padding: 16 }}>{children}</View>
      )}
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 12, borderTopWidth: 1, borderTopColor: c.border }}>{footer}</View>
    </Modal.Content>
  );
}

/** How tall a picker's list may grow in a window this tall, leaving room for the title, search and footer. */
export const pickerListHeight = (windowHeight: number) => Math.max(160, windowHeight - 300);

/** A picker's Cancel and, when `apply` is given, its filled Apply, at the end of the pinned footer. */
export function PickerButtons({ c, cancel, apply, onCancel, onApply, disabled = false }: {
  c: Colors;
  cancel: string;
  apply?: string;
  onCancel: () => void;
  onApply?: () => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
      <Press accessibilityRole="button" onPress={onCancel} style={{ minHeight: 32, justifyContent: "center", paddingHorizontal: 12, borderRadius: 8, backgroundColor: c.surface2 }}>
        <Text style={{ color: c.foreground, fontSize: 13 }}>{cancel}</Text>
      </Press>
      {apply && onApply ? (
        <Press
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onApply}
          style={{ minHeight: 32, justifyContent: "center", paddingHorizontal: 12, borderRadius: 8, backgroundColor: c.accent, opacity: disabled ? 0.5 : 1 }}
        >
          <Text style={{ color: c.accentForeground, fontSize: 13, fontWeight: "600" }}>{apply}</Text>
        </Press>
      ) : null}
    </View>
  );
}

/** One choice in a picker: a radio with its lines beside it. */
export function Choice({ c, on, onPress, children }: { c: Colors; on: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Press
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      pressScale={1}
      hoverStyle={on ? undefined : { backgroundColor: c.surface1 }}
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        minHeight: 36,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: on ? c.accent : "transparent",
        backgroundColor: on ? c.surface2 : "transparent",
      }}
    >
      <View style={{ width: 16, paddingTop: 1 }}>
        <Icon name={on ? "CircleCheck" : "Circle"} size={16} color={on ? c.accent : c.foregroundMuted} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>{children}</View>
    </Press>
  );
}
