/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeArrivals, stayInWorkspace, streamOnScreen } from "../client/arrivals";

const docs = { name: "docs", goal: "", repos: [], createdAt: "2026-12-18T00:00:00Z", workspaceId: "ws-docs", coordinatorId: "co-docs" };
const shop = { ...docs, name: "shop", workspaceId: "ws-shop", coordinatorId: "co-shop" };

/** A client whose workspaces hold `tabs`; an agent's composer is one object per agent, as in Paseo. */
function host(
  focusedAgentId: string | null,
  workspaces: Record<string, { tabs: { id: string; panelId: string; params: Record<string, string> }[]; focusedTabId: string | null }>,
) {
  const composers = new Map<string, object>();
  const composer = (agentId: string) => composers.get(agentId) ?? composers.set(agentId, { agentId }).get(agentId)!;
  return {
    composers(selector: { agentId: string } | { focused: true }) {
      const agentId = "agentId" in selector ? selector.agentId : focusedAgentId;
      return agentId === null ? [] : [composer(agentId)];
    },
    workspaceLayout: (id: string) => ({ get: () => workspaces[id] ?? { tabs: [], focusedTabId: null } }),
  } as unknown as Parameters<typeof streamOnScreen>[0];
}
const chat = (agentId: string) => ({ id: `chat-${agentId}`, panelId: "paseo/agent", params: { agentId } });

test("the coordinator chat on screen names its stream", () => {
  const client = host("co-shop", {
    "ws-docs": { tabs: [chat("co-docs")], focusedTabId: "chat-co-docs" },
    "ws-shop": { tabs: [chat("co-shop")], focusedTabId: "chat-co-shop" },
  });
  assert.deepEqual(streamOnScreen(client, [docs, shop]), { name: "shop", coordinator: true });
});

test("a session outside any stream names no stream", () => {
  const workspaces = { "ws-docs": { tabs: [chat("co-docs")], focusedTabId: "chat-co-docs" } };
  assert.equal(streamOnScreen(host("other", workspaces), [docs]), null);
  assert.equal(streamOnScreen(host(null, workspaces), [docs]), null);
});

test("the coordinator's Overview or Inbox counts as the coordinator, a thread in its workspace does not", () => {
  const inbox = { id: "inbox", panelId: "streams/inbox", params: { agentId: "co-docs" } };
  const client = host("co-docs", { "ws-docs": { tabs: [chat("co-docs"), inbox], focusedTabId: "inbox" } });
  assert.deepEqual(streamOnScreen(client, [docs]), { name: "docs", coordinator: true });
  const thread = host("thread", { "ws-docs": { tabs: [chat("co-docs"), chat("thread")], focusedTabId: "chat-thread" } });
  assert.deepEqual(streamOnScreen(thread, [docs]), { name: "docs", coordinator: false });
});

const docsCoordinator = { name: "docs", coordinator: true };

function arrivals() {
  const opened: string[] = [];
  return { opened, see: makeArrivals((stream) => opened.push(stream)) };
}

test("coming to a stream's coordinator opens the stream once", () => {
  const { see, opened } = arrivals();
  see(docsCoordinator);
  see(docsCoordinator);
  assert.deepEqual(opened, ["docs"]);
});

test("pressing the same stream again after leaving it opens it again", () => {
  const { see, opened } = arrivals();
  see(docsCoordinator);
  see(null);
  see(docsCoordinator);
  see({ name: "shop", coordinator: true });
  assert.deepEqual(opened, ["docs", "docs", "shop"]);
});

test("moving from a thread to the coordinator chat in the same workspace stays there", () => {
  const { see, opened } = arrivals();
  see({ name: "docs", coordinator: false });
  see(docsCoordinator);
  assert.deepEqual(opened, []);
});

test("opening the workspace itself, or going back to it, stays there; a later press opens the stream", () => {
  const { see, opened } = arrivals();
  stayInWorkspace(10_000);
  see(docsCoordinator, 10_200);
  assert.deepEqual(opened, []);
  see(null, 14_000);
  see(docsCoordinator, 15_000);
  assert.deepEqual(opened, ["docs"]);
});
