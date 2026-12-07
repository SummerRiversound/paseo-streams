/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { messages } from "../client/i18n";

// defineTranslations rejects keys missing from English and mismatched {{placeholders}} when the module loads.
test("the English and Korean texts load together", () => {
  assert.equal(typeof messages.message("chrome.next", { count: 2 }), "object");
});
