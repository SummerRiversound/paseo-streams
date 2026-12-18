import { STREAM_LABEL, isCoordinator } from "./streams";

export interface NotifyAgent {
  title: string | null;
  background: boolean;
  labels: Readonly<Record<string, string>>;
}

export type NotifyEvent =
  | { kind: "turn"; outcome: "completed" | "failed" | "canceled"; text: string }
  | { kind: "permission"; text: string }
  | { kind: "waiting"; text: string };

/**
 * Claude Projects notifies when the coordinator posts, a thread fails, or a thread needs the user.
 * Threads run in the background, which Paseo leaves out of its own notifications, so Streams sends
 * these. A visible agent (the coordinator) keeps Paseo's notifications for its turns and permissions,
 * but an inbox question is Streams' own, so it is sent either way. The daemon does not know the app's
 * language, so the text is the stream name plus what the agent or request said.
 */
export function streamNotification(agent: NotifyAgent, event: NotifyEvent): { title: string; body: string } | null {
  const stream = agent.labels[STREAM_LABEL];
  if (!stream || (!agent.background && event.kind !== "waiting")) return null;
  const coordinator = isCoordinator(agent.labels);
  const name = agent.title ?? stream;
  if (event.kind === "waiting") return { title: stream, body: `${name}: ${event.text}` };
  if (event.kind === "permission") return coordinator ? { title: stream, body: event.text } : { title: stream, body: `${name}: ${event.text}` };
  if (event.outcome === "canceled") return null;
  if (coordinator) return event.text ? { title: stream, body: event.text } : null;
  return event.outcome === "failed" ? { title: stream, body: `${name}: ${event.text}` } : null;
}
