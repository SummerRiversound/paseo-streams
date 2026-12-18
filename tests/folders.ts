/// <reference types="node" />
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  archiveStreamFolder,
  createStreamFolder,
  listStreamFiles,
  listStreams,
  missingRepos,
  readStream,
  removeStreamFolder,
  suggestFolders,
  updateStream,
} from "../server/folders";
import { utimesSync } from "node:fs";

const root = () => mkdtempSync(join(tmpdir(), "streams-"));
const repo = (base: string) => {
  const dir = join(base, "repo");
  mkdirSync(dir);
  return dir;
};

test("a created stream is listed and read back with its goal, repositories and instructions", () => {
  const base = root();
  const repoDir = repo(base);
  createStreamFolder(base, { name: "storefront", goal: "Keep checkout fast", repos: [repoDir] });
  writeFileSync(join(base, "storefront", "INSTRUCTIONS.md"), "Target main.");
  const [stream] = listStreams(base);
  assert.equal(stream?.name, "storefront");
  assert.deepEqual(stream?.repos, [repoDir]);
  writeFileSync(join(base, "storefront", "MEMORY.md"), "- Owner: payments\n");
  assert.deepEqual(readStream(base, "storefront"), {
    goal: "Keep checkout fast",
    repos: [repoDir],
    instructions: "Target main.",
    memory: "- Owner: payments\n",
    memoryPath: join(base, "storefront", "MEMORY.md"),
    folder: join(base, "storefront"),
    threadModel: null,
    threadThinking: null,
    paused: false,
  });
});

test("creating refuses an existing folder, a bad name, or a repository that is not a directory", () => {
  const base = root();
  createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  assert.throws(() => createStreamFolder(base, { name: "storefront", goal: "", repos: [] }), /already exists/);
  assert.throws(() => createStreamFolder(base, { name: "../escape", goal: "", repos: [] }), /name/);
  assert.throws(() => createStreamFolder(base, { name: "billing", goal: "", repos: [join(base, "missing")] }), /not a directory/);
  assert.equal(existsSync(join(base, "billing")), false);
  assert.throws(() => createStreamFolder(base, { name: "relative", goal: "", repos: ["code/shop"] }), /absolute/);
});

test("folders without a valid stream.json are skipped, and a stream without one reads as null", () => {
  const base = root();
  mkdirSync(join(base, "loose"));
  mkdirSync(join(base, "broken"));
  writeFileSync(join(base, "broken", "stream.json"), "{not json");
  createStreamFolder(base, { name: "ok", goal: "", repos: [] });
  assert.deepEqual(listStreams(base).map((stream) => stream.name), ["ok"]);
  assert.equal(readStream(base, "loose"), null);
  assert.deepEqual(listStreams(join(base, "absent")), []);
});

test("removing a stream folder only removes the folder it was asked to", () => {
  const base = root();
  createStreamFolder(base, { name: "a", goal: "", repos: [] });
  createStreamFolder(base, { name: "b", goal: "", repos: [] });
  removeStreamFolder(base, "a");
  assert.deepEqual(listStreams(base).map((stream) => stream.name), ["b"]);
  assert.match(readFileSync(join(base, "b", "stream.json"), "utf8"), /"name": "b"/);
});

test("a new stream has empty artifacts and context folders", () => {
  const base = root();
  createStreamFolder(base, { name: "s", goal: "", repos: [] });
  assert.deepEqual(listStreamFiles(base, "s"), { artifacts: [], context: [] });
});

test("artifacts list newest first with a text preview, context lists files and folders", () => {
  const base = root();
  createStreamFolder(base, { name: "s", goal: "", repos: [] });
  const artifacts = join(base, "s", "artifacts");
  writeFileSync(join(artifacts, "old.md"), "# Old report\nbody");
  writeFileSync(join(artifacts, "new.md"), "# New report\n" + "x".repeat(2000));
  writeFileSync(join(artifacts, "chart.png"), "binary");
  utimesSync(join(artifacts, "old.md"), new Date("2026-01-01"), new Date("2026-01-01"));
  utimesSync(join(artifacts, "chart.png"), new Date("2026-01-02"), new Date("2026-01-02"));
  mkdirSync(join(base, "s", "context", "specs"));
  writeFileSync(join(base, "s", "context", "brief.md"), "brief");
  const files = listStreamFiles(base, "s");
  assert.deepEqual(files.artifacts.map((file) => file.name), ["new.md", "chart.png", "old.md"]);
  assert.equal(files.artifacts[0]?.preview?.startsWith("# New report"), true);
  assert.equal((files.artifacts[0]?.preview?.length ?? 0) <= 400, true);
  assert.equal(files.artifacts[1]?.preview, null);
  assert.equal(files.artifacts[0]?.path, join(artifacts, "new.md"));
  assert.deepEqual(
    files.context.map((file) => [file.name, file.isDirectory]),
    [["brief.md", false], ["specs", true]],
  );
});

test("files of a stream that does not exist, or a bad name, read as empty or refused", () => {
  const base = root();
  assert.deepEqual(listStreamFiles(base, "missing"), { artifacts: [], context: [] });
  assert.throws(() => listStreamFiles(base, "../etc"), /name/);
});

test("updating a stream saves its goal, repositories, thread model, instructions and memory", () => {
  const base = root();
  const repoDir = repo(base);
  createStreamFolder(base, { name: "s", goal: "old", repos: [] });
  updateStream(base, "s", { goal: "new goal", repos: [repoDir], threadModel: "claude/claude-haiku-5-5", instructions: "Target main.", memory: "- Owner: payments" });
  const files = readStream(base, "s");
  assert.equal(files?.goal, "new goal");
  assert.deepEqual(files?.repos, [repoDir]);
  assert.equal(files?.threadModel, "claude/claude-haiku-5-5");
  assert.equal(files?.instructions, "Target main.");
  assert.equal(files?.memory, "- Owner: payments");
});

test("an update with a bad repository or oversized text changes nothing", () => {
  const base = root();
  createStreamFolder(base, { name: "s", goal: "kept", repos: [] });
  assert.throws(() => updateStream(base, "s", { goal: "lost", repos: [join(base, "missing")] }), /not a directory/);
  assert.throws(() => updateStream(base, "s", { goal: "lost", instructions: "x".repeat(16_001) }), /16,000/);
  assert.equal(readStream(base, "s")?.goal, "kept");
  assert.equal(readStream(base, "s")?.instructions, null);
});

test("memory saves past the instructions limit, since agents keep appending and prompts keep only the newest notes", () => {
  const base = root();
  createStreamFolder(base, { name: "s", goal: "", repos: [] });
  const long = "- note\n".repeat(3_000);
  updateStream(base, "s", { memory: long });
  assert.equal(readStream(base, "s")?.memory, long);
});

test("a repository whose folder is gone from disk is reported missing", () => {
  const base = root();
  const kept = repo(base);
  assert.deepEqual(missingRepos([kept, join(base, "gone")]), [join(base, "gone")]);
});

test("updating a stream that does not exist is refused", () => {
  assert.throws(() => updateStream(root(), "missing", { goal: "x" }), /does not exist/);
});

test("an archived stream leaves the list, keeps its files and frees its name", () => {
  const base = root();
  createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  writeFileSync(join(base, "storefront", "MEMORY.md"), "- keep me\n");
  const moved = archiveStreamFolder(base, "storefront", new Date("2026-12-07T06:00:00Z"));
  assert.deepEqual(listStreams(base), []);
  assert.equal(readFileSync(join(moved, "MEMORY.md"), "utf8"), "- keep me\n");
  assert.equal(moved, join(base, ".archived", "storefront-20261207T060000Z"));
  createStreamFolder(base, { name: "storefront", goal: "", repos: [] });
  assert.equal(listStreams(base).length, 1);
});

test("a stream keeps its title and links the context paths it was created with", () => {
  const base = root();
  const notes = join(base, "notes");
  mkdirSync(notes);
  const record = createStreamFolder(base, { name: "결제-개선", title: "결제 개선", goal: "", repos: [], context: [notes] });
  assert.equal(record.title, "결제 개선");
  assert.equal(listStreams(base)[0]?.title, "결제 개선");
  assert.deepEqual(listStreamFiles(base, "결제-개선").context.map((file) => file.name), ["notes"]);
});

test("folder suggestions list matching directories, hidden ones only when asked", () => {
  const base = root();
  mkdirSync(join(base, "dhub2-portal"));
  mkdirSync(join(base, "dhub2-manager"));
  mkdirSync(join(base, ".cache"));
  writeFileSync(join(base, "dhub2-notes.txt"), "");
  assert.deepEqual(suggestFolders(join(base, "dhub2")), [join(base, "dhub2-manager"), join(base, "dhub2-portal")]);
  assert.deepEqual(suggestFolders(`${base}/`).map((path) => path.slice(base.length + 1)), ["dhub2-manager", "dhub2-portal"]);
  assert.deepEqual(suggestFolders(join(base, ".c")), [join(base, ".cache")]);
  assert.deepEqual(suggestFolders(join(base, "missing", "x")), []);
});

test("a stream saves and clears the effort new threads start with", () => {
  const base = root();
  createStreamFolder(base, { name: "s", goal: "", repos: [] });
  updateStream(base, "s", { threadThinking: "high" });
  assert.equal(readStream(base, "s")?.threadThinking, "high");
  updateStream(base, "s", { threadThinking: null });
  assert.equal(readStream(base, "s")?.threadThinking, null);
});

test("instructions written in the New stream dialog become the stream's INSTRUCTIONS.md, not part of stream.json", () => {
  const base = root();
  const record = createStreamFolder(base, { name: "storefront", goal: "", repos: [], instructions: "Measure before fixing." });
  assert.equal(readStream(base, "storefront")?.instructions, "Measure before fixing.");
  assert.equal("instructions" in record, false);
  createStreamFolder(base, { name: "blank", goal: "", repos: [], instructions: "  " });
  assert.equal(existsSync(join(base, "blank", "INSTRUCTIONS.md")), false);
});
