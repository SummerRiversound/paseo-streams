/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GROUPS,
  STALE_AFTER_MS,
  agoParts,
  groupOf,
  isWaiting,
  waitingQuestionOf,
  nextWaiting,
  statusBar,
  statusSections,
  type PullRequestLike,
  type ThreadState,
} from "../shared/status";

const now = Date.parse("2026-12-07T12:00:00Z");
const thread = (over: Partial<ThreadState> = {}): ThreadState => ({
  status: "idle",
  attentionReason: null,
  lastActivityAt: "2026-12-07T11:00:00Z",
  ...over,
});
const pr = (over: Partial<PullRequestLike> = {}): PullRequestLike => ({
  number: 409,
  state: "OPEN",
  isMerged: false,
  isDraft: false,
  reviewDecision: "pending",
  ...over,
});

test("groups follow the Claude Projects order", () => {
  assert.deepEqual(GROUPS, ["ready", "waiting", "working", "landing", "idle", "resolved"]);
});

test("a running thread is working, even with an open pull request", () => {
  assert.equal(groupOf(thread({ status: "running" }), null, now), "working");
  assert.equal(groupOf(thread({ status: "initializing" }), pr(), now), "working");
});

test("a thread asking for permission or failing waits on you", () => {
  assert.equal(groupOf(thread({ status: "running", attentionReason: "permission" }), null, now), "waiting");
  assert.equal(groupOf(thread({ status: "error" }), null, now), "waiting");
  assert.equal(groupOf(thread({ attentionReason: "error" }), pr(), now), "waiting");
});

test("an open pull request awaiting review is ready for review", () => {
  assert.equal(groupOf(thread(), pr(), now), "ready");
  assert.equal(groupOf(thread(), pr({ reviewDecision: "changes_requested" }), now), "ready");
});

test("an approved open pull request is landing", () => {
  assert.equal(groupOf(thread(), pr({ reviewDecision: "approved" }), now), "landing");
});

test("a merged pull request resolves the thread", () => {
  assert.equal(groupOf(thread(), pr({ state: "MERGED", isMerged: true }), now), "resolved");
});

test("a draft or closed pull request, or none, leaves a finished thread idle", () => {
  assert.equal(groupOf(thread(), pr({ isDraft: true }), now), "idle");
  assert.equal(groupOf(thread(), pr({ state: "CLOSED" }), now), "idle");
  assert.equal(groupOf(thread(), null, now), "idle");
});

test("a thread quiet for a week resolves on its own, an open pull request still counts", () => {
  const old = new Date(now - STALE_AFTER_MS - 1).toISOString();
  assert.equal(groupOf(thread({ lastActivityAt: old }), null, now), "resolved");
  assert.equal(groupOf(thread({ lastActivityAt: old }), pr(), now), "ready");
  const recent = new Date(now - STALE_AFTER_MS + 60_000).toISOString();
  assert.equal(groupOf(thread({ lastActivityAt: recent }), null, now), "idle");
});

test("a thread marked resolved stays resolved, even while it waits or works", () => {
  assert.equal(groupOf(thread(), pr(), now, "resolved"), "resolved");
  assert.equal(groupOf(thread({ status: "error" }), null, now, "resolved"), "resolved");
});

test("a reopened thread leaves Resolved even after a merge or a quiet week", () => {
  const stale = thread({ lastActivityAt: new Date(now - STALE_AFTER_MS - 1).toISOString() });
  assert.equal(groupOf(stale, null, now, "open"), "idle");
  assert.equal(groupOf(thread(), pr({ isMerged: true, state: "MERGED" }), now, "open"), "idle");
  assert.equal(groupOf(thread({ status: "running" }), pr({ isMerged: true, state: "MERGED" }), now, "open"), "working");
});

test("the next waiting thread is the one after the current, wrapping around", () => {
  assert.equal(nextWaiting(["a", "b", "c"], "b"), "c");
  assert.equal(nextWaiting(["a", "b", "c"], "c"), "a");
  assert.equal(nextWaiting(["a", "b", "c"], "x"), "a");
  assert.equal(nextWaiting(["a"], "a"), null);
  assert.equal(nextWaiting([], "a"), null);
});

test("a thread waits on you while it fails or asks for permission", () => {
  assert.equal(isWaiting(thread({ attentionReason: "permission", status: "running" })), true);
  assert.equal(isWaiting(thread({ status: "error" })), true);
  assert.equal(isWaiting(thread({ attentionReason: "finished" })), false);
});

test("elapsed time reads as minutes, then hours, then days", () => {
  assert.deepEqual(agoParts(0), { n: 0, unit: "m" });
  assert.deepEqual(agoParts(90 * 60_000), { n: 2, unit: "h" });
  assert.deepEqual(agoParts(3 * 24 * 60 * 60_000), { n: 3, unit: "d" });
});

test("a thread that ended its turn on a question for the user waits on the user, ahead of its pull request", () => {
  assert.equal(groupOf(thread({ waitingQuestion: "Target develop or main?" }), null, now), "waiting");
  assert.equal(groupOf(thread({ waitingQuestion: "Target develop or main?" }), pr(), now), "waiting");
  assert.equal(groupOf(thread({ waitingQuestion: "x" }), null, now, "resolved"), "resolved");
});

test("a running thread is working again even if it had asked before", () => {
  assert.equal(groupOf(thread({ status: "running", waitingQuestion: "x" }), null, now), "working");
});

test("the waiting question is read only from a non-empty string in metadata", () => {
  assert.equal(waitingQuestionOf({ "streams.waiting": "Which branch?" }), "Which branch?");
  assert.equal(waitingQuestionOf({ "streams.waiting": "" }), null);
  assert.equal(waitingQuestionOf({ "streams.waiting": 3 }), null);
  assert.equal(waitingQuestionOf({}), null);
});

test("the status bar runs waiting, working, ready with landing, then idle, and leaves resolved out", () => {
  assert.deepEqual(statusBar({ idle: 1, resolved: 4, landing: 1, ready: 2, working: 3, waiting: 2 }), [
    { key: "waiting", count: 2 },
    { key: "working", count: 3 },
    { key: "ready", count: 3 },
    { key: "idle", count: 1 },
  ]);
});

test("the status bar drops empty segments and is empty when only resolved threads remain", () => {
  assert.deepEqual(statusBar({ working: 2, landing: 1 }), [
    { key: "working", count: 2 },
    { key: "ready", count: 1 },
  ]);
  assert.deepEqual(statusBar({ resolved: 3 }), []);
});

test("the status view lists waiting, working, ready and landing, then idle and resolved together at the bottom", () => {
  const sections = statusSections([
    { group: "ready", items: ["r"] },
    { group: "resolved", items: ["x"] },
    { group: "waiting", items: ["w"] },
    { group: "idle", items: ["i"] },
    { group: "landing", items: ["l"] },
    { group: "working", items: ["k"] },
  ]);
  assert.deepEqual(sections, [
    { section: "waiting", items: ["w"] },
    { section: "working", items: ["k"] },
    { section: "ready", items: ["r"] },
    { section: "landing", items: ["l"] },
    { section: "done", items: ["i", "x"] },
  ]);
});

test("the status view leaves out sections with no threads", () => {
  assert.deepEqual(statusSections([{ group: "working", items: ["k"] }, { group: "idle", items: [] }]), [
    { section: "working", items: ["k"] },
  ]);
  assert.deepEqual(statusSections([{ group: "resolved", items: ["x"] }]), [{ section: "done", items: ["x"] }]);
  assert.deepEqual(statusSections([]), []);
});
