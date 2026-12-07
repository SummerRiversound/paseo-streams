import {
  type PluginClientContext,
  type PluginScreenProps,
  useAgent,
  useAgents,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { type StreamRecord, streamCreateRpc, streamsListRpc } from "../shared/rpc";
import { isThreadOf } from "../shared/streams";
import { agoParts } from "../shared/status";
import { ringColor, useStreamThreads } from "./stream-threads";
import { openThread, showStream } from "./navigate";
import { Press } from "./motion";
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
    secondary: { backgroundColor: theme.colors.surface2 },
    secondaryText: { color: theme.colors.foreground },
    label: { color: theme.colors.foreground, fontSize: 14, fontWeight: "600" as const },
    hint: { color: theme.colors.foregroundMuted, fontSize: 12 },
    error: { color: theme.colors.statusDanger, fontSize: 13 },
    muted: { color: theme.colors.foregroundMuted, fontSize: 14 },
    actions: { flexDirection: "row" as const, justifyContent: "flex-end" as const, gap: 8 },
    input: {
      minHeight: 40,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
      color: theme.colors.foreground,
      fontSize: 14,
    },
  };
}

function StreamCard(props: { stream: StreamRecord; styles: Styles; theme: PluginTheme; onOpen: OpenStream }) {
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
      accessibilityLabel={t("screen.openStream", { name: stream.name })}
      accessibilityState={{ disabled: !openable }}
      disabled={!openable}
      style={styles.card}
      hoverStyle={styles.cardHover}
      onPress={() => onOpen(stream)}
    >
      <Text style={styles.name} numberOfLines={1}>
        {stream.name}
      </Text>
      {!openable ? <Text style={styles.goal}>{t("screen.noCoordinator")}</Text> : null}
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

function NewStreamDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  styles: Styles;
  theme: PluginTheme;
  onCreated: OpenStream;
  onStreamsChanged: () => void;
}) {
  const { open, onOpenChange, styles, theme, onCreated, onStreamsChanged } = props;
  const { t } = useTranslation(messages);
  // The example text is muted so it does not read as a value next to typed text (styles.input sets that colour).
  const placeholderTextColor = theme.colors.foregroundMuted;
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [repos, setRepos] = useState("");
  const create = useRpc(streamCreateRpc);
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () =>
      create({
        name,
        goal,
        repos: repos
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      }),
    onSuccess: async (stream) => {
      await queryClient.invalidateQueries({ queryKey: ["streams", "list"] });
      onOpenChange(false);
      setName("");
      setGoal("");
      setRepos("");
      onStreamsChanged();
      onCreated(stream);
    },
  });
  return (
    <Modal title={t("newStream")} open={open} onOpenChange={onOpenChange}>
      <Modal.Content>
        <Text style={styles.label}>{t("screen.name")}</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="storefront"
          placeholderTextColor={placeholderTextColor}
          autoCapitalize="none"
          style={styles.input}
          accessibilityLabel={t("screen.name")}
        />
        <Text style={styles.hint}>{t("screen.nameHint", { name: name || "<name>" })}</Text>
        <Text style={styles.label}>{t("screen.goal")}</Text>
        <TextInput
          value={goal}
          onChangeText={setGoal}
          placeholder={t("screen.goalPlaceholder")}
          placeholderTextColor={placeholderTextColor}
          style={styles.input}
          accessibilityLabel={t("screen.goalLabel")}
        />
        <Text style={styles.label}>{t("screen.repos")}</Text>
        <TextInput
          value={repos}
          onChangeText={setRepos}
          placeholder={"/Users/you/code/shop\n/Users/you/code/api"}
          placeholderTextColor={placeholderTextColor}
          multiline
          autoCapitalize="none"
          style={[styles.input, { minHeight: 72, textAlignVertical: "top" }]}
          accessibilityLabel={t("screen.reposLabel")}
        />
        <Text style={styles.hint}>{t("screen.reposHint")}</Text>
        {mutation.error ? <Text style={styles.error}>{mutation.error.message}</Text> : null}
        <View style={styles.actions}>
          <Press
            accessibilityRole="button"
            style={[styles.button, styles.secondary]}
            onPress={() => onOpenChange(false)}
          >
            <Text style={[styles.buttonText, styles.secondaryText]}>{t("cancel")}</Text>
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityState={{ disabled: !name.trim() || mutation.isPending }}
            disabled={!name.trim() || mutation.isPending}
            style={[styles.button, (!name.trim() || mutation.isPending) && { opacity: 0.5 }]}
            onPress={() => mutation.mutate()}
          >
            <Text style={styles.buttonText}>{mutation.isPending ? t("screen.creating") : t("screen.create")}</Text>
          </Press>
        </View>
      </Modal.Content>
    </Modal>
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
              <StreamCard key={stream.name} stream={stream} styles={styles} theme={theme} onOpen={openStream} />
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
        <NewStreamDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          styles={styles}
          theme={theme}
          onCreated={openStream}
          onStreamsChanged={onStreamsChanged}
        />
      </ScrollView>
    );
  };
}
