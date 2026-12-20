import type { StreamThread } from "./rpc";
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
  | "marked_done";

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
 * Maps Streams' six groups plus the lowercase "d " title prefix into the three board buckets.
 * Original Streams groups stay intact on each row and in Streams' own views.
 */
export function boardBucketOf(group: Group, title: string | null | undefined): BoardBucket {
  if (group === "resolved" || isDoneTitle(title)) return "completed";
  if (group === "idle") return "idle";
  return "running";
}

export function boardSubstatusOf(
  input: Pick<BoardThreadInput, "group" | "title" | "failed" | "awaitingPermission">,
): BoardSubstatus {
  if (input.group === "resolved") return "resolved";
  if (isDoneTitle(input.title)) return "marked_done";
  if (input.group === "waiting") {
    if (input.failed) return "error";
    if (input.awaitingPermission) return "permission";
    return "waiting";
  }
  return input.group;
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
      bucket: boardBucketOf(thread.group, thread.title),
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
