/// <reference types="node" />
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { StreamRecord } from "../shared/rpc";

registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "react-native"
      ? { url: pathToFileURL(resolve("tests/fakes/react-native.cjs")).href, format: "commonjs", shortCircuit: true }
      : next(specifier, context),
});

type Button = { icon: unknown; label?: unknown; behavior: { kind: string } };

async function harness(streams: StreamRecord[]) {
  const { makeHeaderButtons } = await import("../client/header");
  const shown = new Map<string, Button>();
  const client = {
    rpc: async () => ({ streams }),
    openScreen: () => {},
    addHeaderButton({ id, workspaceId, button }: { id: string; workspaceId: string; button: Button }) {
      const key = `${workspaceId}/${id}`;
      shown.set(key, { ...button });
      return {
        update: (patch: Partial<Button>) => void Object.assign(shown.get(key) ?? {}, patch),
        remove: () => void shown.delete(key),
      };
    },
  } as unknown as PluginClientContext;
  return { shown, headers: makeHeaderButtons(client) };
}

const stream = (extra: Partial<StreamRecord> = {}): StreamRecord => ({
  name: "docs",
  goal: "",
  repos: [],
  createdAt: "2026-12-18T00:00:00Z",
  workspaceId: "ws",
  coordinatorId: "co",
  ...extra,
});

test("the button back to the Streams screen stays after the header syncs again", async () => {
  const { shown, headers } = await harness([stream()]);
  await headers.sync();
  await headers.sync();
  assert.equal(shown.get("ws/back")?.icon, "ArrowLeft");
  assert.equal(shown.get("ws/back")?.behavior.kind, "action");
});

test("a renamed stream's menu shows the new name after the next sync", async () => {
  const streams = [stream()];
  const { shown, headers } = await harness(streams);
  await headers.sync();
  streams[0] = stream({ title: "Docs site" });
  await headers.sync();
  assert.equal(shown.get("ws/stream")?.label, "Docs site");
});
