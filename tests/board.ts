/// <reference types="node" />
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createStreamFolder, writeRecord } from "../server/folders";
import { streamThreads } from "../server/threads";
import {
  BOARD_BUCKETS,
  EMPTY_BOARD,
  type BoardThreadInput,
  boardBucketOf,
  boardFromRpc,
  boardSubstatusOf,
  deriveThreadBoard,
  isDoneTitle,
} from "../shared/board";
import { GROUPS, WAITING_KEY, statusSections } from "../shared/status";
import { ROLE_LABEL, STREAM_LABEL } from "../shared/streams";
import { fakePaseo } from "./fakes/paseo";

function item(over: Partial<BoardThreadInput> & { id: string }): BoardThreadInput {
  return {
    title: `Task ${over.id}`,
    workspaceId: `ws-${over.id}`,
    stream: "storefront",
    streamTitle: "Storefront",
    coordinatorId: "coord-1",
    coordinatorWorkspaceId: "ws-coord",
    group: "working",
    lastActivityAt: "2026-12-20T10:00:00Z",
    ...over,
  };
}

test("empty board always returns all three buckets in running, completed, idle order with zero counts", () => {
  assert.deepEqual(BOARD_BUCKETS, ["running", "completed", "idle"]);
  assert.deepEqual(EMPTY_BOARD.sections.map((section) => [section.bucket, section.count, section.items.length]), [
    ["running", 0, 0],
    ["completed", 0, 0],
    ["idle", 0, 0],
  ]);
  assert.deepEqual(EMPTY_BOARD.counts, { running: 0, completed: 0, idle: 0 });
  assert.equal(EMPTY_BOARD.total, 0);
});

test("lowercase 'd ' title prefix is recognized strictly", () => {
  assert.equal(isDoneTitle("d fix login"), true);
  assert.equal(isDoneTitle("d "), true);
  assert.equal(isDoneTitle("D fix login"), false);
  assert.equal(isDoneTitle("debug login"), false);
  assert.equal(isDoneTitle("done login"), false);
  assert.equal(isDoneTitle(" d fix login"), false);
  assert.equal(isDoneTitle(""), false);
  assert.equal(isDoneTitle(null), false);
  assert.equal(isDoneTitle(undefined), false);
});

test("maps all six Streams groups into the three board buckets while preserving original group and detailed substatus", () => {
  const board = deriveThreadBoard([
    item({ id: "t-working", group: "working", lastActivityAt: "2026-12-20T10:05:00Z" }),
    item({ id: "t-waiting", group: "waiting", waitingQuestion: "Use main or develop?", lastActivityAt: "2026-12-20T10:04:00Z" }),
    item({ id: "t-perm", group: "waiting", awaitingPermission: true, lastActivityAt: "2026-12-20T10:03:00Z" }),
    item({ id: "t-err", group: "waiting", failed: true, lastActivityAt: "2026-12-20T10:02:00Z" }),
    item({ id: "t-ready", group: "ready", prNumber: 42, lastActivityAt: "2026-12-20T10:01:00Z" }),
    item({ id: "t-landing", group: "landing", prNumber: 43, lastActivityAt: "2026-12-20T10:00:00Z" }),
    item({ id: "t-idle", group: "idle", lastActivityAt: "2026-12-20T09:00:00Z" }),
    item({ id: "t-resolved", group: "resolved", lastActivityAt: "2026-12-20T08:00:00Z" }),
  ]);

  assert.deepEqual(board.counts, { running: 6, completed: 1, idle: 1 });
  assert.equal(board.total, 8);

  const running = board.sections[0].items;
  assert.deepEqual(
    running.map((row) => [row.id, row.group, row.substatus]),
    [
      ["t-working", "working", "working"],
      ["t-waiting", "waiting", "waiting"],
      ["t-perm", "waiting", "permission"],
      ["t-err", "waiting", "error"],
      ["t-ready", "ready", "ready"],
      ["t-landing", "landing", "landing"],
    ],
  );
  assert.equal(board.sections[1].items[0]?.group, "resolved");
  assert.equal(board.sections[1].items[0]?.substatus, "resolved");
  assert.equal(board.sections[2].items[0]?.group, "idle");
  assert.equal(board.sections[2].items[0]?.substatus, "idle");
});

test("threads with lowercase 'd ' title prefix move to completed regardless of idle, working, ready, waiting, or landing group", () => {
  const board = deriveThreadBoard([
    item({ id: "d-idle", title: "d clean up cache", group: "idle", lastActivityAt: "2026-12-20T12:00:00Z" }),
    item({ id: "d-working", title: "d ship hotfix", group: "working", lastActivityAt: "2026-12-20T12:02:00Z" }),
    item({ id: "d-ready", title: "d review PR", group: "ready", prNumber: 99, lastActivityAt: "2026-12-20T12:01:00Z" }),
    item({ id: "d-resolved", title: "d already merged", group: "resolved", lastActivityAt: "2026-12-20T11:59:00Z" }),
    item({ id: "upper-idle", title: "D not done", group: "idle", lastActivityAt: "2026-12-20T11:58:00Z" }),
  ]);

  assert.deepEqual(board.counts, { running: 0, completed: 4, idle: 1 });
  assert.deepEqual(
    board.sections[1].items.map((row) => [row.id, row.group, row.substatus, row.markedDoneByTitle]),
    [
      ["d-working", "working", "marked_done", true],
      ["d-ready", "ready", "marked_done", true],
      ["d-idle", "idle", "marked_done", true],
      ["d-resolved", "resolved", "resolved", true],
    ],
  );
  assert.deepEqual(board.sections[2].items.map((row) => row.id), ["upper-idle"]);
});

test("rows inside every bucket sort newest activity first with deterministic id tie-breaker", () => {
  const board = deriveThreadBoard([
    item({ id: "b", group: "working", lastActivityAt: "2026-12-20T10:00:00Z" }),
    item({ id: "a", group: "ready", lastActivityAt: "2026-12-20T10:00:00Z" }),
    item({ id: "c", group: "waiting", lastActivityAt: "2026-12-20T11:00:00Z" }),
    item({ id: "d", group: "landing", lastActivityAt: "not-a-date" }),
  ]);

  assert.deepEqual(board.sections[0].items.map((row) => row.id), ["c", "a", "b", "d"]);
});

test("boardFromRpc attaches PR info for worktree workspaces and omits coordinator workspace PR", () => {
  const board = boardFromRpc({
    threads: [
      {
        id: "t-wt",
        title: "Worktree fix",
        workspaceId: "ws-wt",
        stream: "s",
        streamTitle: "Stream S",
        coordinatorId: "c1",
        coordinatorWorkspaceId: "ws-coord",
        group: "ready",
        lastActivityAt: "2026-12-20T12:00:00Z",
        waitingQuestion: null,
        failed: false,
        awaitingPermission: false,
      },
      {
        id: "t-same",
        title: "Same workspace task",
        workspaceId: "ws-coord",
        stream: "s",
        streamTitle: "Stream S",
        coordinatorId: "c1",
        coordinatorWorkspaceId: "ws-coord",
        group: "working",
        lastActivityAt: "2026-12-20T12:01:00Z",
      },
    ],
    pullRequests: {
      "ws-wt": { number: 123, url: "https://github.com/org/repo/pull/123" },
      "ws-coord": { number: 999, url: "https://github.com/org/repo/pull/999" },
    },
  });

  const running = board.sections[0].items;
  assert.equal(running[0]?.id, "t-same");
  assert.equal(running[0]?.prNumber, undefined);
  assert.equal(running[1]?.id, "t-wt");
  assert.equal(running[1]?.prNumber, 123);
  assert.equal(running[1]?.prUrl, "https://github.com/org/repo/pull/123");
});

test("existing Streams six groups and statusSections remain intact", () => {
  assert.deepEqual(GROUPS, ["ready", "waiting", "working", "landing", "idle", "resolved"]);
  assert.equal(boardBucketOf("waiting", "Regular"), "running");
  assert.equal(boardSubstatusOf({ group: "waiting", title: "Regular", failed: true, awaitingPermission: true }), "error");
  assert.deepEqual(
    statusSections([
      { group: "working", items: ["w"] },
      { group: "idle", items: ["i"] },
      { group: "resolved", items: ["r"] },
    ]),
    [
      { section: "working", items: ["w"] },
      { section: "done", items: ["i", "r"] },
    ],
  );
});

test("streamThreads RPC excludes coordinators and emits additive waitingQuestion, failed, and awaitingPermission fields", async () => {
  const base = mkdtempSync(join(tmpdir(), "streams-board-"));
  const record = createStreamFolder(base, { name: "alpha", title: "Alpha", goal: "", repos: [] });
  writeRecord(base, { ...record, workspaceId: "ws-coord", coordinatorId: "coord-1" });

  const { context } = fakePaseo([
    {
      id: "coord-1",
      workspaceId: "ws-coord",
      title: "Alpha · coordinator",
      labels: { [STREAM_LABEL]: "alpha", [ROLE_LABEL]: "coordinator" },
      status: "running",
    },
    {
      id: "t-ask",
      workspaceId: "ws-wt-1",
      title: "Clarify schema",
      labels: { [STREAM_LABEL]: "alpha" },
      status: "idle",
      metadata: { [WAITING_KEY]: "Ship v1 or v2?" },
    },
    {
      id: "t-perm",
      workspaceId: "ws-wt-2",
      title: "Run migration",
      labels: { [STREAM_LABEL]: "alpha" },
      status: "running",
      pendingPermissions: [{ id: "p1", name: "bash" }],
    },
    {
      id: "t-err",
      workspaceId: "ws-coord",
      title: "d failed script",
      labels: { [STREAM_LABEL]: "alpha" },
      status: "error",
    },
  ]);

  const payload = await streamThreads({}, context, base);
  assert.equal(payload.threads.some((entry) => entry.id === "coord-1"), false);
  const byId = new Map(payload.threads.map((entry) => [entry.id, entry]));
  assert.equal(byId.get("t-ask")?.waitingQuestion, "Ship v1 or v2?");
  assert.equal(byId.get("t-ask")?.failed, false);
  assert.equal(byId.get("t-ask")?.awaitingPermission, false);
  assert.equal(byId.get("t-perm")?.awaitingPermission, true);
  assert.equal(byId.get("t-err")?.failed, true);

  const board = boardFromRpc(payload);
  assert.deepEqual(board.counts, { running: 2, completed: 1, idle: 0 });
  assert.deepEqual(
    board.sections[0].items.map((row) => [row.id, row.substatus]),
    [
      ["t-ask", "waiting"],
      ["t-perm", "permission"],
    ],
  );
  assert.equal(board.sections[1].items[0]?.id, "t-err");
  assert.equal(board.sections[1].items[0]?.substatus, "marked_done");
});
