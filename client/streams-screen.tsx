import {
  type PluginClientContext,
  type PluginScreenProps,
  useAgent,
  useAgents,
  usePaseo,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import {
  type ArchivedStream,
  type StreamRecord,
  streamDeleteRpc,
  streamRestartRpc,
  streamUnarchiveRpc,
  streamsArchivedRpc,
  streamsListRpc,
} from "../shared/rpc";
import { coordinatorStopped, isThreadOf, streamTitle } from "../shared/streams";
import { agoParts } from "../shared/status";
import { ringColor, useStreamThreads } from "./stream-threads";
import { openThread, showStream } from "./navigate";
import { Press } from "./motion";
import { NewStreamDialog } from "./new-stream-dialog";
import { PausedBadge } from "./paused-badge";
import { messages } from "./i18n";

type Styles = ReturnType<typeof makeStyles>;
type OpenStream = (stream: StreamRecord) => void;

function makeStyles(theme: PluginTheme, compact: boolean) {
  return {
    screen: { flex: 1, backgroundColor: theme.colors.surface0 },
    body: { padding: compact ? 16 : 32, gap: 20, maxWidth: 1100, width: "100%" as const, alignSelf: "center" as const },
    header: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const },
    title: { color: theme.colors.foreground, fontSize: compact ? 22 : 26, fontWeight: "600" as const },
    grid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 12 },
    card: {
      width: compact ? ("100%" as const) : ("31.8%" as const),
      minHeight: 120,
      padding: 16,
      gap: 6,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
    },
    cardHover: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 },
    newCard: {
      borderStyle: "dashed" as const,
      backgroundColor: "transparent",
      alignItems: "center" as const,
      justifyContent: "center" as const,
    },
    name: { color: theme.colors.foreground, fontSize: 16, fontWeight: "600" as const },
    goal: { color: theme.colors.foregroundMuted, fontSize: 13 },
    meta: { color: theme.colors.foregroundMuted, fontSize: 12, marginTop: "auto" as const },
    groupRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
    ring: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
    button: {
      minHeight: 36,
      paddingHorizontal: 14,
      borderRadius: 8,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 6,
      backgroundColor: theme.colors.accent,
    },
    buttonText: { color: theme.colors.accentForeground, fontSize: 14, fontWeight: "600" as const },
    restart: { alignSelf: "flex-start" as const, minHeight: 32, marginTop: "auto" as const },
    error: { color: theme.colors.statusDanger, fontSize: 13 },
    archivedToggle: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, alignSelf: "flex-start" as const },
    sectionTitle: { color: theme.colors.foregroundMuted, fontSize: 14, fontWeight: "600" as const },
    archivedRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 12,
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    archivedText: { flex: 1, gap: 2 },
    secondary: { backgroundColor: theme.colors.surface2 },
    secondaryText: { color: theme.colors.foreground, fontSize: 14 },
    danger: { backgroundColor: theme.colors.statusDanger },
    muted: { color: theme.colors.foregroundMuted, fontSize: 14 },
  };
}

/**
 * Whether the stream's coordinator is gone or archived, read from the daemon: the app's agent list
 * leaves archived agents out, so it cannot tell an archived coordinator from one not loaded yet.
 */
function useCoordinatorStopped(stream: StreamRecord): boolean {
  const paseo = usePaseo();
  const query = useQuery({
    queryKey: ["streams", "coordinator", stream.coordinatorId ?? ""],
    queryFn: async () => {
      if (!stream.coordinatorId) return null;
      const agent = (await paseo.agents.ref(stream.coordinatorId).refresh())?.agent;
      return agent ? { archivedAt: agent.archivedAt ?? null } : null;
    },
  });
  return query.isSuccess && coordinatorStopped(stream, query.data);
}

/** A stream whose coordinator stopped: its title, that it stopped, and a Restart button. */
function StoppedCard(props: { stream: StreamRecord; styles: Styles; theme: PluginTheme; onStreamsChanged: () => void }) {
  const { stream, styles, theme, onStreamsChanged } = props;
  const { t } = useTranslation(messages);
  const queryClient = useQueryClient();
  const restart = useRpc(streamRestartRpc);
  const mutation = useMutation({
    mutationFn: () => restart({ name: stream.name }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["streams"] });
      onStreamsChanged();
    },
  });
  return (
    <View style={styles.card}>
      <Text style={styles.name} numberOfLines={1}>
        {streamTitle(stream)}
      </Text>
      {stream.pausedAt ? <PausedBadge theme={theme} /> : null}
      <Text style={styles.goal}>{t("screen.coordinatorStopped")}</Text>
      {mutation.error ? <Text style={styles.error}>{mutation.error.message}</Text> : null}
      <Press
        accessibilityRole="button"
        accessibilityLabel={t("screen.restartStream", { name: streamTitle(stream) })}
        accessibilityState={{ disabled: mutation.isPending }}
        disabled={mutation.isPending}
        style={[styles.button, styles.restart, mutation.isPending && { opacity: 0.5 }]}
        onPress={() => mutation.mutate()}
      >
        <Icon name="RotateCcw" size={14} color={theme.colors.accentForeground} />
        <Text style={styles.buttonText}>{mutation.isPending ? t("restart.busy") : t("restart.button")}</Text>
      </Press>
    </View>
  );
}

function StreamCard(props: { stream: StreamRecord; styles: Styles; theme: PluginTheme; onOpen: OpenStream; onStreamsChanged: () => void }) {
  const { stream, styles, theme, onOpen, onStreamsChanged } = props;
  const stopped = useCoordinatorStopped(stream);
  if (stopped) return <StoppedCard stream={stream} styles={styles} theme={theme} onStreamsChanged={onStreamsChanged} />;
  return <LiveCard stream={stream} styles={styles} theme={theme} onOpen={onOpen} />;
}

function LiveCard(props: { stream: StreamRecord; styles: Styles; theme: PluginTheme; onOpen: OpenStream }) {
  const { stream, styles, theme, onOpen } = props;
  const { t } = useTranslation(messages);
  const [coordinatorRef] = useAgents({ where: (agent) => agent.id === stream.coordinatorId });
  const coordinator = useAgent(coordinatorRef ?? "", (agent) => ({
    id: agent.id,
    parentAgentId: agent.parentAgentId,
    labels: agent.labels,
    lastActivityAt: agent.lastActivityAt,
  }));
  const { ordered } = useStreamThreads(coordinator);
  const [latestRef] = useAgents({
    where: (agent) => coordinator !== null && isThreadOf(agent, coordinator),
    orderBy: ["lastActivityAt", "desc"],
  });
  const latestThreadAt = useAgent(latestRef ?? "", (agent) => agent.lastActivityAt);
  const last = [coordinator?.lastActivityAt, latestThreadAt].filter((at): at is string => Boolean(at)).sort().at(-1);
  const age = last ? agoParts(Date.now() - Date.parse(last)) : null;
  const openable = Boolean(stream.workspaceId && stream.coordinatorId);
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={t("screen.openStream", { name: streamTitle(stream) })}
      accessibilityState={{ disabled: !openable }}
      disabled={!openable}
      style={styles.card}
      hoverStyle={styles.cardHover}
      onPress={() => onOpen(stream)}
    >
      <Text style={styles.name} numberOfLines={1}>
        {streamTitle(stream)}
      </Text>
      {stream.pausedAt ? <PausedBadge theme={theme} /> : null}
      {openable && ordered.length === 0 ? <Text style={styles.goal}>{t("screen.noThreads")}</Text> : null}
      {ordered.map(({ group, items }) => (
        <View key={group} style={styles.groupRow}>
          <View style={[styles.ring, { borderColor: ringColor(theme, group) }]} />
          <Text style={styles.goal}>
            {t(`group.${group}`)} · {items.length}
          </Text>
        </View>
      ))}
      {age ? <Text style={styles.meta}>{t("screen.lastActivity", { age: t(`age.${age.unit}`, { n: age.n }) })}</Text> : null}
    </Press>
  );
}

/** One archived stream: Reopen, or Delete after a confirmation that says what it removes and what it leaves. */
function ArchivedRow(props: { stream: ArchivedStream; styles: Styles; onReopened: OpenStream; onStreamsChanged: () => void }) {
  const { stream, styles, onReopened, onStreamsChanged } = props;
  const { t } = useTranslation(messages);
  const queryClient = useQueryClient();
  const unarchive = useRpc(streamUnarchiveRpc);
  const remove = useRpc(streamDeleteRpc);
  const [confirming, setConfirming] = useState(false);
  const done = async () => {
    await queryClient.invalidateQueries({ queryKey: ["streams"] });
    onStreamsChanged();
  };
  const reopen = useMutation({
    mutationFn: () => unarchive({ folder: stream.folder }),
    onSuccess: async (record) => {
      await done();
      onReopened(record);
    },
  });
  const deletion = useMutation({ mutationFn: () => remove({ folder: stream.folder }), onSuccess: done });
  const title = streamTitle(stream);
  const age = agoParts(Date.now() - Date.parse(stream.archivedAt));
  const busy = reopen.isPending || deletion.isPending;
  const error = reopen.error ?? deletion.error;
  return (
    <View style={styles.archivedRow}>
      <View style={styles.archivedText}>
        <Text style={styles.name} numberOfLines={1}>
          {confirming ? t("remove.title", { name: title }) : title}
        </Text>
        <Text style={styles.goal}>
          {confirming ? t("remove.body") : [stream.goal, t("archived.archivedAt", { age: t(`age.${age.unit}`, { n: age.n }) })].filter(Boolean).join(" · ")}
        </Text>
        {error ? <Text style={styles.error}>{error.message}</Text> : null}
      </View>
      {confirming ? (
        <>
          <Press accessibilityRole="button" style={[styles.button, styles.secondary]} onPress={() => setConfirming(false)}>
            <Text style={styles.secondaryText}>{t("cancel")}</Text>
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            style={[styles.button, styles.danger, busy && { opacity: 0.5 }]}
            onPress={() => deletion.mutate()}
          >
            <Text style={[styles.buttonText, { color: "#fff" }]}>{deletion.isPending ? t("remove.busy") : t("remove.confirm")}</Text>
          </Press>
        </>
      ) : (
        <>
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("archived.deleteLabel", { name: title })}
            disabled={busy}
            style={[styles.button, styles.secondary]}
            onPress={() => setConfirming(true)}
          >
            <Text style={styles.secondaryText}>{t("remove.confirm")}</Text>
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityLabel={t("archived.reopenLabel", { name: title })}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            style={[styles.button, busy && { opacity: 0.5 }]}
            onPress={() => reopen.mutate()}
          >
            <Text style={styles.buttonText}>{reopen.isPending ? t("archived.reopening") : t("archived.reopen")}</Text>
          </Press>
        </>
      )}
    </View>
  );
}

/** Archived streams under a toggle, collapsed until opened. */
function ArchivedSection(props: { styles: Styles; theme: PluginTheme; onReopened: OpenStream; onStreamsChanged: () => void }) {
  const { styles, theme, onReopened, onStreamsChanged } = props;
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  const archived = useRpc(streamsArchivedRpc);
  const query = useQuery({ queryKey: ["streams", "archived"], queryFn: () => archived({}) });
  if (query.error) return <Text style={styles.error}>{t("archived.readError", { message: query.error.message })}</Text>;
  const streams = query.data?.streams ?? [];
  if (streams.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={t("archived.toggle")}
        accessibilityState={{ expanded: open }}
        style={styles.archivedToggle}
        onPress={() => setOpen(!open)}
      >
        <Icon name={open ? "ChevronDown" : "ChevronRight"} size={16} color={theme.colors.foregroundMuted} />
        <Text style={styles.sectionTitle}>{t("archived.heading", { count: streams.length })}</Text>
      </Press>
      {open
        ? streams.map((stream) => (
            <ArchivedRow key={stream.folder} stream={stream} styles={styles} onReopened={onReopened} onStreamsChanged={onStreamsChanged} />
          ))
        : null}
    </View>
  );
}

export function makeStreamsScreen(client: PluginClientContext, onStreamsChanged: () => void) {
  return function StreamsScreen({ theme, layout, navigation, params }: PluginScreenProps) {
    const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
    const { t } = useTranslation(messages);
    const [dialogOpen, setDialogOpen] = useState(false);
    const list = useRpc(streamsListRpc);
    const query = useQuery({ queryKey: ["streams", "list"], queryFn: () => list({}) });

    const openStream: OpenStream = (stream) => {
      if (!stream.workspaceId || !stream.coordinatorId) return;
      showStream(client, navigation, { workspaceId: stream.workspaceId, coordinatorId: stream.coordinatorId });
    };

    // Buttons without navigation (the header menu, a thread's header and pills, chat lines) open this
    // screen with { open: <stream>, thread?, threadWorkspace?, at }, and it navigates for them.
    const opened = useRef<string | null>(null);
    useEffect(() => {
      const target = params.open;
      const key = `${target}|${params.thread ?? ""}|${params.at ?? ""}`;
      if (!target || opened.current === key || !query.data) return;
      const stream = query.data.streams.find((candidate) => candidate.name === target);
      if (!stream?.workspaceId || !stream.coordinatorId) return;
      opened.current = key;
      if (params.thread && params.threadWorkspace) {
        openThread(client, navigation, {
          threadId: params.thread,
          threadWorkspaceId: params.threadWorkspace,
          coordinatorId: stream.coordinatorId,
          coordinatorWorkspaceId: stream.workspaceId,
        });
      } else openStream(stream);
    });

    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
        <View style={styles.header}>
          <Text style={styles.title}>{t("streams")}</Text>
          <Press accessibilityRole="button" style={styles.button} onPress={() => setDialogOpen(true)}>
            <Icon name="Plus" size={16} color={theme.colors.accentForeground} />
            <Text style={styles.buttonText}>{t("newStream")}</Text>
          </Press>
        </View>
        {query.isPending ? <Text style={styles.muted}>{t("screen.loadingStreams")}</Text> : null}
        {query.error ? <Text style={styles.error}>{t("screen.readError", { message: query.error.message })}</Text> : null}
        {query.data ? (
          <View style={styles.grid}>
            {query.data.streams.map((stream) => (
              <StreamCard
                key={stream.name}
                stream={stream}
                styles={styles}
                theme={theme}
                onOpen={openStream}
                onStreamsChanged={onStreamsChanged}
              />
            ))}
            <Press
              accessibilityRole="button"
              accessibilityLabel={t("newStream")}
              style={[styles.card, styles.newCard]}
              onPress={() => setDialogOpen(true)}
            >
              <Text style={styles.muted}>{t("newStreamCard")}</Text>
            </Press>
          </View>
        ) : null}
        <ArchivedSection styles={styles} theme={theme} onReopened={openStream} onStreamsChanged={onStreamsChanged} />
        <NewStreamDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          theme={theme}
          onCreated={openStream}
          onStreamsChanged={onStreamsChanged}
        />
      </ScrollView>
    );
  };
}
