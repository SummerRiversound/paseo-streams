import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { makeStreamsScreen } from "./client/streams-screen";
import { ThreadsPanel } from "./client/threads";

function StreamsItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow icon="Waves" label="Streams" active={currentScreen?.screenId === "streams"} onPress={() => openScreen({ screenId: "streams" })} />
  );
}

export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "streams", title: "Streams", Component: makeStreamsScreen(client) });
  client.addSidebarHeaderItem({ id: "streams", title: "Streams", Component: StreamsItem });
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
  return () => {};
}
