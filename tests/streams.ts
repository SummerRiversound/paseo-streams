/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  STREAM_LABEL,
  ROLE_LABEL,
  INSTRUCTIONS_LIMIT,
  streamOpen,
  isThreadOf,
  type AgentLike,
} from "../shared/streams";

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

const noInstructions = () => ({ instructions: null, goal: "", repos: [] });
const instructionsOf = (files: Record<string, string>) => (stream: string) =>
  stream in files ? { instructions: files[stream]!, goal: "", repos: [] } : null;

test("a coordinator opening gets coordinator instructions naming its stream label", () => {
  const result = streamOpen(openRequest(coordinator.labels, ["keep this"]), noInstructions);
  assert.ok(result);
  assert.equal(result.appendSystemPrompt?.[0], "keep this");
  assert.match(result.appendSystemPrompt?.[1] ?? "", /"streams\/stream": "storefront"/);
});

test("the coordinator learns the stream's goal and repositories and how threads use them", () => {
  const read = () => ({ instructions: null, goal: "Keep checkout fast", repos: ["/code/shop", "/code/api"] });
  const added = streamOpen(openRequest(coordinator.labels), read)?.appendSystemPrompt?.[0] ?? "";
  assert.match(added, /Keep checkout fast/);
  assert.match(added, /\/code\/shop/);
  assert.match(added, /\/code\/api/);
  assert.match(added, /create_workspace/);
  assert.equal(streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), read), undefined);
});

test("every agent of a stream gets the stream instructions, the coordinator included", () => {
  const read = instructionsOf({ storefront: "Target the develop branch.\n" });
  const thread = streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), read);
  assert.deepEqual(thread?.appendSystemPrompt, ["Stream instructions:\nTarget the develop branch."]);
  const coord = streamOpen(openRequest(coordinator.labels), read);
  assert.equal(coord?.appendSystemPrompt?.length, 2);
  assert.match(coord?.appendSystemPrompt?.[1] ?? "", /Target the develop branch/);
});

test("agents without a stream label, or a stream without instructions, open unchanged", () => {
  const read = instructionsOf({ storefront: "Target the develop branch." });
  assert.equal(streamOpen(openRequest({}), read), undefined);
  assert.equal(streamOpen(openRequest({ [STREAM_LABEL]: "billing" }), read), undefined);
  assert.equal(streamOpen(openRequest({ [STREAM_LABEL]: "storefront" }), instructionsOf({ storefront: "  \n" })), undefined);
});

test("a stream label that is not a plain name never reaches the file reader", () => {
  const asked: string[] = [];
  const read = (stream: string) => (asked.push(stream), { instructions: "leak", goal: "", repos: [] });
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
