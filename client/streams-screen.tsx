import {
  type AgentRef,
  type PluginClientContext,
  type PluginHostNavigationActions,
  type PluginScreenProps,
  useAgent,
  useAgents,
  usePaseo,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal, WorkspaceRowBadge, useToast } from "@getpaseo/plugin/client/ui";

const SIDE_ICONS = { threads: "ListTree", inbox: "Inbox", summary: "LayoutGrid", artifacts: "FileText" } as const;
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import {
  type ArchivedStream,
  type StreamRecord,
  streamArchiveRpc,
  streamBringInRpc,
  streamDeleteRpc,
  streamPauseRpc,
  streamRestartRpc,
  streamResumeRpc,
  streamUnarchiveRpc,
  streamUsageRpc,
  streamsArchivedRpc,
  streamsListRpc,
} from "../shared/rpc";
import { coordinatorStopped, isThreadOf, streamTitle } from "../shared/streams";
import { type Group, agoParts } from "../shared/status";
import { useStreamThreads } from "./stream-threads";
import { EmbeddedChat, SIDEBAR_VIEW, openInbox, openThread, showStream } from "./navigate";
import { Mark, ResolveButton, makeStyles as makeSidebarStyles } from "./sidebar-rows";
import { setPicked } from "./selection";
import { InboxRows, useInbox } from "./inbox";
import { StatusBar } from "./sidebar-view";
import { Press } from "./motion";
import { NewStreamDialog } from "./new-stream-dialog";
import { BringInPicker } from "./bring-in";
import { ArtifactsRow, ContextTab, useStreamFiles } from "./files";
import { ThreadGroups } from "./threads";
import { EmptyNote, SectionHeader, TAB_BODY_MAX_WIDTH } from "./list-parts";
import { StreamSettings } from "./stream-settings";
import { type LiveThread, UsageTab } from "./usage";
import {
  type Confirm,
  LIST_WIDTH,
  RAIL_WIDTH,
  SIDES,
  SIDE_WIDTH,
  type Selection,
  type Side,
  TABS,
  type Tab,
  avatarIndex,
  avatarPalette,
  initialOf,
  listFolds,
  paneFor,
  selectionFor,
  selectionFromParams,
  tabFromParam,
  toggleSide,
  visibleTabs,
} from "./streams-view";
import { formatUsd } from "./format";
import { type Translate, messages } from "./i18n";

type Styles = ReturnType<typeof makeStyles>;
type OpenStream = (stream: StreamRecord) => void;
type Navigation = PluginHostNavigationActions | undefined;

function makeStyles(theme: PluginTheme, compact: boolean) {
  const c = theme.colors;
  const button = {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
  };
  return {
    screen: { flex: 1, flexDirection: "row" as const, backgroundColor: c.surface0 },
    // A web ScrollView grows by default (flexGrow 1), which split the spare width with the preview.
    left: compact ? { flex: 1 } : { width: LIST_WIDTH, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderRightColor: c.border },
    // The list folded to initials while a pane beside the chat needs the width.
    rail: { width: RAIL_WIDTH, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderRightColor: c.border },
    railBody: { paddingVertical: 20, alignItems: "center" as const, gap: 4 },
    railRow: { width: 40, height: 40, borderRadius: 7, alignItems: "center" as const, justifyContent: "center" as const },
    railDot: { position: "absolute" as const, top: 6, right: 6, width: 7, height: 7, borderRadius: 4, backgroundColor: c.statusWarning },
    leftBody: { paddingVertical: 20, paddingHorizontal: 12, gap: 2 },
    leftTop: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      justifyContent: "space-between" as const,
      paddingHorizontal: 6,
      marginBottom: 12,
    },
    leftTitle: { color: c.foreground, fontSize: 17, fontWeight: "600" as const },
    right: { flex: 1, minWidth: 0 },
    rightBody: { paddingVertical: 22, paddingHorizontal: compact ? 16 : 32, gap: 12, flexGrow: 1 },
    chatRow: { flex: 1, minHeight: 320, flexDirection: "row" as const, gap: 12 },
    chat: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: c.border, borderRadius: 8, overflow: "hidden" as const },
    side: { width: SIDE_WIDTH, flexGrow: 0, flexShrink: 0, borderWidth: 1, borderColor: c.border, borderRadius: 8, overflow: "hidden" as const },
    wide: { flex: 1, minHeight: 320, borderWidth: 1, borderColor: c.border, borderRadius: 8, overflow: "hidden" as const },
    sideHead: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, minHeight: 40, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: c.border },
    sideHeadButton: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minHeight: 30, paddingHorizontal: 6, borderRadius: 6 },
    sideTitle: { color: c.foreground, fontSize: 13, fontWeight: "600" as const },
    sideScroll: { flex: 1 },
    sideBody: { padding: 14, gap: 12 },
    sideButtons: { flexDirection: "row" as const, gap: 4, marginLeft: "auto" as const, alignItems: "center" as const, flexShrink: 0 },
    sideButton: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minHeight: 30, minWidth: 30, justifyContent: "center" as const, paddingHorizontal: 8, borderRadius: 6 },
    sideButtonOn: { backgroundColor: c.surface2 },
    row: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10, padding: 8, borderRadius: 7, minHeight: 44 },
    rowHover: { backgroundColor: c.surface1 },
    rowSelected: { backgroundColor: c.surface2 },
    avatar: { width: 20, height: 20, borderRadius: 5, alignItems: "center" as const, justifyContent: "center" as const },
    avatarText: { fontSize: 11, fontWeight: "700" as const },
    rowMain: { flex: 1, minWidth: 0, gap: 2 },
    rowTitle: { color: c.foreground, fontSize: 14 },
    rowSub: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, overflow: "hidden" as const },
    muted: { color: c.foregroundMuted, fontSize: 12 },
    // Shrinks so numberOfLines can end it with "…" instead of cutting a word off.
    rowSubText: { color: c.foregroundMuted, fontSize: 12, flexShrink: 1, minWidth: 0 },
    section: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, paddingHorizontal: 6, paddingTop: 14, paddingBottom: 6 },
    sectionText: { color: c.foregroundMuted, fontSize: 13 },
    top: { flexDirection: compact ? ("column" as const) : ("row" as const), justifyContent: "space-between" as const, gap: 12, zIndex: 10 },
    title: { color: c.foreground, fontSize: 20, fontWeight: "600" as const },
    sub: { color: c.foregroundMuted, fontSize: 13, marginTop: 2 },
    buttons: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6 },
    button: { ...button, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface2 },
    buttonText: { color: c.foreground, fontSize: 13 },
    filled: { ...button, backgroundColor: c.accent },
    filledText: { color: c.accentForeground, fontSize: 13, fontWeight: "600" as const },
    danger: { ...button, backgroundColor: c.statusDanger },
    disabled: { opacity: 0.5 },
    menu: {
      position: "absolute" as const,
      top: 36,
      // On a phone the ⋯ button sits at the left under the title, so the menu opens to its right.
      ...(compact ? { left: 0 } : { right: 0 }),
      minWidth: 220,
      paddingVertical: 4,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface1,
    },
    menuItem: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, paddingHorizontal: 12, minHeight: 34 },
    menuText: { color: c.foreground, fontSize: 13 },
    // Web: covers the whole window so a click anywhere outside closes the menu. Native has no
    // fixed position; there it covers the menu's parent.
    menuBackdrop: { position: (Platform.OS === "web" ? "fixed" : "absolute") as "absolute", top: 0, right: 0, bottom: 0, left: 0 },
    tabs: { flexDirection: "row" as const, alignItems: "center" as const, gap: 20, borderBottomWidth: 1, borderBottomColor: c.border, marginTop: 6 },
    tabGroup: { flexDirection: "row" as const, gap: 20 },
    // The tab row scrolls sideways and clips what it holds, so the row itself reaches 1px down over the
    // bar's border and the selected tab's underline still covers that border.
    tabScroll: { flexGrow: 1, flexShrink: 1, marginBottom: -1 },
    tab: { paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: "transparent" },
    tabOn: { borderBottomColor: c.foreground },
    tabText: { color: c.foregroundMuted, fontSize: 13 },
    tabTextOn: { color: c.foreground },
    // Summary's status line: label over value, no boxes; an item that does not fit goes to the next line.
    statusLine: { flexDirection: "row" as const, flexWrap: "wrap" as const, columnGap: 32, rowGap: 8 },
    statusValue: { color: c.foreground, fontSize: 20, fontWeight: "600" as const, fontVariant: ["tabular-nums" as const] },
    // The sidebar's status bar, full width here.
    statusBar: { marginLeft: 0, marginRight: 0, marginTop: 12, marginBottom: 0 },
    chip: { backgroundColor: c.surface2, borderRadius: 4, paddingHorizontal: 5 },
    chipText: { color: c.foregroundMuted, fontSize: 11, fontVariant: ["tabular-nums" as const] },
    // How many items wait on you, beside the Inbox button.
    waitingCount: { color: c.statusWarning, fontSize: 12, fontVariant: ["tabular-nums" as const] },
    callout: { gap: 6, padding: 14, borderRadius: 8, borderWidth: 1, backgroundColor: c.surface1, alignItems: "flex-start" as const },
    calloutLabel: { fontSize: 12, fontWeight: "600" as const },
    body: { color: c.foreground, fontSize: 14 },
    note: { color: c.foregroundMuted, fontSize: 13 },
    // A tab's body stops at 720px, left-aligned with the tab bar.
    tabBody: { width: "100%" as const, maxWidth: TAB_BODY_MAX_WIDTH },
    error: { color: c.statusDanger, fontSize: 13 },
    empty: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, gap: 8, minHeight: 320 },
    welcome: { ...(compact ? { paddingHorizontal: 6 } : { flex: 1 }), alignItems: "center" as const, justifyContent: "center" as const, gap: 12, paddingVertical: 32 },
    welcomeMark: { width: 44, height: 44, borderRadius: 10, backgroundColor: c.surface2, alignItems: "center" as const, justifyContent: "center" as const },
    welcomeTitle: { color: c.foreground, fontSize: 17, fontWeight: "600" as const, textAlign: "center" as const },
    welcomeBody: { color: c.foregroundMuted, fontSize: 13, lineHeight: 19, textAlign: "center" as const, maxWidth: 440 },
    welcomeExamples: { alignSelf: "stretch" as const, alignItems: "center" as const, gap: 8, marginTop: 8 },
    example: {
      width: "100%" as const,
      maxWidth: 440,
      flexDirection: "row" as const,
      alignItems: "flex-start" as const,
      gap: 8,
      padding: 12,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface1,
    },
    exampleText: { flex: 1, color: c.foreground, fontSize: 13, lineHeight: 18 },
    facts: { borderRadius: 8, borderWidth: 1, borderColor: c.border },
    fact: { paddingVertical: 8, paddingHorizontal: 12, color: c.foreground, fontSize: 13 },
    factLine: { borderTopWidth: 1, borderTopColor: c.border },
    modalButtons: { flexDirection: "row" as const, gap: 8 },
    back: { flexDirection: "row" as const, alignItems: "center" as const, gap: 4, alignSelf: "flex-start" as const, minHeight: 32 },
    threadHead: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, height: 36, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: c.border },
    threadTitle: { color: c.foreground, fontSize: 14, fontWeight: "600" as const, flexShrink: 1 },
  };
}

const ago = (t: Translate, iso: string) => {
  const age = agoParts(Date.now() - Date.parse(iso));
  return t(`age.${age.unit}`, { n: age.n });
};

/**
 * Whether the stream's coordinator is gone or archived, read from the daemon: the app's agent list
 * leaves archived agents out, so it cannot tell an archived coordinator from one not loaded yet.
 */
function useCoordinatorStopped(stream: StreamRecord | undefined): boolean {
  const paseo = usePaseo();
  const query = useQuery({
    queryKey: ["streams", "coordinator", stream?.coordinatorId ?? ""],
    queryFn: async () => {
      if (!stream?.coordinatorId) return null;
      const agent = (await paseo.agents.ref(stream.coordinatorId).refresh())?.agent;
      return agent ? { archivedAt: agent.archivedAt ?? null } : null;
    },
    enabled: Boolean(stream),
  });
  return Boolean(stream) && query.isSuccess && coordinatorStopped(stream!, query.data);
}

/** The stream's coordinator, its threads by group and when it or a thread last did something. */
function useStreamActivity(stream: StreamRecord | undefined) {
  const [coordinatorRef] = useAgents({ where: (agent) => Boolean(stream?.coordinatorId) && agent.id === stream?.coordinatorId });
  const coordinator = useAgent(coordinatorRef ?? "", (agent) => ({
    id: agent.id,
    parentAgentId: agent.parentAgentId,
    labels: agent.labels,
    lastActivityAt: agent.lastActivityAt,
  }));
  const threads = useStreamThreads(coordinator);
  const [latestRef] = useAgents({
    where: (agent) => coordinator !== null && isThreadOf(agent, coordinator),
    orderBy: ["lastActivityAt", "desc"],
  });
  const latestThreadAt = useAgent(latestRef ?? "", (agent) => agent.lastActivityAt);
  const last = [coordinator?.lastActivityAt, latestThreadAt].filter((at): at is string => Boolean(at)).sort().at(-1);
  const count = (group: Group) => threads.ordered.find((entry) => entry.group === group)?.items.length ?? 0;
  return { coordinator, ...threads, last, waiting: count("waiting"), working: count("working") };
}

/** A thread found by id across hosts, as the sidebar finds it, for its title, host and workspace. */
function useThreadAgent(threadId: string | undefined) {
  const [ref] = useAgents({ where: (agent) => Boolean(threadId) && agent.id === threadId });
  return useAgent(ref ?? "", (agent) => ({ ref: agent.ref, title: agent.title ?? agent.id, workspace: agent.workspace }));
}

/** Whether Paseo's sidebar shows the Streams view, which lists the same streams as the screen's left column. */
function useSidebarShowsStreams(client: PluginClientContext): boolean {
  // Hosts before 0.21 have no sidebar view controller.
  const views = client.sidebarView as PluginClientContext["sidebarView"] | undefined;
  const [shown, setShown] = useState(() => views?.isActive(SIDEBAR_VIEW) ?? false);
  useEffect(() => {
    if (!views) return;
    const update = () => setShown(views.isActive(SIDEBAR_VIEW));
    update();
    const off = views.subscribe(update);
    return () => void off();
  }, [views]);
  return shown;
}

function useStreamsChanged(onStreamsChanged: () => void) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: ["streams"] });
    onStreamsChanged();
  };
}

/** A small rounded square with the stream's initial, its colour fixed by the folder name. */
function Avatar({ name, title, theme, styles, muted }: { name: string; title: string; theme: PluginTheme; styles: Styles; muted?: boolean }) {
  const c = theme.colors;
  const palette = avatarPalette(c);
  const colour = muted ? { bg: c.surface2, fg: c.foregroundMuted } : palette[avatarIndex(name, palette.length)];
  return (
    <View style={[styles.avatar, { backgroundColor: colour.bg }]}>
      <Text style={[styles.avatarText, { color: colour.fg }]}>{initialOf(title)}</Text>
    </View>
  );
}

function Row(props: {
  label: string;
  selected: boolean;
  styles: Styles;
  onPress: () => void;
  avatar: ReactNode;
  title: string;
  muted?: boolean;
  sub: ReactNode;
  time: string | null;
}) {
  const { label, selected, styles, onPress, avatar, title, muted, sub, time } = props;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={[styles.row, selected && styles.rowSelected]}
      hoverStyle={selected ? undefined : styles.rowHover}
      pressScale={0.985}
      onPress={onPress}
    >
      {avatar}
      <View style={styles.rowMain}>
        <Text style={[styles.rowTitle, muted && { color: styles.muted.color }]} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.rowSub}>{sub}</View>
      </View>
      {time ? <Text style={styles.muted}>{time}</Text> : null}
    </Press>
  );
}

function StreamRow(props: {
  stream: StreamRecord;
  selected: boolean;
  theme: PluginTheme;
  styles: Styles;
  onSelect: () => void;
  onOpen?: () => void;
}) {
  const { stream, selected, theme, styles, onSelect, onOpen } = props;
  const { t } = useTranslation(messages);
  const stopped = useCoordinatorStopped(stream);
  const activity = useStreamActivity(stream);
  const title = streamTitle(stream);
  const counts = [
    activity.working ? t("list.working", { count: activity.working }) : null,
    activity.total ? t("list.threads", { count: activity.total }) : null,
  ].filter(Boolean);
  // A row opens its coordinator; with nothing to open (stopped, or no coordinator yet) it shows the preview.
  const open = onOpen && !stopped ? onOpen : undefined;
  return (
    <Row
      label={open ? t("screen.openStream", { name: title }) : t("list.select", { name: title })}
      selected={selected}
      styles={styles}
      onPress={open ?? onSelect}
      avatar={<Avatar name={stream.name} title={title} theme={theme} styles={styles} />}
      title={title}
      sub={
        <>
          {stopped ? <WorkspaceRowBadge icon="CircleStop" label={t("screen.coordinatorStopped")} tone="danger" /> : null}
          {stream.pausedAt ? <WorkspaceRowBadge icon="Pause" label={t("pause.badge")} tone="warning" /> : null}
          {activity.waiting ? <WorkspaceRowBadge label={t("list.needsReply", { count: activity.waiting })} tone="warning" /> : null}
          <Text style={styles.rowSubText} numberOfLines={1}>
            {counts.length ? counts.join(" · ") : stopped ? "" : t("screen.noThreads")}
          </Text>
        </>
      }
      time={activity.last ? ago(t, activity.last) : null}
    />
  );
}

/** A stream in the folded list: its initial, a dot while something waits on you, its name for screen readers. */
function RailRow(props: { stream: StreamRecord; selected: boolean; theme: PluginTheme; styles: Styles; onSelect: () => void }) {
  const { stream, selected, theme, styles, onSelect } = props;
  const { t } = useTranslation(messages);
  const activity = useStreamActivity(stream);
  const title = streamTitle(stream);
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={t("list.select", { name: title })}
      accessibilityState={{ selected }}
      style={[styles.railRow, selected && styles.rowSelected]}
      hoverStyle={selected ? undefined : styles.rowHover}
      onPress={onSelect}
    >
      <Avatar name={stream.name} title={title} theme={theme} styles={styles} />
      {activity.waiting ? <View style={styles.railDot} /> : null}
    </Press>
  );
}

/**
 * What the Streams screen shows before there is any stream: what a stream is, New stream, and two
 * example prompts that open New stream already filled in.
 */
function Welcome({ theme, styles, onNew }: { theme: PluginTheme; styles: Styles; onNew: (prompt?: string) => void }) {
  const { t } = useTranslation(messages);
  const examples = [t("welcome.example1"), t("welcome.example2")];
  return (
    <View style={styles.welcome}>
      <View style={styles.welcomeMark}>
        <Icon name="Waves" size={22} color={theme.colors.foreground} />
      </View>
      <Text style={styles.welcomeTitle}>{t("welcome.title")}</Text>
      <Text style={styles.welcomeBody}>{t("welcome.body")}</Text>
      <Press accessibilityRole="button" style={styles.filled} onPress={() => onNew()}>
        <Icon name="Plus" size={14} color={theme.colors.accentForeground} />
        <Text style={styles.filledText}>{t("newStream")}</Text>
      </Press>
      <View style={styles.welcomeExamples}>
        <Text style={styles.muted}>{t("welcome.examples")}</Text>
        {examples.map((example) => (
          <Press key={example} accessibilityRole="button" style={styles.example} hoverStyle={styles.rowHover} pressScale={0.99} onPress={() => onNew(example)}>
            <Icon name="CornerDownRight" size={14} color={theme.colors.foregroundMuted} />
            <Text style={styles.exampleText}>{example}</Text>
          </Press>
        ))}
      </View>
    </View>
  );
}

/** Archived streams under a toggle, collapsed until opened, in muted text. */
function ArchivedSection(props: {
  streams: ArchivedStream[];
  selection: Selection | null;
  theme: PluginTheme;
  styles: Styles;
  onSelect: (selection: Selection) => void;
}) {
  const { streams, selection, theme, styles, onSelect } = props;
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  if (streams.length === 0) return null;
  return (
    <View>
      <Press
        accessibilityRole="button"
        accessibilityLabel={t("archived.toggle")}
        accessibilityState={{ expanded: open }}
        style={styles.section}
        onPress={() => setOpen(!open)}
      >
        <Text style={styles.sectionText}>{t("archived.heading", { count: streams.length })}</Text>
        <Icon name={open ? "ChevronDown" : "ChevronRight"} size={14} color={theme.colors.foregroundMuted} />
      </Press>
      {open
        ? streams.map((stream) => {
            const title = streamTitle(stream);
            return (
              <Row
                key={stream.folder}
                label={t("list.select", { name: title })}
                selected={selection?.kind === "archived" && selection.folder === stream.folder}
                styles={styles}
                onPress={() => onSelect({ kind: "archived", folder: stream.folder })}
                avatar={<Avatar name={stream.name} title={title} theme={theme} styles={styles} muted />}
                title={title}
                muted
                sub={
                  <Text style={styles.rowSubText} numberOfLines={1}>
                    {stream.goal}
                  </Text>
                }
                time={ago(t, stream.archivedAt)}
              />
            );
          })
        : null}
    </View>
  );
}

/**
 * The "⋯" menu beside Open. On the web it drops down under the button, over a backdrop that covers
 * the window; native apps have no fixed position for that backdrop, so there it opens as a sheet.
 */
function MoreMenu(props: { title: string; items: { icon: string; label: string; onPress: () => void }[]; theme: PluginTheme; styles: Styles }) {
  const { title, items, theme, styles } = props;
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  const rows = items.map((item) => (
    <Press
      key={item.label}
      accessibilityRole="menuitem"
      style={styles.menuItem}
      hoverStyle={styles.rowSelected}
      pressScale={1}
      onPress={() => {
        setOpen(false);
        item.onPress();
      }}
    >
      <Icon name={item.icon} size={14} color={theme.colors.foregroundMuted} />
      <Text style={styles.menuText}>{item.label}</Text>
    </Press>
  ));
  const sheet = Platform.OS !== "web";
  return (
    <View style={{ zIndex: 10 }}>
      {open && !sheet ? (
        <Pressable accessibilityLabel={t("preview.closeMenu")} style={styles.menuBackdrop} onPress={() => setOpen(false)} />
      ) : null}
      <Press
        accessibilityRole="button"
        accessibilityLabel={t("preview.more", { name: title })}
        accessibilityState={{ expanded: open }}
        style={styles.button}
        onPress={() => setOpen(!open)}
      >
        <Icon name="Ellipsis" size={16} color={theme.colors.foreground} />
      </Press>
      {open && !sheet ? (
        <View style={styles.menu} accessibilityRole="menu">
          {rows}
        </View>
      ) : null}
      {sheet ? (
        <Modal title={title} open={open} onOpenChange={setOpen}>
          <Modal.Content>
            <View accessibilityRole="menu">{rows}</View>
          </Modal.Content>
        </Modal>
      ) : null}
    </View>
  );
}

function Header(props: { title: string; sub: string; styles: Styles; children?: ReactNode }) {
  const { title, sub, styles, children } = props;
  return (
    <View style={styles.top}>
      <View style={{ flexShrink: 1 }}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {children ? <View style={styles.buttons}>{children}</View> : null}
    </View>
  );
}

/** Above a thread shown in place of the coordinator chat: the way back, what the thread is, and its actions. */
function ThreadHeader(props: {
  thread: { ref: AgentRef; title: string } | null;
  group: Group | undefined;
  pullRequest: number | undefined;
  onBack: () => void;
  onOpen: () => void;
  theme: PluginTheme;
  styles: Styles;
}) {
  const { thread, group, pullRequest, onBack, onOpen, theme, styles } = props;
  const { t } = useTranslation(messages);
  const sidebar = useMemo(() => makeSidebarStyles(theme), [theme]);
  const muted = theme.colors.foregroundMuted;
  // Beside an open side pane the chat column can be narrow: keep the title and both actions, drop labels.
  const [narrow, setNarrow] = useState(false);
  return (
    <View style={styles.threadHead} onLayout={(event) => setNarrow(event.nativeEvent.layout.width < 560)}>
      <Press accessibilityRole="button" accessibilityLabel={t("chrome.backToCoordinator")} style={styles.sideHeadButton} onPress={onBack}>
        <Icon name="ArrowLeft" size={14} color={muted} />
        <Text style={styles.tabText}>{t("coordinator")}</Text>
      </Press>
      {thread ? (
        <>
          {group ? <Mark group={group} theme={theme} styles={sidebar} /> : null}
          <Text style={[styles.threadTitle, { flexShrink: 1, minWidth: 0 }]} numberOfLines={1}>
            {thread.title}
          </Text>
          {group && !narrow ? <Text style={styles.muted} numberOfLines={1}>{t(`group.${group}`)}</Text> : null}
          {pullRequest ? <Text style={styles.muted}>{`#${pullRequest}`}</Text> : null}
          <View style={[styles.buttons, { marginLeft: "auto", flexShrink: 0 }]}>
            {narrow ? (
              <View style={styles.sideHeadButton}>
                <ResolveButton reference={thread.ref} resolved={group === "resolved"} theme={theme} />
              </View>
            ) : (
              <ResolveButton reference={thread.ref} resolved={group === "resolved"} theme={theme} style={styles.sideHeadButton} />
            )}
            <Press accessibilityRole="button" accessibilityLabel={t("chrome.openInWorkspace")} style={styles.sideHeadButton} onPress={onOpen}>
              <Icon name="ExternalLink" size={14} color={muted} />
              {narrow ? null : <Text style={styles.tabText}>{t("chrome.openInWorkspace")}</Text>}
            </Press>
          </View>
        </>
      ) : null}
    </View>
  );
}

/** One item of Summary's status line: a 12px label over a 20px value, and an optional reason under it. */
function StatusItem({ label, value, color, note, styles }: { label: string; value: string; color?: string; note?: string; styles: Styles }) {
  return (
    <View style={{ flexShrink: 1 }}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={[styles.statusValue, color ? { color } : null]}>{value}</Text>
      {note ? <Text style={styles.muted}>{note}</Text> : null}
    </View>
  );
}

function repoNames(repos: readonly string[]): string[] {
  return repos.map((repo) => repo.replace(/\/+$/, "").split("/").at(-1) ?? repo);
}

function LivePreview(props: {
  client: PluginClientContext;
  stream: StreamRecord;
  stopped: boolean;
  tab: Tab;
  onTab: (tab: Tab) => void;
  side: Side | null;
  onSide: (side: Side | null) => void;
  wide: boolean;
  onWide: (wide: boolean) => void;
  onConfirm: (kind: Confirm) => void;
  onBringIn: () => void;
  onOpen: OpenStream;
  /** The thread shown in place of the coordinator chat. */
  thread: string | undefined;
  onThread: (thread: string | null) => void;
  onStreamsChanged: () => void;
  navigation: Navigation;
  theme: PluginTheme;
  compact: boolean;
  styles: Styles;
}) {
  const { client, stream, stopped, tab, onTab, side, onSide, wide, onWide, onConfirm, onBringIn, onOpen, thread, onThread, onStreamsChanged, navigation, theme, compact, styles } = props;
  const { t, locale } = useTranslation(messages);
  const toast = useToast();
  const changed = useStreamsChanged(onStreamsChanged);
  const sidebarStyles = useMemo(() => makeSidebarStyles(theme), [theme]);
  const activity = useStreamActivity(stream);
  const waitingOnYou = useInbox(stream.name).items.length;
  // The tab bar's width, the tabs' width and the side buttons' width with their names; the buttons
  // drop their names (keeping their icons and accessibility labels) when the names do not fit.
  const [barWidth, setBarWidth] = useState(0);
  const [tabsWidth, setTabsWidth] = useState(0);
  const [namedWidth, setNamedWidth] = useState(0);
  const iconsOnly = barWidth > 0 && namedWidth > 0 && tabsWidth + 20 + namedWidth > barWidth;
  const files = useStreamFiles(stream.name);
  const readUsage = useRpc(streamUsageRpc);
  const usage = useQuery({ queryKey: ["streams", "usage", stream.name], queryFn: () => readUsage({ name: stream.name }) });
  const pauseRpc = useRpc(streamPauseRpc);
  const resumeRpc = useRpc(streamResumeRpc);
  const restartRpc = useRpc(streamRestartRpc);
  const pause = useMutation({
    mutationFn: (paused: boolean) => (paused ? resumeRpc({ name: stream.name }) : pauseRpc({ name: stream.name })),
    onSuccess: async (_result, paused) => {
      await changed();
      toast.show(paused ? t("pause.resumed") : t("pause.paused"), { variant: "success" });
    },
    onError: (error) => toast.error(error.message),
  });
  const restart = useMutation({ mutationFn: () => restartRpc({ name: stream.name }), onSuccess: changed });
  const title = streamTitle(stream);
  const workspaceId = stream.workspaceId ?? "";
  const openable = Boolean(stream.workspaceId && stream.coordinatorId) && !stopped;
  const chatting = Boolean(EmbeddedChat) && openable;
  // A stopped coordinator has no chat to show, so its preview starts on the summary.
  // Beside a chat, what opens beside it is no tab of its own; with no chat there is no Chat tab. A
  // compact layout has no room beside the chat, so there every tab stays.
  const tabs: readonly Tab[] = chatting && compact ? TABS : visibleTabs(chatting);
  const shown: Tab = tabs.includes(tab) ? tab : chatting ? "chat" : "summary";
  const openInWorkspace = (threadId: string, threadWorkspaceId: string) =>
    openThread(client, navigation, {
      threadId,
      threadWorkspaceId,
      coordinatorId: stream.coordinatorId ?? "",
      coordinatorWorkspaceId: workspaceId,
    });
  // A thread opens in place of the coordinator chat; with no chat to show it in, in its workspace.
  const openRow = (threadId: string, threadWorkspaceId: string) =>
    chatting ? onThread(threadId) : openInWorkspace(threadId, threadWorkspaceId);
  // Each live thread's current group, so a Usage row carries the sidebar's mark for it.
  const liveThreads = useMemo(
    () => new Map<string, LiveThread>(activity.ordered.flatMap(({ group, items }) => items.map((reference) => [reference.id, { group, reference }] as const))),
    [activity.ordered],
  );
  const threadAgent = useThreadAgent(thread);
  const threadGroup = thread ? activity.ordered.find((entry) => entry.items.some((ref) => ref.id === thread))?.group : undefined;
  // A thread asked for from elsewhere (a chat line, the sidebar) while there is no chat opens in its workspace.
  useEffect(() => {
    if (!thread || chatting || !threadAgent) return;
    onThread(null);
    openInWorkspace(thread, threadAgent.workspace.id);
  }, [thread, chatting, threadAgent?.workspace.id]);
  const openWorkspace = () => navigation?.openWorkspace({ workspaceId });
  const paused = Boolean(stream.pausedAt);
  const artifacts = files.data?.artifacts ?? [];
  const sideLabel = (name: Side) => (name === "inbox" ? t("inbox.tab") : name === "threads" ? t("threads") : name === "artifacts" ? t("artifacts") : t("tab.summary"));
  const inboxLabel = waitingOnYou ? t("inbox.tabCount", { count: waitingOnYou }) : t("inbox.tab");
  // The pane's title; the Inbox's carries its count.
  const paneTitle = (name: Side) => (
    <>
      <Text style={styles.sideTitle}>{sideLabel(name)}</Text>
      {name === "inbox" ? (
        <View style={styles.chip}>
          <Text style={styles.chipText}>{waitingOnYou}</Text>
        </View>
      ) : null}
    </>
  );
  // Beside a chat, Summary's links open the other panes; elsewhere they go to a tab, the inbox to its wide view.
  const besideChat = chatting && !compact;
  const seeInbox = () =>
    besideChat
      ? onSide("inbox")
      : workspaceId && stream.coordinatorId
        ? openInbox(client, navigation, { workspaceId, coordinatorId: stream.coordinatorId })
        : onTab("inbox");
  const inboxRows = (limit?: number) => (
    <InboxRows
      stream={stream.name}
      theme={theme}
      limit={limit}
      onSelect={(item) => openInbox(client, navigation, { workspaceId, coordinatorId: stream.coordinatorId ?? "", item: item.id })}
      onOpenAgent={(item) => openRow(item.agentId, item.agentWorkspaceId)}
    />
  );
  const tabLabel = (name: Tab) =>
    name === "threads"
      ? t("tab.threads", { count: activity.total })
      : name === "artifacts"
        ? t("tab.artifacts", { count: artifacts.length })
        : name === "inbox"
          ? inboxLabel
          : t(`tab.${name}`);

  // One body per tab, shared by the tab itself and the pane beside the chat (`beside`, which is narrow).
  const content = (name: Tab | Side, beside = false) => {
    switch (name) {
      case "summary":
        return (
          <View style={!beside && styles.tabBody}>
            <View style={styles.statusLine}>
              <StatusItem
                label={t("preview.needsReply")}
                value={String(activity.waiting)}
                color={activity.waiting ? theme.colors.statusWarning : undefined}
                styles={styles}
              />
              <StatusItem label={t("group.working")} value={String(activity.working)} styles={styles} />
              <StatusItem
                label={t("preview.cost")}
                value={usage.data ? formatUsd(usage.data.totalUsd, locale) : usage.error ? "—" : "…"}
                note={usage.error && !usage.data ? t("usage.error", { message: usage.error.message }) : undefined}
                styles={styles}
              />
            </View>
            <StatusBar ordered={activity.ordered} theme={theme} styles={sidebarStyles} style={styles.statusBar} />
            {activity.last ? (
              <Text style={[styles.muted, { marginTop: 8 }]}>
                {`${t("preview.lastActivity")} ${t("screen.lastActivity", { age: ago(t, activity.last) })}`}
              </Text>
            ) : null}
            <SectionHeader
              title={t("group.waiting")}
              count={waitingOnYou}
              action={waitingOnYou > 0 ? { label: t("files.seeAll"), accessibilityLabel: t("preview.seeAllInbox"), onPress: seeInbox } : undefined}
              theme={theme}
            />
            {inboxRows(3)}
            <SectionHeader title={t("threads")} count={activity.total} theme={theme} />
            {activity.total ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel={t("preview.openThreads")}
                pressScale={1}
                style={{ alignSelf: "flex-start", maxWidth: "100%" }}
                onPress={() => (tabs.includes("threads") ? onTab("threads") : onSide("threads"))}
              >
                <Text style={styles.muted} numberOfLines={1}>
                  {activity.ordered.map(({ group, items }) => `${t(`group.${group}`)} ${items.length}`).join(" · ")}
                </Text>
              </Press>
            ) : (
              <EmptyNote icon="ListTree" text={t("screen.noThreads")} theme={theme} />
            )}
            {workspaceId ? (
              <ArtifactsRow
                files={artifacts}
                title={t("preview.recentArtifacts")}
                theme={theme}
                workspaceId={workspaceId}
                onOpened={openWorkspace}
                pane={beside}
                onSeeAll={() => (tabs.includes("artifacts") ? onTab("artifacts") : onSide("artifacts"))}
              />
            ) : null}
          </View>
        );
      case "threads":
        return (
          <View style={!beside && styles.tabBody}>
            {activity.total ? (
              <ThreadGroups
                ordered={activity.ordered}
                pullRequests={activity.pullRequests}
                theme={theme}
                pane={beside}
                selectedId={chatting ? (thread ?? null) : undefined}
                coordinator={
                  chatting
                    ? () => {
                        onThread(null);
                        onTab("chat");
                      }
                    : undefined
                }
                onOpen={openRow}
              />
            ) : (
              <EmptyNote icon="ListTree" text={t("panel.empty")} theme={theme} />
            )}
          </View>
        );
      case "usage":
        return (
          <View style={styles.tabBody}>
            <UsageTab name={stream.name} threads={liveThreads} theme={theme} onOpen={openRow} />
          </View>
        );
      case "settings":
        return <StreamSettings name={stream.name} theme={theme} />;
      case "artifacts":
        return (
          <View style={!beside && styles.tabBody}>
            {files.data && workspaceId ? (
              <ContextTab
                folder={files.data.folder}
                context={files.data.context}
                artifacts={files.data.artifacts}
                theme={theme}
                workspaceId={workspaceId}
                onOpened={openWorkspace}
                pane={beside}
              />
            ) : (
              <Text style={files.error ? styles.error : styles.note}>
                {files.error ? t("panel.folderError", { message: files.error.message }) : t("loading")}
              </Text>
            )}
          </View>
        );
      case "inbox":
        return <View style={!beside && styles.tabBody}>{inboxRows()}</View>;
      default:
        return null;
    }
  };

  const tabButtons = tabs.map((name) => (
    <Press
      key={name}
      accessibilityRole="tab"
      accessibilityState={{ selected: shown === name }}
      style={[styles.tab, shown === name && styles.tabOn]}
      pressScale={1}
      onPress={() => onTab(name)}
    >
      <Text style={[styles.tabText, shown === name && styles.tabTextOn]}>{tabLabel(name)}</Text>
    </Press>
  ));

  return (
    <>
      <Header title={title} sub={[stream.goal, ...repoNames(stream.repos)].filter(Boolean).join(" · ")} styles={styles}>
        {stopped ? null : (
          <Press
            accessibilityRole="button"
            accessibilityState={{ disabled: pause.isPending }}
            disabled={pause.isPending}
            style={[styles.button, pause.isPending && styles.disabled]}
            onPress={() => pause.mutate(paused)}
          >
            <Icon name={paused ? "Play" : "Pause"} size={14} color={theme.colors.foreground} />
            <Text style={styles.buttonText}>{paused ? t("pause.resumeButton") : t("pause.button")}</Text>
          </Press>
        )}
        <MoreMenu
          title={title}
          theme={theme}
          styles={styles}
          items={[
            { icon: "Pencil", label: t("preview.rename"), onPress: () => onTab("settings") },
            { icon: "RotateCcw", label: t("restart.menu"), onPress: () => onConfirm("restart") },
            { icon: "Import", label: t("bringIn.menu"), onPress: onBringIn },
            { icon: "Archive", label: t("archive.menu"), onPress: () => onConfirm("archive") },
            { icon: "Trash2", label: t("remove.button"), onPress: () => onConfirm("remove") },
          ]}
        />
        {stopped ? null : (
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("screen.openStream", { name: title })}
            accessibilityState={{ disabled: !openable }}
            disabled={!openable}
            style={[styles.filled, !openable && styles.disabled]}
            onPress={() => onOpen(stream)}
          >
            <Text style={styles.filledText}>{t("preview.open")}</Text>
          </Press>
        )}
      </Header>

      {stopped ? (
        <View style={[styles.callout, { borderColor: theme.colors.statusDanger }]}>
          <Text style={[styles.calloutLabel, { color: theme.colors.statusDanger }]}>{t("screen.coordinatorStopped")}</Text>
          <Text style={styles.body}>{t("preview.stoppedBody")}</Text>
          {restart.error ? <Text style={styles.error}>{restart.error.message}</Text> : null}
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("screen.restartStream", { name: title })}
            accessibilityState={{ disabled: restart.isPending }}
            disabled={restart.isPending}
            style={[styles.filled, restart.isPending && styles.disabled]}
            onPress={() => restart.mutate()}
          >
            <Icon name="RotateCcw" size={14} color={theme.colors.accentForeground} />
            <Text style={styles.filledText}>{restart.isPending ? t("restart.busy") : t("restart.button")}</Text>
          </Press>
        </View>
      ) : null}

      <View style={styles.tabs} accessibilityRole="tablist" onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}>
        {/* A phone or a narrow window has no room for every tab, so the row scrolls sideways rather than cutting the rest off. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabScroll}
          contentContainerStyle={styles.tabGroup}
          onContentSizeChange={(width) => setTabsWidth(width)}
        >
          {tabButtons}
        </ScrollView>
        {shown === "chat" && !compact ? (
          <View
            style={styles.sideButtons}
            onLayout={(event) => {
              if (!iconsOnly) setNamedWidth(event.nativeEvent.layout.width);
            }}
          >
            {SIDES.map((name) => {
              const label = name === "inbox" ? inboxLabel : sideLabel(name);
              const on = side === name;
              return (
                <Press
                  key={name}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={on ? t("side.close", { name: label }) : t("side.open", { name: label })}
                  style={[styles.sideButton, on && styles.sideButtonOn]}
                  onPress={() => onSide(toggleSide(side, name))}
                >
                  <Icon name={SIDE_ICONS[name]} size={14} color={on ? theme.colors.foreground : theme.colors.foregroundMuted} />
                  {iconsOnly ? null : <Text style={[styles.tabText, on && styles.tabTextOn]}>{sideLabel(name)}</Text>}
                  {name === "inbox" && waitingOnYou ? <Text style={styles.waitingCount}>{waitingOnYou}</Text> : null}
                </Press>
              );
            })}
          </View>
        ) : null}
      </View>

      {shown === "chat" && EmbeddedChat && stream.coordinatorId ? (
        side && wide && !compact ? (
          <View style={styles.wide}>
            <View style={styles.sideHead}>
              <Press accessibilityRole="button" style={styles.sideHeadButton} onPress={() => onWide(false)}>
                <Icon name="ArrowLeft" size={14} color={theme.colors.foregroundMuted} />
                <Text style={styles.tabText}>{t("side.back")}</Text>
              </Press>
              {paneTitle(side)}
            </View>
            <ScrollView style={styles.sideScroll} contentContainerStyle={styles.sideBody}>
              {content(side)}
            </ScrollView>
          </View>
        ) : (
          <View style={styles.chatRow}>
            <View style={styles.chat}>
              {thread ? (
                <>
                  <ThreadHeader
                    thread={threadAgent}
                    group={threadGroup}
                    pullRequest={threadAgent ? (activity.pullRequests[threadAgent.workspace.id]?.number ?? undefined) : undefined}
                    onBack={() => onThread(null)}
                    onOpen={() => (threadAgent ? openInWorkspace(thread, threadAgent.workspace.id) : undefined)}
                    theme={theme}
                    styles={styles}
                  />
                  {/* Waits for the thread's host, so a thread on another host does not open on this one. */}
                  <View style={{ flex: 1 }}>
                    {threadAgent ? (
                      <EmbeddedChat key={thread} agentId={thread} hostId={threadAgent.ref.hostId} />
                    ) : (
                      <Text style={[styles.note, { padding: 12 }]}>{t("loading")}</Text>
                    )}
                  </View>
                </>
              ) : (
                <EmbeddedChat agentId={stream.coordinatorId} />
              )}
            </View>
            {side && !compact ? (
              <View style={styles.side}>
                <View style={styles.sideHead}>
                  {paneTitle(side)}
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel={t("side.widen", { name: sideLabel(side) })}
                    style={[styles.sideHeadButton, { marginLeft: "auto" }]}
                    onPress={() => onWide(true)}
                  >
                    <Icon name="Maximize2" size={14} color={theme.colors.foregroundMuted} />
                  </Press>
                </View>
                <ScrollView style={styles.sideScroll} contentContainerStyle={styles.sideBody}>
                  {content(side, true)}
                </ScrollView>
              </View>
            ) : null}
          </View>
        )
      ) : (
        content(shown)
      )}
    </>
  );
}

function ArchivedPreview(props: {
  stream: ArchivedStream;
  onConfirm: (kind: Confirm) => void;
  onReopened: OpenStream;
  onStreamsChanged: () => void;
  styles: Styles;
}) {
  const { stream, onConfirm, onReopened, onStreamsChanged, styles } = props;
  const { t } = useTranslation(messages);
  const changed = useStreamsChanged(onStreamsChanged);
  const unarchive = useRpc(streamUnarchiveRpc);
  const reopen = useMutation({
    mutationFn: () => unarchive({ folder: stream.folder }),
    onSuccess: async (record) => {
      await changed();
      onReopened(record);
    },
  });
  const title = streamTitle(stream);
  return (
    <>
      <Header
        title={title}
        sub={[stream.goal, t("archived.archivedAt", { age: ago(t, stream.archivedAt) })].filter(Boolean).join(" · ")}
        styles={styles}
      />
      <Text style={styles.note}>{t("preview.archivedNote")}</Text>
      {reopen.error ? <Text style={styles.error}>{reopen.error.message}</Text> : null}
      <View style={styles.buttons}>
        <Press
          accessibilityRole="button"
          accessibilityLabel={t("archived.deleteLabel", { name: title })}
          disabled={reopen.isPending}
          style={styles.button}
          onPress={() => onConfirm("remove")}
        >
          <Text style={styles.buttonText}>{t("remove.button")}</Text>
        </Press>
        <Press
          accessibilityRole="button"
          accessibilityLabel={t("archived.reopenLabel", { name: title })}
          accessibilityState={{ disabled: reopen.isPending }}
          disabled={reopen.isPending}
          style={[styles.filled, reopen.isPending && styles.disabled]}
          onPress={() => reopen.mutate()}
        >
          <Text style={styles.filledText}>{reopen.isPending ? t("archived.reopening") : t("archived.reopen")}</Text>
        </Press>
      </View>
    </>
  );
}

/**
 * Asks before archiving (stops the agents, keeps the folder), deleting (removes the folder for good,
 * archiving a live stream first) or restarting the coordinator.
 */
function ConfirmModal(props: {
  kind: Confirm;
  title: string;
  target: { name: string } | { folder: string };
  onClose: () => void;
  onDone: () => Promise<void>;
  theme: PluginTheme;
  styles: Styles;
}) {
  const { kind, title, target, onClose, onDone, theme, styles } = props;
  const { t } = useTranslation(messages);
  const archive = useRpc(streamArchiveRpc);
  const remove = useRpc(streamDeleteRpc);
  const restart = useRpc(streamRestartRpc);
  const mutation = useMutation({
    mutationFn: async () => {
      if (kind === "remove") await remove(target);
      else if ("name" in target) await (kind === "archive" ? archive(target) : restart(target));
    },
    onSuccess: async () => {
      onClose();
      await onDone();
    },
  });
  const destructive = kind !== "restart";
  return (
    <Modal title={t(`${kind}.title`, { name: title })} open onOpenChange={(open) => (open ? null : onClose())}>
      <Modal.Content>
        <Text style={styles.note}>{t(`${kind}.body`)}</Text>
        {kind === "remove" ? (
          <View style={styles.facts}>
            <Text style={[styles.fact, { color: theme.colors.foregroundMuted }]}>{t("remove.untouched")}</Text>
            <Text style={[styles.fact, styles.factLine]}>{t("remove.untouchedRepos")}</Text>
            <Text style={[styles.fact, styles.factLine]}>{t("remove.untouchedContext")}</Text>
          </View>
        ) : null}
        {mutation.error ? <Text style={styles.error}>{mutation.error.message}</Text> : null}
        <View style={styles.modalButtons}>
          <Press accessibilityRole="button" style={[styles.button, { flex: 1 }]} onPress={onClose}>
            <Text style={styles.buttonText}>{t("cancel")}</Text>
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityState={{ disabled: mutation.isPending }}
            disabled={mutation.isPending}
            style={[destructive ? styles.danger : styles.filled, { flex: 1 }, mutation.isPending && styles.disabled]}
            onPress={() => mutation.mutate()}
          >
            <Text style={styles.filledText}>{mutation.isPending ? t(`${kind}.busy`) : kind === "restart" ? t("restart.button") : t(`${kind}.confirm`)}</Text>
          </Press>
        </View>
      </Modal.Content>
    </Modal>
  );
}

export function makeStreamsScreen(client: PluginClientContext, onStreamsChanged: () => void) {
  return function StreamsScreen({ theme, layout, navigation, params }: PluginScreenProps) {
    const compact = layout.compact;
    const styles = useMemo(() => makeStyles(theme, compact), [theme, compact]);
    const { t } = useTranslation(messages);
    const toast = useToast();
    const changed = useStreamsChanged(onStreamsChanged);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [dialogPrompt, setDialogPrompt] = useState("");
    const openNew = (prompt = "") => {
      setDialogPrompt(prompt);
      setDialogOpen(true);
    };
    const [screenWidth, setScreenWidth] = useState(0);
    const [chosen, setChosen] = useState<Selection | null>(null);
    const [tab, setTab] = useState<Tab>("chat");
    // What shows beside the chat stays open while you move between streams.
    const [side, setSide] = useState<Side | null>(null);
    // Whether the side pane is widened over the chat; closing the side pane ends it.
    const [wide, setWide] = useState(false);
    // Compact layouts show the list or the preview, never both.
    const [previewing, setPreviewing] = useState(false);
    const [confirm, setConfirm] = useState<Confirm | null>(null);
    const [bringingIn, setBringingIn] = useState(false);
    const bringIn = useRpc(streamBringInRpc);
    const list = useRpc(streamsListRpc);
    const query = useQuery({ queryKey: ["streams", "list"], queryFn: () => list({}) });
    const readArchived = useRpc(streamsArchivedRpc);
    const archivedQuery = useQuery({ queryKey: ["streams", "archived"], queryFn: () => readArchived({}) });
    const live = query.data?.streams ?? [];
    const archived = archivedQuery.data?.streams ?? [];
    // The sidebar's Streams view lists the same streams, so wide layouts drop the left column beside it.
    const listHidden = useSidebarShowsStreams(client) && !compact;
    // Without the list there is no first stream to fall back on; "Pick a stream" points at the sidebar.
    const selection = query.data && (chosen || !listHidden) ? selectionFor(live, archived, chosen) : null;
    const liveStream = selection?.kind === "live" ? live.find((stream) => stream.name === selection.name) : undefined;
    const archivedStream = selection?.kind === "archived" ? archived.find((stream) => stream.folder === selection.folder) : undefined;
    const stopped = useCoordinatorStopped(liveStream);
    const pane = paneFor(selection, stopped);
    const thread = selection?.kind === "live" ? selection.thread : undefined;
    useEffect(() => setPicked({ stream: liveStream?.name ?? null, thread: thread ?? null }), [liveStream?.name, thread]);
    useEffect(() => () => setPicked({ stream: null, thread: null }), []);
    const noStreams = Boolean(query.data) && live.length === 0;
    // With no live stream and nothing chosen from the archive, the preview explains how to start.
    const welcome = noStreams && pane === "empty";

    const openStream: OpenStream = (stream) => {
      if (!stream.workspaceId || !stream.coordinatorId) return;
      showStream(client, navigation, { workspaceId: stream.workspaceId, coordinatorId: stream.coordinatorId });
    };
    const select = (next: Selection) => {
      setChosen(next);
      setTab("chat");
      setPreviewing(true);
    };

    // { select: <stream>, thread?, tab?, confirm?, at } previews a stream, on a tab or with a thread in
    // place of its coordinator chat, or asks to archive or delete it. Buttons without navigation (the
    // header menu, a thread's header and pills, chat lines) come here this way too.
    const selected = useRef<string | null>(null);
    useEffect(() => {
      const target = selectionFromParams(params);
      const key = `${params.select}|${params.at ?? ""}`;
      if (!target || selected.current === key) return;
      selected.current = key;
      setChosen(target);
      setTab(tabFromParam(params.tab));
      setPreviewing(true);
      const kind = params.confirm;
      setConfirm(kind === "archive" || kind === "remove" || kind === "restart" ? kind : null);
    });

    const leftPane = (
      <ScrollView style={styles.left} contentContainerStyle={styles.leftBody}>
        <View style={styles.leftTop}>
          <Text style={styles.leftTitle}>{t("streams")}</Text>
          <Press accessibilityRole="button" accessibilityLabel={t("newStream")} style={styles.filled} onPress={() => openNew()}>
            <Icon name="Plus" size={14} color={theme.colors.accentForeground} />
            {compact && !noStreams ? null : <Text style={styles.filledText}>{t("newStream")}</Text>}
          </Press>
        </View>
        {compact && noStreams ? <Welcome theme={theme} styles={styles} onNew={openNew} /> : null}
        {query.isPending ? <Text style={[styles.note, { paddingHorizontal: 6 }]}>{t("screen.loadingStreams")}</Text> : null}
        {query.error ? <Text style={[styles.error, { paddingHorizontal: 6 }]}>{t("screen.readError", { message: query.error.message })}</Text> : null}
        {live.map((stream) => (
          <StreamRow
            key={stream.name}
            stream={stream}
            selected={!compact && selection?.kind === "live" && selection.name === stream.name}
            theme={theme}
            styles={styles}
            onSelect={() => select({ kind: "live", name: stream.name })}
            onOpen={!EmbeddedChat && stream.workspaceId && stream.coordinatorId ? () => openStream(stream) : undefined}
          />
        ))}
        {archivedQuery.error ? (
          <Text style={[styles.error, { paddingHorizontal: 6 }]}>{t("archived.readError", { message: archivedQuery.error.message })}</Text>
        ) : null}
        <ArchivedSection
          streams={archived}
          selection={compact ? null : selection}
          theme={theme}
          styles={styles}
          onSelect={select}
        />
      </ScrollView>
    );

    // The chat scrolls itself and fills the space under the tabs, so it sits in a box that does not scroll.
    const chatShown = tab === "chat" && Boolean(EmbeddedChat) && pane === "live" && Boolean(liveStream?.workspaceId && liveStream?.coordinatorId);
    // A pane beside the chat on a narrow screen folds the list to initials, so the chat keeps its width.
    const folded = !compact && chatShown && side !== null && !wide && listFolds(screenWidth, true);
    const rail = (
      <ScrollView style={styles.rail} contentContainerStyle={styles.railBody}>
        <Press accessibilityRole="button" accessibilityLabel={t("newStream")} style={[styles.filled, { paddingHorizontal: 0, width: 32, marginBottom: 8 }]} onPress={() => openNew()}>
          <Icon name="Plus" size={14} color={theme.colors.accentForeground} />
        </Press>
        {live.map((stream) => (
          <RailRow
            key={stream.name}
            stream={stream}
            selected={selection?.kind === "live" && selection.name === stream.name}
            theme={theme}
            styles={styles}
            onSelect={() => select({ kind: "live", name: stream.name })}
          />
        ))}
      </ScrollView>
    );
    const RightBox = chatShown ? View : ScrollView;
    const rightBox = chatShown ? { style: [styles.right, styles.rightBody] } : { style: styles.right, contentContainerStyle: styles.rightBody };
    const rightPane = (
      <RightBox {...rightBox}>
        {compact ? (
          <Press accessibilityRole="button" style={styles.back} pressScale={1} onPress={() => setPreviewing(false)}>
            <Icon name="ChevronLeft" size={16} color={theme.colors.foregroundMuted} />
            <Text style={styles.note}>{t("preview.back")}</Text>
          </Press>
        ) : null}
        {/* While the list loads, the left column says so; the right stays blank rather than "Pick a stream". */}
        {welcome ? <Welcome theme={theme} styles={styles} onNew={openNew} /> : null}
        {query.data && !welcome && (pane === "empty" || (pane === "archived" && !archivedStream) || ((pane === "live" || pane === "stopped") && !liveStream)) ? (
          <View style={styles.empty}>
            <Text style={[styles.body, { fontSize: 15 }]}>{t("preview.pickTitle")}</Text>
            <Text style={[styles.note, { textAlign: "center" }]}>{t("preview.pickBody")}</Text>
          </View>
        ) : null}
        {pane === "archived" && archivedStream ? (
          <ArchivedPreview
            key={archivedStream.folder}
            stream={archivedStream}
            onConfirm={setConfirm}
            onReopened={openStream}
            onStreamsChanged={onStreamsChanged}
            styles={styles}
          />
        ) : null}
        {(pane === "live" || pane === "stopped") && liveStream ? (
          <LivePreview
            key={liveStream.name}
            client={client}
            stream={liveStream}
            stopped={stopped}
            tab={tab}
            onTab={setTab}
            side={side}
            onSide={(next) => {
              setSide(next);
              if (!next) setWide(false);
            }}
            wide={wide}
            onWide={setWide}
            onConfirm={setConfirm}
            onBringIn={() => setBringingIn(true)}
            onOpen={openStream}
            thread={thread}
            onThread={(next) => {
              setChosen(next ? { kind: "live", name: liveStream.name, thread: next } : { kind: "live", name: liveStream.name });
              if (next) setTab("chat");
            }}
            onStreamsChanged={onStreamsChanged}
            navigation={navigation}
            theme={theme}
            compact={compact}
            styles={styles}
          />
        ) : null}
      </RightBox>
    );

    const confirmTarget = liveStream ? { name: liveStream.name } : archivedStream ? { folder: archivedStream.folder } : null;
    const confirmTitle = liveStream ? streamTitle(liveStream) : archivedStream ? streamTitle(archivedStream) : "";
    return (
      <View style={styles.screen} onLayout={(event) => setScreenWidth(event.nativeEvent.layout.width)}>
        {compact ? (previewing && selection ? rightPane : leftPane) : (
          <>
            {listHidden ? null : folded ? rail : leftPane}
            {rightPane}
          </>
        )}
        {confirm && confirmTarget ? (
          <ConfirmModal
            kind={confirm}
            title={confirmTitle}
            target={confirmTarget}
            onClose={() => setConfirm(null)}
            onDone={changed}
            theme={theme}
            styles={styles}
          />
        ) : null}
        {liveStream ? (
          <Modal title={t("bringIn.menu")} open={bringingIn} onOpenChange={setBringingIn}>
            <Modal.Content>
              <BringInPicker
                theme={theme}
                onBringIn={async (agentId) => {
                  await bringIn({ name: liveStream.name, agentId });
                  toast.show(t("bringIn.done"), { variant: "success" });
                }}
                onClose={() => setBringingIn(false)}
              />
            </Modal.Content>
          </Modal>
        ) : null}
        <NewStreamDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          theme={theme}
          onCreated={openStream}
          onStreamsChanged={onStreamsChanged}
          initialPrompt={dialogPrompt}
        />
      </View>
    );
  };
}
