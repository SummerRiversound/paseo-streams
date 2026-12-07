import {
  type AgentRef,
  type PluginClientContext,
  type PluginSidebarViewProps,
  type WorkspaceRef,
  useAgent,
  useAgents,
  useRpc,
  useTranslation,
  useWorkspace,
  useWorkspaces,
} from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { type StreamRecord, streamsListRpc } from "../shared/rpc";
import type { Group } from "../shared/status";
import { STREAM_LABEL } from "../shared/streams";
import { ringColor, useStreamThreads, useWaitingCount } from "./stream-threads";
import { Chevron, Press, PulseDot } from "./motion";
import { openThread } from "./navigate";
import { messages } from "./i18n";

type Styles = ReturnType<typeof makeStyles>;
type Navigation = PluginSidebarViewProps["navigation"];

/** Paseo's workspace indicators, in the order its own sidebar groups them. */
const INDICATORS = ["needs_input", "failed", "attention", "running", "done"];

function makeStyles(theme: PluginTheme) {
  return {
    list: { paddingBottom: 16 },
    section: {
      color: theme.colors.foregroundMuted,
      fontSize: 11,
      paddingHorizontal: 12,
      paddingTop: 14,
      paddingBottom: 4,
    },
    row: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, minHeight: 28, paddingHorizontal: 12 },
    selected: { backgroundColor: theme.colors.surface2, borderRadius: 6 },
    hover: { backgroundColor: theme.colors.surface1, borderRadius: 6 },
    label: { color: theme.colors.foreground, fontSize: 12, lineHeight: 16, flex: 1 },
    secondary: { color: theme.colors.foregroundMuted, fontSize: 11 },
    group: { color: theme.colors.foregroundMuted, fontSize: 11, paddingLeft: 32, paddingTop: 6 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    ring: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5 },
    count: { color: theme.colors.statusWarning, fontSize: 11 },
  };
}

function WaitingBadge({ count, theme, styles }: { count: number; theme: PluginTheme; styles: Styles }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <PulseDot color={theme.colors.statusWarning} size={6} />
      <Text style={styles.count}>{count}</Text>
    </View>
  );
}

function ThreadItem(props: {
  reference: AgentRef;
  group: Group;
  theme: PluginTheme;
  styles: Styles;
  onOpen: (reference: AgentRef, workspace: WorkspaceRef) => void;
  activeKey: string | null;
}) {
  const { reference, group, theme, styles, onOpen, activeKey } = props;
  const { t } = useTranslation(messages);
  const thread = useAgent(reference, (agent) => ({ title: agent.title ?? agent.id, workspace: agent.workspace }));
  if (thread === null) return null;
  return (
    <Press
      hoverStyle={styles.hover}
      accessibilityRole="button"
      accessibilityLabel={t("sidebar.openThread", { title: thread.title, group: t(`group.${group}`) })}
      style={[styles.row, { paddingLeft: 40 }, activeKey === reference.key && styles.selected]}
      onPress={() => onOpen(reference, thread.workspace)}
    >
      <View style={[styles.ring, { borderColor: ringColor(theme, group) }]} />
      <Text style={styles.label} numberOfLines={1}>
        {thread.title}
      </Text>
    </Press>
  );
}

function StreamItem(props: {
  client: PluginClientContext;
  stream: StreamRecord;
  theme: PluginTheme;
  styles: Styles;
  navigation: Navigation;
  activeKey: string | null;
}) {
  const { client, stream, theme, styles, navigation, activeKey } = props;
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  // The view spans hosts, so a bare agent id does not resolve here; look up the coordinator's ref first.
  const [coordinatorRef] = useAgents({ where: (agent) => agent.id === stream.coordinatorId });
  const coordinator = useAgent(coordinatorRef ?? "", (agent) => ({
    ref: agent.ref,
    id: agent.id,
    parentAgentId: agent.parentAgentId,
    labels: agent.labels,
  }));
  const { ordered } = useStreamThreads(coordinator);
  // Same place as the Threads panel opens it: beside the Threads list, or the thread's own worktree workspace.
  const openThreadItem = (reference: AgentRef, workspace: WorkspaceRef) => {
    if (stream.workspaceId && stream.coordinatorId && workspace.id === stream.workspaceId) {
      openThread(client, undefined, {
        threadId: reference.id,
        threadWorkspaceId: workspace.id,
        coordinatorId: stream.coordinatorId,
        coordinatorWorkspaceId: stream.workspaceId,
      });
      navigation.openWorkspace(workspace);
    } else navigation.openAgent(reference);
  };
  const waiting = ordered.find((entry) => entry.group === "waiting")?.items.length ?? 0;
  return (
    <View>
      <Press
        hoverStyle={styles.hover}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={waiting ? t("sidebar.streamWaiting", { name: stream.name, count: waiting }) : t("sidebar.stream", { name: stream.name })}
        style={styles.row}
        onPress={() => setOpen((value) => !value)}
      >
        <Chevron open={open} color={theme.colors.foregroundMuted} size={12} />
        <Text style={styles.label} numberOfLines={1}>
          {stream.name}
        </Text>
        {waiting ? <WaitingBadge count={waiting} theme={theme} styles={styles} /> : null}
      </Press>
      {open && coordinator ? (
        <>
          <Press
            hoverStyle={styles.hover}
            accessibilityRole="button"
            accessibilityLabel={t("sidebar.openCoordinator", { name: stream.name })}
            style={[styles.row, { paddingLeft: 32 }, activeKey === coordinator.ref.key && styles.selected]}
            onPress={() => navigation.openAgent(coordinator.ref)}
          >
            <View style={[styles.dot, { backgroundColor: theme.colors.accent }]} />
            <Text style={styles.label}>{t("coordinator")}</Text>
          </Press>
          {ordered.map(({ group, items }) => (
            <View key={group}>
              <Text style={styles.group}>
                {t(`group.${group}`).toUpperCase()} · {items.length}
              </Text>
              {items.map((reference) => (
                <ThreadItem
                  key={reference.key}
                  reference={reference}
                  group={group}
                  theme={theme}
                  styles={styles}
                  onOpen={openThreadItem}
                  activeKey={activeKey}
                />
              ))}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

function WorkspaceItem(props: {
  reference: WorkspaceRef;
  theme: PluginTheme;
  styles: Styles;
  navigation: Navigation;
  active: boolean;
}) {
  const { reference, theme, styles, navigation, active } = props;
  const { t } = useTranslation(messages);
  const workspace = useWorkspace(reference, (item) => ({
    title: item.title ?? item.name,
    project: item.projectDisplayName,
    indicator: item.indicator,
  }));
  if (!workspace) return null;
  const color =
    workspace.indicator === "needs_input"
      ? theme.colors.statusWarning
      : workspace.indicator === "failed"
        ? theme.colors.statusDanger
        : workspace.indicator === "running"
          ? theme.colors.accent
          : theme.colors.statusSuccess;
  return (
    <Press
      hoverStyle={styles.hover}
      accessibilityRole="button"
      accessibilityLabel={t("sidebar.openWorkspace", { name: workspace.title ?? "" })}
      style={[styles.row, active && styles.selected]}
      onPress={() => navigation.openWorkspace(reference)}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.label} numberOfLines={1}>
        {workspace.title}
      </Text>
      <Text style={styles.secondary} numberOfLines={1}>
        {workspace.project}
      </Text>
    </Press>
  );
}

export function makeStreamsSidebarView(client: PluginClientContext) {
  return function StreamsSidebarView({ theme, navigation, active }: PluginSidebarViewProps) {
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const { t } = useTranslation(messages);
    const list = useRpc(streamsListRpc);
    const streams = useQuery({ queryKey: ["streams", "list"], queryFn: () => list({}), refetchInterval: 30_000 });
    const waiting = useWaitingCount();
    // Coordinators and threads already show under STREAMS, so their workspaces leave the list below,
    // as a Claude project's sessions stay out of its plain session list.
    const streamWorkspaces = useAgents({
      where: (agent) => Boolean(agent.labels[STREAM_LABEL]),
      groupBy: (agent) => agent.workspace.key,
    });
    const hidden = new Set(streamWorkspaces.map((group) => group.key));
    const workspaces = useWorkspaces({
      where: (workspace) => !workspace.background && !hidden.has(workspace.ref.key),
      orderBy: ["statusEnteredAt", "desc"],
      groupBy: (workspace) => ({ key: workspace.indicator, title: workspace.indicatorLabel ?? undefined }),
    });
    const groups = [...workspaces].sort((a, b) => INDICATORS.indexOf(a.key) - INDICATORS.indexOf(b.key));
    const activeKey = active.agent?.key ?? null;
    return (
      <ScrollView contentContainerStyle={styles.list}>
        <Press
          hoverStyle={styles.hover}
          accessibilityRole="button"
          accessibilityLabel={waiting ? t("sidebar.allStreamsWaiting", { count: waiting }) : t("sidebar.allStreamsLabel")}
          style={styles.row}
          onPress={() => client.openScreen({ screenId: "streams" })}
        >
          <Text style={[styles.section, { paddingHorizontal: 0, flex: 1 }]}>{t("streams").toUpperCase()}</Text>
          {waiting ? <WaitingBadge count={waiting} theme={theme} styles={styles} /> : null}
        </Press>
        {streams.error ? (
          <Text style={[styles.secondary, { paddingHorizontal: 12 }]}>{t("sidebar.readError")}</Text>
        ) : null}
        {(streams.data?.streams ?? []).map((stream) => (
          <StreamItem
            client={client}
            key={stream.name}
            stream={stream}
            theme={theme}
            styles={styles}
            navigation={navigation}
            activeKey={activeKey}
          />
        ))}
        {groups.map((group) => (
          <View key={group.key}>
            <Text style={styles.section}>{(group.title ?? group.key).toUpperCase()}</Text>
            {group.items.map((reference) => (
              <WorkspaceItem
                key={reference.key}
                reference={reference}
                theme={theme}
                styles={styles}
                navigation={navigation}
                active={active.workspace?.key === reference.key}
              />
            ))}
          </View>
        ))}
      </ScrollView>
    );
  };
}
