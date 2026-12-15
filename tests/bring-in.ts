/// <reference types="node" />
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createStreamFolder, writeRecord } from "../server/folders";
import { bringIn } from "../server/streams";
import { PARENT_LABEL, ROLE_LABEL, STREAM_LABEL } from "../shared/streams";
import { type FakeAgent, fakePaseo } from "./fakes/paseo";

const coordinatorLabels = { [STREAM_LABEL]: "storefront", [ROLE_LABEL]: "coordinator" };

function stream(coordinatorId: string | null = "coord") {
  const base = mkdtempSync(join(tmpdir(), "streams-"));
  const record = createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  writeRecord(base, { ...record, workspaceId: "ws", coordinatorId: coordinatorId ?? undefined });
  return base;
}

const agents = (): FakeAgent[] => [
  { id: "coord", workspaceId: "ws", labels: coordinatorLabels },
  { id: "chat", workspaceId: "ws-shop", title: "Checkout bug", cwd: "/code/shop", labels: {} },
  { id: "gone", workspaceId: "ws-shop", labels: {}, archivedAt: "2026-12-01T00:00:00.000Z" },
  { id: "mine", workspaceId: "ws", labels: { [STREAM_LABEL]: "storefront" } },
  { id: "child", workspaceId: "ws", labels: { [PARENT_LABEL]: "coord" } },
];

test("bringing in a session queues the coordinator a note to read it and pick up where it left off", async () => {
  const { sent, calls, context } = fakePaseo(agents());
  await bringIn({ name: "storefront", agentId: "chat" }, context, stream());
  assert.deepEqual(calls, ["send coord queue"]);
  const text = sent[0]?.text ?? "";
  assert.match(text, /brought in the session "Checkout bug" \(agent chat, cwd \/code\/shop, workspace ws-shop\)/);
  assert.match(text, /read_agent_conversation/);
  assert.match(text, /start a thread for the remaining work or tell the user what is left/);
});

test("a session that is missing, archived or already in the stream is refused, and nothing is sent", async () => {
  const { sent, context } = fakePaseo(agents());
  const base = stream();
  await assert.rejects(bringIn({ name: "storefront", agentId: "nobody" }, context, base), /does not exist/);
  await assert.rejects(bringIn({ name: "storefront", agentId: "gone" }, context, base), /archived/);
  for (const agentId of ["coord", "mine", "child"]) {
    await assert.rejects(bringIn({ name: "storefront", agentId }, context, base), /already part of/);
  }
  assert.deepEqual(sent, []);
});

test("a stream without a running coordinator cannot bring in a session", async () => {
  const { context } = fakePaseo(agents());
  await assert.rejects(bringIn({ name: "storefront", agentId: "chat" }, context, stream(null)), /no coordinator/);
  const stopped = fakePaseo([...agents().slice(1), { id: "coord", workspaceId: "ws", labels: coordinatorLabels, archivedAt: "2026-12-01T00:00:00.000Z" }]);
  await assert.rejects(bringIn({ name: "storefront", agentId: "chat" }, stopped.context, stream()), /no coordinator/);
});
