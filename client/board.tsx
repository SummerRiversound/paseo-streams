import {
  type PluginAgentPanelProps,
  type PluginClientContext,
  type PluginComposerPillItemProps,
  type PluginComposerPillPopoverProps,
  type PluginScreenProps,
  type PluginSidebarItemProps,
  useAgent,
  usePaseo,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { ComposerPill, Icon, ScrollView, SidebarRow } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  type BoardBucket,
  type BoardRow,
  type BoardSubstatus,
  type ThreadBoard,
  boardFromRpc,
} from "../shared/board";
import { type StreamRecord, streamThreadsRpc } from "../shared/rpc";
import { isCoordinator } from "../shared/streams";
import { type Translate, messages } from "./i18n";
import { TAB_BODY_MAX_WIDTH, useAgo } from "./list-parts";
import { Chevron, Press, PulseDot } from "./motion";
import { openBoardPane, openBoardThread } from "./navigate";

const BOARD_QUERY_KEY = ["streams", "board-threads"] as const;
const BOARD_POLL_MS = 15_000;
const AGENT_EVENT_DEBOUNCE_MS = 1_500;

/** Popover mirrors the collapsed dock: Running and Completed open, Idle closed by default. */
const POPOVER_DEFAULT_COLLAPSED: ReadonlySet<BoardBucket> = new Set(["idle"]);
/** Full board screen and side pane start with all three buckets open. */
const ALL_OPEN: ReadonlySet<BoardBucket> = new Set();

/**
 * Lightweight cache of coordinator agent IDs populated by the plugin's existing `streams.list` sync,
 * so the composer pill can recognize coordinators without issuing per-tab RPCs.
 */
let knownCoordinatorIds = new Set<string>();
const coordinatorListeners = new Set<() => void>();

export function setKnownCoordinators(streams: readonly StreamRecord[]) {
  const next = new Set(
    streams
      .map((stream) => stream.coordinatorId)
      .filter((id): id is string => typeof id === "string" && id.length > 0),
  );
  if (next.size === knownCoordinatorIds.size && [...next].every((id) => knownCoordinatorIds.has(id))) return;
  knownCoordinatorIds = next;
  for (const listener of coordinatorListeners) listener();
}

function useIsKnownCoordinator(agentId: string): boolean {
  const [known, setKnown] = useState(() => knownCoordinatorIds.has(agentId));
  useEffect(() => {
    const sync = () => setKnown(knownCoordinatorIds.has(agentId));
    sync();
    coordinatorListeners.add(sync);
    return () => {
      coordinatorListeners.delete(sync);
    };
  }, [agentId]);
  return known;
}

/** Single live data source shared by all three board surfaces via React Query cache deduplication. */
export function useThreadBoard() {
  const readThreads = useRpc(streamThreadsRpc);
  const paseo = usePaseo();
  const queryClient = useQueryClient();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const query = useQuery({
    queryKey: BOARD_QUERY_KEY,
    queryFn: () => readThreads({}),
    refetchInterval: BOARD_POLL_MS,
  });

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    try {
      unsubscribe = paseo.agents.subscribe(() => {
        if (timerRef.current) return;
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          void queryClient.invalidateQueries({ queryKey: BOARD_QUERY_KEY });
        }, AGENT_EVENT_DEBOUNCE_MS);
      });
    } catch {
      // Fall back to the 15-second poll interval when agent subscriptions are unavailable.
    }
    return () => {
      unsubscribe?.();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [paseo, queryClient]);

  const board = useMemo<ThreadBoard | null>(() => (query.data ? boardFromRpc(query.data) : null), [query.data]);
  return {
    board,
    isLoading: query.isPending && !query.data,
    isFetching: query.isFetching,
    error: query.error,
    isStale: Boolean(query.data && query.isError),
    refetch: () => void query.refetch(),
  };
}

function bucketDotColor(theme: PluginTheme, bucket: BoardBucket): string {
  switch (bucket) {
    case "running":
      return theme.colors.accent;
    case "completed":
      return theme.colors.statusSuccess;
    case "idle":
      return theme.colors.foregroundMuted;
  }
}

function substatusColor(theme: PluginTheme, substatus: BoardSubstatus): string {
  switch (substatus) {
    case "error":
      return theme.colors.statusDanger;
    case "waiting":
    case "permission":
      return theme.colors.statusWarning;
    case "ready":
    case "landing":
      return theme.colors.statusSuccess;
    case "working":
      return theme.colors.accent;
    default:
      return theme.colors.foregroundMuted;
  }
}

function makeStyles(theme: PluginTheme) {
  const c = theme.colors;
  const center = { flexDirection: "row" as const, alignItems: "center" as const };
  return {
    screen: { flex: 1, backgroundColor: c.surface0 },
    screenBody: { paddingVertical: 22, paddingHorizontal: 32, maxWidth: TAB_BODY_MAX_WIDTH + 64, width: "100%" as const },
    screenBodyCompact: { paddingVertical: 16, paddingHorizontal: 16, width: "100%" as const },
    paneBody: { paddingHorizontal: 14, paddingVertical: 12, paddingBottom: 24 },
    popover: { backgroundColor: c.surface0, overflow: "hidden" as const },
    popoverHeader: {
      ...center,
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    popoverBody: { paddingHorizontal: 14, paddingVertical: 10, paddingBottom: 14 },
    topBar: { ...center, flexWrap: "wrap" as const, gap: 10, marginBottom: 12 },
    paneHeader: { ...center, gap: 6, marginBottom: 8 },
    screenTitle: { color: c.foreground, fontSize: 20, fontWeight: "600" as const },
    headerTitle: { color: c.foreground, fontSize: 13, fontWeight: "600" as const },
    countsText: { color: c.foregroundMuted, fontSize: 12, fontVariant: ["tabular-nums" as const] },
    spacer: { flex: 1 },
    iconButton: {
      width: 28,
      height: 28,
      borderRadius: 7,
      alignItems: "center" as const,
      justifyContent: "center" as const,
    },
    actionButton: {
      ...center,
      gap: 5,
      minHeight: 28,
      paddingHorizontal: 10,
      borderRadius: 7,
      backgroundColor: c.surface2,
    },
    actionButtonText: { color: c.foreground, fontSize: 12, fontWeight: "500" as const },
    hover: { backgroundColor: c.surface1 },
    staleBanner: {
      ...center,
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 7,
      backgroundColor: c.surface1,
      borderWidth: 1,
      borderColor: c.border,
      marginBottom: 10,
    },
    staleText: { color: c.statusWarning, fontSize: 12, flex: 1 },
    retryText: { color: c.foreground, fontSize: 12, fontWeight: "500" as const },
    sectionHeader: {
      ...center,
      gap: 8,
      minHeight: 30,
      paddingHorizontal: 8,
      marginHorizontal: -8,
      borderRadius: 7,
      marginTop: 10,
    },
    sectionHeaderFirst: { marginTop: 0 },
    bucketDot: { width: 6, height: 6, borderRadius: 3 },
    sectionTitle: { color: c.foreground, fontSize: 13, fontWeight: "600" as const, flex: 1 },
    chip: { backgroundColor: c.surface2, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
    chipText: { color: c.foregroundMuted, fontSize: 11, fontVariant: ["tabular-nums" as const] },
    row: {
      flexDirection: "row" as const,
      alignItems: "flex-start" as const,
      gap: 8,
      paddingVertical: 7,
      paddingHorizontal: 8,
      marginHorizontal: -8,
      borderRadius: 7,
    },
    rowCompact: { paddingVertical: 6 },
    markCol: { width: 14, height: 19, alignItems: "center" as const, justifyContent: "center" as const },
    dot: { width: 8, height: 8, borderRadius: 4 },
    rowMain: { flex: 1, minWidth: 0, gap: 2 },
    rowTitle: { color: c.foreground, fontSize: 14 },
    rowTitleCompact: { fontSize: 13 },
    rowTitleMuted: { color: c.foregroundMuted },
    rowSub: { color: c.foregroundMuted, fontSize: 12 },
    rowAge: { color: c.foregroundMuted, fontSize: 12, fontVariant: ["tabular-nums" as const], flexShrink: 0, paddingTop: 1 },
    emptyBucket: { color: c.foregroundMuted, fontSize: 12, paddingVertical: 6, paddingLeft: 22 },
    stateBlock: { paddingVertical: 14, gap: 8, alignItems: "flex-start" as const },
    stateText: { color: c.foregroundMuted, fontSize: 13 },
    errorText: { color: c.statusDanger, fontSize: 13 },
  };
}
type Styles = ReturnType<typeof makeStyles>;

function BoardMark({ row, theme, styles }: { row: BoardRow; theme: PluginTheme; styles: Styles }) {
  const color = substatusColor(theme, row.substatus);
  return (
    <View style={styles.markCol}>
      {row.substatus === "error" || row.substatus === "waiting" || row.substatus === "permission" ? (
        <PulseDot color={color} size={8} />
      ) : row.substatus === "landing" ? (
        <Icon name="GitMerge" size={12} color={color} />
      ) : row.substatus === "resolved" || row.substatus === "marked_done" || row.substatus === "done" ? (
        <Icon name="CircleCheck" size={12} color={color} />
      ) : (
        <View style={[styles.dot, { backgroundColor: color }]} />
      )}
    </View>
  );
}

function rowSecondaryParts(t: Translate, row: BoardRow): { statusLabel: string; tail: string } {
  const statusLabel = t(`board.substatus.${row.substatus}`);
  const tailParts: string[] = [];
  if (row.group === "waiting" && row.waitingQuestion) tailParts.push(row.waitingQuestion);
  if (row.prNumber !== undefined) tailParts.push(`#${row.prNumber}`);
  if (row.streamTitle) tailParts.push(row.streamTitle);
  return { statusLabel, tail: tailParts.join(" · ") };
}

function BoardRowItem(props: {
  row: BoardRow;
  compact: boolean;
  theme: PluginTheme;
  styles: Styles;
  onOpen: (row: BoardRow) => void;
}) {
  const { row, compact, theme, styles, onOpen } = props;
  const { t } = useTranslation(messages);
  const ago = useAgo();
  const title = row.title?.trim() || t("usage.untitled");
  const ageText = ago(row.lastActivityAt);
  const { statusLabel, tail } = rowSecondaryParts(t, row);
  const muted = row.bucket !== "running";
  const statusTint =
    row.substatus === "error" || row.substatus === "waiting" || row.substatus === "permission"
      ? substatusColor(theme, row.substatus)
      : theme.colors.foregroundMuted;
  const accessibilityLabel = [title, statusLabel, tail, ageText].filter(Boolean).join(", ");

  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      pressScale={1}
      hoverStyle={styles.hover}
      style={[styles.row, compact && styles.rowCompact]}
      onPress={() => onOpen(row)}
    >
      <BoardMark row={row} theme={theme} styles={styles} />
      <View style={styles.rowMain}>
        <Text
          style={[styles.rowTitle, compact && styles.rowTitleCompact, muted && styles.rowTitleMuted]}
          numberOfLines={1}
        >
          {title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          <Text style={{ color: statusTint }}>{statusLabel}</Text>
          {tail ? ` · ${tail}` : ""}
        </Text>
      </View>
      <Text style={styles.rowAge} numberOfLines={1}>
        {ageText}
      </Text>
    </Press>
  );
}

/** Shared grouped board body rendered by the popover, side pane, and full screen. */
function BoardSections(props: {
  board: ThreadBoard | null;
  isLoading: boolean;
  error: Error | null;
  isStale: boolean;
  onRetry: () => void;
  defaultCollapsed: ReadonlySet<BoardBucket>;
  compact: boolean;
  theme: PluginTheme;
  styles: Styles;
  onOpenRow: (row: BoardRow) => void;
}) {
  const { board, isLoading, error, isStale, onRetry, defaultCollapsed, compact, theme, styles, onOpenRow } = props;
  const { t } = useTranslation(messages);
  const [collapsed, setCollapsed] = useState<ReadonlySet<BoardBucket>>(() => new Set(defaultCollapsed));

  const toggle = (bucket: BoardBucket) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(bucket)) next.add(bucket);
      return next;
    });

  if (isLoading) {
    return (
      <View style={styles.stateBlock}>
        <Text style={styles.stateText}>{t("loading")}</Text>
      </View>
    );
  }

  if (!board && error) {
    return (
      <View style={styles.stateBlock}>
        <Text style={styles.errorText}>{t("board.readError", { message: error.message })}</Text>
        <Press accessibilityRole="button" style={styles.actionButton} onPress={onRetry}>
          <Text style={styles.actionButtonText}>{t("board.retry")}</Text>
        </Press>
      </View>
    );
  }

  if (!board) return null;

  return (
    <View>
      {isStale ? (
        <View style={styles.staleBanner} accessibilityLiveRegion="polite">
          <Icon name="AlertTriangle" size={14} color={theme.colors.statusWarning} />
          <Text style={styles.staleText} numberOfLines={2}>
            {t("board.staleNote")}
          </Text>
          <Press accessibilityRole="button" hitSlop={6} onPress={onRetry}>
            <Text style={styles.retryText}>{t("board.retry")}</Text>
          </Press>
        </View>
      ) : null}

      {board.sections.map((section, index) => {
        const open = !collapsed.has(section.bucket);
        const label = t(`board.bucket.${section.bucket}`);
        return (
          <View key={section.bucket}>
            <Press
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${label}, ${section.count}`}
              pressScale={1}
              hoverStyle={styles.hover}
              style={[styles.sectionHeader, index === 0 && styles.sectionHeaderFirst]}
              onPress={() => toggle(section.bucket)}
            >
              <Chevron open={open} color={theme.colors.foregroundMuted} size={12} />
              <View style={[styles.bucketDot, { backgroundColor: bucketDotColor(theme, section.bucket) }]} />
              <Text style={styles.sectionTitle} numberOfLines={1}>
                {label}
              </Text>
              <View style={styles.chip}>
                <Text style={styles.chipText}>{section.count}</Text>
              </View>
            </Press>
            {open ? (
              section.items.length > 0 ? (
                section.items.map((row) => (
                  <BoardRowItem
                    key={row.id}
                    row={row}
                    compact={compact}
                    theme={theme}
                    styles={styles}
                    onOpen={onOpenRow}
                  />
                ))
              ) : (
                <Text style={styles.emptyBucket}>{t("board.emptyBucket")}</Text>
              )
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function makeBoardPopover(client: PluginClientContext) {
  return function BoardPopover({ theme, host, layout, workspaceId, agentId, close, openScreen }: PluginComposerPillPopoverProps) {
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const { t } = useTranslation(messages);
    const { board, isLoading, isFetching, error, isStale, refetch } = useThreadBoard();

    const openInSidebar = () => {
      close();
      try {
        const paneId = openBoardPane(client.workspaceLayout(workspaceId), agentId);
        if (!paneId) openScreen({ screenId: "board" });
      } catch {
        openScreen({ screenId: "board" });
      }
    };

    const onOpenRow = (row: BoardRow) => {
      close();
      openBoardThread(client, undefined, row, { workspaceId, hostId: host.id });
    };

    return (
      <View
        style={[
          styles.popover,
          layout.compact ? { width: "100%", maxHeight: 480 } : { width: 420, maxWidth: "100%", maxHeight: 520 },
        ]}
      >
        <View style={styles.popoverHeader}>
          <Icon name="ListTree" size={14} color={theme.colors.foregroundMuted} />
          <Text style={styles.headerTitle} numberOfLines={1}>
            {t("board.title")}
          </Text>
          {board ? (
            <View style={styles.chip}>
              <Text style={styles.chipText}>{board.total}</Text>
            </View>
          ) : null}
          <View style={styles.spacer} />
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("board.refresh")}
            disabled={isFetching}
            hoverStyle={styles.hover}
            style={[styles.iconButton, isFetching && { opacity: 0.5 }]}
            onPress={refetch}
          >
            <Icon name="RefreshCw" size={14} color={theme.colors.foregroundMuted} />
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("board.openInSidebar")}
            hoverStyle={styles.hover}
            style={styles.actionButton}
            onPress={openInSidebar}
          >
            <Icon name="PanelRight" size={13} color={theme.colors.foreground} />
            <Text style={styles.actionButtonText}>{t("board.openInSidebar")}</Text>
          </Press>
        </View>
        <ScrollView contentContainerStyle={styles.popoverBody}>
          <BoardSections
            board={board}
            isLoading={isLoading}
            error={error}
            isStale={isStale}
            onRetry={refetch}
            defaultCollapsed={POPOVER_DEFAULT_COLLAPSED}
            compact
            theme={theme}
            styles={styles}
            onOpenRow={onOpenRow}
          />
        </ScrollView>
      </View>
    );
  };
}

/** Mounted only when the active tab is a Streams coordinator; owns the board query and pill render. */
function CoordinatorBoardPillActive(
  props: PluginComposerPillItemProps & { Popover: ReturnType<typeof makeBoardPopover> },
) {
  const { openPopover, Popover } = props;
  const { t } = useTranslation(messages);
  const { board, isLoading, error } = useThreadBoard();

  const label = board
    ? t("board.pill", board.counts)
    : isLoading
      ? t("board.pillLoading")
      : error
        ? t("board.pillError")
        : t("board.title");

  const title = board ? t("board.pillTitle", board.counts) : t("board.title");

  return (
    <ComposerPill
      icon="ListTree"
      label={label}
      title={title}
      onPress={() => openPopover(Popover)}
    />
  );
}

/**
 * Surface 1: Collapsed composer pill on Streams coordinator tabs only.
 * Non-coordinator tabs return null before mounting the active child, issuing zero board RPCs.
 */
export function makeCoordinatorBoardPill(client: PluginClientContext) {
  const Popover = makeBoardPopover(client);
  return function CoordinatorBoardPill(props: PluginComposerPillItemProps) {
    const agent = useAgent(props.agentId, (item) => ({ id: item.id, labels: item.labels }));
    const knownCoord = useIsKnownCoordinator(props.agentId);
    const isCoord = Boolean((agent && isCoordinator(agent.labels)) || knownCoord);
    if (!isCoord) return null;
    return <CoordinatorBoardPillActive {...props} Popover={Popover} />;
  };
}

/** Surface 2a: Persistent sidebar entry opening the full Thread Board screen. */
export function makeBoardSidebarItem() {
  return function BoardSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
    const { t } = useTranslation(messages);
    return (
      <SidebarRow
        icon="ListTree"
        label={t("board.title")}
        active={currentScreen?.screenId === "board"}
        onPress={() => openScreen({ screenId: "board" })}
      />
    );
  };
}

/** Surface 2b: Full-screen Thread Board across all Streams threads. */
export function makeBoardScreen(client: PluginClientContext) {
  return function BoardScreen({ theme, host, layout, navigation, openScreen }: PluginScreenProps) {
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const { t } = useTranslation(messages);
    const { board, isLoading, isFetching, error, isStale, refetch } = useThreadBoard();

    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={layout.compact ? styles.screenBodyCompact : styles.screenBody}
      >
        <View style={styles.topBar}>
          <Text style={styles.screenTitle} accessibilityRole="header">
            {t("board.title")}
          </Text>
          {board ? <Text style={styles.countsText}>{t("board.countsLine", board.counts)}</Text> : null}
          <View style={styles.spacer} />
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("board.refresh")}
            disabled={isFetching}
            hoverStyle={styles.hover}
            style={[styles.iconButton, isFetching && { opacity: 0.5 }]}
            onPress={refetch}
          >
            <Icon name="RefreshCw" size={14} color={theme.colors.foregroundMuted} />
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("streams")}
            hoverStyle={styles.hover}
            style={styles.actionButton}
            onPress={() => openScreen({ screenId: "streams" })}
          >
            <Icon name="Waves" size={13} color={theme.colors.foreground} />
            <Text style={styles.actionButtonText}>{t("streams")}</Text>
          </Press>
        </View>
        <BoardSections
          board={board}
          isLoading={isLoading}
          error={error}
          isStale={isStale}
          onRetry={refetch}
          defaultCollapsed={ALL_OPEN}
          compact={layout.compact}
          theme={theme}
          styles={styles}
          onOpenRow={(row) => openBoardThread(client, navigation, row, { hostId: host.id })}
        />
      </ScrollView>
    );
  };
}

/** Surface 3: Compact agent-scoped side pane board opened beside the coordinator chat. */
export function makeBoardPanel(client: PluginClientContext) {
  return function BoardPanel({ theme, host, workspaceId, navigation, openScreen }: PluginAgentPanelProps) {
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const { t } = useTranslation(messages);
    const { board, isLoading, isFetching, error, isStale, refetch } = useThreadBoard();

    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.paneBody}>
        <View style={styles.paneHeader}>
          {board ? (
            <Text style={styles.countsText} numberOfLines={1}>
              {t("board.countsLine", board.counts)}
            </Text>
          ) : (
            <Text style={styles.headerTitle} numberOfLines={1}>
              {t("board.title")}
            </Text>
          )}
          <View style={styles.spacer} />
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("board.refresh")}
            disabled={isFetching}
            hoverStyle={styles.hover}
            style={[styles.iconButton, isFetching && { opacity: 0.5 }]}
            onPress={refetch}
          >
            <Icon name="RefreshCw" size={14} color={theme.colors.foregroundMuted} />
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("board.openFull")}
            hoverStyle={styles.hover}
            style={styles.iconButton}
            onPress={() => openScreen({ screenId: "board" })}
          >
            <Icon name="Maximize2" size={14} color={theme.colors.foregroundMuted} />
          </Press>
        </View>
        <BoardSections
          board={board}
          isLoading={isLoading}
          error={error}
          isStale={isStale}
          onRetry={refetch}
          defaultCollapsed={ALL_OPEN}
          compact
          theme={theme}
          styles={styles}
          onOpenRow={(row) => openBoardThread(client, navigation, row, { workspaceId, hostId: host.id })}
        />
      </ScrollView>
    );
  };
}
