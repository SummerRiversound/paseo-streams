import { type AgentRef, type PluginAgentPanelProps, useAgent, useAgents } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { STREAM_LABEL, isCoordinator, isThreadOf } from "../shared/streams";

type Styles = ReturnType<typeof makeStyles>;

function makeStyles(theme: PluginTheme, compact: boolean) {
  return {
    screen: { flex: 1, backgroundColor: theme.colors.surface0 },
    body: { padding: compact ? 12 : 16, gap: 4 },
    heading: { color: theme.colors.foregroundMuted, fontSize: 13, marginBottom: 6 },
    row: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10, paddingVertical: 8, minHeight: 44 },
    ring: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
    title: { color: theme.colors.foreground, fontSize: 14, flex: 1 },
    status: { color: theme.colors.foregroundMuted, fontSize: 12 },
    empty: { color: theme.colors.foregroundMuted, fontSize: 13 },
  };
}

function ringColor(theme: PluginTheme, status: string, attention: string | null): string {
  if (status === "error" || attention === "error") return theme.colors.statusDanger;
  if (attention === "permission") return theme.colors.statusWarning;
  if (status === "running" || status === "initializing") return theme.colors.accent;
  return theme.colors.statusSuccess;
}

function ThreadRow({
  reference,
  theme,
  styles,
  onOpen,
}: {
  reference: AgentRef;
  theme: PluginTheme;
  styles: Styles;
  onOpen: (agentId: string) => void;
}) {
  const thread = useAgent(reference, (agent) => ({
    id: agent.id,
    title: agent.title,
    status: agent.status,
    attention: agent.attentionReason,
  }));
  if (!thread) return null;
  const name = thread.title ?? thread.id;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open thread ${name}, ${thread.status}`}
      style={styles.row}
      onPress={() => onOpen(thread.id)}
    >
      <View style={[styles.ring, { borderColor: ringColor(theme, thread.status, thread.attention) }]} />
      <Text style={styles.title} numberOfLines={1}>
        {name}
      </Text>
      <Text style={styles.status}>{thread.status}</Text>
    </Pressable>
  );
}

export function ThreadsPanel({ theme, layout, params, navigation }: PluginAgentPanelProps) {
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const coordinator = useAgent(params.agentId, (agent) => ({
    id: agent.id,
    parentAgentId: agent.parentAgentId,
    labels: agent.labels,
  }));
  const threads = useAgents({
    where: (agent) => coordinator !== null && isThreadOf(agent, coordinator),
    orderBy: ["lastActivityAt", "desc"],
  });

  if (!coordinator) return <View style={styles.screen} />;
  if (!isCoordinator(coordinator.labels)) {
    return (
      <View style={[styles.screen, styles.body]}>
        <Text style={styles.empty}>This agent does not coordinate a stream.</Text>
      </View>
    );
  }
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
      <Text style={styles.heading}>
        {coordinator.labels[STREAM_LABEL]} · {threads.length} {threads.length === 1 ? "thread" : "threads"}
      </Text>
      {threads.length === 0 ? (
        <Text style={styles.empty}>No threads yet. Send work in the chat and threads appear here.</Text>
      ) : (
        threads.map((reference) => (
          <ThreadRow
            key={reference.key}
            reference={reference}
            theme={theme}
            styles={styles}
            onOpen={(agentId) => navigation?.openAgent({ agentId })}
          />
        ))
      )}
    </ScrollView>
  );
}
