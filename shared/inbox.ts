import { type PullRequestLike, type ThreadState, groupOf, resolutionOf, waitingQuestionOf } from "./status";

/** Agent metadata key for the questions a coordinator posted to the stream's inbox. */
export const INBOX_KEY = "streams.inbox";
/** Agent metadata key for the quick answers a thread offered with its waiting question. */
export const WAITING_OPTIONS_KEY = "streams.waitingOptions";

/** The plugin tools a coordinator calls to post a question to the inbox and to take one down. */
export const ASK_TOOL = "stream_ask_user";
export const RESOLVE_TOOL = "stream_resolve_question";

export interface InboxQuestion {
  id: string;
  question: string;
  /** Why it is asked: what each answer changes. */
  why?: string;
  /** Up to four quick answers the user can press. */
  options: string[];
  /** Thread agent ids that wait on the answer. */
  blocks: string[];
  askedAt: string;
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry !== "") : [];

/** The coordinator's pending questions, oldest first; malformed entries are skipped. */
export function questionsOf(metadata: Readonly<Record<string, unknown>>): InboxQuestion[] {
  const value = metadata[INBOX_KEY];
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const item = entry as Record<string, unknown> | null;
    if (!item || typeof item.id !== "string" || typeof item.question !== "string" || typeof item.askedAt !== "string") return [];
    const why = typeof item.why === "string" && item.why ? item.why : undefined;
    return [{ id: item.id, question: item.question, ...(why ? { why } : {}), options: strings(item.options), blocks: strings(item.blocks), askedAt: item.askedAt }];
  });
}

export function waitingOptionsOf(metadata: Readonly<Record<string, unknown>>): string[] {
  return strings(metadata[WAITING_OPTIONS_KEY]);
}

/** What the coordinator hears when the user answers one of its inbox questions. */
export function answerNote(question: string, answer: string): string {
  return `Answer to your inbox question "${question}": ${answer}`;
}

export function askBlock(): string {
  return [
    `- When you need the user's decision, call the ${ASK_TOOL} tool instead of only asking in chat: one call per question, with quick answers when the choice is short, and the ids of the threads that wait on it. Several questions may be pending at once.`,
    `- The answer comes back as a user message starting "Answer to your inbox question". When the user answers a pending question in chat instead, call ${RESOLVE_TOOL} with its id.`,
  ].join("\n");
}

export const INBOX_KINDS = ["decision", "permission", "review", "failure"] as const;
export type InboxKind = (typeof INBOX_KINDS)[number];

export interface InboxStream {
  stream: string;
  streamTitle: string;
  coordinatorId: string;
  coordinatorWorkspaceId: string;
}

/** What the inbox reads from one thread of the stream. */
export interface InboxThread extends Omit<ThreadState, "waitingQuestion"> {
  id: string;
  title: string | null;
  workspaceId: string;
  metadata: Readonly<Record<string, unknown>>;
  lastError: string | null;
  /** The newest permission the thread waits on. */
  permission: { id: string; text: string } | null;
  pr: (PullRequestLike & { url?: string }) | null;
}

/** One thing that waits on the user; answering goes to `agentId`. */
export interface InboxItem extends InboxStream {
  /** Stable across reads, so a selection survives a refresh. */
  id: string;
  kind: InboxKind;
  agentId: string;
  agentTitle: string | null;
  agentWorkspaceId: string;
  /** Set for a coordinator question. */
  questionId?: string;
  /** Set for a permission. */
  permissionId?: string;
  text: string;
  why?: string;
  options: string[];
  /** Thread agent ids that wait on this. */
  blocks: string[];
  at: string;
  pr?: { number?: number; url?: string };
}

/** Item ids, shared by the inbox and the notifications that point at its items. */
export const itemId = {
  question: (coordinatorId: string, questionId: string) => `question:${coordinatorId}:${questionId}`,
  decision: (threadId: string) => `decision:${threadId}`,
  permission: (threadId: string, requestId: string) => `permission:${threadId}:${requestId}`,
  failure: (threadId: string) => `failure:${threadId}`,
  review: (threadId: string) => `review:${threadId}`,
};

function threadItem(stream: InboxStream, thread: InboxThread, now: number): InboxItem | null {
  const question = waitingQuestionOf(thread.metadata);
  const state = { ...thread, attentionReason: thread.permission ? ("permission" as const) : thread.attentionReason, waitingQuestion: question };
  const group = groupOf(state, thread.pr, now, resolutionOf(thread.metadata));
  const base = { ...stream, agentId: thread.id, agentTitle: thread.title, agentWorkspaceId: thread.workspaceId, at: thread.lastActivityAt, options: [] as string[] };
  if (group === "ready") {
    return { ...base, id: itemId.review(thread.id), kind: "review", text: thread.title ?? "", blocks: [], pr: { number: thread.pr?.number, url: thread.pr?.url } };
  }
  if (group !== "waiting") return null;
  if (thread.permission) {
    return { ...base, id: itemId.permission(thread.id, thread.permission.id), kind: "permission", permissionId: thread.permission.id, text: thread.permission.text, blocks: [thread.id] };
  }
  if (thread.status === "error" || thread.attentionReason === "error") {
    return { ...base, id: itemId.failure(thread.id), kind: "failure", text: thread.lastError ?? "", blocks: [thread.id] };
  }
  return { ...base, id: itemId.decision(thread.id), kind: "decision", text: question ?? "", options: waitingOptionsOf(thread.metadata), blocks: [thread.id] };
}

/** Items that hold up the most threads first, then the oldest. */
export function sortInbox(items: InboxItem[]): InboxItem[] {
  return [...items].sort((a, b) => b.blocks.length - a.blocks.length || Date.parse(a.at) - Date.parse(b.at));
}

/** A stream's inbox: the coordinator's questions and what each thread waits on the user for. */
export function inboxItems(
  stream: InboxStream,
  coordinator: { title?: string | null; metadata: Readonly<Record<string, unknown>> },
  threads: readonly InboxThread[],
  now: number,
): InboxItem[] {
  const questions = questionsOf(coordinator.metadata).map((question): InboxItem => ({
    ...stream,
    id: itemId.question(stream.coordinatorId, question.id),
    kind: "decision",
    agentId: stream.coordinatorId,
    agentTitle: coordinator.title ?? null,
    agentWorkspaceId: stream.coordinatorWorkspaceId,
    questionId: question.id,
    text: question.question,
    ...(question.why ? { why: question.why } : {}),
    options: question.options,
    blocks: question.blocks,
    at: question.askedAt,
  }));
  const fromThreads = threads.flatMap((thread) => threadItem(stream, thread, now) ?? []);
  return sortInbox([...questions, ...fromThreads]);
}

export type InboxFilter = "all" | "decision" | "review" | "failure";
export const INBOX_FILTERS: readonly InboxFilter[] = ["all", "decision", "review", "failure"];

/** Permissions are answers the user owes too, so they sit under Decisions. */
export function inboxFilter(filter: InboxFilter, kind: InboxKind): boolean {
  if (filter === "all") return true;
  return filter === "decision" ? kind === "decision" || kind === "permission" : kind === filter;
}

/** The item to select once `answered` leaves the list: the one after it, else the one before. */
export function nextAfterAnswer(items: readonly { id: string }[], answered: string): string | null {
  const index = items.findIndex((item) => item.id === answered);
  const rest = items.filter((item) => item.id !== answered);
  if (rest.length === 0) return null;
  return index === -1 ? rest[0]!.id : (rest[Math.min(index, rest.length - 1)]!.id);
}

/** Notification data that opens the stream's wide inbox with `item` selected. */
export function notificationTarget(
  record: { name: string; coordinatorId?: string; workspaceId?: string },
  item: string | undefined,
): { stream: string; coordinatorId: string; workspaceId: string; item: string } | undefined {
  if (!item || !record.coordinatorId || !record.workspaceId) return undefined;
  return { stream: record.name, coordinatorId: record.coordinatorId, workspaceId: record.workspaceId, item };
}

/**
 * The streams an inbox list holds, each once with its item count, in list order. A `first` stream
 * leads the list, with a count of 0 when it has nothing waiting, so a stream's own filter stays offered.
 */
export function inboxStreams(
  items: readonly { stream: string; streamTitle: string }[],
  first?: { stream: string; title: string },
): { stream: string; title: string; count: number }[] {
  const streams = new Map<string, { stream: string; title: string; count: number }>();
  if (first) streams.set(first.stream, { stream: first.stream, title: first.title, count: 0 });
  for (const item of items) {
    const entry = streams.get(item.stream) ?? { stream: item.stream, title: item.streamTitle, count: 0 };
    entry.count += 1;
    streams.set(item.stream, entry);
  }
  return [...streams.values()];
}
