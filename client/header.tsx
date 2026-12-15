import {
  type PluginButtonContentProps,
  type PluginButtonIconProps,
  type PluginClientContext,
  useAgent,
  useTranslation,
} from "@getpaseo/plugin/client";
import { useState } from "react";
import type { PluginButton, PluginButtonRegistration } from "@getpaseo/plugin/client";
import type { PluginText } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import {
  type StreamRecord,
  streamArchiveRpc,
  streamBringInRpc,
  streamDeleteRpc,
  streamPauseRpc,
  streamResumeRpc,
  streamsListRpc,
} from "../shared/rpc";
import { BringInPicker } from "./bring-in";
import { Press, PulseDot } from "./motion";
import { messages } from "./i18n";
import { THREADS_PANEL } from "./navigate";
import { streamTitle } from "../shared/streams";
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

/**
 * Asks before archiving, which stops the stream's agents and keeps its folder under .archived, or before
 * deleting, which also removes the folder for good.
 */
function streamConfirm(client: PluginClientContext, kind: "archive" | "remove", name: string, title: string, onChanged: () => void) {
  return function StreamConfirm({ theme, close }: PluginButtonContentProps) {
    const { t } = useTranslation(messages);
    const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
    const archive = async () => {
      setState({ busy: true, error: null });
      try {
        await (kind === "archive" ? client.rpc(streamArchiveRpc, { name }) : client.rpc(streamDeleteRpc, { name }));
        close();
        onChanged();
        client.openScreen({ screenId: "streams" });
      } catch (error) {
        setState({ busy: false, error: (error as Error).message });
      }
    };
    const button = { minHeight: 32, paddingHorizontal: 12, borderRadius: 8, justifyContent: "center" as const };
    return (
      <View style={{ padding: 16, gap: 12 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "600" }}>{t(`${kind}.title`, { name: title })}</Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{t(`${kind}.body`)}</Text>
        {state.error ? <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{state.error}</Text> : null}
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Press accessibilityRole="button" style={[button, { backgroundColor: theme.colors.surface2 }]} onPress={close}>
            <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>{t("cancel")}</Text>
          </Press>
          <Press
            accessibilityRole="button"
            disabled={state.busy}
            style={[button, { backgroundColor: theme.colors.statusDanger }, state.busy && { opacity: 0.5 }]}
            onPress={archive}
          >
            <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>{state.busy ? t(`${kind}.busy`) : t(`${kind}.confirm`)}</Text>
          </Press>
        </View>
      </View>
    );
  };
}

function bringInContent(client: PluginClientContext, name: string) {
  return function BringInContent({ theme, close }: PluginButtonContentProps) {
    return (
      <View style={{ padding: 16, width: 380, maxWidth: "100%" }}>
        <BringInPicker theme={theme} onBringIn={(agentId) => client.rpc(streamBringInRpc, { name, agentId })} onClose={close} />
      </View>
    );
  };
}

function menuButton(
  client: PluginClientContext,
  stream: StreamRecord,
  all: StreamRecord[],
  onChanged: () => void,
): PluginButton<PluginText> {
  const others = all.filter((other) => other.name !== stream.name && other.workspaceId && other.coordinatorId);
  return {
    title: messages.message("header.streamMenu", { name: streamTitle(stream) }),
    icon: "Waves",
    label: streamTitle(stream),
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
        {
          kind: "item",
          id: "bring-in",
          title: messages.message("bringIn.menu"),
          icon: "Import",
          behavior: { kind: "popover", Content: bringInContent(client, stream.name) },
        },
        {
          kind: "item",
          id: "pause",
          title: messages.message(stream.pausedAt ? "pause.resumeMenu" : "pause.menu"),
          icon: stream.pausedAt ? "Play" : "Pause",
          behavior: {
            kind: "action",
            onPress: () =>
              void client
                .rpc(stream.pausedAt ? streamResumeRpc : streamPauseRpc, { name: stream.name })
                .then(onChanged, (error) => console.error("Streams: could not pause or resume the stream", error)),
          },
        },
        {
          kind: "item",
          id: "archive",
          title: messages.message("archive.menu"),
          icon: "Archive",
          behavior: { kind: "popover", Content: streamConfirm(client, "archive", stream.name, streamTitle(stream), onChanged) },
        },
        {
          kind: "item",
          id: "delete",
          title: messages.message("remove.menu"),
          icon: "Trash2",
          behavior: { kind: "popover", Content: streamConfirm(client, "remove", stream.name, streamTitle(stream), onChanged) },
        },
        ...(others.length ? [{ kind: "separator" as const, id: "switch" }] : []),
        // Button ids match ^[a-z][a-z0-9-]*$, so stream names (which may hold "_" or ".") cannot be used in them.
        ...others.map((other, index) => ({
          kind: "item" as const,
          id: `open-stream-${index}`,
          title: streamTitle(other),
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
 * Header buttons live per workspace, so each stream's coordinator workspace gets a stream menu, a Threads
 * toggle and a settings button. `sync` adds them for new streams and removes them for streams that are gone.
 */
export function makeHeaderButtons(client: PluginClientContext) {
  // In the mock's order: the stream menu, then the Threads toggle, then settings.
  const registered = new Map<string, { coordinatorId: string; buttons: PluginButtonRegistration<PluginText>[] }>();
  const remove = (workspaceId: string) => {
    for (const button of registered.get(workspaceId)?.buttons ?? []) button.remove();
    registered.delete(workspaceId);
  };

  async function sync() {
    const { streams } = await client.rpc(streamsListRpc, {});
    const live = new Set<string>();
    for (const stream of streams) {
      const { workspaceId, coordinatorId } = stream;
      if (!workspaceId || !coordinatorId) continue;
      live.add(workspaceId);
      const menu = menuButton(client, stream, streams, () => void sync());
      const existing = registered.get(workspaceId);
      if (existing?.coordinatorId === coordinatorId) {
        existing.buttons[0]?.update(menu);
        continue;
      }
      // A coordinator restarted in the same workspace needs a Threads toggle bound to the new agent.
      if (existing) remove(workspaceId);
      registered.set(workspaceId, { coordinatorId, buttons: [
        client.addHeaderButton({ id: "stream", workspaceId, button: menu }),
        client.addHeaderButton({
          id: "threads",
          workspaceId,
          button: {
            title: messages.message("overview"),
            icon: threadsIcon(coordinatorId),
            behavior: { kind: "action", onPress: () => toggleThreads(client, { workspaceId, coordinatorId }) },
          },
        }),
        client.addHeaderButton({
          id: "settings",
          workspaceId,
          button: {
            title: messages.message("streamSettings"),
            icon: "Settings",
            behavior: {
              kind: "action",
              onPress: () => client.openScreen({ screenId: "settings", params: { name: stream.name } }),
            },
          },
        }),
      ] });
    }
    for (const workspaceId of [...registered.keys()]) if (!live.has(workspaceId)) remove(workspaceId);
  }

  return {
    sync: () => sync().catch((error) => console.error("Streams: could not update header buttons", error)),
    dispose: () => {
      for (const workspaceId of [...registered.keys()]) remove(workspaceId);
    },
  };
}
