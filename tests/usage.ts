/// <reference types="node" />
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createStreamFolder, writeRecord } from "../server/folders";
import { streamUsage } from "../server/streams";
import { ROLE_LABEL, STREAM_LABEL } from "../shared/streams";
import { fakePaseo } from "./fakes/paseo";

const coordinatorLabels = { [STREAM_LABEL]: "storefront", [ROLE_LABEL]: "coordinator" };
const thread = { [STREAM_LABEL]: "storefront" };

function stream() {
  const base = mkdtempSync(join(tmpdir(), "streams-"));
  const record = createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  writeRecord(base, { ...record, workspaceId: "ws", coordinatorId: "coord" });
  return base;
}

test("usage lists the coordinator first, then threads by cost, archived ones included", async () => {
  const { context } = fakePaseo([
    { id: "cheap", workspaceId: "ws", title: "Rename", labels: thread, lastUsage: { totalCostUsd: 0.25 } },
    { id: "coord", workspaceId: "ws", title: "storefront · coordinator", labels: coordinatorLabels, lastUsage: { totalCostUsd: 1 } },
    { id: "old", workspaceId: "ws", title: "Fix checkout", labels: thread, lastUsage: { totalCostUsd: 2.5 }, archivedAt: "2026-12-01T00:00:00.000Z" },
    { id: "other", workspaceId: "ws", labels: { [STREAM_LABEL]: "billing" }, lastUsage: { totalCostUsd: 9 } },
  ]);
  const usage = await streamUsage({ name: "storefront" }, context, stream());
  assert.deepEqual(
    usage.rows.map((row) => [row.id, row.role, row.archived, row.costUsd]),
    [["coord", "coordinator", false, 1], ["old", "thread", true, 2.5], ["cheap", "thread", false, 0.25]],
  );
  assert.equal(usage.totalUsd, 3.75);
  assert.equal(usage.unknown, 0);
});

test("an agent with no reported cost counts as unknown, not as zero, and sorts after the known ones", async () => {
  const { context } = fakePaseo([
    { id: "coord", workspaceId: "ws", labels: coordinatorLabels },
    { id: "fresh", workspaceId: "ws", labels: thread, lastUsage: { inputTokens: 1200 } },
    { id: "cheap", workspaceId: "ws", labels: thread, lastUsage: { totalCostUsd: 0.25 } },
  ]);
  const usage = await streamUsage({ name: "storefront" }, context, stream());
  assert.deepEqual(usage.rows.map((row) => [row.id, row.costUsd]), [["coord", null], ["cheap", 0.25], ["fresh", null]]);
  assert.equal(usage.totalUsd, 0.25);
  assert.equal(usage.unknown, 2);
});

test("a stream where no agent reports a cost has no total", async () => {
  const { context } = fakePaseo([{ id: "coord", workspaceId: "ws", labels: coordinatorLabels }]);
  const usage = await streamUsage({ name: "storefront" }, context, stream());
  assert.equal(usage.totalUsd, null);
  assert.equal(usage.unknown, 1);
});
