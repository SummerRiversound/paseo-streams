import {
  type AgentRef,
  type PluginAgentPanelProps,
  type PluginClientContext,
  useAgent,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { streamsListRpc } from "../shared/rpc";
import { Icon, TextInput, WorkspaceRowBadge } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { ArtifactsRow, ContextTab, useStreamFiles } from "./files";
import { type Group, type PullRequestLike, agoParts, resolutionOf } from "../shared/status";
import { type DaemonState, ringColor, useStreamThreads } from "./stream-threads";
import { STREAM_LABEL, isCoordinator, streamTitle } from "../shared/streams";
import { Chevron, FadeIn, FlashOnChange, Press } from "./motion";
import { openInbox, openThread } from "./navigate";
import { type Translate, messages } from "./i18n";
import { InboxCards, useInbox } from "./inbox";
import type { InboxItem } from "../shared/inbox";

type Styles = ReturnType<typeof makeStyles>;

function makeStyles(theme: PluginTheme, compact: boolean) {
  return {
    screen: { flex: 1, backgroundColor: theme.colors.surface0 },
    body: { padding: compact ? 12 : 16, paddingBottom: 32 },
    heading: { marginTop: 12, marginBottom: 4 },
    headingText: { color: theme.colors.foregroundMuted, fontSize: 13 },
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
    tabs: { flexDirection: "row" as const, alignItems: "center" as const, gap: 18, marginBottom: 8 },
    tools: { flexDirection: "row" as const, gap: 4, marginLeft: "auto" as const },
    tool: { width: 32, height: 32, borderRadius: 8, alignItems: "center" as const, justifyContent: "center" as const },
    toolOn: { backgroundColor: theme.colors.surface2 },
    search: {
      minHeight: 36,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
      color: theme.colors.foreground,
      fontSize: 13,
      marginBottom: 8,
    },
    chips: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6, marginBottom: 8 },
    chip: { paddingHorizontal: 10, minHeight: 28, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, justifyContent: "center" as const },
    chipOn: { backgroundColor: theme.colors.surface2, borderColor: theme.colors.foregroundMuted },
    chipText: { color: theme.colors.foreground, fontSize: 12 },
    tab: { minHeight: 36, justifyContent: "center" as const, borderBottomWidth: 2, borderBottomColor: "transparent" },
    tabActive: { borderBottomColor: theme.colors.foreground },
    tabText: { color: theme.colors.foregroundMuted, fontSize: 14 },
    tabTextActive: { color: theme.colors.foreground },
  };
}

function summaryOf(t: Translate, group: Group, pr: PullRequestLike | null, failed: boolean, markedResolved: boolean): string {
  const number = pr?.number;
  switch (group) {
    case "ready":
      return number ? t("summary.readyNumber", { number }) : t("summary.ready");
    case "landing":
      return number ? t("summary.landingNumber", { number }) : t("summary.landing");
    case "waiting":
      return failed ? t("summary.failed") : t("summary.approval");
    case "working":
      return t("summary.working");
    case "resolved":
      if (markedResolved) return t("summary.markedResolved");
      if (!pr?.isMerged) return t("summary.stale");
      return number ? t("summary.mergedNumber", { number }) : t("summary.merged");
    default:
      return t("summary.finished");
  }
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
  const { t } = useTranslation(messages);
  const thread = useAgent(reference, (agent) => ({
    id: agent.id,
    title: agent.title,
    workspaceId: agent.workspaceId,
    failed: agent.status === "error" || agent.attentionReason === "error",
    lastActivityAt: agent.lastActivityAt,
    markedResolved: resolutionOf(agent.metadata) === "resolved",
  }));
  if (!thread) return null;
  const pr = pullRequests[thread.workspaceId] ?? null;
  const name = thread.title ?? thread.id;
  const summary = summaryOf(t, group, pr, thread.failed, thread.markedResolved);
  const age = agoParts(Date.now() - Date.parse(thread.lastActivityAt));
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
          <Text style={styles.age}>{t(`age.${age.unit}`, { n: age.n })}</Text>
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

/** A stream's threads under collapsible group headings, Resolved collapsed at first. */
export function ThreadGroups(props: {
  ordered: readonly { group: Group; items: readonly AgentRef[] }[];
  pullRequests: DaemonState["pullRequests"];
  theme: PluginTheme;
  compact: boolean;
  onOpen: (agentId: string, workspaceId: string) => void;
}) {
  const { ordered, pullRequests, theme, compact, onOpen } = props;
  const styles = useMemo(() => makeStyles(theme, compact), [theme, compact]);
  const { t } = useTranslation(messages);
  const [collapsed, setCollapsed] = useState<ReadonlySet<Group>>(() => new Set(["resolved"]));
  const toggle = (group: Group) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(group)) next.add(group);
      return next;
    });
  return (
    <>
      {ordered.map(({ group, items }) => {
        const open = !collapsed.has(group);
        return (
          <View key={group}>
            <Press
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${t(`group.${group}`)}, ${items.length}`}
              style={styles.groupHeader}
              onPress={() => toggle(group)}
            >
              <View style={styles.groupRow}>
                <Text style={styles.groupTitle}>
                  {t(`group.${group}`)} · {items.length}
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
                    onOpen={onOpen}
                  />
                ))
              : null}
          </View>
        );
      })}
    </>
  );
}

export function makeThreadsPanel(client: PluginClientContext) {
  return function ThreadsPanel({ theme, layout, params, navigation, workspaceId }: PluginAgentPanelProps) {
    const openRow = (agentId: string, threadWorkspaceId: string) =>
      openThread(client, navigation, {
        threadId: agentId,
        threadWorkspaceId,
        coordinatorId: params.agentId,
        coordinatorWorkspaceId: workspaceId,
      });
    const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
    const { t } = useTranslation(messages);
    const [tab, setTab] = useState<"inbox" | "threads" | "context">("inbox");
    const [searchOpen, setSearchOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [filterOpen, setFilterOpen] = useState(false);
    // null shows every group, as Claude's filter starts.
    const [onlyGroup, setOnlyGroup] = useState<Group | null>(null);
    const coordinator = useAgent(params.agentId, (agent) => ({
      id: agent.id,
      parentAgentId: agent.parentAgentId,
      labels: agent.labels,
    }));
    const { ordered: allGroups, total, pullRequests } = useStreamThreads(coordinator, searchOpen ? search : "");
    const ordered = onlyGroup ? allGroups.filter((entry) => entry.group === onlyGroup) : allGroups;
    const files = useStreamFiles(coordinator?.labels[STREAM_LABEL]);
    const listStreams = useRpc(streamsListRpc);
    const streams = useQuery({ queryKey: ["streams", "list"], queryFn: () => listStreams({}) });
    const slug = coordinator?.labels[STREAM_LABEL] ?? "";
    const record = streams.data?.streams.find((stream) => stream.name === slug);
    const inbox = useInbox(slug);
    const openItemAgent = (item: InboxItem) => {
      // The coordinator's chat is already beside this pane.
      if (item.agentId !== params.agentId) openRow(item.agentId, item.agentWorkspaceId);
    };

    if (!coordinator) return <View style={styles.screen} />;
    if (!isCoordinator(coordinator.labels)) {
      return (
        <View style={[styles.screen, styles.body]}>
          <Text style={styles.empty}>{t("panel.notCoordinator")}</Text>
        </View>
      );
    }
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {(["inbox", "threads", "context"] as const).map((name) => (
            <Press
              key={name}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === name }}
              style={[styles.tab, tab === name && styles.tabActive]}
              onPress={() => setTab(name)}
            >
              <Text style={[styles.tabText, tab === name && styles.tabTextActive]}>
                {name === "inbox"
                  ? inbox.items.length > 0
                    ? t("inbox.tabCount", { count: inbox.items.length })
                    : t("inbox.tab")
                  : name === "threads"
                    ? t("threads")
                    : t("context")}
              </Text>
            </Press>
          ))}
          {tab === "inbox" ? (
            <View style={styles.tools}>
              <Press
                accessibilityRole="button"
                accessibilityLabel={t("inbox.expand")}
                style={styles.tool}
                onPress={() => openInbox(client, navigation, { workspaceId, coordinatorId: params.agentId })}
              >
                <Icon name="Maximize2" size={16} color={theme.colors.foregroundMuted} />
              </Press>
            </View>
          ) : null}
          {tab === "threads" ? (
            <View style={styles.tools}>
              <Press
                accessibilityRole="button"
                accessibilityLabel={t("filter.search")}
                accessibilityState={{ selected: searchOpen }}
                style={[styles.tool, searchOpen && styles.toolOn]}
                onPress={() => {
                  setSearchOpen((open) => !open);
                  setSearch("");
                }}
              >
                <Icon name="Search" size={16} color={theme.colors.foregroundMuted} />
              </Press>
              <Press
                accessibilityRole="button"
                accessibilityLabel={t("filter.filter")}
                accessibilityState={{ selected: filterOpen }}
                style={[styles.tool, (filterOpen || onlyGroup) && styles.toolOn]}
                onPress={() => setFilterOpen((open) => !open)}
              >
                <Icon name="ListFilter" size={16} color={theme.colors.foregroundMuted} />
              </Press>
            </View>
          ) : null}
        </View>
        {tab === "threads" && searchOpen ? (
          <TextInput
            value={search}
            onChangeText={setSearch}
            autoFocus
            placeholder={t("filter.searchPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            accessibilityLabel={t("filter.search")}
            style={styles.search}
          />
        ) : null}
        {tab === "threads" && filterOpen ? (
          <View style={styles.chips}>
            {([null, ...allGroups.map((entry) => entry.group)] as (Group | null)[]).map((group) => (
              <Press
                key={group ?? "all"}
                accessibilityRole="button"
                accessibilityState={{ selected: onlyGroup === group }}
                style={[styles.chip, onlyGroup === group && styles.chipOn]}
                onPress={() => setOnlyGroup(group)}
              >
                <Text style={styles.chipText}>{group ? t(`group.${group}`) : t("filter.all")}</Text>
              </Press>
            ))}
          </View>
        ) : null}
        {tab === "inbox" ? (
          <InboxCards
            stream={slug}
            theme={theme}
            onSelect={(item) => openInbox(client, navigation, { workspaceId, coordinatorId: params.agentId, item: item.id })}
            onOpenAgent={openItemAgent}
          />
        ) : null}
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
              {files.error ? t("panel.folderError", { message: files.error.message }) : t("loading")}
            </Text>
          )
        ) : null}
        {tab === "threads" ? (
          <>
            {files.data ? <ArtifactsRow files={files.data.artifacts} theme={theme} workspaceId={workspaceId} /> : null}
            <View style={[styles.groupRow, styles.heading]}>
              <Text style={styles.headingText}>
                {t("panel.heading", { stream: record ? streamTitle(record) : slug, count: total })}
              </Text>
              {record?.pausedAt ? <WorkspaceRowBadge icon="Pause" label={t("pause.badge")} tone="warning" /> : null}
            </View>
            {total === 0 ? (
              <Text style={styles.empty}>{t("panel.empty")}</Text>
            ) : null}
            <ThreadGroups ordered={ordered} pullRequests={pullRequests} theme={theme} compact={layout.compact} onOpen={openRow} />
          </>
        ) : null}
      </ScrollView>
    );
  };
}
