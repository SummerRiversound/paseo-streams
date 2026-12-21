import type { PluginServerContext } from "@getpaseo/plugin/server";
import { itemId, notificationTarget } from "../shared/inbox";
import { type NotifyEvent, streamNotification } from "../shared/notify";
import { STREAM_LABEL, isCoordinator, streamLabelsOf, streamTitle } from "../shared/streams";

const isStreamAgent = (labels: Record<string, string>) => labels[STREAM_LABEL] !== undefined;
import { STREAMS_ROOT, listStreams, settleThread } from "./folders";

type Paseo = Parameters<Parameters<PluginServerContext["addHook"]>[1]>[1]["paseo"];

/** The coordinator's words from the turn that just ended, for the notification body. */
async function replyOf(paseo: Paseo, agentId: string, turnId: string | null): Promise<string> {
  const page = await paseo.agents.ref(agentId).timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
  return page.entries
    .filter((entry) => turnId === null || entry.turnId === turnId)
    .map(({ item }) => (item.type === "assistant_message" ? item.text : ""))
    .join("")
    .trim();
}

/** The agent's labels, with the stream filled in from a coordinator parent for a thread started without the label. */
async function labelsOf(paseo: Paseo, agent: { id: string; parentAgentId: string | null }): Promise<Record<string, string>> {
  const labels = (await paseo.agents.ref(agent.id).refresh())?.agent.labels ?? {};
  if (!agent.parentAgentId || isStreamAgent(labels)) return labels;
  return streamLabelsOf(labels, (await paseo.agents.ref(agent.parentAgentId).refresh())?.agent.labels ?? null);
}

export async function send(
  server: PluginServerContext,
  agent: { id: string; title: string | null; background: boolean; labels: Record<string, string> },
  event: NotifyEvent,
  key: string,
  /** The inbox item this is about; the app's handler then opens the wide inbox with it selected. */
  item?: string,
) {
  const notification = streamNotification(agent, event);
  if (!notification) return;
  // The label holds the folder name; people know the stream by its title.
  const record = listStreams(STREAMS_ROOT).find((stream) => stream.name === notification.title);
  if (record) notification.title = streamTitle(record);
  const data = record ? notificationTarget(record, item) : undefined;
  // An agent target is suppressed while the user is already looking at that agent; it also stands in on hosts without the app's handler.
  await server.notifications.send({ ...notification, key, open: { type: "agent", agentId: agent.id }, ...(data ? { data } : {}) });
}

export function addStreamNotifications(server: PluginServerContext) {
  const offTurn = server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, { paseo }) => {
    if (!agent.background) return;
    const labels = await labelsOf(paseo, agent);
    const settled = outcome.kind === "failed" ? "failed" : outcome.kind === "completed" ? "completed" : null;
    const streamName = labels[STREAM_LABEL];
    if (settled && streamName && !isCoordinator(labels)) {
      try {
        settleThread(STREAMS_ROOT, streamName, agent.id, settled);
      } catch (error) {
        // A ledger write must not swallow the report or leave an unhandled hook rejection.
        console.error("[streams] could not record the settled thread", error);
      }
    }
    const text =
      outcome.kind === "failed"
        ? outcome.error.message
        : outcome.kind === "completed" && isCoordinator(labels)
          ? await replyOf(paseo, agent.id, turnId)
          : "";
    const item = outcome.kind === "failed" && !isCoordinator(labels) ? itemId.failure(agent.id) : undefined;
    await send(server, { ...agent, labels }, { kind: "turn", outcome: outcome.kind, text }, `turn:${agent.id}:${turnId ?? Date.now()}`, item);
  });
  const offPermission = server.addHook("agent.permission.before", async ({ agent, request }, { paseo }) => {
    if (!agent.background) return;
    const labels = await labelsOf(paseo, agent);
    const text = request.title ?? request.description ?? request.name;
    const item = isCoordinator(labels) ? undefined : itemId.permission(agent.id, request.id);
    await send(server, { ...agent, labels }, { kind: "permission", text }, `permission:${agent.id}:${request.id}`, item);
  });
  return () => {
    offTurn();
    offPermission();
  };
}
