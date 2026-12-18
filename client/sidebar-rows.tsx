import { type AgentRef, type PluginClientContext, type PluginSidebarViewProps, type WorkspaceRef, useAgent, usePaseo, useTranslation } from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useState } from "react";
import { type StyleProp, Text, View, type ViewStyle } from "react-native";
import type { StreamRecord } from "../shared/rpc";
import { type Group, type PullRequestLike, RESOLUTION_KEY, agoParts } from "../shared/status";
import { STREAM_LABEL } from "../shared/streams";
import { ringColor } from "./stream-threads";
import { Press, PulseDot } from "./motion";
import { EmbeddedChat, goToStream, openThread } from "./navigate";
import { messages } from "./i18n";

export type Styles = ReturnType<typeof makeStyles>;
export type Navigation = PluginSidebarViewProps["navigation"];

/** Groups and sections the sidebar shows folded until opened. */
export const COLLAPSED: readonly string[] = ["idle", "resolved", "done"];

export function makeStyles(theme: PluginTheme) {
  const c = theme.colors;
  const center = { flexDirection: "row" as const, alignItems: "center" as const };
  return {
    list: { paddingTop: 8, paddingBottom: 16 },
    back: { ...center, gap: 8, height: 30, paddingHorizontal: 16 },
    separator: { height: 1, backgroundColor: c.border, marginVertical: 6, marginHorizontal: 16 },
    tabs: { flexDirection: "row" as const, backgroundColor: c.surface1, borderRadius: 8, padding: 2, gap: 2, marginHorizontal: 12, marginBottom: 8 },
    tab: { flex: 1, alignItems: "center" as const, paddingVertical: 4, borderRadius: 6 },
    note: { color: c.foregroundMuted, fontSize: 12, paddingHorizontal: 16, paddingTop: 8 },
    streamRow: { ...center, height: 32, marginHorizontal: 8, borderRadius: 7 },
    chevron: { height: 32, justifyContent: "center" as const, paddingHorizontal: 8, borderRadius: 7 },
    streamName: { ...center, flex: 1, height: 32, gap: 8, paddingRight: 8, borderRadius: 7 },
    name: { color: c.foreground, fontSize: 14, fontWeight: "600" as const, flex: 1 },
    waiting: { color: c.statusWarning, fontSize: 12, fontVariant: ["tabular-nums" as const] },
    bar: { flexDirection: "row" as const, height: 3, borderRadius: 2, gap: 1, overflow: "hidden" as const, marginLeft: 38, marginRight: 16, marginBottom: 4 },
    guide: { position: "absolute" as const, left: 28, top: 15, bottom: 0, width: 1, backgroundColor: c.border },
    coordinator: { ...center, gap: 8, height: 30, marginHorizontal: 8, paddingLeft: 20, borderRadius: 7 },
    coordinatorLabel: { color: c.foreground, fontSize: 13, fontWeight: "500" as const },
    groupRow: { ...center, gap: 4, height: 24, marginTop: 10, paddingLeft: 52, paddingRight: 16 },
    groupName: { color: c.foregroundMuted, fontSize: 12, fontWeight: "500" as const, flex: 1 },
    groupCount: { color: c.foregroundMuted, fontSize: 12, fontVariant: ["tabular-nums" as const] },
    thread: { ...center, gap: 8, height: 30, marginHorizontal: 8, paddingLeft: 36, paddingRight: 8, borderRadius: 7 },
    threadTwo: { flexDirection: "row" as const, alignItems: "flex-start" as const, gap: 8, paddingVertical: 5, marginHorizontal: 8, paddingLeft: 8, paddingRight: 8, borderRadius: 7 },
    title: { color: c.foreground, fontSize: 13, flex: 1 },
    meta: { color: c.foregroundMuted, fontSize: 12, fontVariant: ["tabular-nums" as const], maxWidth: 72 },
    subline: { color: c.foregroundMuted, fontSize: 12, fontVariant: ["tabular-nums" as const] },
    mark: { width: 12, alignItems: "center" as const },
    dot: { width: 8, height: 8, borderRadius: 4 },
    section: { ...center, gap: 8, height: 30, marginTop: 14, paddingHorizontal: 16 },
    sectionName: { color: c.foreground, fontSize: 13, fontWeight: "500" as const, flex: 1 },
    chip: { backgroundColor: c.surface2, borderRadius: 4, paddingHorizontal: 5 },
    chipText: { color: c.foregroundMuted, fontSize: 11, fontVariant: ["tabular-nums" as const] },
    hover: { backgroundColor: c.surface1 },
    selected: { backgroundColor: c.surface2 },
  };
}

/**
 * In place on the Streams screen, as a thread pressed there opens. Apps without the embedded chat open it
 * beside the Threads list, or in the thread's own worktree workspace.
 */
export function openStreamThread(
  client: PluginClientContext,
  navigation: Navigation,
  stream: StreamRecord | undefined,
  reference: AgentRef,
  workspace: WorkspaceRef,
) {
  if (EmbeddedChat && stream) goToStream(client, stream.name, reference.id);
  else if (stream?.workspaceId && stream.coordinatorId && workspace.id === stream.workspaceId) {
    openThread(client, undefined, {
      threadId: reference.id,
      threadWorkspaceId: workspace.id,
      coordinatorId: stream.coordinatorId,
      coordinatorWorkspaceId: stream.workspaceId,
    });
    navigation.openWorkspace(workspace);
  } else navigation.openAgent(reference);
}

/** A thread's group mark; `color` replaces its colour (`statusDanger` for a thread that errored). */
export function Mark({ group, theme, styles, color }: { group: Group; theme: PluginTheme; styles: Styles; color?: string }) {
  const c = theme.colors;
  return (
    <View style={styles.mark}>
      {group === "waiting" ? (
        <PulseDot color={color ?? c.statusWarning} size={8} />
      ) : group === "landing" ? (
        <Icon name="GitMerge" size={12} color={color ?? c.statusSuccess} />
      ) : group === "resolved" ? (
        <Icon name="CircleCheck" size={12} color={color ?? c.foregroundMuted} />
      ) : (
        <View style={[styles.dot, { backgroundColor: color ?? ringColor(theme, group) }]} />
      )}
    </View>
  );
}

/** Mark resolved, or Reopen for a resolved thread, as the thread menu does; `style` shows its label beside the icon. */
export function ResolveButton(props: { reference: AgentRef; resolved: boolean; theme: PluginTheme; style?: StyleProp<ViewStyle> }) {
  const { reference, resolved, theme, style } = props;
  const { t } = useTranslation(messages);
  const paseo = usePaseo();
  const toast = useToast();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={t(resolved ? "chrome.reopen" : "chrome.markResolved")}
      hitSlop={6}
      style={style}
      onPress={() =>
        void paseo.agents
          .ref(reference)
          .setMetadata({ [RESOLUTION_KEY]: resolved ? "open" : "resolved" })
          .catch((error: Error) => toast.error(t("sidebar.resolveFailed", { message: error.message })))
      }
    >
      <Icon name={resolved ? "RotateCcw" : "CircleCheck"} size={14} color={theme.colors.foregroundMuted} />
      {style ? <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>{t(resolved ? "chrome.reopen" : "chrome.markResolved")}</Text> : null}
    </Press>
  );
}

/** One thread with its status mark; in the By status view its stream's name takes the time's place. */
export function ThreadRow(props: {
  reference: AgentRef;
  group: Group;
  theme: PluginTheme;
  styles: Styles;
  /** The thread the Streams screen shows, or the active tab's agent elsewhere. */
  selected: boolean;
  pullRequests: Readonly<Record<string, PullRequestLike | null>>;
  onOpen: (reference: AgentRef, workspace: WorkspaceRef, stream: string | undefined) => void;
  /** Stream titles by name; set in the By status view. */
  streamTitles?: ReadonlyMap<string, string>;
}) {
  const { reference, group, theme, styles, selected, pullRequests, onOpen, streamTitles } = props;
  const { t } = useTranslation(messages);
  const [hovered, setHovered] = useState(false);
  const thread = useAgent(reference, (agent) => ({
    title: agent.title ?? agent.id,
    workspace: agent.workspace,
    at: agent.lastActivityAt,
    stream: agent.labels[STREAM_LABEL],
  }));
  if (thread === null) return null;
  const age = agoParts(Date.now() - Date.parse(thread.at));
  const ageText = t(`age.${age.unit}`, { n: age.n });
  const number = pullRequests[thread.workspace.id]?.number;
  const byStatus = streamTitles !== undefined;
  const streamName = streamTitles?.get(thread.stream ?? "") ?? "";
  const twoLines = byStatus && group === "waiting";
  const title = (
    <Text
      style={[
        styles.title,
        (group === "idle" || group === "resolved") && { color: theme.colors.foregroundMuted },
        selected && { fontWeight: "500" },
      ]}
      numberOfLines={1}
    >
      {thread.title}
    </Text>
  );
  return (
    <Press
      hoverStyle={styles.hover}
      pressScale={1}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      accessibilityRole="button"
      accessibilityLabel={t("sidebar.openThread", { title: thread.title, group: t(`group.${group}`) })}
      style={[twoLines ? styles.threadTwo : styles.thread, byStatus && !twoLines && { paddingLeft: 8 }, selected && styles.selected]}
      onPress={() => onOpen(reference, thread.workspace, thread.stream)}
    >
      <View style={twoLines ? { height: 18, justifyContent: "center" } : null}>
        <Mark group={group} theme={theme} styles={styles} />
      </View>
      {twoLines ? (
        <View style={{ flex: 1 }}>
          {title}
          <Text style={styles.subline} numberOfLines={1}>
            {`${streamName} · ${ageText}`}
          </Text>
        </View>
      ) : (
        title
      )}
      {twoLines ? null : hovered ? (
        <ResolveButton reference={reference} resolved={group === "resolved"} theme={theme} />
      ) : (
        <Text style={styles.meta} numberOfLines={1}>
          {byStatus ? streamName : number ? `#${number}` : ageText}
        </Text>
      )}
    </Press>
  );
}
