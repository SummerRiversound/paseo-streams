import { type AgentRef, type PluginAgentPanelProps, useAgent, useWorkspaceLayout } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { ArtifactsRow, ContextTab, useStreamFiles } from "./files";
import { GROUP_TITLES, type Group, type PullRequestLike } from "../shared/status";
import { type DaemonState, ringColor, useStreamThreads } from "./stream-threads";
import { STREAM_LABEL, isCoordinator } from "../shared/streams";
import { Chevron, FadeIn, FlashOnChange, Press } from "./motion";

type Styles = ReturnType<typeof makeStyles>;

function makeStyles(theme: PluginTheme, compact: boolean) {
  return {
    screen: { flex: 1, backgroundColor: theme.colors.surface0 },
    body: { padding: compact ? 12 : 16, paddingBottom: 32 },
    heading: { color: theme.colors.foregroundMuted, fontSize: 13, marginTop: 12, marginBottom: 4 },
    groupHeader: { paddingVertical: 10, minHeight: 44, justifyContent: "center" as const, marginTop: 8 },
    groupTitle: { color: theme.colors.foregroundMuted, fontSize: 14 },
    row: {
      flexDirection: "row" as const,
      gap: 10,
      paddingVertical: 8,
      paddingHorizontal: 8,
      marginHorizontal: -8,
      borderRadius: 8,
      minHeight: 44,
    },
    rowHover: { backgroundColor: theme.colors.surface1 },
    groupRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6 },
    ring: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, marginTop: 3 },
    main: { flex: 1, minWidth: 0 },
    title: { color: theme.colors.foreground, fontSize: 15 },
    summary: { color: theme.colors.foregroundMuted, fontSize: 13, marginTop: 2 },
    pr: { color: theme.colors.statusSuccess, fontSize: 13 },
    branch: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, marginTop: 6 },
    // The tree line from the status ring down to the pull request, as Claude Projects draws it.
    tree: {
      position: "absolute" as const,
      left: 14,
      top: 22,
      bottom: 14,
      width: 10,
      borderLeftWidth: 1,
      borderBottomWidth: 1,
      borderBottomLeftRadius: 4,
      borderColor: theme.colors.border,
    },
    ringDot: { width: 4, height: 4, borderRadius: 2, alignSelf: "center" as const, marginTop: 3 },
    age: { color: theme.colors.foregroundMuted, fontSize: 13 },
    empty: { color: theme.colors.foregroundMuted, fontSize: 13, marginTop: 8 },
    tabs: { flexDirection: "row" as const, gap: 18, marginBottom: 8 },
    tab: { minHeight: 36, justifyContent: "center" as const, borderBottomWidth: 2, borderBottomColor: "transparent" },
    tabActive: { borderBottomColor: theme.colors.foreground },
    tabText: { color: theme.colors.foregroundMuted, fontSize: 14 },
    tabTextActive: { color: theme.colors.foreground },
  };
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

function ThreadRow(props: {
  reference: AgentRef;
  group: Group;
  pullRequests: DaemonState["pullRequests"];
  theme: PluginTheme;
  styles: Styles;
  onOpen: (agentId: string, workspaceId: string) => void;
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
    <FadeIn>
      <FlashOnChange id={thread.id} value={group} color={ringColor(theme, group)}>
        <Press
          accessibilityRole="button"
          accessibilityLabel={`${name}, ${summary}`}
          style={styles.row}
          hoverStyle={styles.rowHover}
          pressScale={0.985}
          onPress={() => onOpen(thread.id, thread.workspaceId)}
        >
          <StatusMark group={group} theme={theme} styles={styles} />
          {pr?.number && group !== "working" ? <View style={styles.tree} /> : null}
          <View style={styles.main}>
            <Text style={styles.title} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.summary} numberOfLines={1}>
              {summary}
            </Text>
            {pr?.number && group !== "working" ? (
              <View style={styles.branch}>
                <Icon name="GitPullRequest" size={14} color={theme.colors.statusSuccess} />
                <Text style={styles.pr}>#{pr.number}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.age}>{ago(thread.lastActivityAt, Date.now())}</Text>
        </Press>
      </FlashOnChange>
    </FadeIn>
  );
}

/** A spinner while a thread works; otherwise a ring, filled with a dot when its pull request needs you. */
function StatusMark({ group, theme, styles }: { group: Group; theme: PluginTheme; styles: Styles }) {
  if (group === "working")
    return (
      <ActivityIndicator size="small" color={theme.colors.accent} style={{ width: 14, height: 14, marginTop: 3 }} />
    );
  const color = ringColor(theme, group);
  return (
    <View style={[styles.ring, { borderColor: color }]}>
      {group === "ready" || group === "landing" ? <View style={[styles.ringDot, { backgroundColor: color }]} /> : null}
    </View>
  );
}

export function ThreadsPanel({ theme, layout, params, navigation, workspaceId, tab: panelTab }: PluginAgentPanelProps) {
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  // Like Claude Projects, a thread opens beside the list in this pane and the coordinator chat stays visible.
  // Paseo shows only this workspace's agents in its tabs, so a thread working elsewhere (a repository
  // worktree) opens in its own workspace instead.
  const openThread = (agentId: string, threadWorkspaceId: string) => {
    const pane = workspaceLayout.get().tabs.find((entry) => entry.id === panelTab.id)?.paneId ?? null;
    if (threadWorkspaceId !== workspaceId || !pane) {
      navigation?.openAgent({ agentId });
      return;
    }
    const opened = workspaceLayout.open(
      { panelId: "paseo/agent", params: { agentId } },
      { placement: { type: "pane", paneId: pane } },
    );
    if (opened.paneId !== pane) workspaceLayout.move(opened.tabId, { type: "pane", paneId: pane });
  };
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<Group>>(() => new Set(["resolved"]));
  const [tab, setTab] = useState<"threads" | "context">("threads");
  const coordinator = useAgent(params.agentId, (agent) => ({
    id: agent.id,
    parentAgentId: agent.parentAgentId,
    labels: agent.labels,
  }));
  const { ordered, total, pullRequests } = useStreamThreads(coordinator);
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
          <Press
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === name }}
            style={[styles.tab, tab === name && styles.tabActive]}
            onPress={() => setTab(name)}
          >
            <Text style={[styles.tabText, tab === name && styles.tabTextActive]}>
              {name === "threads" ? "Threads" : "Context"}
            </Text>
          </Press>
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
          {ordered.map(({ group, items }) => {
            const open = !collapsed.has(group);
            return (
              <View key={group}>
                <Press
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={`${GROUP_TITLES[group]}, ${items.length}`}
                  style={styles.groupHeader}
                  onPress={() => toggle(group)}
                >
                  <View style={styles.groupRow}>
                    <Text style={styles.groupTitle}>
                      {GROUP_TITLES[group]} · {items.length}
                    </Text>
                    <Chevron open={open} color={theme.colors.foregroundMuted} />
                  </View>
                </Press>
                {open
                  ? items.map((reference) => (
                      <ThreadRow
                        key={reference.key}
                        reference={reference}
                        group={group}
                        pullRequests={pullRequests}
                        theme={theme}
                        styles={styles}
                        onOpen={openThread}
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
