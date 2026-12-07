export const STREAM_LABEL = "streams/stream";
export const ROLE_LABEL = "streams/role";

export interface AgentLike {
  id: string;
  parentAgentId: string | null;
  labels: Readonly<Record<string, string>>;
}

/** A thread is any agent tagged with the coordinator's stream, or a subagent it started untagged. */
export function isThreadOf(agent: AgentLike, coordinator: AgentLike): boolean {
  if (agent.id === coordinator.id) return false;
  const stream = coordinator.labels[STREAM_LABEL];
  return (stream !== undefined && agent.labels[STREAM_LABEL] === stream) || agent.parentAgentId === coordinator.id;
}

export function isCoordinator(labels: Readonly<Record<string, string>>): boolean {
  return labels[ROLE_LABEL] === "coordinator" && Boolean(labels[STREAM_LABEL]);
}

export function coordinatorInstructions(stream: string): string {
  return [
    `You are the coordinator of the stream "${stream}". The user sends you a stream of related work in this one conversation.`,
    "- Answer quick questions yourself, here.",
    "- Hand each piece of real work to a thread: create a new agent with the Paseo create_agent tool, one agent per task, and say which thread got it.",
    `- Every thread you create carries the label {"${STREAM_LABEL}": "${stream}"} (create_agent labels) and keeps notifyOnFinish on, so its report comes back to you.`,
    "- Send follow-ups on a task to the thread already doing it instead of starting a new one.",
    "- When a thread reports back, tell the user in one or two sentences what finished, what is blocked, and what needs them.",
  ].join("\n");
}

/** agent.open.before: coordinators get their instructions on every open; any other agent is left alone. */
export function coordinatorOpen<R extends { labels: Readonly<Record<string, string>>; appendSystemPrompt?: string[] }>(
  request: R,
): R | undefined {
  if (!isCoordinator(request.labels)) return undefined;
  return {
    ...request,
    appendSystemPrompt: [...(request.appendSystemPrompt ?? []), coordinatorInstructions(request.labels[STREAM_LABEL]!)],
  };
}
