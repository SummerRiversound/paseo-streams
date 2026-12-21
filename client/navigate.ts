import { type PluginClientContext, type PluginHostNavigationActions, openExternalUrl } from "@getpaseo/plugin/client";
import { AgentChat } from "@getpaseo/plugin/client/ui";
import type { BoardRow } from "../shared/board";
import { selectParams } from "./streams-view";

/** Undefined in Paseo apps older than the embedded chat; there threads and streams open in their workspace tabs. */
export const EmbeddedChat = AgentChat as typeof AgentChat | undefined;

/** The Streams sidebar view's id. */
export const SIDEBAR_VIEW = "streams";

/** The Threads panel's tab id; `open` takes the plugin-local "threads". */
export const THREADS_PANEL = "streams/threads";

/** The Thread Board agent panel's tab id; `open` takes the plugin-local "board". */
export const BOARD_PANEL = "streams/board";

type Layout = ReturnType<PluginClientContext["workspaceLayout"]>;

export interface ThreadTarget {
  threadId: string;
  threadWorkspaceId: string;
  coordinatorId: string;
  coordinatorWorkspaceId: string;
}

/**
 * The pane beside the coordinator chat that holds the Threads panel, opening the chat and the panel
 * when either is missing. Null on phones, where Paseo does not split panes.
 */
export function streamPane(layout: Layout, coordinatorId: string): string | null {
  const chatPane =
    layout.get().tabs.find((tab) => tab.panelId === "paseo/agent" && tab.params.agentId === coordinatorId)?.paneId ??
    layout.open({ panelId: "paseo/agent", params: { agentId: coordinatorId } }).paneId;
  const state = layout.get();
  const threads = state.tabs.find((tab) => tab.panelId === THREADS_PANEL);
  if (threads) return threads.paneId && threads.paneId !== chatPane ? threads.paneId : null;
  const target = { panelId: "threads", params: { agentId: coordinatorId } };
  const side = state.panes.find((pane) => pane.kind === "main" && pane.id !== chatPane);
  if (side) return layout.open(target, { placement: { type: "pane", paneId: side.id } }).paneId;
  if (chatPane) return layout.open(target, { placement: { type: "split", paneId: chatPane, side: "right", size: 0.4 } }).paneId;
  return layout.open(target).paneId;
}

/**
 * Opens the stream's wide inbox with `item` selected. Plugins cannot widen a pane, so it is its own
 * tab in the coordinator chat's pane, the widest one; a second open retargets that tab.
 */
export function openInbox(
  client: PluginClientContext,
  navigation: PluginHostNavigationActions | undefined,
  target: { workspaceId: string; coordinatorId: string; item?: string },
) {
  const layout = client.workspaceLayout(target.workspaceId);
  const chatPane = layout.get().tabs.find((tab) => tab.panelId === "paseo/agent" && tab.params.agentId === target.coordinatorId)?.paneId;
  layout.open(
    { panelId: "inbox", params: { agentId: target.coordinatorId, item: target.item, at: String(Date.now()) } },
    chatPane ? { placement: { type: "pane", paneId: chatPane } } : undefined,
  );
  navigation?.openWorkspace({ workspaceId: target.workspaceId });
}

/** Like Claude Projects, a thread opens beside the Threads list and the coordinator chat stays visible. */
function openBeside(layout: Layout, coordinatorId: string, threadId: string) {
  const pane = streamPane(layout, coordinatorId);
  const target = { panelId: "paseo/agent", params: { agentId: threadId } };
  if (!pane) {
    layout.open(target);
    return;
  }
  const opened = layout.open(target, { placement: { type: "pane", paneId: pane } });
  if (opened.paneId !== pane) layout.move(opened.tabId, { type: "pane", paneId: pane });
}

/**
 * Opens a thread in a workspace tab: Open in workspace, the Threads panel, and apps without the embedded
 * chat. Paseo shows only a workspace's own agents in its tabs, so a thread working in a repository
 * worktree opens in that workspace, where its header leads back to the stream.
 */
export function openThread(client: PluginClientContext, navigation: PluginHostNavigationActions | undefined, target: ThreadTarget) {
  if (target.threadWorkspaceId !== target.coordinatorWorkspaceId) {
    navigation?.openAgent({ agentId: target.threadId });
    return;
  }
  openBeside(client.workspaceLayout(target.coordinatorWorkspaceId), target.coordinatorId, target.threadId);
  navigation?.openWorkspace({ workspaceId: target.coordinatorWorkspaceId });
}

/** Opens a stream as the coordinator chat with the Threads panel beside it. */
export function showStream(
  client: PluginClientContext,
  navigation: PluginHostNavigationActions | undefined,
  stream: { workspaceId: string; coordinatorId: string },
) {
  streamPane(client.workspaceLayout(stream.workspaceId), stream.coordinatorId);
  navigation?.openWorkspace({ workspaceId: stream.workspaceId });
}

/**
 * Opens the Thread Board agent panel beside the coordinator chat (right split when no side pane exists),
 * reusing an already-open board tab if present.
 */
export function openBoardPane(layout: Layout, coordinatorId: string): string | null {
  const state = layout.get();
  const chatPane =
    state.tabs.find((tab) => tab.panelId === "paseo/agent" && tab.params.agentId === coordinatorId)?.paneId ??
    state.focusedPaneId;
  const target = { panelId: "board", params: { agentId: coordinatorId } };
  const existing = state.tabs.find((tab) => tab.panelId === BOARD_PANEL);
  if (existing) {
    return layout.open(target, existing.paneId ? { placement: { type: "pane", paneId: existing.paneId } } : undefined).paneId;
  }
  const side = state.panes.find((pane) => pane.kind === "main" && pane.id !== chatPane);
  if (side) return layout.open(target, { placement: { type: "pane", paneId: side.id } }).paneId;
  if (chatPane) return layout.open(target, { placement: { type: "split", paneId: chatPane, side: "right", size: 0.36 } }).paneId;
  return layout.open(target).paneId;
}

/**
 * Opens a thread row from any board surface (full screen, side pane, or composer pill popover),
 * supporting threads in both worktree workspaces and the coordinator's workspace.
 */
export function openBoardThread(
  client: PluginClientContext,
  navigation: PluginHostNavigationActions | undefined,
  row: Pick<BoardRow, "id" | "workspaceId" | "stream">,
  context: { workspaceId?: string; hostId?: string } = {},
) {
  if (navigation?.openAgent) {
    navigation.openAgent({ agentId: row.id });
    return;
  }
  if (context.workspaceId && row.workspaceId === context.workspaceId) {
    try {
      client.workspaceLayout(context.workspaceId).open(
        { panelId: "paseo/agent", params: { agentId: row.id } },
        { placement: { type: "beside" } },
      );
      return;
    } catch {
      // Fall through to deep link or Streams screen fallback below.
    }
  }
  if (context.hostId) {
    void openExternalUrl(`paseo://h/${encodeURIComponent(context.hostId)}/agent/${encodeURIComponent(row.id)}`).catch(() =>
      goToStream(client, row.stream, row.id),
    );
    return;
  }
  goToStream(client, row.stream, row.id);
}

/**
 * Shows a stream on the Streams screen's Chat tab, or one of its threads in place of the coordinator chat.
 * Header buttons, composer pills and chat lines get no navigation, so they open the screen this way.
 */
export function goToStream(client: PluginClientContext, stream: string, thread?: string) {
  client.openScreen({ screenId: "streams", params: selectParams(stream, { tab: "chat", thread }) });
}
