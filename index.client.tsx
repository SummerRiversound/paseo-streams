import type { PluginClientContext } from "@getpaseo/plugin/client";
import { ThreadsPanel } from "./client/threads";

export default function contribute(client: PluginClientContext) {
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
