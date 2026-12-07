import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { PulseDot } from "./client/motion";
import { makeHeaderButtons } from "./client/header";
import { StreamSettingsScreen } from "./client/settings-screen";
import { addThreadLines } from "./client/thread-line";
import { makeStreamsSidebarView } from "./client/sidebar-view";
import { useWaitingCount } from "./client/stream-threads";
import { makeStreamsScreen } from "./client/streams-screen";
import { ThreadsPanel } from "./client/threads";

function StreamsItem({ currentScreen, openScreen, theme }: PluginSidebarItemProps) {
  const waiting = useWaitingCount();
  return (
    <SidebarRow
      icon="Waves"
      label="Streams"
      active={currentScreen?.screenId === "streams"}
      onPress={() => openScreen({ screenId: "streams" })}
      trailing={
        waiting ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <PulseDot color={theme.colors.statusWarning} size={6} />
            <Text style={{ color: theme.colors.statusWarning, fontSize: 12 }}>{waiting}</Text>
          </View>
        ) : undefined
      }
    />
  );
}

export default function contribute(client: PluginClientContext) {
  const headers = makeHeaderButtons(client);
  void headers.sync();
  const timer = setInterval(() => void headers.sync(), 30_000);
  client.addScreen({ id: "streams", title: "Streams", Component: makeStreamsScreen(client, headers.sync) });
  client.addScreen({ id: "settings", title: "Stream settings", Component: StreamSettingsScreen });
  client.addSidebarHeaderItem({ id: "streams", title: "Streams", Component: StreamsItem });
  client.addSidebarView({
    id: "streams",
    title: "Streams",
    description: "Streams with their threads by state, then your workspaces.",
    Component: makeStreamsSidebarView(client),
  });
  addThreadLines(client);
  client.addAgentPanel({ id: "threads", title: "Threads", icon: "ListTree", Component: ThreadsPanel });
  client.addCommandCenterItem({
    id: "open-threads",
    title: "Open stream threads",
    icon: "ListTree",
    context: "agent",
    onSelect({ workspaceLayout, agent }) {
      const chat = workspaceLayout.open({ panelId: "paseo/agent", params: { agentId: agent.id } });
      workspaceLayout.open(
        { panelId: "threads", params: { agentId: agent.id } },
        // paneId is null on phones, where the panel opens over the chat.
        { placement: chat.paneId ? { type: "split", paneId: chat.paneId, side: "right", size: 0.4 } : undefined },
      );
    },
  });
  return () => {
    clearInterval(timer);
    headers.dispose();
  };
}
