/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { folderNameFor, isStreamName, streamTitle } from "../shared/streams";

test("a stream title becomes its folder name with spaces as dashes, Korean kept", () => {
  assert.equal(folderNameFor("결제 개선"), "결제-개선");
  assert.equal(folderNameFor("  Checkout   speed!  "), "Checkout-speed");
  assert.equal(folderNameFor("a/b\\\\c"), "abc");
  assert.equal(folderNameFor("..."), "");
});

test("folder names allow letters of any language but no paths or leading dots", () => {
  assert.equal(isStreamName("결제-개선"), true);
  assert.equal(isStreamName("store_front.v2"), true);
  assert.equal(isStreamName(".archived"), false);
  assert.equal(isStreamName("a/b"), false);
  assert.equal(isStreamName("결제 개선"), false);
});

test("a stream shows its title, or its folder name when it has none", () => {
  assert.equal(streamTitle({ name: "결제-개선", title: "결제 개선" }), "결제 개선");
  assert.equal(streamTitle({ name: "demo" }), "demo");
});
