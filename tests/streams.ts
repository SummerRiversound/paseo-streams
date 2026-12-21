/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  STREAM_LABEL,
  ROLE_LABEL,
  INSTRUCTIONS_LIMIT,
  streamOpen,
  isThreadOf,
  streamLabelsOf,
  untaggedThreadNote,
  visibleThreadNote,
  WAITING_TOOL,
  threadEffortOptions,
  keptEffort,
  type AgentLike,
  type StreamFiles,
} from "../shared/streams";
import { ASK_TOOL } from "../shared/inbox";

const coordinator: AgentLike = {
  id: "coord",
  parentAgentId: null,
  labels: { [STREAM_LABEL]: "storefront", [ROLE_LABEL]: "coordinator" },
};

const openRequest = (labels: Record<string, string>, appendSystemPrompt?: string[]) => ({
  agentId: "a1",
  workspaceId: "w1",
  provider: "claude",
  cwd: "/tmp/storefront",
  reason: "create" as const,
  purpose: "interactive" as const,
  title: null,
  background: false,
  labels,
  metadata: {},
  appendSystemPrompt,
  tools: [],
  env: {},
  mcpServers: {},
});

test("an agent carrying the stream label is a thread of that stream", () => {
  assert.equal(isThreadOf({ id: "t1", parentAgentId: null, labels: { [STREAM_LABEL]: "storefront" } }, coordinator), true);
});

test("a subagent the coordinator started without the label is still its thread", () => {
  assert.equal(isThreadOf({ id: "t2", parentAgentId: "coord", labels: {} }, coordinator), true);
});

test("the coordinator itself and agents of other streams are not threads", () => {
  assert.equal(isThreadOf(coordinator, coordinator), false);
  assert.equal(isThreadOf({ id: "t3", parentAgentId: null, labels: { [STREAM_LABEL]: "billing" } }, coordinator), false);
  assert.equal(isThreadOf({ id: "t4", parentAgentId: "other", labels: {} }, coordinator), false);
});

const MEMORY_PATH = "/streams/storefront/MEMORY.md";
const files = (over: Partial<StreamFiles> = {}): StreamFiles => ({
  instructions: null,
  goal: "",
  repos: [],
  memory: null,
  memoryPath: MEMORY_PATH,
  folder: "/streams/storefront",
  threadModel: null,
  threadThinking: null,
  paused: false,
  ...over,
});
const noInstructions = () => files();
const instructionsOf = (byStream: Record<string, string>) => (stream: string) =>
  stream in byStream ? files({ instructions: byStream[stream]! }) : null;

test("a coordinator opening gets coordinator instructions naming its stream label", () => {
  const result = streamOpen(openRequest(coordinator.labels, ["keep this"]), noInstructions);
  assert.ok(result);
  assert.equal(result.appendSystemPrompt?.[0], "keep this");
  assert.match(result.appendSystemPrompt?.[1] ?? "", /"streams\/stream": "storefront"/);
});

test("the coordinator suggests threads as a genui card only when its prompt has the Inline UI reference", () => {
  const added = streamOpen(openRequest(coordinator.labels), noInstructions)?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /Inline UI reference/);
  assert.match(added, /Card\("Start new threads"/);
  assert.match(added, /Button\("Start", Send\("Start thread: /);
  assert.match(added, /Skip suggested thread/);
  assert.match(added, /numbered list/);
});

test("the coordinator learns the stream's goal and repositories and how threads use them", () => {
  const read = () => files({ goal: "Keep checkout fast", repos: ["/code/shop", "/code/api"] });
  const added = streamOpen(openRequest(coordinator.labels), read)?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /Keep checkout fast/);
  assert.match(added, /\/code\/shop/);
  assert.match(added, /\/code\/api/);
  assert.match(added, /create_workspace/);
  const thread = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), read)?.appendSystemPrompt ?? [];
  assert.equal(thread.some((block) => block.includes("/code/shop")), false);
});

test("the coordinator creates threads on the stream's thread model when one is set", () => {
  const added = streamOpen(openRequest(coordinator.labels), () => files({ threadModel: "claude/claude-haiku-5-5" }))?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /claude\/claude-haiku-5-5/);
  const without = streamOpen(openRequest(coordinator.labels), noInstructions)?.appendSystemPrompt?.[0] ?? "";
  assert.doesNotMatch(without, /thread model/i);
});

test("every agent of a stream gets the stream instructions, the coordinator included", () => {
  const read = instructionsOf({ storefront: "Target the develop branch.\n" });
  const thread = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), read);
  assert.equal(thread?.appendSystemPrompt?.[0], "Stream instructions:\nTarget the develop branch.");
  const coord = streamOpen(openRequest(coordinator.labels), read);
  assert.equal(coord?.appendSystemPrompt?.length, 4);
  assert.match(coord?.appendSystemPrompt?.[1] ?? "", /Target the develop branch/);
});

test("agents without a stream label, or of a stream with no stream.json, open unchanged", () => {
  const read = instructionsOf({ storefront: "Target the develop branch." });
  assert.equal(streamOpen(openRequest({}), read), undefined);
  assert.equal(streamOpen(openRequest({ [STREAM_LABEL]: "billing" }), read), undefined);
});

test("blank instructions add no instructions block", () => {
  const blocks = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), instructionsOf({ storefront: "  \n" }))?.appendSystemPrompt ?? [];
  assert.equal(blocks.some((block) => block.startsWith("Stream instructions")), false);
});

test("every agent of a stream reads the shared memory and learns where to add to it", () => {
  const read = () => files({ memory: "- Checkout API owner is the payments team\n" });
  const [block] = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), read)?.appendSystemPrompt ?? [];
  assert.match(block ?? "", /Checkout API owner is the payments team/);
  assert.match(block ?? "", /\/streams\/storefront\/MEMORY\.md/);
  assert.match(block ?? "", /append one short line/);
});

test("every agent of a stream learns where to save documents and where the added files are", () => {
  const blocks = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), noInstructions)?.appendSystemPrompt ?? [];
  const block = blocks.find((text) => text.includes("artifacts")) ?? "";
  assert.match(block, /\/streams\/storefront\/artifacts/);
  assert.match(block, /\/streams\/storefront\/context/);
});

test("a stream with no memory yet still tells agents where to write the first note", () => {
  const [block] = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), noInstructions)?.appendSystemPrompt ?? [];
  assert.match(block ?? "", /\/streams\/storefront\/MEMORY\.md/);
  assert.match(block ?? "", /No notes yet/);
});

test("memory longer than the limit keeps its newest notes, starting at a whole line", () => {
  const old = Array.from({ length: 2000 }, (_, i) => `- old note ${i}`).join("\n");
  const memory = `${old}\n- newest decision: target develop\n`;
  const [block] = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), () => files({ memory }))?.appendSystemPrompt ?? [];
  assert.match(block ?? "", /newest decision: target develop/);
  assert.doesNotMatch(block ?? "", /- old note 0\n/);
  assert.match(block ?? "", /Current notes \(older ones left out[^)]*\):\n- old note \d+\n/);
  const notes = (block ?? "").split(/Current notes[^\n]*\n/)[1] ?? "";
  assert.ok(notes.length <= INSTRUCTIONS_LIMIT);
});

test("one note longer than the limit keeps its end", () => {
  const long = `${"y".repeat(INSTRUCTIONS_LIMIT)}z`;
  const [block] = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), () => files({ memory: long }))?.appendSystemPrompt ?? [];
  assert.equal(block?.includes(`${"y".repeat(INSTRUCTIONS_LIMIT - 1)}z`), true);
  assert.equal(block?.includes("y".repeat(INSTRUCTIONS_LIMIT)), false);
});

test("memory within the limit is shown whole, without a left-out note", () => {
  const [block] = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), () => files({ memory: "- one\n- two\n" }))?.appendSystemPrompt ?? [];
  assert.match(block ?? "", /Current notes:\n- one\n- two/);
});

test("agents are told to read the memory file again before a new task", () => {
  const [block] = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), noInstructions)?.appendSystemPrompt ?? [];
  assert.match(block ?? "", /read .*MEMORY\.md again before you start a new task/);
});

test("a stream label that is not a plain name never reaches the file reader", () => {
  const asked: string[] = [];
  const read = (stream: string) => (asked.push(stream), files({ instructions: "leak" }));
  for (const bad of ["../etc", "a/b", ".hidden", ""]) {
    assert.equal(streamOpen(openRequest({ [STREAM_LABEL]: bad }), read), undefined);
  }
  assert.deepEqual(asked, []);
});

test("instructions longer than the limit are cut at the limit", () => {
  const long = "x".repeat(INSTRUCTIONS_LIMIT + 50);
  const result = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), instructionsOf({ storefront: long }));
  assert.equal(result?.appendSystemPrompt?.[0], `Stream instructions:\n${"x".repeat(INSTRUCTIONS_LIMIT)}`);
});

test("another coordinator of the same stream name is not a thread", () => {
  const earlier = { id: "old", parentAgentId: null, labels: { [STREAM_LABEL]: "storefront", [ROLE_LABEL]: "coordinator" } };
  assert.equal(isThreadOf(earlier, coordinator), false);
});

test("the coordinator is told the user's own instructions win over its routing rules", () => {
  const added = streamOpen(openRequest(coordinator.labels), noInstructions)?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /CLAUDE\.md/);
  assert.match(added, /follow those first/);
});

test("the coordinator starts reading work on the repository itself and code work in a worktree", () => {
  const added = streamOpen(openRequest(coordinator.labels), () => files({ repos: ["/code/shop"] }))?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /isolation "local"/);
  assert.match(added, /isolation "worktree"/);
  assert.match(added, /stream folder only/);
});

test("a thread the coordinator started without the stream label makes a note telling it to recreate it", () => {
  const note = untaggedThreadNote({}, coordinator.labels, "Fix checkout");
  assert.match(note ?? "", /"Fix checkout"/);
  assert.match(note ?? "", /\{"streams\/stream": "storefront"\}/);
  assert.match(note ?? "", /create it again/);
});

test("a tagged thread, or a child of an agent that is no coordinator, makes no note", () => {
  assert.equal(untaggedThreadNote({ [STREAM_LABEL]: "storefront" }, coordinator.labels, "Fix checkout"), null);
  assert.equal(untaggedThreadNote({}, { [STREAM_LABEL]: "storefront" }, "Fix checkout"), null);
  assert.equal(untaggedThreadNote({}, {}, null), null);
});

test("the label note names a quote-escaped key so the coordinator can repair it instead of repeating the mistake", () => {
  const note = untaggedThreadNote({ '"streams/stream"': "storefront" }, coordinator.labels, "Fix checkout") ?? "";
  assert.match(note, /used the key/);
  assert.match(note, /must be exactly streams\/stream, without quote marks or backslashes/);
});

test("stream labels of an agent fall back to its coordinator parent's stream", () => {
  assert.deepEqual(streamLabelsOf({}, coordinator.labels), { [STREAM_LABEL]: "storefront" });
  assert.deepEqual(streamLabelsOf({ x: "1" }, { [STREAM_LABEL]: "storefront" }), { x: "1" });
  assert.deepEqual(streamLabelsOf({ [STREAM_LABEL]: "billing" }, coordinator.labels), { [STREAM_LABEL]: "billing" });
  assert.deepEqual(streamLabelsOf({}, null), {});
});

test("threads are told to call the waiting tool when they end a turn on a question; the coordinator is not", () => {
  const thread = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), noInstructions)?.appendSystemPrompt ?? [];
  assert.equal(thread.some((block) => block.includes(WAITING_TOOL)), true);
  const coord = streamOpen(openRequest(coordinator.labels), noInstructions)?.appendSystemPrompt ?? [];
  assert.equal(coord.some((block) => block.includes(WAITING_TOOL)), false);
});

test("the coordinator answers a thread report that needs nothing in one line and posts one that needs the user to the inbox", () => {
  const added = streamOpen(openRequest(coordinator.labels), noInstructions)?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /needs nothing from the user, reply in one short line/);
  assert.match(added, new RegExp(`needs the user's decision, call ${ASK_TOOL}`));
});

test("the coordinator is told to post decisions to the inbox tool; threads are not", () => {
  const coord = streamOpen(openRequest(coordinator.labels), noInstructions)?.appendSystemPrompt ?? [];
  assert.equal(coord.some((block) => block.includes(ASK_TOOL)), true);
  const thread = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), noInstructions)?.appendSystemPrompt ?? [];
  assert.equal(thread.some((block) => block.includes(ASK_TOOL)), false);
});

test("the coordinator creates threads with the stream's thread effort when one is set", () => {
  const added = streamOpen(openRequest(coordinator.labels), () => files({ threadThinking: "high" }))?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /thinkingOptionId "high"/);
  const without = streamOpen(openRequest(coordinator.labels), noInstructions)?.appendSystemPrompt?.[0] ?? "";
  assert.doesNotMatch(without, /thinkingOptionId/);
});

test("thread efforts come from the thread model, or from the default model when none is set", () => {
  const models = [
    { id: "claude-opus-5-5", isDefault: true, thinkingOptions: [{ id: "medium", label: "Medium" }, { id: "high", label: "High" }] },
    { id: "claude-haiku-5-5", thinkingOptions: [{ id: "off", label: "Off" }] },
    { id: "claude-haiku-4-5" },
  ];
  assert.deepEqual(threadEffortOptions(models, null).map((option) => option.id), ["medium", "high"]);
  assert.deepEqual(threadEffortOptions(models, "claude/claude-haiku-5-5").map((option) => option.id), ["off"]);
  assert.deepEqual(threadEffortOptions(models, "claude/claude-haiku-4-5"), []);
  assert.deepEqual(threadEffortOptions(models, "claude/missing"), []);
});

test("a saved effort the newly picked thread model does not offer is cleared", () => {
  const models = [
    { id: "claude-opus-5-5", isDefault: true, thinkingOptions: [{ id: "high", label: "High" }] },
    { id: "claude-haiku-5-5", thinkingOptions: [{ id: "off", label: "Off" }] },
  ];
  assert.equal(keptEffort(models, "claude/claude-opus-5-5", "high"), "high");
  assert.equal(keptEffort(models, "claude/claude-haiku-5-5", "high"), null);
  assert.equal(keptEffort(models, null, "high"), "high");
  assert.equal(keptEffort(models, "claude/claude-haiku-5-5", null), null);
});

test("the coordinator is told to list the stream's earlier threads by their label before routing", () => {
  const added = streamOpen(openRequest(coordinator.labels), noInstructions)?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /list_agents/);
  assert.match(added, /earlier threads/);
});

test("a thread the coordinator started visible makes a note asking for background: true", () => {
  const note = visibleThreadNote(false, coordinator.labels, "Fix checkout");
  assert.match(note ?? "", /"Fix checkout"/);
  assert.match(note ?? "", /background: true/);
});

test("a background thread, or a visible child of an agent that is no coordinator, makes no such note", () => {
  assert.equal(visibleThreadNote(true, coordinator.labels, "Fix checkout"), null);
  assert.equal(visibleThreadNote(false, { [STREAM_LABEL]: "storefront" }, "Fix checkout"), null);
});

test("the coordinator is told to start every thread in the background", () => {
  const added = streamOpen(openRequest(coordinator.labels), () => files({}))?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /background: true/);
});
