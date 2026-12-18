import { useTranslation } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { type ReactNode, useMemo, useState } from "react";
import { type StyleProp, Text, type TextStyle, View } from "react-native";
import type { StreamFile } from "../shared/rpc";
import { agoParts } from "../shared/status";
import { fileIconName } from "./format";
import { Chevron, Press } from "./motion";
import { messages } from "./i18n";

/**
 * The pieces every Streams screen tab and side pane builds its lists from (DESIGN.md, "Tabs"): a section
 * header, a group header, one single-line row and the file row. `pane` sizes them for the 360px pane beside the chat.
 */

/** A tab's body stops at this width, left-aligned with the tab bar. */
export const TAB_BODY_MAX_WIDTH = 720;

function makeListStyles(theme: PluginTheme) {
  const c = theme.colors;
  const center = { flexDirection: "row" as const, alignItems: "center" as const };
  return {
    section: { ...center, gap: 8, minHeight: 24, marginTop: 24, marginBottom: 8 },
    sectionTitle: { color: c.foreground, fontSize: 13, fontWeight: "600" as const, flexShrink: 1 },
    chip: { backgroundColor: c.surface2, borderRadius: 4, paddingHorizontal: 5 },
    chipText: { color: c.foregroundMuted, fontSize: 11, fontVariant: ["tabular-nums" as const] },
    action: { marginLeft: "auto" as const, minHeight: 24, justifyContent: "center" as const },
    actionText: { color: c.foregroundMuted, fontSize: 13 },
    group: { ...center, gap: 8, height: 28, marginTop: 8, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 7 },
    groupName: { color: c.foregroundMuted, fontSize: 12, fontWeight: "500" as const, flex: 1 },
    count: { color: c.foregroundMuted, fontSize: 12, fontVariant: ["tabular-nums" as const] },
    row: { ...center, gap: 8, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 7 },
    rowTwo: { flexDirection: "row" as const, alignItems: "flex-start" as const, gap: 8, paddingVertical: 6, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 7 },
    mark: { minWidth: 12, alignItems: "center" as const, justifyContent: "center" as const },
    title: { color: c.foreground, flex: 1 },
    meta: { color: c.foregroundMuted, fontSize: 12, fontVariant: ["tabular-nums" as const], flexShrink: 0 },
    subline: { color: c.foregroundMuted, fontSize: 12 },
    hover: { backgroundColor: c.surface1 },
    selected: { backgroundColor: c.surface2 },
    empty: { ...center, gap: 8 },
    emptyText: { color: c.foregroundMuted, fontSize: 13, flexShrink: 1 },
  };
}

export function useListStyles(theme: PluginTheme) {
  return useMemo(() => makeListStyles(theme), [theme]);
}

/** "3m", "2h", "5d" in the app's language, from an ISO time. */
export function useAgo(): (iso: string) => string {
  const { t } = useTranslation(messages);
  return (iso: string) => {
    const age = agoParts(Date.now() - Date.parse(iso));
    return t(`age.${age.unit}`, { n: age.n });
  };
}

/** A section's 13px title with a count chip and, at the right, an optional text button ("See all") or plain note ("By cost"). */
export function SectionHeader(props: {
  title: string;
  count?: number;
  note?: string;
  action?: { label: string; accessibilityLabel?: string; onPress: () => void };
  /** The first section of a view sits at the top, without the 24px gap above it. */
  first?: boolean;
  theme: PluginTheme;
}) {
  const { title, count, note, action, first, theme } = props;
  const styles = useListStyles(theme);
  return (
    <View style={[styles.section, first && { marginTop: 0 }]}>
      <Text style={styles.sectionTitle} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      {count === undefined ? null : (
        <View style={styles.chip}>
          <Text style={styles.chipText}>{count}</Text>
        </View>
      )}
      {note ? (
        <Text style={[styles.action, styles.actionText]} numberOfLines={1}>
          {note}
        </Text>
      ) : null}
      {action ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel ?? action.label}
          hitSlop={6}
          pressScale={1}
          style={styles.action}
          onPress={action.onPress}
        >
          <Text style={styles.actionText}>{action.label}</Text>
        </Press>
      ) : null}
    </View>
  );
}

/** A group inside a section: a chevron in the mark column, the 12px name and a plain count at the right end. */
export function GroupHeader(props: {
  label: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  first?: boolean;
  theme: PluginTheme;
}) {
  const { label, count, open, onToggle, first, theme } = props;
  const styles = useListStyles(theme);
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${label}, ${count}`}
      pressScale={1}
      style={[styles.group, first && { marginTop: 0 }]}
      onPress={onToggle}
    >
      <View style={styles.mark}>
        <Chevron open={open} color={theme.colors.foregroundMuted} size={12} />
      </View>
      <Text style={styles.groupName} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.count}>{count}</Text>
    </Press>
  );
}

/**
 * One list row: a mark in the 12px column, a one-line title and one 12px item at the right (`meta`), which
 * `hoverMeta` replaces while the pointer is over the row. `subline` adds a second 12px line; only waiting
 * threads use it. 34px in a tab, 30px in a side pane.
 */
export function ListRow(props: {
  mark?: ReactNode;
  title: string;
  titleStyle?: StyleProp<TextStyle>;
  meta?: string;
  hoverMeta?: ReactNode;
  subline?: string;
  pane?: boolean;
  selected?: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
  onPress: () => void;
  theme: PluginTheme;
}) {
  const { mark, title, titleStyle, meta, hoverMeta, subline, pane, selected, disabled, accessibilityLabel, onPress, theme } = props;
  const styles = useListStyles(theme);
  const [hovered, setHovered] = useState(false);
  const titleText = (
    <Text style={[styles.title, { fontSize: pane ? 13 : 14 }, titleStyle]} numberOfLines={1}>
      {title}
    </Text>
  );
  const right = hovered && hoverMeta ? hoverMeta : meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected ? { selected: true } : undefined}
      disabled={disabled}
      pressScale={1}
      hoverStyle={styles.hover}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={[subline ? styles.rowTwo : [styles.row, { height: pane ? 30 : 34 }], selected && styles.selected]}
      onPress={onPress}
    >
      <View style={[styles.mark, subline ? { height: pane ? 18 : 20 } : null]}>{mark}</View>
      {subline ? (
        <View style={{ flex: 1, minWidth: 0 }}>
          {titleText}
          <Text style={styles.subline} numberOfLines={1}>
            {subline}
          </Text>
        </View>
      ) : (
        titleText
      )}
      {right}
    </Press>
  );
}

/** A file or folder of the stream: an icon by its extension, its name and when it last changed. Folders do not open. */
export function FileRow(props: { file: StreamFile; pane?: boolean; onOpen: (file: StreamFile) => void; theme: PluginTheme }) {
  const { file, pane, onOpen, theme } = props;
  const { t } = useTranslation(messages);
  const ago = useAgo();
  return (
    <ListRow
      mark={<Icon name={fileIconName(file.name, file.isDirectory)} size={16} color={theme.colors.foregroundMuted} />}
      title={file.name}
      meta={ago(file.modifiedAt)}
      pane={pane}
      disabled={file.isDirectory}
      accessibilityLabel={file.isDirectory ? t("files.folder", { name: file.name }) : t("files.open", { name: file.name })}
      onPress={() => onOpen(file)}
      theme={theme}
    />
  );
}

/** What a section shows with nothing in it: a 16px icon and one 13px muted line, at the top, left-aligned. */
export function EmptyNote({ icon, text, theme }: { icon: string; text: string; theme: PluginTheme }) {
  const styles = useListStyles(theme);
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={16} color={theme.colors.foregroundMuted} />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}
