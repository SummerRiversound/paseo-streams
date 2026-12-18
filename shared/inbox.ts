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
