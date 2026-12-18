import type { PluginClientContext, PluginHostNavigationActions } from "@getpaseo/plugin/client";

/** The Threads panel's tab id; `open` takes the plugin-local "threads". */
export const THREADS_PANEL = "streams/threads";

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
 * The one way Streams opens a thread, from the sidebar, the Threads panel or a chat line. Paseo shows
 * only a workspace's own agents in its tabs, so a thread working in a repository worktree opens in
 * that workspace, where its header leads back to the stream.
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
 * Header buttons, composer pills and chat lines get no navigation, so they go through the Streams
 * screen, which does. `at` makes a repeated request a new screen visit.
 */
export function goToStream(client: PluginClientContext, stream: string, thread?: { id: string; workspaceId: string }) {
  const params: Record<string, string> = { open: stream, at: String(Date.now()) };
  if (thread) {
    params.thread = thread.id;
    params.threadWorkspace = thread.workspaceId;
  }
  client.openScreen({ screenId: "streams", params });
}
