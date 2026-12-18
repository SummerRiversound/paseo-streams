/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { getPicked, setPicked, subscribePicked } from "../client/selection";

test("the sidebar hears of a new screen selection once, and not of the same one again", () => {
  let heard = 0;
  const off = subscribePicked(() => heard++);
  setPicked({ stream: "checkout", thread: "agent-7" });
  setPicked({ stream: "checkout", thread: "agent-7" });
  assert.equal(heard, 1);
  assert.deepEqual(getPicked(), { stream: "checkout", thread: "agent-7" });
  off();
  setPicked({ stream: null, thread: null });
  assert.equal(heard, 1);
});
