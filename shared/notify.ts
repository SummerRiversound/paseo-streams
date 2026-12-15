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
 * Stream agents run in the background, which Paseo leaves out of its own notifications, so Streams
 * sends these. Visible agents keep Paseo's notifications. The daemon does not know the app's
 * language, so the text is the stream name plus what the agent or request said.
 */
export function streamNotification(agent: NotifyAgent, event: NotifyEvent): { title: string; body: string } | null {
  const stream = agent.labels[STREAM_LABEL];
  if (!stream || !agent.background) return null;
  const coordinator = isCoordinator(agent.labels);
  const name = agent.title ?? stream;
  if (event.kind === "waiting") return { title: stream, body: `${name}: ${event.text}` };
  if (event.kind === "permission") return coordinator ? { title: stream, body: event.text } : { title: stream, body: `${name}: ${event.text}` };
  if (event.outcome === "canceled") return null;
  if (coordinator) return event.text ? { title: stream, body: event.text } : null;
  return event.outcome === "failed" ? { title: stream, body: `${name}: ${event.text}` } : null;
}
