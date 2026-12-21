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
import { ScrollView, type StyleProp, Text, View, type ViewStyle } from "react-native";
import { type StreamRecord, streamsListRpc } from "../shared/rpc";
import { type Group, statusBar, statusSections } from "../shared/status";
import { streamTitle } from "../shared/streams";
import { ringColor, useAllStreamThreads, useStreamThreads } from "./stream-threads";
import { Chevron, Press, PulseDot } from "./motion";
import { COLLAPSED, type Navigation, type Styles, ThreadRow, makeStyles, openStreamThread } from "./sidebar-rows";
import { type Picked, usePicked } from "./selection";
import { selectParams } from "./streams-view";
import { messages } from "./i18n";

type Mode = "stream" | "status";

// shortcut: kept in memory only, lost on app reload; move to plugin storage if Paseo adds one for sidebar views
let lastMode: Mode = "stream";

/** A stream's thin status bar; `style` places it outside the sidebar (the Streams screen's Summary). */
export function StatusBar(props: {
  ordered: { group: Group; items: readonly AgentRef[] }[];
  theme: PluginTheme;
  styles: Styles;
  style?: StyleProp<ViewStyle>;
}) {
  const { ordered, theme, styles, style } = props;
  const { t } = useTranslation(messages);
  const segments = statusBar(Object.fromEntries(ordered.map(({ group, items }) => [group, items.length])));
  if (segments.length === 0) return null;
  return (
    <View
      accessible
      accessibilityLabel={segments.map(({ key, count }) => `${t(`group.${key}`)} ${count}`).join(", ")}
      style={[styles.bar, style]}
    >
      {segments.map(({ key, count }) => (
        <View key={key} style={{ flex: count, backgroundColor: ringColor(theme, key) }} />
      ))}
    </View>
  );
}

function StreamItem(props: {
  client: PluginClientContext;
  stream: StreamRecord;
  theme: PluginTheme;
  styles: Styles;
  navigation: Navigation;
  activeKey: string | null;
  /** What the Streams screen shows, while it is open; null in a workspace tab. */
  picked: Picked | null;
}) {
  const { client, stream, theme, styles, navigation, activeKey, picked } = props;
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState<Record<string, boolean>>({});
  // The view spans hosts, so a bare agent id does not resolve here; look up the coordinator's ref first.
  const [coordinatorRef] = useAgents({ where: (agent) => agent.id === stream.coordinatorId });
  const coordinator = useAgent(coordinatorRef ?? "", (agent) => ({
    ref: agent.ref,
    id: agent.id,
    parentAgentId: agent.parentAgentId,
    labels: agent.labels,
    workspace: agent.workspace,
  }));
  const { ordered, pullRequests } = useStreamThreads(coordinator);
  // As pressing its row on the Streams screen does: the stream's preview on the Chat tab.
  const openStream = () => {
    client.openScreen({ screenId: "streams", params: selectParams(stream.name, { tab: "chat" }) });
    setOpen(true);
  };
  const streamSelected = picked
    ? picked.stream === stream.name && !picked.thread
    : Boolean(coordinator && activeKey === coordinator.ref.key);
  const waiting = ordered.find((entry) => entry.group === "waiting")?.items.length ?? 0;
  const name = streamTitle(stream);
  return (
    <View style={{ marginBottom: 8 }}>
      {/* The chevron shows the threads; the name shows the stream on the Streams screen. */}
      <View style={styles.streamRow}>
        <Press
          hoverStyle={styles.hover}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={t("sidebar.toggleThreads", { name })}
          style={styles.chevron}
          onPress={() => setOpen((value) => !value)}
        >
          <Chevron open={open} color={theme.colors.foregroundMuted} size={14} />
        </Press>
        <Press
          hoverStyle={styles.hover}
          accessibilityRole="button"
          accessibilityLabel={
            waiting ? t("sidebar.openCoordinatorWaiting", { name, count: waiting }) : t("sidebar.openCoordinator", { name })
          }
          style={[styles.streamName, streamSelected && styles.selected]}
          onPress={openStream}
        >
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {waiting ? (
            <>
              <PulseDot color={theme.colors.statusWarning} size={6} />
              <Text style={styles.waiting}>{waiting}</Text>
            </>
          ) : null}
        </Press>
      </View>
      <StatusBar ordered={ordered} theme={theme} styles={styles} />
      {open && coordinator ? (
        <View>
          <View pointerEvents="none" style={styles.guide} />
          <Press
            hoverStyle={styles.hover}
            accessibilityRole="button"
            accessibilityLabel={t("sidebar.openCoordinator", { name })}
            style={[styles.coordinator, streamSelected && styles.selected]}
            onPress={openStream}
          >
            <Icon name="Bot" size={14} color={theme.colors.accent} />
            <Text style={styles.coordinatorLabel}>{t("coordinator")}</Text>
          </Press>
          {ordered.map(({ group, items }) => {
            const collapsible = COLLAPSED.includes(group);
            const shown = groupsOpen[group] ?? !collapsible;
            const label = (
              <>
                {collapsible ? <Chevron open={shown} color={theme.colors.foregroundMuted} size={12} /> : null}
                <Text style={styles.groupName}>{t(`group.${group}`)}</Text>
                <Text style={styles.groupCount}>{items.length}</Text>
              </>
            );
            return (
              <View key={group}>
                {collapsible ? (
                  <Press
                    accessibilityRole="button"
                    accessibilityState={{ expanded: shown }}
                    pressScale={1}
                    style={[styles.groupRow, { paddingLeft: 36 }]}
                    onPress={() => setGroupsOpen((value) => ({ ...value, [group]: !shown }))}
                  >
                    {label}
                  </Press>
                ) : (
                  <View style={styles.groupRow}>{label}</View>
                )}
                {shown
                  ? items.map((reference) => (
                      <ThreadRow
                        key={reference.key}
                        reference={reference}
                        group={group}
                        theme={theme}
                        styles={styles}
                        selected={picked ? picked.thread === reference.id : activeKey === reference.key}
                        pullRequests={pullRequests}
                        onOpen={(ref, workspace) => openStreamThread(client, navigation, stream, ref, workspace)}
                      />
                    ))
                  : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** Every thread of every stream by state; idle and resolved share one collapsed section at the bottom. */
function StatusView(props: {
  client: PluginClientContext;
  streams: readonly StreamRecord[];
  theme: PluginTheme;
  styles: Styles;
  navigation: Navigation;
  activeKey: string | null;
  picked: Picked | null;
}) {
  const { client, streams, theme, styles, navigation, activeKey, picked } = props;
  const { t } = useTranslation(messages);
  const [sectionsOpen, setSectionsOpen] = useState<Record<string, boolean>>({});
  const { ordered, pullRequests } = useAllStreamThreads(streams.map((stream) => stream.name));
  const titles = new Map(streams.map((stream) => [stream.name, streamTitle(stream)]));
  const sections = statusSections(ordered.map(({ group, items }) => ({ group, items: items.map((reference) => ({ reference, group })) })));
  if (sections.length === 0) return <Text style={styles.note}>{t("sidebar.noThreads")}</Text>;
  const onOpen = (reference: AgentRef, workspace: WorkspaceRef, name: string | undefined) =>
    openStreamThread(client, navigation, streams.find((stream) => stream.name === name), reference, workspace);
  return (
    <>
      {sections.map(({ section, items }, index) => {
        const shown = sectionsOpen[section] ?? !COLLAPSED.includes(section);
        return (
          <View key={section}>
            <Press
              accessibilityRole="button"
              accessibilityState={{ expanded: shown }}
              pressScale={1}
              style={[styles.section, index === 0 && { marginTop: 4 }]}
              onPress={() => setSectionsOpen((value) => ({ ...value, [section]: !shown }))}
            >
              {shown ? null : <Chevron open={false} color={theme.colors.foregroundMuted} size={12} />}
              <View style={[styles.dot, { width: 6, height: 6, backgroundColor: ringColor(theme, section === "done" ? "idle" : section) }]} />
              <Text style={styles.sectionName} numberOfLines={1}>
                {section === "done" ? t("sidebar.idleResolved") : t(`group.${section}`)}
              </Text>
              <View style={styles.chip}>
                <Text style={styles.chipText}>{items.length}</Text>
              </View>
            </Press>
            {shown
              ? items.map(({ reference, group }) => (
                  <ThreadRow
                    key={reference.key}
                    reference={reference}
                    group={group}
                    theme={theme}
                    styles={styles}
                    selected={picked ? picked.thread === reference.id : activeKey === reference.key}
                    pullRequests={pullRequests}
                    onOpen={onOpen}
                    streamTitles={titles}
                  />
                ))
              : null}
          </View>
        );
      })}
    </>
  );
}

export function makeStreamsSidebarView(client: PluginClientContext) {
  return function StreamsSidebarView({ theme, navigation, active }: PluginSidebarViewProps) {
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const { t } = useTranslation(messages);
    const [mode, setModeState] = useState<Mode>(lastMode);
    const setMode = (value: Mode) => setModeState((lastMode = value));
    const list = useRpc(streamsListRpc);
    const streams = useQuery({ queryKey: ["streams", "list"], queryFn: () => list({}), refetchInterval: 30_000 });
    // Workspaces stay in Paseo's own sidebar, with its filters, badges and pins; this view lists streams only.
    // Hosts before 0.21 have no sidebar view controller, so the way back is Settings → Sidebar there.
    const views = client.sidebarView as PluginClientContext["sidebarView"] | undefined;
    const activeKey = active.agent?.key ?? null;
    const screenPicked = usePicked();
    // With an agent tab active, its row stays highlighted; on the Streams screen, what the screen shows.
    const picked = !active.agent && screenPicked.stream ? screenPicked : null;
    const all = streams.data?.streams ?? [];
    const tab = (value: Mode, label: string) => (
      <Press
        accessibilityRole="tab"
        accessibilityState={{ selected: mode === value }}
        pressScale={1}
        style={[styles.tab, mode === value && { backgroundColor: theme.colors.surface2 }]}
        onPress={() => setMode(value)}
      >
        <Text
          style={
            mode === value
              ? { color: theme.colors.foreground, fontSize: 13, fontWeight: "500" }
              : { color: theme.colors.foregroundMuted, fontSize: 13 }
          }
        >
          {label}
        </Text>
      </Press>
    );
    return (
      <ScrollView contentContainerStyle={styles.list}>
        {views ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingRight: 12 }}>
              <Press
                hoverStyle={styles.hover}
                accessibilityRole="button"
                accessibilityLabel={t("sidebar.showWorkspaces")}
                style={styles.back}
                onPress={() => void views.selectDefault()}
              >
                <Icon name="ArrowLeft" size={14} color={theme.colors.foregroundMuted} />
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{t("sidebar.workspaces")}</Text>
              </Press>
              <Press
                hoverStyle={styles.hover}
                accessibilityRole="button"
                accessibilityLabel={t("board.title")}
                style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 28, paddingHorizontal: 8, borderRadius: 7 }}
                onPress={() => client.openScreen({ screenId: "board" })}
              >
                <Icon name="ListTree" size={13} color={theme.colors.foregroundMuted} />
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{t("board.title")}</Text>
              </Press>
            </View>
            <View style={styles.separator} />
          </>
        ) : null}
        <View accessibilityRole="tablist" style={styles.tabs}>
          {tab("stream", t("sidebar.byStream"))}
          {tab("status", t("sidebar.byStatus"))}
        </View>
        {streams.error ? <Text style={styles.note}>{t("sidebar.readError")}</Text> : null}
        {streams.data && all.length === 0 ? <Text style={styles.note}>{t("sidebar.empty")}</Text> : null}
        {mode === "status" && all.length > 0 ? (
          <StatusView client={client} streams={all} theme={theme} styles={styles} navigation={navigation} activeKey={activeKey} picked={picked} />
        ) : null}
        {mode === "stream"
          ? all.map((stream) => (
              <StreamItem
                client={client}
                key={stream.name}
                stream={stream}
                theme={theme}
                styles={styles}
                navigation={navigation}
                activeKey={activeKey}
                picked={picked}
              />
            ))
          : null}
      </ScrollView>
    );
  };
}
