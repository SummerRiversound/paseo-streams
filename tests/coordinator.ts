/// <reference types="node" />
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createStreamFolder, listStreams, writeRecord } from "../server/folders";
import { createStream, restartStream, updateStreamSettings } from "../server/streams";
import { PARENT_LABEL, ROLE_LABEL, STREAM_LABEL, coordinatorStopped } from "../shared/streams";
import { fakePaseo } from "./fakes/paseo";

const root = () => mkdtempSync(join(tmpdir(), "streams-"));
const coordinatorLabels = { [STREAM_LABEL]: "storefront", [ROLE_LABEL]: "coordinator" };

/** A stream folder whose stream.json names coordinator "old" in workspace "ws-old". */
function streamWithCoordinator(base: string) {
  const record = createStreamFolder(base, { name: "storefront", title: "Storefront", goal: "", repos: [] });
  writeRecord(base, { ...record, workspaceId: "ws-old", coordinatorId: "old" });
}

test("a created stream gets its coordinator in a new workspace titled after the stream", async () => {
  const base = root();
  const { calls, agents, context } = fakePaseo();
  const record = await createStream({ name: "storefront", title: "Storefront", goal: "", repos: [] }, context, base);
  assert.deepEqual(calls, ["create agent-2 in ws-new-1", "title ws-new-1 Storefront"]);
  assert.deepEqual(agents.get("agent-2")?.labels, coordinatorLabels);
  assert.equal(listStreams(base)[0]?.coordinatorId, record.coordinatorId);
  assert.equal(listStreams(base)[0]?.workspaceId, "ws-new-1");
});

test("restarting a live coordinator starts the new one in its workspace before archiving the old one", async () => {
  const base = root();
  streamWithCoordinator(base);
  const { calls, agents, context } = fakePaseo([{ id: "old", workspaceId: "ws-old", labels: coordinatorLabels }]);
  await restartStream({ name: "storefront" }, context, base);
  assert.deepEqual(calls, ["create agent-1 in ws-old", "archive old"]);
  assert.deepEqual(agents.get("agent-1")?.labels, coordinatorLabels);
  const [record] = listStreams(base);
  assert.equal(record?.coordinatorId, "agent-1");
  assert.equal(record?.workspaceId, "ws-old");
});

test("restarting detaches the old coordinator's threads first, so Paseo does not archive them with it", async () => {
  const base = root();
  streamWithCoordinator(base);
  const { calls, agents, context } = fakePaseo([
    { id: "old", workspaceId: "ws-old", labels: coordinatorLabels },
    { id: "beside", workspaceId: "ws-old", labels: { [STREAM_LABEL]: "storefront", [PARENT_LABEL]: "old" } },
    { id: "elsewhere", workspaceId: "ws-tree", labels: { [STREAM_LABEL]: "storefront", [PARENT_LABEL]: "other" } },
    { id: "untagged", workspaceId: "ws-old", labels: { [PARENT_LABEL]: "old" } },
  ]);
  await restartStream({ name: "storefront" }, context, base);
  assert.deepEqual(calls, ["create agent-1 in ws-old", "detach beside", "archive old"]);
  assert.deepEqual(agents.get("beside")?.labels, { [STREAM_LABEL]: "storefront" });
});

test("restarting an archived coordinator starts a new one in a new workspace titled after the stream", async () => {
  const base = root();
  streamWithCoordinator(base);
  const { calls, context } = fakePaseo(
    [{ id: "old", workspaceId: "ws-old", labels: coordinatorLabels, archivedAt: "2026-12-01T00:00:00.000Z" }],
    ["ws-old"],
  );
  await restartStream({ name: "storefront" }, context, base);
  assert.deepEqual(calls, ["create agent-2 in ws-new-1", "title ws-new-1 Storefront"]);
  assert.equal(listStreams(base)[0]?.workspaceId, "ws-new-1");
});

test("restarting a live coordinator whose workspace is gone starts in a new workspace and archives the old one", async () => {
  const base = root();
  streamWithCoordinator(base);
  const { calls, context } = fakePaseo([{ id: "old", workspaceId: "ws-old", labels: coordinatorLabels }], ["ws-old"]);
  await restartStream({ name: "storefront" }, context, base);
  assert.deepEqual(calls, ["create agent-2 in ws-new-1", "title ws-new-1 Storefront", "archive old"]);
});

test("restarting a stream with no coordinator recorded starts one in a new workspace", async () => {
  const base = root();
  createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  const { calls, context } = fakePaseo();
  await restartStream({ name: "storefront" }, context, base);
  assert.deepEqual(calls, ["create agent-2 in ws-new-1", "title ws-new-1 storefront"]);
  assert.equal(listStreams(base)[0]?.coordinatorId, "agent-2");
});

test("restarting a stream that does not exist is refused", async () => {
  await assert.rejects(restartStream({ name: "missing" }, fakePaseo().context, root()), /does not exist/);
});

test("renaming a stream retitles its coordinator workspace and keeps its folder", async () => {
  const base = root();
  streamWithCoordinator(base);
  const { calls, context } = fakePaseo([{ id: "old", workspaceId: "ws-old", labels: coordinatorLabels }]);
  await updateStreamSettings({ name: "storefront", title: "Shop checkout" }, context, base);
  assert.deepEqual(calls, ["title ws-old Shop checkout"]);
  const [record] = listStreams(base);
  assert.equal(record?.name, "storefront");
  assert.equal(record?.title, "Shop checkout");
});

test("a blank name falls back to the folder name in the workspace title", async () => {
  const base = root();
  streamWithCoordinator(base);
  const { calls, context } = fakePaseo([{ id: "old", workspaceId: "ws-old", labels: coordinatorLabels }]);
  await updateStreamSettings({ name: "storefront", title: "  " }, context, base);
  assert.deepEqual(calls, ["title ws-old storefront"]);
  assert.equal(listStreams(base)[0]?.title, undefined);
});

test("an update that does not rename leaves the workspace title alone", async () => {
  const base = root();
  streamWithCoordinator(base);
  const { calls, context } = fakePaseo([{ id: "old", workspaceId: "ws-old", labels: coordinatorLabels }]);
  await updateStreamSettings({ name: "storefront", goal: "Keep checkout fast" }, context, base);
  assert.deepEqual(calls, []);
});

test("a coordinator is stopped when none is recorded, it is gone, or it is archived", () => {
  assert.equal(coordinatorStopped({}, null), true);
  assert.equal(coordinatorStopped({ coordinatorId: "c1" }, null), true);
  assert.equal(coordinatorStopped({ coordinatorId: "c1" }, { archivedAt: "2026-12-01T00:00:00.000Z" }), true);
  assert.equal(coordinatorStopped({ coordinatorId: "c1" }, { archivedAt: null }), false);
  assert.equal(coordinatorStopped({ coordinatorId: "c1" }, {}), false);
});

test("a stream's coordinator is a visible agent, so the Tasks board can show it with its threads beneath", async () => {
  const base = root();
  const { created, context } = fakePaseo();
  await createStream({ name: "storefront", title: "Storefront", goal: "", repos: [] }, context, base);
  assert.notEqual(created[0]?.background, true);
});
