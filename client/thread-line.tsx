import {
  type PluginClientContext,
  type PluginTimelineItemProps,
  useAgent,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import { z } from "zod";
import { threadFromToolCall } from "../shared/thread-calls";

const KIND = "stream-thread";
const schema = z.object({
  title: z.string(),
  agentId: z.string().nullable(),
  workspaceId: z.string().nullable(),
  failed: z.boolean(),
});

/** Three dots that pulse in turn while a thread works, like the dots after a working thread in Claude Projects. */
function WorkingDots({ color }: { color: string }) {
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(phase, { toValue: 3, duration: 1200, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [phase]);
  return (
    <View style={{ flexDirection: "row", gap: 3, marginLeft: 6 }} accessibilityLabel="Working">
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

function ThreadLine({ agentId, item, theme }: PluginTimelineItemProps<z.output<typeof schema>>) {
  const { title, agentId: threadId, failed } = item.data;
  const coordinatorWorkspace = useAgent(agentId, (agent) => agent.workspaceId);
  const thread = useAgent(threadId ?? "", (agent) => ({
    status: agent.status,
    workspaceId: agent.workspaceId,
    title: agent.title,
  }));
  const layout = useWorkspaceLayout(coordinatorWorkspace ?? "");
  const working = thread ? thread.status === "running" || thread.status === "initializing" : !failed && !threadId;
  const canOpen = Boolean(threadId && thread && coordinatorWorkspace && thread.workspaceId === coordinatorWorkspace);

  const open = () => {
    if (!threadId || !canOpen) return;
    const state = layout.get();
    const chatPane = state.tabs.find((tab) => tab.panelId === "paseo/agent" && tab.params.agentId === agentId)?.paneId;
    const besidePane =
      state.tabs.find((tab) => tab.panelId === "streams/threads")?.paneId ??
      state.panes.find((pane) => pane.kind === "main" && pane.id !== chatPane)?.id;
    const target = { panelId: "paseo/agent", params: { agentId: threadId } };
    const opened = besidePane
      ? layout.open(target, { placement: { type: "pane", paneId: besidePane } })
      : chatPane
        ? layout.open(target, { placement: { type: "split", paneId: chatPane, side: "right", size: 0.4 } })
        : layout.open(target);
    if (besidePane && opened.paneId !== besidePane) layout.move(opened.tabId, { type: "pane", paneId: besidePane });
  };

  const color = failed || thread?.status === "error" ? theme.colors.statusDanger : theme.colors.foregroundMuted;
  return (
    <Pressable
      accessibilityRole={canOpen ? "button" : undefined}
      accessibilityLabel={`Thread ${thread?.title ?? title}${working ? ", working" : ""}`}
      disabled={!canOpen}
      onPress={open}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        paddingVertical: 4,
        paddingHorizontal: 6,
        marginLeft: -6,
        borderRadius: 6,
        backgroundColor: pressed ? theme.colors.surface2 : hovered && canOpen ? theme.colors.surface1 : "transparent",
      })}
    >
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 14, marginRight: 6 }}>└</Text>
      <Text style={{ color, fontSize: 14 }} numberOfLines={1}>
        {thread?.title ?? title}
      </Text>
      {working ? <WorkingDots color={theme.colors.foregroundMuted} /> : null}
    </Pressable>
  );
}

/** Replaces a coordinator's create_agent tool call for a stream thread with a live thread line. */
export function addThreadLines(client: PluginClientContext) {
  client.addTimelineTransformer({
    id: "stream-thread",
    query: { itemType: "tool_call" },
    transform({ item }) {
      const thread = threadFromToolCall(item);
      return thread ? { items: [{ type: "plugin", kind: KIND, version: 1, data: { ...thread } }] } : undefined;
    },
  });
  client.addTimelineRenderer({ kind: KIND, version: 1, schema, Component: ThreadLine });
}
