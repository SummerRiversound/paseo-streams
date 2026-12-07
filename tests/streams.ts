/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  STREAM_LABEL,
  ROLE_LABEL,
  coordinatorOpen,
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

test("a coordinator opening gets coordinator instructions naming its stream label", () => {
  const result = coordinatorOpen(openRequest(coordinator.labels, ["keep this"]));
  assert.ok(result);
  assert.equal(result.appendSystemPrompt?.[0], "keep this");
  const added = result.appendSystemPrompt?.[1] ?? "";
  assert.match(added, /"streams\/stream": "storefront"/);
});

test("agents that are not coordinators open unchanged", () => {
  assert.equal(coordinatorOpen(openRequest({ [STREAM_LABEL]: "storefront" })), undefined);
  assert.equal(coordinatorOpen(openRequest({})), undefined);
});
