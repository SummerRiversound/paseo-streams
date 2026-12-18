/** Threads tab groups, in the order Claude Projects shows them. */
export const GROUPS = ["ready", "waiting", "working", "landing", "idle", "resolved"] as const;
export type Group = (typeof GROUPS)[number];

/** Claude Projects resolves a thread after a week with no activity. */
export const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export interface ThreadState {
  status: "initializing" | "idle" | "running" | "error" | "closed";
  attentionReason: "finished" | "error" | "permission" | null;
  lastActivityAt: string;
  /** The question a thread ended its turn on, from the waiting tool; cleared when its next turn starts. */
  waitingQuestion?: string | null;
}

/** The fields Paseo's workspace GitHub runtime reports for the workspace's pull request. */
export interface PullRequestLike {
  number?: number;
  state: string;
  isMerged: boolean;
  isDraft?: boolean;
  reviewDecision?: "pending" | "approved" | "changes_requested" | null;
}

/** Agent metadata key for the user's Mark resolved / Reopen choice from the thread menu. */
export const RESOLUTION_KEY = "streams.resolution";
export type Resolution = "resolved" | "open";

export function resolutionOf(metadata: Readonly<Record<string, unknown>>): Resolution | null {
  const value = metadata[RESOLUTION_KEY];
  return value === "resolved" || value === "open" ? value : null;
}

/** Agent metadata key for the question a thread waits on the user to answer. */
export const WAITING_KEY = "streams.waiting";

export function waitingQuestionOf(metadata: Readonly<Record<string, unknown>>): string | null {
  const value = metadata[WAITING_KEY];
  return typeof value === "string" && value ? value : null;
}

export function isWaiting(thread: Pick<ThreadState, "status" | "attentionReason" | "waitingQuestion">): boolean {
  const asked = Boolean(thread.waitingQuestion) && thread.status !== "running" && thread.status !== "initializing";
  return asked || thread.status === "error" || thread.attentionReason === "error" || thread.attentionReason === "permission";
}

/**
 * A thread marked resolved stays there; a reopened one skips the automatic moves to Resolved
 * (merged pull request, a quiet week), as Claude Projects' Reopen does.
 */
export function groupOf(thread: ThreadState, pr: PullRequestLike | null, now: number, resolution: Resolution | null = null): Group {
  if (resolution === "resolved") return "resolved";
  const auto = resolution !== "open";
  if (auto && pr?.isMerged) return "resolved";
  if (isWaiting(thread)) return "waiting";
  if (thread.status === "running" || thread.status === "initializing") return "working";
  // shortcut: Paseo reports no auto-merge or merge-queue state, so "landing" means approved and open.
  const open = pr !== null && pr.state.toUpperCase() === "OPEN" && !pr.isDraft;
  if (open && pr.reviewDecision === "approved") return "landing";
  if (open) return "ready";
  if (auto && now - Date.parse(thread.lastActivityAt) > STALE_AFTER_MS) return "resolved";
  return "idle";
}

/** The waiting thread after `current` in list order, wrapping around; null when no other thread waits. */
export function nextWaiting(waitingIds: readonly string[], current: string): string | null {
  const others = waitingIds.filter((id) => id !== current);
  if (others.length === 0) return null;
  const index = waitingIds.indexOf(current);
  return index === -1 ? others[0] : (waitingIds.slice(index + 1).find((id) => id !== current) ?? others[0]);
}

export type AgeUnit = "m" | "h" | "d";

/** Elapsed time as one number and unit (minutes, hours, days); the client words it per language. */
export function agoParts(ms: number): { n: number; unit: AgeUnit } {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return { n: minutes, unit: "m" };
  if (minutes < 60 * 24) return { n: Math.round(minutes / 60), unit: "h" };
  return { n: Math.round(minutes / (60 * 24)), unit: "d" };
}

/** A segment of a stream's thin status bar; "ready" also counts landing threads. */
export type BarKey = "waiting" | "working" | "ready" | "idle";

/** The sidebar's per-stream bar: what needs you, what moves, what awaits review, what sits; resolved left out. */
export function statusBar(counts: Partial<Record<Group, number>>): { key: BarKey; count: number }[] {
  const n = (group: Group) => counts[group] ?? 0;
  const segments: { key: BarKey; count: number }[] = [
    { key: "waiting", count: n("waiting") },
    { key: "working", count: n("working") },
    { key: "ready", count: n("ready") + n("landing") },
    { key: "idle", count: n("idle") },
  ];
  return segments.filter((segment) => segment.count > 0);
}

/** A section of the sidebar's By status view; "done" holds idle and resolved threads together. */
export type Section = "waiting" | "working" | "ready" | "landing" | "done";
const SECTION_OF: Record<Group, Section> = {
  waiting: "waiting",
  working: "working",
  ready: "ready",
  landing: "landing",
  idle: "done",
  resolved: "done",
};
const SECTIONS: readonly Section[] = ["waiting", "working", "ready", "landing", "done"];

/** Threads of every stream in the By status view's order, idle before resolved in the bottom section, empty sections left out. */
export function statusSections<T>(groups: readonly { group: Group; items: readonly T[] }[]): { section: Section; items: T[] }[] {
  return SECTIONS.map((section) => ({
    section,
    items: GROUPS.filter((group) => SECTION_OF[group] === section)
      .flatMap((group) => groups.find((entry) => entry.group === group)?.items ?? []),
  })).filter((entry) => entry.items.length > 0);
}
