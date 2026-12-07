import { type AgentRef, type PluginAgentPanelProps, useAgent, useAgents, useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { threadStateRpc } from "../shared/rpc";
import { ArtifactsRow, ContextTab, useStreamFiles } from "./files";
import { GROUPS, GROUP_TITLES, type Group, type PullRequestLike, groupOf } from "../shared/status";
import { STREAM_LABEL, isCoordinator, isThreadOf } from "../shared/streams";

type Styles = ReturnType<typeof makeStyles>;
interface DaemonState {
  pullRequests: Readonly<Record<string, PullRequestLike | null>>;
  awaitingPermission: Readonly<Record<string, boolean>>;
}
const EMPTY_STATE: DaemonState = { pullRequests: {}, awaitingPermission: {} };

function makeStyles(theme: PluginTheme, compact: boolean) {
  return {
    screen: { flex: 1, backgroundColor: theme.colors.surface0 },
    body: { padding: compact ? 12 : 16, paddingBottom: 32 },
    heading: { color: theme.colors.foregroundMuted, fontSize: 13, marginTop: 12, marginBottom: 4 },
    groupHeader: { paddingVertical: 10, minHeight: 44, justifyContent: "center" as const, marginTop: 8 },
    groupTitle: { color: theme.colors.foregroundMuted, fontSize: 14 },
    row: { flexDirection: "row" as const, gap: 10, paddingVertical: 8, minHeight: 44 },
    ring: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, marginTop: 3 },
    main: { flex: 1, minWidth: 0 },
    title: { color: theme.colors.foreground, fontSize: 15 },
    summary: { color: theme.colors.foregroundMuted, fontSize: 13, marginTop: 2 },
    pr: { color: theme.colors.statusSuccess, fontSize: 13, marginTop: 6 },
    age: { color: theme.colors.foregroundMuted, fontSize: 13 },
    empty: { color: theme.colors.foregroundMuted, fontSize: 13, marginTop: 8 },
    tabs: { flexDirection: "row" as const, gap: 18, marginBottom: 8 },
    tab: { minHeight: 36, justifyContent: "center" as const, borderBottomWidth: 2, borderBottomColor: "transparent" },
    tabActive: { borderBottomColor: theme.colors.foreground },
    tabText: { color: theme.colors.foregroundMuted, fontSize: 14 },
    tabTextActive: { color: theme.colors.foreground },
  };
}

function ringColor(theme: PluginTheme, group: Group): string {
  switch (group) {
    case "ready":
    case "landing":
      return theme.colors.statusSuccess;
    case "waiting":
      return theme.colors.statusWarning;
    case "working":
      return theme.colors.accent;
    default:
      return theme.colors.foregroundMuted;
  }
}

function summaryOf(group: Group, pr: PullRequestLike | null, failed: boolean): string {
  const number = pr?.number ? `PR #${pr.number}` : "The pull request";
  switch (group) {
    case "ready":
      return `${number} is ready for review`;
    case "landing":
      return `${number} is approved`;
    case "waiting":
      return failed ? "Stopped with an error" : "Needs your approval";
    case "working":
      return "Working";
    case "resolved":
      return pr?.isMerged ? `${number} is merged` : "No activity for a week";
    default:
      return "Finished";
  }
}

function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / (60 * 24))}d`;
}

/**
 * Pull requests and pending permissions live on the daemon, not in the app's agent snapshots,
 * so the panel asks for them every 15 seconds.
 */
function useDaemonState(agentIds: readonly string[], workspaceIds: readonly string[]): DaemonState {
  const readState = useRpc(threadStateRpc);
  const query = useQuery({
    queryKey: ["streams", "thread-state", agentIds, workspaceIds],
    queryFn: () => readState({ agentIds: [...agentIds], workspaceIds: [...workspaceIds] }),
    refetchInterval: 15_000,
    enabled: agentIds.length > 0,
  });
  return query.data ?? EMPTY_STATE;
}

function ThreadRow(props: {
  reference: AgentRef;
  group: Group;
  pullRequests: DaemonState["pullRequests"];
  theme: PluginTheme;
  styles: Styles;
  onOpen: (agentId: string) => void;
}) {
  const { reference, group, pullRequests, theme, styles, onOpen } = props;
  const thread = useAgent(reference, (agent) => ({
    id: agent.id,
    title: agent.title,
    workspaceId: agent.workspaceId,
    failed: agent.status === "error" || agent.attentionReason === "error",
    lastActivityAt: agent.lastActivityAt,
  }));
  if (!thread) return null;
  const pr = pullRequests[thread.workspaceId] ?? null;
  const name = thread.title ?? thread.id;
  const summary = summaryOf(group, pr, thread.failed);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${summary}`}
      style={styles.row}
      onPress={() => onOpen(thread.id)}
    >
      <View style={[styles.ring, { borderColor: ringColor(theme, group) }]} />
      <View style={styles.main}>
        <Text style={styles.title} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.summary} numberOfLines={1}>
          {summary}
        </Text>
        {pr?.number && group !== "working" ? <Text style={styles.pr}>#{pr.number}</Text> : null}
      </View>
      <Text style={styles.age}>{ago(thread.lastActivityAt, Date.now())}</Text>
    </Pressable>
  );
}

export function ThreadsPanel({ theme, layout, params, navigation, workspaceId }: PluginAgentPanelProps) {
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<Group>>(() => new Set(["resolved"]));
  const [tab, setTab] = useState<"threads" | "context">("threads");
  const coordinator = useAgent(params.agentId, (agent) => ({
    id: agent.id,
    parentAgentId: agent.parentAgentId,
    labels: agent.labels,
  }));
  const where = (agent: Parameters<typeof isThreadOf>[0]) => coordinator !== null && isThreadOf(agent, coordinator);
  const byWorkspace = useAgents({ where, groupBy: (agent) => agent.workspaceId });
  const state = useDaemonState(
    byWorkspace.flatMap((group) => group.items.map((item) => item.id)),
    byWorkspace.map((group) => group.key),
  );
  const pullRequests = state.pullRequests;
  const groups = useAgents({
    where,
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (agent) =>
      groupOf(
        state.awaitingPermission[agent.id] ? { ...agent, attentionReason: "permission" } : agent,
        pullRequests[agent.workspaceId] ?? null,
        Date.now(),
      ),
  });
  const ordered = [...groups].sort((a, b) => GROUPS.indexOf(a.key as Group) - GROUPS.indexOf(b.key as Group));
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const files = useStreamFiles(coordinator?.labels[STREAM_LABEL]);

  if (!coordinator) return <View style={styles.screen} />;
  if (!isCoordinator(coordinator.labels)) {
    return (
      <View style={[styles.screen, styles.body]}>
        <Text style={styles.empty}>This agent does not coordinate a stream.</Text>
      </View>
    );
  }
  const toggle = (group: Group) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(group)) next.add(group);
      return next;
    });
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {(["threads", "context"] as const).map((name) => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === name }}
            style={[styles.tab, tab === name && styles.tabActive]}
            onPress={() => setTab(name)}
          >
            <Text style={[styles.tabText, tab === name && styles.tabTextActive]}>
              {name === "threads" ? "Threads" : "Context"}
            </Text>
          </Pressable>
        ))}
      </View>
      {tab === "context" ? (
        files.data ? (
          <ContextTab
            folder={files.data.folder}
            context={files.data.context}
            artifacts={files.data.artifacts}
            theme={theme}
            workspaceId={workspaceId}
          />
        ) : (
          <Text style={styles.empty}>
            {files.error ? `Could not read the stream folder: ${files.error.message}` : "Loading…"}
          </Text>
        )
      ) : null}
      {tab === "threads" ? (
        <>
          {files.data ? <ArtifactsRow files={files.data.artifacts} theme={theme} workspaceId={workspaceId} /> : null}
          <Text style={styles.heading}>
            {coordinator.labels[STREAM_LABEL]} · {total} {total === 1 ? "thread" : "threads"}
          </Text>
          {total === 0 ? (
            <Text style={styles.empty}>No threads yet. Send work in the chat and threads appear here.</Text>
          ) : null}
          {ordered.map(({ key, items }) => {
            const group = key as Group;
            const open = !collapsed.has(group);
            return (
              <View key={group}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={`${GROUP_TITLES[group]}, ${items.length}`}
                  style={styles.groupHeader}
                  onPress={() => toggle(group)}
                >
                  <Text style={styles.groupTitle}>
                    {GROUP_TITLES[group]} · {items.length} {open ? "⌄" : "›"}
                  </Text>
                </Pressable>
                {open
                  ? items.map((reference) => (
                      <ThreadRow
                        key={reference.key}
                        reference={reference}
                        group={group}
                        pullRequests={pullRequests}
                        theme={theme}
                        styles={styles}
                        onOpen={(agentId) => navigation?.openAgent({ agentId })}
                      />
                    ))
                  : null}
              </View>
            );
          })}
        </>
      ) : null}
    </ScrollView>
  );
}
