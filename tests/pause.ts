/// <reference types="node" />
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createStreamFolder, listStreams, readStream, writeRecord } from "../server/folders";
import { pauseStream, resumeStream } from "../server/streams";
import { PARENT_LABEL, ROLE_LABEL, STREAM_LABEL, pausedStreamOf, resumeNote, streamOpen } from "../shared/streams";
import { fakePaseo } from "./fakes/paseo";

const root = () => mkdtempSync(join(tmpdir(), "streams-"));
const coordinatorLabels = { [STREAM_LABEL]: "storefront", [ROLE_LABEL]: "coordinator" };
const thread = { [STREAM_LABEL]: "storefront" };

function stream(base: string, over: { pausedAt?: string; pausedAgents?: string[] } = {}) {
  const record = createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  writeRecord(base, { ...record, workspaceId: "ws", coordinatorId: "coord", ...over });
}

const agents = () => [
  { id: "coord", workspaceId: "ws", labels: coordinatorLabels, status: "running" as const },
  { id: "busy", workspaceId: "ws", title: "Fix checkout", labels: thread, status: "running" as const },
  { id: "starting", workspaceId: "ws-tree", title: "Add tests", labels: thread, status: "initializing" as const },
  { id: "quiet", workspaceId: "ws", labels: thread, status: "idle" as const },
  { id: "done", workspaceId: "ws", labels: thread, status: "running" as const, archivedAt: "2026-12-01T00:00:00.000Z" },
  { id: "other", workspaceId: "ws", labels: { [STREAM_LABEL]: "billing" }, status: "running" as const },
];

test("pausing a stream marks it paused and interrupts only its running agents", async () => {
  const base = root();
  stream(base);
  const { calls, sent, context } = fakePaseo(agents());
  await pauseStream({ name: "storefront" }, context, base);
  assert.deepEqual(calls, ["send coord interrupt", "send busy interrupt", "send starting interrupt"]);
  assert.match(sent[0]?.text ?? "", /paused this stream\. Stop now/);
  const [record] = listStreams(base);
  assert.ok(record?.pausedAt);
  assert.deepEqual(record?.pausedAgents, ["coord", "busy", "starting"]);
});

test("resuming clears the pause and queues the coordinator a note naming the interrupted threads", async () => {
  const base = root();
  stream(base, { pausedAt: "2026-12-15T00:00:00.000Z", pausedAgents: ["coord", "busy", "starting"] });
  const { sent, context } = fakePaseo(agents());
  await resumeStream({ name: "storefront" }, context, base);
  const [record] = listStreams(base);
  assert.equal(record?.pausedAt, undefined);
  assert.equal(record?.pausedAgents, undefined);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.to, "coord");
  assert.equal(sent[0]?.activeTurnBehavior, "queue");
  assert.match(sent[0]?.text ?? "", /"Fix checkout" \(agent busy\)/);
  assert.match(sent[0]?.text ?? "", /"Add tests" \(agent starting\)/);
  assert.match(sent[0]?.text ?? "", /restart nothing unless the user asks/);
});

test("the resume note says when nothing was interrupted, and counts the coordinator's own turn apart", () => {
  assert.match(resumeNote([], "coord"), /No thread was running/);
  const note = resumeNote([{ id: "coord", title: "storefront · coordinator" }, { id: "t1", title: null }], "coord");
  assert.match(note, /your own turn/);
  assert.match(note, /"untitled" \(agent t1\)/);
  assert.doesNotMatch(note, /storefront · coordinator/);
});

test("pausing or resuming a stream that does not exist is refused", async () => {
  await assert.rejects(pauseStream({ name: "missing" }, fakePaseo().context, root()), /does not exist/);
  await assert.rejects(resumeStream({ name: "missing" }, fakePaseo().context, root()), /does not exist/);
});

test("while a stream is paused, a new thread by its label or by its coordinator is caught; coordinators are not", () => {
  const records = [
    { name: "storefront", coordinatorId: "coord", pausedAt: "2026-12-15T00:00:00.000Z" },
    { name: "billing", coordinatorId: "bill" },
  ];
  assert.equal(pausedStreamOf(thread, null, records)?.name, "storefront");
  assert.equal(pausedStreamOf({}, "coord", records)?.name, "storefront");
  assert.equal(pausedStreamOf({ [PARENT_LABEL]: "coord" }, null, records)?.name, "storefront");
  assert.equal(pausedStreamOf(coordinatorLabels, null, records), null);
  assert.equal(pausedStreamOf({ [STREAM_LABEL]: "billing" }, "bill", records), null);
  assert.equal(pausedStreamOf({}, "someone", records), null);
});

test("every agent of a paused stream opens told to do no work", () => {
  const base = root();
  stream(base, { pausedAt: "2026-12-15T00:00:00.000Z" });
  const request = (labels: Record<string, string>) => ({ labels, appendSystemPrompt: [] as string[] });
  for (const labels of [thread, coordinatorLabels]) {
    const blocks = streamOpen(request(labels), (name) => readStream(base, name))?.appendSystemPrompt ?? [];
    assert.ok(blocks.some((block) => block.startsWith("This stream is paused: start no threads and do no work")));
  }
  const live = root();
  stream(live);
  const blocks = streamOpen(request(thread), (name) => readStream(live, name))?.appendSystemPrompt ?? [];
  assert.equal(blocks.some((block) => block.includes("paused")), false);
});
