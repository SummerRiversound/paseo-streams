/// <reference types="node" />
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createStreamFolder, writeRecord } from "../server/folders";
import { streamUsage } from "../server/streams";
import { rankUsage } from "../shared/usage";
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

const row = (id: string, costUsd: number | null, archived = false) => ({ id, costUsd, archived });

test("the usage list ranks every agent by cost, the coordinator among them, and puts unknown costs last", () => {
  const ranked = rankUsage([row("coord", 1), row("fresh", null), row("old", 2.5, true), row("cheap", 0.25)]);
  assert.deepEqual(ranked.rows.map((entry) => entry.id), ["old", "coord", "cheap", "fresh"]);
});

test("the costliest agent's bar fills the cell and the others scale to it; an unknown cost has no bar", () => {
  const ranked = rankUsage([row("a", 2), row("b", 1), row("c", null)]);
  assert.deepEqual(ranked.rows.map((entry) => entry.width), [1, 0.5, null]);
});

test("each agent's share of the total counts only known costs", () => {
  const ranked = rankUsage([row("a", 3), row("b", 1), row("c", null)]);
  assert.deepEqual(ranked.rows.map((entry) => entry.share), [0.75, 0.25, null]);
  assert.equal(ranked.totalUsd, 4);
  assert.equal(ranked.unknown, 1);
});

test("the usage summary counts the agents and the archived ones among them", () => {
  const ranked = rankUsage([row("a", 1), row("b", 2, true), row("c", null, true)]);
  assert.equal(ranked.agents, 3);
  assert.equal(ranked.archived, 2);
});

test("usage with no known cost has no total and no bars, and zero costs draw no bar", () => {
  assert.equal(rankUsage([row("a", null)]).totalUsd, null);
  const zero = rankUsage([row("a", 0), row("b", 0)]);
  assert.equal(zero.totalUsd, 0);
  assert.deepEqual(zero.rows.map((entry) => [entry.width, entry.share]), [[0, 0], [0, 0]]);
});
