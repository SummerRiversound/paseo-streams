import {
  type AgentRef,
  type PluginClientContext,
  type PluginSidebarViewProps,
  type WorkspaceRef,
  useAgent,
  useAgents,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { type StreamRecord, streamsListRpc } from "../shared/rpc";
import type { Group } from "../shared/status";
import { streamTitle } from "../shared/streams";
import { ringColor, useStreamThreads } from "./stream-threads";
import { Chevron, Press, PulseDot } from "./motion";
import { openThread, streamPane } from "./navigate";
import { messages } from "./i18n";

type Styles = ReturnType<typeof makeStyles>;
type Navigation = PluginSidebarViewProps["navigation"];

function makeStyles(theme: PluginTheme) {
  return {
    list: { paddingTop: 8, paddingBottom: 16 },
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
    workspace: agent.workspace,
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
  // Like Open on the Streams screen: the coordinator chat with the Overview pane beside it, not a bare chat.
  const openStream = () => {
    if (!coordinator) return setOpen((value) => !value);
    streamPane(client.workspaceLayout(coordinator.workspace.id), coordinator.id);
    navigation.openWorkspace(coordinator.workspace);
    setOpen(true);
  };
  const waiting = ordered.find((entry) => entry.group === "waiting")?.items.length ?? 0;
  return (
    <View>
      {/* The chevron shows the threads; the name opens the stream's coordinator chat and Overview pane in one press. */}
      <View style={[styles.row, { paddingHorizontal: 0, gap: 0 }]}>
        <Press
          hoverStyle={styles.hover}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={t("sidebar.toggleThreads", { name: streamTitle(stream) })}
          style={[styles.row, { paddingLeft: 12, paddingRight: 6 }]}
          onPress={() => setOpen((value) => !value)}
        >
          <Chevron open={open} color={theme.colors.foregroundMuted} size={12} />
        </Press>
        <Press
          hoverStyle={styles.hover}
          accessibilityRole="button"
          accessibilityLabel={
            waiting
              ? t("sidebar.openCoordinatorWaiting", { name: streamTitle(stream), count: waiting })
              : t("sidebar.openCoordinator", { name: streamTitle(stream) })
          }
          style={[styles.row, { flex: 1, paddingLeft: 2 }, coordinator && activeKey === coordinator.ref.key && styles.selected]}
          onPress={openStream}
        >
          <Text style={styles.label} numberOfLines={1}>
            {streamTitle(stream)}
          </Text>
          {waiting ? <WaitingBadge count={waiting} theme={theme} styles={styles} /> : null}
        </Press>
      </View>
      {open && coordinator ? (
        <>
          <Press
            hoverStyle={styles.hover}
            accessibilityRole="button"
            accessibilityLabel={t("sidebar.openCoordinator", { name: streamTitle(stream) })}
            style={[styles.row, { paddingLeft: 32 }, activeKey === coordinator.ref.key && styles.selected]}
            onPress={openStream}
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

export function makeStreamsSidebarView(client: PluginClientContext) {
  return function StreamsSidebarView({ theme, navigation, active }: PluginSidebarViewProps) {
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const { t } = useTranslation(messages);
    const list = useRpc(streamsListRpc);
    const streams = useQuery({ queryKey: ["streams", "list"], queryFn: () => list({}), refetchInterval: 30_000 });
    // Workspaces stay in Paseo's own sidebar, with its filters, badges and pins; this view lists streams only.
    // Hosts before 0.21 have no sidebar view controller, so the way back is Settings → Sidebar there.
    const views = client.sidebarView as PluginClientContext["sidebarView"] | undefined;
    const activeKey = active.agent?.key ?? null;
    return (
      <ScrollView contentContainerStyle={styles.list}>
        {views ? (
          <Press
            hoverStyle={styles.hover}
            accessibilityRole="button"
            accessibilityLabel={t("sidebar.showWorkspaces")}
            style={styles.row}
            onPress={() => void views.selectDefault()}
          >
            <Icon name="ArrowLeft" size={12} color={theme.colors.foregroundMuted} />
            <Text style={[styles.label, { color: theme.colors.foregroundMuted }]}>{t("sidebar.workspaces")}</Text>
          </Press>
        ) : null}
        {streams.error ? (
          <Text style={[styles.secondary, { paddingHorizontal: 12 }]}>{t("sidebar.readError")}</Text>
        ) : null}
        {streams.data && streams.data.streams.length === 0 ? (
          <Text style={[styles.secondary, { paddingHorizontal: 12, paddingTop: 8 }]}>{t("sidebar.empty")}</Text>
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
      </ScrollView>
    );
  };
}
