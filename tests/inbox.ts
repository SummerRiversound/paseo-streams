/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { answerInbox, askTool, listInbox, resolveTool } from "../server/inbox";
import { createStreamFolder, writeRecord } from "../server/folders";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addWaitingClear, waitingTool } from "../server/waiting";
import { INBOX_KEY, type InboxThread, WAITING_OPTIONS_KEY, inboxFilter, inboxItems, inboxStreams, nextAfterAnswer, notificationTarget, questionsOf, waitingOptionsOf } from "../shared/inbox";
import { ROLE_LABEL, STREAM_LABEL } from "../shared/streams";
import { RESOLUTION_KEY, WAITING_KEY } from "../shared/status";
import { fakePaseo } from "./fakes/paseo";

const coordinatorLabels = { [STREAM_LABEL]: "storefront", [ROLE_LABEL]: "coordinator" };
const notified: string[] = [];
const server = {
  notifications: { send: async ({ body }: { body: string }) => (notified.push(body), { status: "sent" }) },
} as unknown as PluginServerContext;

function setup() {
  const fake = fakePaseo([
    { id: "coord", workspaceId: "ws", title: "Coordinator", labels: coordinatorLabels },
    { id: "t1", workspaceId: "ws", title: "Fix cart", labels: { [STREAM_LABEL]: "storefront" } },
  ]);
  const paseo = (fake.context as unknown as { paseo: unknown }).paseo;
  const agent = (id: string) => ({ id, title: fake.agents.get(id)!.title, background: true, metadata: fake.agents.get(id)!.metadata ?? {} });
  const run = (tool: { execute: (input: unknown, context: never) => unknown }, id: string, input: unknown) =>
    tool.execute(input, { agent: agent(id), paseo } as never);
  return { ...fake, run };
}

const questions = (fake: ReturnType<typeof setup>) => questionsOf(fake.agents.get("coord")!.metadata ?? {});

test("a coordinator can keep several questions pending, each with its quick answers and blocked threads", async () => {
  const fake = setup();
  await fake.run(askTool(server, "storefront"), "coord", { question: "3s or 5s timeout?", options: ["3s", "5s"], blocks: ["t1"] });
  await fake.run(askTool(server, "storefront"), "coord", { question: "Ship on Friday?" });
  const pending = questions(fake);
  assert.deepEqual(pending.map(({ question, options, blocks }) => ({ question, options, blocks })), [
    { question: "3s or 5s timeout?", options: ["3s", "5s"], blocks: ["t1"] },
    { question: "Ship on Friday?", options: [], blocks: [] },
  ]);
  assert.notEqual(pending[0]!.id, pending[1]!.id);
  assert.ok(notified.includes("Coordinator: 3s or 5s timeout?"));
});

test("answering a coordinator question sends the answer to the coordinator and takes the question off the inbox", async () => {
  const fake = setup();
  await fake.run(askTool(server, "storefront"), "coord", { question: "3s or 5s timeout?" });
  await fake.run(askTool(server, "storefront"), "coord", { question: "Ship on Friday?" });
  const [first, second] = questions(fake);
  await answerInbox({ agentId: "coord", questionId: first!.id, answer: "3s" }, fake.context);
  assert.deepEqual(fake.sent, [{ to: "coord", text: 'Answer to your inbox question "3s or 5s timeout?": 3s', activeTurnBehavior: "queue" }]);
  assert.deepEqual(questions(fake).map((item) => item.id), [second!.id]);
  await assert.rejects(answerInbox({ agentId: "coord", questionId: first!.id, answer: "again" }, fake.context));
});

test("the last answered question leaves no inbox key behind", async () => {
  const fake = setup();
  await fake.run(askTool(server, "storefront"), "coord", { question: "Ship on Friday?" });
  await answerInbox({ agentId: "coord", questionId: questions(fake)[0]!.id, answer: "yes" }, fake.context);
  assert.equal(INBOX_KEY in (fake.agents.get("coord")!.metadata ?? {}), false);
});

test("a coordinator takes down a question the user answered in chat", async () => {
  const fake = setup();
  await fake.run(askTool(server, "storefront"), "coord", { question: "Ship on Friday?" });
  await fake.run(resolveTool(), "coord", { id: questions(fake)[0]!.id });
  assert.deepEqual(questions(fake), []);
  assert.equal(fake.sent.length, 0);
});

test("answering a thread's waiting question sends the answer to that thread as it is", async () => {
  const fake = setup();
  await answerInbox({ agentId: "t1", answer: "Target main" }, fake.context);
  assert.deepEqual(fake.sent, [{ to: "t1", text: "Target main", activeTurnBehavior: "queue" }]);
});

test("a thread's waiting question keeps its quick answers until its next turn starts", async () => {
  const fake = setup();
  await fake.run(waitingTool(server, "storefront"), "t1", { question: "develop or main?", options: ["develop", "main"] });
  const metadata = () => fake.agents.get("t1")!.metadata ?? {};
  assert.equal(metadata()[WAITING_KEY], "develop or main?");
  assert.deepEqual(waitingOptionsOf(metadata()), ["develop", "main"]);
  let hook: ((event: unknown, context: unknown) => Promise<void>) | undefined;
  addWaitingClear({ addHook: (_name: string, handler: typeof hook) => ((hook = handler), () => {}) } as never);
  await hook!({ agent: { id: "t1", metadata: metadata() } }, fake.context);
  assert.equal(WAITING_KEY in metadata(), false);
  assert.equal(WAITING_OPTIONS_KEY in metadata(), false);
});

const stream = { stream: "storefront", streamTitle: "Storefront", coordinatorId: "coord", coordinatorWorkspaceId: "ws" };
const thread = (id: string, over: Partial<InboxThread> = {}): InboxThread => ({
  id,
  title: id,
  workspaceId: "ws",
  status: "idle",
  attentionReason: null,
  lastActivityAt: "2026-12-18T09:00:00.000Z",
  metadata: {},
  lastError: null,
  permission: null,
  pr: null,
  ...over,
});
const NOW = Date.parse("2026-12-18T10:00:00.000Z");
const kinds = (items: { kind: string; agentId: string }[]) => items.map((item) => `${item.kind}:${item.agentId}`);

test("the inbox holds a thread's question, permission, failure and open pull request, not a plain finish", () => {
  const items = inboxItems(stream, { metadata: {} }, [
    thread("asks", { metadata: { [WAITING_KEY]: "develop or main?", [WAITING_OPTIONS_KEY]: ["develop", "main"] } }),
    thread("perm", { permission: { id: "p1", text: "Run npm test" } }),
    thread("broke", { status: "error", lastError: "model not found" }),
    thread("review", { workspaceId: "ws-tree", pr: { number: 52, state: "OPEN", isMerged: false, url: "https://x/52" } }),
    thread("done"),
    thread("working", { status: "running", metadata: { [WAITING_KEY]: "stale question" } }),
  ], NOW);
  assert.deepEqual(kinds(items).sort(), ["decision:asks", "failure:broke", "permission:perm", "review:review"]);
  const asks = items.find((item) => item.agentId === "asks")!;
  assert.equal(asks.text, "develop or main?");
  assert.deepEqual(asks.options, ["develop", "main"]);
  assert.equal(items.find((item) => item.agentId === "broke")!.text, "model not found");
  assert.equal(items.find((item) => item.agentId === "review")!.pr?.url, "https://x/52");
});

test("a thread marked resolved leaves the inbox", () => {
  const items = inboxItems(stream, { metadata: {} }, [thread("broke", { status: "error", metadata: { [RESOLUTION_KEY]: "resolved" } })], NOW);
  assert.deepEqual(items, []);
});

test("coordinator questions join the inbox as decisions addressed to the coordinator", () => {
  const metadata = { [INBOX_KEY]: [{ id: "q1", question: "3s or 5s?", why: "Both threads use it", options: ["3s", "5s"], blocks: ["a", "b"], askedAt: "2026-12-18T08:00:00.000Z" }] };
  const [item] = inboxItems(stream, { metadata }, [], NOW);
  assert.equal(item!.kind, "decision");
  assert.equal(item!.agentId, "coord");
  assert.equal(item!.questionId, "q1");
  assert.equal(item!.why, "Both threads use it");
  assert.deepEqual(item!.blocks, ["a", "b"]);
});

test("items that hold up the most threads come first, then the oldest", () => {
  const metadata = {
    [INBOX_KEY]: [
      { id: "q-one", question: "one", options: [], blocks: ["a"], askedAt: "2026-12-18T09:30:00.000Z" },
      { id: "q-three", question: "three", options: [], blocks: ["a", "b", "c"], askedAt: "2026-12-18T09:50:00.000Z" },
      { id: "q-none", question: "none", options: [], blocks: [], askedAt: "2026-12-18T07:00:00.000Z" },
    ],
  };
  const items = inboxItems(stream, { metadata }, [thread("perm", { permission: { id: "p1", text: "x" }, lastActivityAt: "2026-12-18T09:00:00.000Z" })], NOW);
  assert.deepEqual(items.map((item) => item.text), ["three", "x", "one", "none"]);
});

test("the stream inbox lists a pending permission, and allowing it answers the thread", async () => {
  const base = mkdtempSync(join(tmpdir(), "streams-"));
  writeRecord(base, { ...createStreamFolder(base, { name: "storefront", title: "Storefront", goal: "", repos: [] }), workspaceId: "ws", coordinatorId: "coord" });
  const fake = fakePaseo([
    { id: "coord", workspaceId: "ws", labels: coordinatorLabels, metadata: { [INBOX_KEY]: [{ id: "q1", question: "Ship?", options: [], blocks: [], askedAt: "2026-12-18T08:00:00.000Z" }] } },
    { id: "t1", workspaceId: "ws", title: "Fix cart", labels: { [STREAM_LABEL]: "storefront" }, pendingPermissions: [{ id: "p1", name: "Bash", title: "Run npm test" }] },
    { id: "other", workspaceId: "ws2", labels: { [STREAM_LABEL]: "billing" }, status: "error" },
  ]);
  const { items } = await listInbox({}, fake.context, base);
  assert.deepEqual(items.map((item) => [item.kind, item.agentId, item.text, item.streamTitle]), [
    ["permission", "t1", "Run npm test", "Storefront"],
    ["decision", "coord", "Ship?", "Storefront"],
  ]);
  await answerInbox({ agentId: "t1", permissionId: "p1", answer: "allow" }, fake.context);
  assert.ok(fake.calls.includes("allow p1 on t1"));
  assert.deepEqual((await listInbox({ stream: "storefront" }, fake.context, base)).items.map((item) => item.kind), ["decision"]);
  await assert.rejects(answerInbox({ agentId: "t1", permissionId: "p1", answer: "maybe" }, fake.context));
});

const ids = (...list: string[]) => list.map((id) => ({ id }));

test("after an answer the next pending item is selected, or the one before it at the end of the list", () => {
  assert.equal(nextAfterAnswer(ids("a", "b", "c"), "b"), "c");
  assert.equal(nextAfterAnswer(ids("a", "b", "c"), "c"), "b");
  assert.equal(nextAfterAnswer(ids("a"), "a"), null);
  assert.equal(nextAfterAnswer(ids("a", "b"), "gone"), "a");
});

test("the Decisions filter also holds permissions; Review and Failure hold only their kind", () => {
  assert.equal(inboxFilter("decision", "permission"), true);
  assert.equal(inboxFilter("decision", "decision"), true);
  assert.equal(inboxFilter("review", "failure"), false);
  assert.equal(inboxFilter("all", "failure"), true);
});

test("a notification about an inbox item carries the stream's coordinator and the item to select", () => {
  const record = { name: "storefront", coordinatorId: "coord", workspaceId: "ws" };
  assert.deepEqual(notificationTarget(record, "decision:t1"), { stream: "storefront", coordinatorId: "coord", workspaceId: "ws", item: "decision:t1" });
  assert.equal(notificationTarget({ name: "storefront" }, "decision:t1"), undefined);
  assert.equal(notificationTarget(record, undefined), undefined);
});

test("the all-streams inbox offers each stream that has items once, in the order its first item appears", () => {
  const item = (stream: string) => ({ stream, streamTitle: stream.toUpperCase() });
  assert.deepEqual(inboxStreams([item("b"), item("a"), item("b")]), [
    { stream: "b", title: "B", count: 2 },
    { stream: "a", title: "A", count: 1 },
  ]);
});

test("a stream's own inbox filter comes first and stays offered when that stream has nothing waiting", () => {
  const item = (stream: string) => ({ stream, streamTitle: stream.toUpperCase() });
  assert.deepEqual(inboxStreams([item("b"), item("a"), item("b")], { stream: "a", title: "A" }), [
    { stream: "a", title: "A", count: 1 },
    { stream: "b", title: "B", count: 2 },
  ]);
  assert.deepEqual(inboxStreams([item("b")], { stream: "c", title: "C" }), [
    { stream: "c", title: "C", count: 0 },
    { stream: "b", title: "B", count: 1 },
  ]);
});
