/// <reference types="node" />
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  archiveStreamFolder,
  createStreamFolder,
  deleteArchivedFolder,
  listArchived,
  listStreams,
  unarchiveFolder,
  writeRecord,
} from "../server/folders";
import { deleteStream, unarchiveStream } from "../server/streams";
import { ROLE_LABEL, STREAM_LABEL } from "../shared/streams";
import { fakePaseo } from "./fakes/paseo";

const root = () => mkdtempSync(join(tmpdir(), "streams-"));
const STAMP = new Date("2026-12-07T06:00:00Z");

/** A folder outside the streams root with a file in it, linked into a stream's context. */
function linkedNotes() {
  const dir = join(mkdtempSync(join(tmpdir(), "notes-")), "notes");
  mkdirSync(dir);
  writeFileSync(join(dir, "plan.md"), "keep me");
  return dir;
}

test("archived streams are listed with their title, goal and when they were archived", () => {
  const base = root();
  createStreamFolder(base, { name: "storefront", title: "Storefront", goal: "Keep checkout fast", repos: [] });
  archiveStreamFolder(base, "storefront", STAMP);
  mkdirSync(join(base, ".archived", "junk"));
  assert.deepEqual(listArchived(base), [
    {
      folder: "storefront-20261207T060000Z",
      name: "storefront",
      title: "Storefront",
      goal: "Keep checkout fast",
      archivedAt: "2026-12-07T06:00:00.000Z",
    },
  ]);
  assert.deepEqual(listArchived(root()), []);
});

test("unarchiving moves the folder back under its own name", () => {
  const base = root();
  createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  writeFileSync(join(base, "storefront", "MEMORY.md"), "- keep me\n");
  archiveStreamFolder(base, "storefront", STAMP);
  const record = unarchiveFolder(base, "storefront-20261207T060000Z");
  assert.equal(record.name, "storefront");
  assert.equal(readFileSync(join(base, "storefront", "MEMORY.md"), "utf8"), "- keep me\n");
  assert.deepEqual(listArchived(base), []);
});

test("unarchiving refuses when a live stream holds the name, and names the clash", () => {
  const base = root();
  createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  archiveStreamFolder(base, "storefront", STAMP);
  createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  assert.throws(() => unarchiveFolder(base, "storefront-20261207T060000Z"), /"storefront" already exists/);
  assert.equal(listArchived(base).length, 1);
});

test("a folder name that is not a plain child of .archived is refused before anything moves or is removed", () => {
  const base = root();
  createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  archiveStreamFolder(base, "storefront", STAMP);
  createStreamFolder(base, { name: "billing", goal: "", repos: [] });
  for (const bad of ["../billing", "..", ".", "", "a/b", "storefront-20261207T060000Z/..", "missing"]) {
    assert.throws(() => unarchiveFolder(base, bad), /archived stream/, bad);
    assert.throws(() => deleteArchivedFolder(base, bad), /archived stream/, bad);
  }
  assert.equal(existsSync(join(base, "billing", "stream.json")), true);
  assert.equal(listArchived(base).length, 1);
});

test("deleting an archived stream removes its folder but not the files linked into its context", () => {
  const base = root();
  const notes = linkedNotes();
  createStreamFolder(base, { name: "storefront", goal: "", repos: [], context: [notes] });
  archiveStreamFolder(base, "storefront", STAMP);
  deleteArchivedFolder(base, "storefront-20261207T060000Z");
  assert.deepEqual(readdirSync(join(base, ".archived")), []);
  assert.equal(readFileSync(join(notes, "plan.md"), "utf8"), "keep me");
});

test("an entry under .archived that is a link is refused and its target is left alone", () => {
  const base = root();
  const notes = linkedNotes();
  mkdirSync(join(base, ".archived"));
  symlinkSync(notes, join(base, ".archived", "trap"));
  assert.throws(() => deleteArchivedFolder(base, "trap"), /archived stream/);
  assert.equal(readFileSync(join(notes, "plan.md"), "utf8"), "keep me");
});

test("when .archived itself is a link out of the root, nothing under it is removed", () => {
  const base = root();
  const outside = root();
  createStreamFolder(outside, { name: "storefront", goal: "", repos: [] });
  archiveStreamFolder(outside, "storefront", STAMP);
  symlinkSync(join(outside, ".archived"), join(base, ".archived"));
  assert.throws(() => deleteArchivedFolder(base, "storefront-20261207T060000Z"), /archived stream/);
  assert.equal(listArchived(outside).length, 1);
});

const coordinatorLabels = { [STREAM_LABEL]: "storefront", [ROLE_LABEL]: "coordinator" };

test("reopening an archived stream moves it back and starts a coordinator in a new workspace", async () => {
  const base = root();
  const record = createStreamFolder(base, { name: "storefront", title: "Storefront", goal: "", repos: [] });
  writeRecord(base, { ...record, workspaceId: "ws-old", coordinatorId: "old" });
  archiveStreamFolder(base, "storefront", STAMP);
  const { calls, agents, context } = fakePaseo();
  await unarchiveStream({ folder: "storefront-20261207T060000Z" }, context, base);
  assert.deepEqual(calls, ["create agent-2 in ws-new-1", "title ws-new-1 Storefront"]);
  assert.deepEqual(agents.get("agent-2")?.labels, coordinatorLabels);
  const [live] = listStreams(base);
  assert.equal(live?.coordinatorId, "agent-2");
  assert.equal(live?.workspaceId, "ws-new-1");
});

test("deleting a live stream archives its agents first, then removes its folder and leaves its context targets", async () => {
  const base = root();
  const notes = linkedNotes();
  const record = createStreamFolder(base, { name: "storefront", goal: "", repos: [], context: [notes] });
  writeRecord(base, { ...record, workspaceId: "ws", coordinatorId: "coord" });
  const { calls, context } = fakePaseo([
    { id: "coord", workspaceId: "ws", labels: coordinatorLabels },
    { id: "t1", workspaceId: "ws", labels: { [STREAM_LABEL]: "storefront" } },
  ]);
  await deleteStream({ name: "storefront" }, context, base);
  assert.deepEqual(calls, ["archive workspace ws"]);
  assert.deepEqual(listStreams(base), []);
  assert.deepEqual(readdirSync(join(base, ".archived")), []);
  assert.equal(readFileSync(join(notes, "plan.md"), "utf8"), "keep me");
});

test("deleting an archived stream by its folder removes it", async () => {
  const base = root();
  createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  archiveStreamFolder(base, "storefront", STAMP);
  await deleteStream({ folder: "storefront-20261207T060000Z" }, fakePaseo().context, base);
  assert.deepEqual(listArchived(base), []);
});
