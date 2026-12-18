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

const NOTICE_TAG = '<paseo-message kind="agent-notification"';

/**
 * The thread a "Agent <id> (<title>) finished." notice in a coordinator chat is about: undefined when
 * the message is no such notice, null when it is one but names no agent id.
 */
export function threadFromFinishNotice(text: string): ThreadCall | null | undefined {
  if (!text.startsWith("Agent ") || !text.includes(NOTICE_TAG)) return undefined;
  const head = /^Agent ([0-9a-f]{8}-[0-9a-f-]{27}) \((.*)\) finished\./i.exec(text.split("\n", 1)[0]!);
  return head ? { title: head[2]!, agentId: head[1]!, workspaceId: null, failed: false } : null;
}
