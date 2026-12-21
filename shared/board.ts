import type { SettledOutcome, StreamThread } from "./rpc";
import type { Group } from "./status";

/**
 * The three thread-board buckets in fixed display order.
 * Every UI surface renders all three buckets with exact counts (including zero).
 */
export const BOARD_BUCKETS = ["running", "completed", "idle"] as const;
export type BoardBucket = (typeof BOARD_BUCKETS)[number];

/** Lowercase "d " prefix marks a thread completed by title convention. */
export const DONE_TITLE_PREFIX = "d ";

/**
 * Detailed per-row status preserved under the three high-level buckets so humans can distinguish
 * working, waiting on reply, permission prompts, errors, PR review, merge-ready, and title-marked completion.
 */
export type BoardSubstatus =
  | "working"
  | "waiting"
  | "permission"
  | "error"
  | "ready"
  | "landing"
  | "idle"
  | "resolved"
  | "marked_done"
  | "done";

export interface BoardThreadInput {
  id: string;
  title: string | null;
  workspaceId: string;
  stream: string;
  streamTitle: string;
  coordinatorId: string;
  coordinatorWorkspaceId: string;
  group: Group;
  lastActivityAt: string;
  waitingQuestion?: string | null;
  failed?: boolean;
  awaitingPermission?: boolean;
  settledOutcome?: SettledOutcome | null;
  settledAt?: string | null;
  prNumber?: number;
  prUrl?: string;
}

export interface BoardRow extends BoardThreadInput {
  bucket: BoardBucket;
  substatus: BoardSubstatus;
  markedDoneByTitle: boolean;
}

export interface BoardSection {
  bucket: BoardBucket;
  count: number;
  items: BoardRow[];
}

export interface ThreadBoard {
  sections: readonly [BoardSection, BoardSection, BoardSection];
  counts: Record<BoardBucket, number>;
  total: number;
}

export function isDoneTitle(title: string | null | undefined): boolean {
  return typeof title === "string" && title.startsWith(DONE_TITLE_PREFIX);
}

/**
 * Maps Streams' six groups and the completion evidence into the three board buckets. A live or
 * waiting non-failure task stays Running; an ended turn (settled ledger, "d " title, or resolved)
 * goes to Completed. Original Streams groups stay intact on each row and in Streams' own views.
 */
export function boardBucketOf(
  group: Group,
  title: string | null | undefined,
  settledOutcome?: SettledOutcome | null,
  failed = false,
): BoardBucket {
  if (group === "working" || group === "ready" || group === "landing") return "running";
  // Waiting for a reply or permission is still live work. An error is different: it is a settled
  // dispatch that needs attention, and belongs in Completed with the error substatus.
  if (group === "waiting") return failed ? "completed" : "running";
  if (group === "resolved" || settledOutcome || isDoneTitle(title)) return "completed";
  return "idle";
}

export function boardSubstatusOf(
  input: Pick<BoardThreadInput, "group" | "title" | "failed" | "awaitingPermission" | "settledOutcome">,
): BoardSubstatus {
  if (input.group === "working" || input.group === "ready" || input.group === "landing") return input.group;
  if (input.group === "waiting") {
    if (input.failed) return "error";
    if (input.awaitingPermission) return "permission";
    return "waiting";
  }
  if (input.group === "resolved") return "resolved";
  if (input.settledOutcome === "failed") return "error";
  if (isDoneTitle(input.title)) return "marked_done";
  if (input.settledOutcome === "completed") return "done";
  return "idle";
}

function timestampMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function compareRows(a: BoardRow, b: BoardRow): number {
  return timestampMs(b.lastActivityAt) - timestampMs(a.lastActivityAt) || a.id.localeCompare(b.id);
}

/** Derives the grouped, newest-first thread board from flat stream thread records. */
export function deriveThreadBoard(threads: readonly BoardThreadInput[]): ThreadBoard {
  const grouped: Record<BoardBucket, BoardRow[]> = {
    running: [],
    completed: [],
    idle: [],
  };
  for (const thread of threads) {
    const markedDoneByTitle = isDoneTitle(thread.title);
    const row: BoardRow = {
      ...thread,
      bucket: boardBucketOf(thread.group, thread.title, thread.settledOutcome, thread.failed),
      substatus: boardSubstatusOf(thread),
      markedDoneByTitle,
    };
    grouped[row.bucket].push(row);
  }
  for (const bucket of BOARD_BUCKETS) grouped[bucket].sort(compareRows);
  const running: BoardSection = { bucket: "running", count: grouped.running.length, items: grouped.running };
  const completed: BoardSection = { bucket: "completed", count: grouped.completed.length, items: grouped.completed };
  const idle: BoardSection = { bucket: "idle", count: grouped.idle.length, items: grouped.idle };
  return {
    sections: [running, completed, idle],
    counts: {
      running: running.count,
      completed: completed.count,
      idle: idle.count,
    },
    total: running.count + completed.count + idle.count,
  };
}

/** Converts a `streams.threads` RPC payload directly into a `ThreadBoard`. */
export function boardFromRpc(payload: {
  threads: readonly StreamThread[];
  pullRequests: Readonly<Record<string, { number?: number; url: string } | null>>;
}): ThreadBoard {
  return deriveThreadBoard(
    payload.threads.map((thread) => {
      // Threads sharing the coordinator workspace do not own that workspace's PR.
      const pr =
        thread.workspaceId === thread.coordinatorWorkspaceId
          ? null
          : (payload.pullRequests[thread.workspaceId] ?? null);
      return {
        ...thread,
        prNumber: pr?.number,
        prUrl: pr?.url,
      };
    }),
  );
}

export const EMPTY_BOARD: ThreadBoard = deriveThreadBoard([]);
