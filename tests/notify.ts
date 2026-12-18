/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { streamNotification } from "../shared/notify";

const coordinator = { id: "c1", title: "storefront · coordinator", background: true, labels: { "streams/stream": "storefront", "streams/role": "coordinator" } };
const thread = { id: "t1", title: "Fix flaky cart test", background: true, labels: { "streams/stream": "storefront" } };

test("a coordinator's finished turn notifies with its reply", () => {
  assert.deepEqual(streamNotification(coordinator, { kind: "turn", outcome: "completed", text: "All three threads are done." }), {
    title: "storefront",
    body: "All three threads are done.",
  });
});

test("a thread that fails or waits for an answer notifies; a thread that just finishes does not", () => {
  assert.deepEqual(streamNotification(thread, { kind: "turn", outcome: "failed", text: "model not found" }), {
    title: "storefront",
    body: "Fix flaky cart test: model not found",
  });
  assert.deepEqual(streamNotification(thread, { kind: "permission", text: "Run npm test" }), {
    title: "storefront",
    body: "Fix flaky cart test: Run npm test",
  });
  assert.equal(streamNotification(thread, { kind: "turn", outcome: "completed", text: "done" }), null);
});

test("visible agents and agents outside a stream get Paseo's own notifications, not these", () => {
  assert.equal(streamNotification({ ...coordinator, background: false }, { kind: "turn", outcome: "completed", text: "x" }), null);
  assert.equal(streamNotification({ ...coordinator, background: false }, { kind: "permission", text: "x" }), null);
  assert.equal(streamNotification({ ...thread, labels: {} }, { kind: "permission", text: "x" }), null);
  assert.equal(streamNotification(coordinator, { kind: "turn", outcome: "canceled", text: "" }), null);
});

test("a thread that waits on the user's answer notifies with its question", () => {
  assert.deepEqual(streamNotification(thread, { kind: "waiting", text: "Target develop or main?" }), {
    title: "storefront",
    body: "Fix flaky cart test: Target develop or main?",
  });
});

test("a visible coordinator's inbox question still notifies, since Paseo knows nothing of the inbox", () => {
  assert.deepEqual(streamNotification({ ...coordinator, background: false }, { kind: "waiting", text: "3s or 5s?" }), {
    title: "storefront",
    body: "storefront · coordinator: 3s or 5s?",
  });
});
