import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { StreamRecord } from "../shared/rpc";

/** The stream whose workspace is on screen, and whether it shows the coordinator (its chat, Overview or Inbox) or a thread. */
export interface OnScreen {
  name: string;
  coordinator: boolean;
}

/**
 * Paseo tells a plugin the composer of the agent on screen, not which agent or workspace that is, so
 * this looks for the stream workspace whose shown tab belongs to that agent. Compare only composers read
 * from `client`: the ones hooks return are other objects.
 */
export function streamOnScreen(
  client: Pick<PluginClientContext, "composers" | "workspaceLayout">,
  streams: readonly StreamRecord[],
): OnScreen | null {
  const [focused] = client.composers({ focused: true });
  if (!focused) return null;
  for (const { name, workspaceId, coordinatorId } of streams) {
    if (!workspaceId || !coordinatorId) continue;
    const { tabs, focusedTabId } = client.workspaceLayout(workspaceId).get();
    const agentId = tabs.find((tab) => tab.id === focusedTabId)?.params.agentId;
    if (typeof agentId !== "string" || !client.composers({ agentId }).includes(focused)) continue;
    return { name, coordinator: agentId === coordinatorId };
  }
  return null;
}

/** How long after `stayInWorkspace` a workspace still counts as opened by it; it comes on screen right after. */
const STAY_MS = 1_000;
let stayAt = -Infinity;

/** Call when the user asked for the workspace itself: by the Streams screen's Open, by the wide inbox, or by going back. */
export function stayInWorkspace(now = Date.now()) {
  stayAt = now;
}

/**
 * Opens a stream when the user comes to its coordinator from elsewhere, such as its row in Paseo's
 * workspace list. Moving between tabs of the stream's workspace stays there.
 */
export function makeArrivals(open: (stream: string) => void) {
  let current: string | null = null;
  return (next: OnScreen | null, now = Date.now()) => {
    const arrived = next !== null && next.name !== current;
    current = next?.name ?? null;
    if (arrived && next.coordinator && now - stayAt >= STAY_MS) open(next.name);
  };
}
