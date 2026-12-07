/** Threads tab groups, in the order Claude Projects shows them. */
export const GROUPS = ["ready", "waiting", "working", "landing", "idle", "resolved"] as const;
export type Group = (typeof GROUPS)[number];

export const GROUP_TITLES: Record<Group, string> = {
  ready: "Ready for review",
  waiting: "Waiting on you",
  working: "Working",
  landing: "Landing",
  idle: "Idle",
  resolved: "Resolved",
};

/** Claude Projects resolves a thread after a week with no activity. */
export const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export interface ThreadState {
  status: "initializing" | "idle" | "running" | "error" | "closed";
  attentionReason: "finished" | "error" | "permission" | null;
  lastActivityAt: string;
}

/** The fields Paseo's workspace GitHub runtime reports for the workspace's pull request. */
export interface PullRequestLike {
  number?: number;
  state: string;
  isMerged: boolean;
  isDraft?: boolean;
  reviewDecision?: "pending" | "approved" | "changes_requested" | null;
}

export function groupOf(thread: ThreadState, pr: PullRequestLike | null, now: number): Group {
  if (pr?.isMerged) return "resolved";
  if (thread.status === "error" || thread.attentionReason === "error" || thread.attentionReason === "permission") {
    return "waiting";
  }
  if (thread.status === "running" || thread.status === "initializing") return "working";
  // shortcut: Paseo reports no auto-merge or merge-queue state, so "landing" means approved and open.
  const open = pr !== null && pr.state.toUpperCase() === "OPEN" && !pr.isDraft;
  if (open && pr.reviewDecision === "approved") return "landing";
  if (open) return "ready";
  if (now - Date.parse(thread.lastActivityAt) > STALE_AFTER_MS) return "resolved";
  return "idle";
}
