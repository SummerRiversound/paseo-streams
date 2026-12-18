import { type PluginClientContext, type PluginTimelineItemProps, useAgent, useTranslation } from "@getpaseo/plugin/client";
import { useEffect, useRef } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { Press } from "./motion";
import { z } from "zod";
import { threadFromFinishNotice, threadFromToolCall } from "../shared/thread-calls";
import { STREAM_LABEL } from "../shared/streams";
import { EmbeddedChat, goToStream, openThread } from "./navigate";
import { messages } from "./i18n";

const KIND = "stream-thread";
const schema = z.object({
  title: z.string(),
  agentId: z.string().nullable(),
  workspaceId: z.string().nullable(),
  failed: z.boolean(),
});

/** Three dots that pulse in turn while a thread works, like the dots after a working thread in Claude Projects. */
function WorkingDots({ color }: { color: string }) {
  const { t } = useTranslation(messages);
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(phase, { toValue: 3, duration: 1200, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [phase]);
  return (
    <View style={{ flexDirection: "row", gap: 3, marginLeft: 6 }} accessibilityLabel={t("line.working")}>
      {[0, 1, 2].map((index) => (
        <Animated.View
          key={index}
          style={{
            width: 4,
            height: 4,
            borderRadius: 2,
            backgroundColor: color,
            opacity: phase.interpolate({
              inputRange: [index - 1, index, index + 1, index + 2],
              outputRange: [0.25, 1, 0.25, 0.25],
              extrapolate: "clamp",
            }),
          }}
        />
      ))}
    </View>
  );
}

function makeThreadLine(client: PluginClientContext) {
  return function ThreadLine({ agentId, item, theme }: PluginTimelineItemProps<z.output<typeof schema>>) {
    const { title, agentId: threadId, failed } = item.data;
    const { t } = useTranslation(messages);
    const coordinator = useAgent(agentId, (agent) => ({ workspaceId: agent.workspaceId, stream: agent.labels[STREAM_LABEL] }));
    const thread = useAgent(threadId ?? "", (agent) => ({
      status: agent.status,
      workspaceId: agent.workspaceId,
      title: agent.title,
    }));
    const working = thread ? thread.status === "running" || thread.status === "initializing" : !failed && !threadId;
    const canOpen = Boolean(threadId && thread && coordinator);

    const open = () => {
      if (!threadId || !thread || !coordinator) return;
      // The Streams screen shows the thread in place; apps without the embedded chat open it beside the coordinator.
      if (coordinator.stream && (EmbeddedChat || thread.workspaceId !== coordinator.workspaceId)) {
        goToStream(client, coordinator.stream, threadId);
      } else if (thread.workspaceId === coordinator.workspaceId) {
        openThread(client, undefined, {
          threadId,
          threadWorkspaceId: thread.workspaceId,
          coordinatorId: agentId,
          coordinatorWorkspaceId: coordinator.workspaceId,
        });
      }
    };

    const color = failed || thread?.status === "error" ? theme.colors.statusDanger : theme.colors.foregroundMuted;
    return (
      <Press
        accessibilityRole={canOpen ? "button" : undefined}
        accessibilityLabel={t(working ? "line.threadWorking" : "line.thread", { title: thread?.title ?? title })}
        disabled={!canOpen}
        onPress={open}
        style={{
          flexDirection: "row",
          alignItems: "center",
          alignSelf: "flex-start",
          paddingVertical: 4,
          paddingHorizontal: 6,
          marginLeft: -6,
          borderRadius: 6,
        }}
        hoverStyle={canOpen ? { backgroundColor: theme.colors.surface1 } : undefined}
      >
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 14, marginRight: 6 }}>└</Text>
        <Text style={{ color, fontSize: 14 }} numberOfLines={1}>
          {thread?.title ?? title}
        </Text>
        {working ? <WorkingDots color={theme.colors.foregroundMuted} /> : null}
      </Press>
    );
  };
}

/** Replaces a coordinator's create_agent tool call for a stream thread, and a thread's finish notice, with a live thread line. */
export function addThreadLines(client: PluginClientContext) {
  client.addTimelineTransformer({
    id: "stream-thread",
    query: { itemType: "tool_call" },
    transform({ item }) {
      const thread = threadFromToolCall(item);
      return thread ? { items: [{ type: "plugin", kind: KIND, version: 1, data: { ...thread } }] } : undefined;
    },
  });
  // A finished thread's report already reached the coordinator; the chat keeps only the thread's line.
  client.addTimelineTransformer({
    id: "stream-thread-finished",
    query: { itemType: "user_message" },
    transform({ item }) {
      const thread = threadFromFinishNotice(item.text);
      if (thread === undefined) return undefined;
      return { items: thread ? [{ type: "plugin", kind: KIND, version: 1, data: { ...thread } }] : [] };
    },
  });
  client.addTimelineRenderer({ kind: KIND, version: 1, schema, Component: makeThreadLine(client) });
}
