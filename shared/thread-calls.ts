import { STREAM_LABEL } from "./streams";

export interface ThreadCall {
  title: string;
  agentId: string | null;
  workspaceId: string | null;
  failed: boolean;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function string(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

/**
 * A coordinator's Paseo create_agent call that starts a stream thread, read from the tool call the
 * provider recorded: the title and labels it sent, and the agent and workspace the daemon returned.
 */
export function threadFromToolCall(item: { name: string; status: string; detail: unknown }): ThreadCall | undefined {
  if (!/(^|__|\.)create_agent$/.test(item.name)) return undefined;
  const detail = record(item.detail);
  const input = record(detail?.input);
  const labels = record(input?.labels);
  const title = string(input?.title);
  if (!title || !string(labels?.[STREAM_LABEL])) return undefined;
  const output = record(record(detail?.output)?.output) ?? record(detail?.output);
  return {
    title,
    agentId: string(output?.agentId),
    workspaceId: string(output?.workspaceId),
    failed: item.status === "failed",
  };
}
