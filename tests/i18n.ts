/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { messages } from "../client/i18n";

// defineTranslations rejects keys missing from English and mismatched {{placeholders}} when the module loads.
test("every language's texts load together", () => {
  assert.equal(typeof messages.message("chrome.next", { count: 2 }), "object");
  assert.deepEqual(Object.keys(messages.resources), ["en", "ko", "ja", "zh-CN", "zh-TW", "es", "pt-BR", "de", "fr"]);
});
