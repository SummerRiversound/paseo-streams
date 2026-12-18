/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  avatarIndex,
  avatarPalette,
  initialOf,
  listFolds,
  paneFor,
  selectParams,
  selectionFor,
  selectionFromParams,
  tabFromParam,
  toggleSide,
  visibleTabs,
} from "../client/streams-view";

const live = [{ name: "checkout" }, { name: "docs" }];
const archived = [{ folder: "old-20261201T000000Z" }];

test("the first live stream is selected when nothing is", () => {
  assert.deepEqual(selectionFor(live, archived, null), { kind: "live", name: "checkout" });
});

test("a selected stream stays selected while it exists", () => {
  assert.deepEqual(selectionFor(live, archived, { kind: "live", name: "docs" }), { kind: "live", name: "docs" });
  assert.deepEqual(selectionFor(live, archived, { kind: "archived", folder: "old-20261201T000000Z" }), {
    kind: "archived",
    folder: "old-20261201T000000Z",
  });
});

test("a selected stream that is gone falls back to the first live one", () => {
  assert.deepEqual(selectionFor(live, archived, { kind: "live", name: "deleted" }), { kind: "live", name: "checkout" });
  assert.deepEqual(selectionFor(live, [], { kind: "archived", folder: "old-20261201T000000Z" }), {
    kind: "live",
    name: "checkout",
  });
});

test("with no live streams nothing is selected", () => {
  assert.equal(selectionFor([], archived, null), null);
});

test("the pane follows the selected stream's state", () => {
  assert.equal(paneFor(null, false), "empty");
  assert.equal(paneFor({ kind: "archived", folder: "x" }, false), "archived");
  assert.equal(paneFor({ kind: "live", name: "x" }, true), "stopped");
  assert.equal(paneFor({ kind: "live", name: "x" }, false), "live");
});

test("a stream's avatar colour is the same every time and in range", () => {
  for (const name of ["checkout", "문서-정리", "a", ""]) {
    const index = avatarIndex(name, 5);
    assert.equal(index, avatarIndex(name, 5));
    assert.ok(index >= 0 && index < 5);
  }
  const spread = new Set(["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta"].map((n) => avatarIndex(n, 5)));
  assert.ok(spread.size > 1);
});

test("a stream's avatar never takes a status colour, so a healthy stream does not look stopped or waiting", () => {
  const colors = {
    accent: "accent", accentForeground: "on-accent", foreground: "fg", foregroundMuted: "muted", surface0: "s0", surface2: "s2",
    statusSuccess: "success", statusWarning: "warning", statusDanger: "danger",
  };
  for (const { bg, fg } of avatarPalette(colors)) {
    for (const status of ["success", "warning", "danger"]) assert.ok(bg !== status && fg !== status);
  }
});

test("the avatar shows the title's first character, upper-cased", () => {
  assert.equal(initialOf("checkout speed"), "C");
  assert.equal(initialOf("  스토어프론트"), "스");
  assert.equal(initialOf("🚀 launch"), "🚀");
  assert.equal(initialOf(""), "?");
});

test("an unknown tab param opens the Summary tab", () => {
  assert.equal(tabFromParam(undefined), "summary");
  assert.equal(tabFromParam("nonsense"), "summary");
  assert.equal(tabFromParam("chat"), "chat");
  assert.equal(tabFromParam("threads"), "threads");
  assert.equal(tabFromParam("artifacts"), "artifacts");
});

test("the settings and usage entries open their tabs", () => {
  assert.equal(tabFromParam("usage"), "usage");
  assert.equal(tabFromParam("settings"), "settings");
  assert.equal(tabFromParam(selectParams("checkout", { tab: "settings" }).tab), "settings");
});

test("route params select a live stream, a tab and a confirmation", () => {
  const params = selectParams("checkout", { tab: "threads", confirm: "remove" });
  assert.equal(params.select, "checkout");
  assert.equal(params.tab, "threads");
  assert.equal(params.confirm, "remove");
  assert.ok(params.at);
  assert.deepEqual(selectionFromParams(params), { kind: "live", name: "checkout" });
  assert.equal(selectionFromParams({}), null);
});

test("a side button opens its pane beside the chat, and pressing it again closes it", () => {
  assert.equal(toggleSide(null, "threads"), "threads");
  assert.equal(toggleSide("threads", "inbox"), "inbox");
  assert.equal(toggleSide("inbox", "inbox"), null);
});

test("beside a chat the tab bar keeps only what cannot open beside it", () => {
  assert.deepEqual(visibleTabs(true), ["chat", "usage", "settings"]);
  assert.deepEqual(visibleTabs(false), ["summary", "inbox", "threads", "artifacts", "usage", "settings"]);
});

test("a stream with no chat beside it, as on a phone or with a stopped coordinator, still has its own Inbox tab", () => {
  assert.ok(visibleTabs(false).includes("inbox"));
  assert.equal(tabFromParam("inbox"), "inbox");
});

test("the stream list folds to initials only when a pane beside the chat would squeeze the chat", () => {
  assert.equal(listFolds(1000, false), false);
  assert.equal(listFolds(1000, true), true);
  assert.equal(listFolds(1600, true), false);
  assert.equal(listFolds(0, true), false);
});

test("params that select a stream and a thread open that thread on the Chat tab", () => {
  const params = selectParams("checkout", { thread: "agent-7" });
  assert.equal(params.thread, "agent-7");
  assert.equal(tabFromParam(params.tab), "chat");
  assert.deepEqual(selectionFromParams(params), { kind: "live", name: "checkout", thread: "agent-7" });
});

test("params that select only a stream show its coordinator, with no thread", () => {
  const params = selectParams("checkout", { tab: "chat" });
  assert.equal(params.thread, undefined);
  assert.deepEqual(selectionFromParams(params), { kind: "live", name: "checkout" });
});
