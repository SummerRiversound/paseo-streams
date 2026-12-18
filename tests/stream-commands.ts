/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeStreamCommands } from "../client/stream-commands";

type Item = { id: string; keywords?: readonly string[]; onSelect: () => void };

function harness() {
  const live = new Map<string, Item>();
  const opened: string[] = [];
  const commands = makeStreamCommands(
    (item) => {
      live.set(item.id, item as unknown as Item);
      return () => void live.delete(item.id);
    },
    (stream) => opened.push(stream),
  );
  return { live, opened, commands };
}

const stream = (name: string, extra: Record<string, string> = {}) => ({
  name,
  goal: "",
  repos: [],
  createdAt: "2026-12-18T00:00:00Z",
  workspaceId: `ws-${name}`,
  coordinatorId: `co-${name}`,
  ...extra,
});

test("each stream with a coordinator gets one Command Center row that opens it", () => {
  const { live, opened, commands } = harness();
  commands.sync([stream("checkout"), stream("docs")]);
  assert.equal(live.size, 2);
  const docs = [...live.values()].find((item) => item.keywords?.includes("docs"));
  docs?.onSelect();
  assert.deepEqual(opened, ["docs"]);
});

test("a stream without a coordinator yet gets no row", () => {
  const { live, commands } = harness();
  commands.sync([{ ...stream("new"), coordinatorId: undefined }]);
  assert.equal(live.size, 0);
});

test("syncing the same streams again keeps the rows as they are", () => {
  const { live, commands } = harness();
  commands.sync([stream("checkout")]);
  const before = [...live.keys()];
  commands.sync([stream("checkout")]);
  assert.deepEqual([...live.keys()], before);
});

test("a renamed stream's row is replaced and a removed stream's row goes away", () => {
  const { live, commands } = harness();
  commands.sync([stream("checkout"), stream("docs")]);
  commands.sync([stream("checkout", { title: "Checkout speed" })]);
  assert.equal(live.size, 1);
  assert.ok([...live.values()][0].keywords?.includes("Checkout speed"));
});

test("row ids stay ASCII whatever the stream is named", () => {
  const { live, commands } = harness();
  commands.sync([stream("샘플")]);
  assert.match([...live.keys()][0], /^[a-z0-9-]+$/);
});

test("dispose removes every row", () => {
  const { live, commands } = harness();
  commands.sync([stream("checkout"), stream("docs")]);
  commands.dispose();
  assert.equal(live.size, 0);
});
