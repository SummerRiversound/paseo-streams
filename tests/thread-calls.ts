/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { threadFromFinishNotice, threadFromToolCall } from "../shared/thread-calls";

// Shape copied from a real coordinator timeline (paseo logs --json).
const call = (over: Record<string, unknown> = {}) => ({
  type: "tool_call" as const,
  callId: "c1",
  name: "mcp__paseo__create_agent",
  status: "completed",
  detail: {
    type: "unknown",
    input: { title: "hello.txt 생성", provider: "claude/claude-haiku-5-5", labels: { "streams/stream": "demo" } },
    output: { output: { agentId: "ef09fc8b-ec6e-4db3-9b73-965bc41202b6", workspaceId: "wks_0275f3838952fb91", status: "running" } },
  },
  ...over,
});

test("a completed create_agent call for a stream thread yields its title, agent and workspace", () => {
  assert.deepEqual(threadFromToolCall(call()), {
    title: "hello.txt 생성",
    agentId: "ef09fc8b-ec6e-4db3-9b73-965bc41202b6",
    workspaceId: "wks_0275f3838952fb91",
    failed: false,
  });
});

test("a call still running has no agent yet but already shows its title", () => {
  const running = call({ status: "running", detail: { type: "unknown", input: { title: "Fix flaky test", labels: { "streams/stream": "demo" } }, output: null } });
  assert.deepEqual(threadFromToolCall(running), { title: "Fix flaky test", agentId: null, workspaceId: null, failed: false });
});

test("a failed call is marked failed", () => {
  assert.equal(threadFromToolCall(call({ status: "failed" }))?.failed, true);
});

test("other tools, and agents created without a stream label, are left alone", () => {
  assert.equal(threadFromToolCall(call({ name: "mcp__paseo__list_models" })), undefined);
  const unlabelled = call({ detail: { type: "unknown", input: { title: "x" }, output: null } });
  assert.equal(threadFromToolCall(unlabelled), undefined);
  assert.equal(threadFromToolCall(call({ detail: { type: "shell", command: "ls" } })), undefined);
});

const notice = (head: string) =>
  `${head}\nServer: local\n<agent-response>All tests pass.</agent-response>\n<paseo-message kind="agent-notification" agent-id="x"></paseo-message>`;

test("a thread's finish notice in the coordinator chat becomes that thread's line", () => {
  assert.deepEqual(threadFromFinishNotice(notice("Agent ef09fc8b-ec6e-4db3-9b73-965bc41202b6 (Fix (flaky) cart test) finished.")), {
    title: "Fix (flaky) cart test",
    agentId: "ef09fc8b-ec6e-4db3-9b73-965bc41202b6",
    workspaceId: null,
    failed: false,
  });
});

test("a finish notice whose thread cannot be read is dropped; a message the user typed is kept", () => {
  assert.equal(threadFromFinishNotice(notice("Agent somebody finished.")), null);
  assert.equal(threadFromFinishNotice("Agent 1234 (x) finished. Why did it stop?"), undefined);
  assert.equal(threadFromFinishNotice("Please fix the cart test"), undefined);
});
