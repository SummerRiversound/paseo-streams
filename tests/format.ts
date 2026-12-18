/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { countTone, draftShortcutKeys, fileIconName, formatCount, formatPercent, formatUsd } from "../client/format";

test("counts follow the app language, not the device's", () => {
  assert.equal(formatCount(16000, "de"), "16.000");
  assert.equal(formatCount(16000, "en"), "16,000");
});

test("a character count warns past 90% of its limit and is over only past the limit itself", () => {
  assert.equal(countTone(0, 16000), "plain");
  assert.equal(countTone(14400, 16000), "plain");
  assert.equal(countTone(14401, 16000), "near");
  assert.equal(countTone(16000, 16000), "near");
  assert.equal(countTone(16001, 16000), "over");
});

test("costs are dollars written the app language's way, and a missing cost is a dash", () => {
  assert.equal(formatUsd(2.3, "en"), "$2.30");
  assert.match(formatUsd(2.3, "de"), /^2,30\s\$$/);
  assert.equal(formatUsd(null, "en"), "—");
});

test("an unknown app language still formats numbers", () => {
  assert.equal(formatCount(1234, "not a locale"), formatCount(1234, "en"));
});

test("the draft shortcut shows ⌘↩ on Apple devices and Ctrl+Enter elsewhere", () => {
  assert.equal(draftShortcutKeys("ios", ""), "⌘↩");
  assert.equal(draftShortcutKeys("macos", ""), "⌘↩");
  assert.equal(draftShortcutKeys("web", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), "⌘↩");
  assert.equal(draftShortcutKeys("web", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "Ctrl+Enter");
  assert.equal(draftShortcutKeys("web", "Mozilla/5.0 (X11; Linux x86_64)"), "Ctrl+Enter");
  assert.equal(draftShortcutKeys("android", ""), "Ctrl+Enter");
});

test("a file's icon follows its extension, in any letter case", () => {
  assert.equal(fileIconName("notes.md", false), "FileText");
  assert.equal(fileIconName("Shot.PNG", false), "Image");
  assert.equal(fileIconName("photo.jpeg", false), "Image");
  assert.equal(fileIconName("table.tsv", false), "Sheet");
  assert.equal(fileIconName("budget.xlsx", false), "Sheet");
  assert.equal(fileIconName("report.pdf", false), "FileType");
});

test("a folder shows a folder icon and an unknown or missing extension a plain file", () => {
  assert.equal(fileIconName("docs.md", true), "Folder");
  assert.equal(fileIconName("script.sh", false), "File");
  assert.equal(fileIconName("Makefile", false), "File");
});

test("a share of the total is a whole percentage written the app language's way", () => {
  assert.equal(formatPercent(0.426, "en"), "43%");
  assert.match(formatPercent(0.426, "de"), /^43\s%$/);
});

test("dollar amounts show a plain $ in every language, not US$", () => {
  assert.equal(formatUsd(30.24, "ko"), "$30.24");
  assert.equal(formatUsd(30.24, "zh-CN"), "$30.24");
});
