import { type PluginButtonIconProps, type PluginClientContext, useAgent, useTranslation } from "@getpaseo/plugin/client";
import type { PluginButton, PluginButtonRegistration } from "@getpaseo/plugin/client";
import type { PluginText } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { View } from "react-native";
import { type StreamRecord, streamsListRpc } from "../shared/rpc";
import { PulseDot } from "./motion";
import { messages } from "./i18n";
import { THREADS_PANEL } from "./navigate";
import { useStreamThreads } from "./stream-threads";

/** The Threads toggle's icon carries a dot while a thread of this stream waits on the user. */
function threadsIcon(coordinatorId: string) {
  return function ThreadsIcon({ size, color, theme }: PluginButtonIconProps) {
    const coordinator = useAgent(coordinatorId, (agent) => ({
      id: agent.id,
      parentAgentId: agent.parentAgentId,
      labels: agent.labels,
    }));
    const { ordered } = useStreamThreads(coordinator);
    const { t } = useTranslation(messages);
    const waiting = ordered.some((entry) => entry.group === "waiting");
    return (
      <View>
        <Icon name="ListTree" size={size} color={color} />
        {waiting ? (
          <View accessibilityLabel={t("header.waitingDot")} style={{ position: "absolute", top: -2, right: -3 }}>
            <PulseDot color={theme.colors.accent} size={7} />
          </View>
        ) : null}
      </View>
    );
  };
}

/**
 * Opens the Threads panel beside the coordinator chat, or closes it. Closing also closes the thread chats
 * opened beside it, so the side pane goes away as Claude Projects' Overview pane does (tab by tab, since
 * closing a pane asks for confirmation); opening reuses a side pane that is still there.
 */
export function toggleThreads(
  client: PluginClientContext,
  stream: Required<Pick<StreamRecord, "workspaceId" | "coordinatorId">>,
) {
  const layout = client.workspaceLayout(stream.workspaceId);
  const state = layout.get();
  const open = state.tabs.find((tab) => tab.panelId === THREADS_PANEL);
  const chatPane =
    state.tabs.find((tab) => tab.panelId === "paseo/agent" && tab.params.agentId === stream.coordinatorId)?.paneId ??
    state.focusedPaneId;
  if (open) {
    const beside = open.paneId && open.paneId !== chatPane ? state.panes.find((pane) => pane.id === open.paneId) : null;
    for (const tabId of beside?.tabIds ?? [open.id]) {
      const tab = state.tabs.find((candidate) => candidate.id === tabId);
      if (tab && (tab.panelId === THREADS_PANEL || tab.panelId === "paseo/agent")) layout.close(tabId);
    }
    return;
  }
  const side = state.panes.find((pane) => pane.kind === "main" && pane.id !== chatPane);
  const target = { panelId: "threads", params: { agentId: stream.coordinatorId } };
  if (side) layout.open(target, { placement: { type: "pane", paneId: side.id } });
  else if (chatPane) layout.open(target, { placement: { type: "split", paneId: chatPane, side: "right", size: 0.4 } });
  else layout.open(target);
}

function menuButton(client: PluginClientContext, stream: StreamRecord, all: StreamRecord[]): PluginButton<PluginText> {
  const others = all.filter((other) => other.name !== stream.name && other.workspaceId && other.coordinatorId);
  return {
    title: messages.message("header.streamMenu", { name: stream.name }),
    icon: "Waves",
    label: stream.name,
    behavior: {
      kind: "menu",
      items: [
        {
          kind: "item",
          id: "all",
          title: messages.message("allStreams"),
          icon: "LayoutGrid",
          behavior: { kind: "action", onPress: () => client.openScreen({ screenId: "streams" }) },
        },
        {
          kind: "item",
          id: "settings",
          title: messages.message("streamSettings"),
          icon: "Settings",
          behavior: {
            kind: "action",
            onPress: () => client.openScreen({ screenId: "settings", params: { name: stream.name } }),
          },
        },
        ...(others.length ? [{ kind: "separator" as const, id: "switch" }] : []),
        // Button ids match ^[a-z][a-z0-9-]*$, so stream names (which may hold "_" or ".") cannot be used in them.
        ...others.map((other, index) => ({
          kind: "item" as const,
          id: `open-stream-${index}`,
          title: other.name,
          icon: "Waves",
          behavior: {
            kind: "action" as const,
            onPress: () => client.openScreen({ screenId: "streams", params: { open: other.name } }),
          },
        })),
      ],
    },
  };
}

/**
 * Header buttons live per workspace, so each stream's coordinator workspace gets a Threads toggle and a
 * stream menu. `sync` adds them for new streams and removes them for streams that are gone.
 */
export function makeHeaderButtons(client: PluginClientContext) {
  const registered = new Map<string, { threads: PluginButtonRegistration<PluginText>; menu: PluginButtonRegistration<PluginText> }>();

  async function sync() {
    const { streams } = await client.rpc(streamsListRpc, {});
    const live = new Set<string>();
    for (const stream of streams) {
      const { workspaceId, coordinatorId } = stream;
      if (!workspaceId || !coordinatorId) continue;
      live.add(workspaceId);
      const menu = menuButton(client, stream, streams);
      const existing = registered.get(workspaceId);
      if (existing) {
        existing.menu.update(menu);
        continue;
      }
      registered.set(workspaceId, {
        threads: client.addHeaderButton({
          id: "threads",
          workspaceId,
          button: {
            title: messages.message("threads"),
            icon: threadsIcon(coordinatorId),
            behavior: { kind: "action", onPress: () => toggleThreads(client, { workspaceId, coordinatorId }) },
          },
        }),
        menu: client.addHeaderButton({ id: "stream", workspaceId, button: menu }),
      });
    }
    for (const [workspaceId, buttons] of registered) {
      if (live.has(workspaceId)) continue;
      buttons.threads.remove();
      buttons.menu.remove();
      registered.delete(workspaceId);
    }
  }

  return {
    sync: () => sync().catch((error) => console.error("Streams: could not update header buttons", error)),
    dispose: () => {
      for (const buttons of registered.values()) {
        buttons.threads.remove();
        buttons.menu.remove();
      }
      registered.clear();
    },
  };
}
