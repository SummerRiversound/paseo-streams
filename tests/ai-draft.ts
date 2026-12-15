/// <reference types="node" />
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { aiDraftPrompt, draftModel, parseAiDraft, withAiDraft } from "../shared/draft";
import { askClaude, draftStream } from "../server/draft";
import { fakePaseo } from "./fakes/paseo";

const candidates = [
  { name: "storefront-api", path: "/code/storefront-api" },
  { name: "payments-gateway", path: "/code/payments-gateway" },
];
const answer = JSON.stringify({
  title: "Checkout speed",
  goal: "Find why checkout is slow and ship small fixes.",
  instructions: "Measure before fixing.\nOne small PR per repository.",
  repos: [{ path: "/code/storefront-api" }, { path: "/code/payments-gateway", reason: "payment calls" }],
});

test("an AI draft is read from its JSON, also inside a code fence", () => {
  assert.deepEqual(parseAiDraft(answer, candidates), {
    title: "Checkout speed",
    goal: "Find why checkout is slow and ship small fixes.",
    instructions: "Measure before fixing.\nOne small PR per repository.",
    repos: [{ path: "/code/storefront-api" }, { path: "/code/payments-gateway", reason: "payment calls" }],
  });
  assert.equal(parseAiDraft(`Here it is:\n\`\`\`json\n${answer}\n\`\`\``, candidates).title, "Checkout speed");
});

test("an answer that is not a JSON object is refused", () => {
  assert.throws(() => parseAiDraft("Sure! The stream should be called Checkout.", candidates), /not a draft/);
  assert.throws(() => parseAiDraft("{ title: nope", candidates), /not a draft/);
  assert.throws(() => parseAiDraft("[1, 2]", candidates), /not a draft/);
});

test("a repository the dialog did not offer is dropped, whatever the AI says", () => {
  const text = JSON.stringify({ repos: [{ path: "/etc" }, { path: "/code/storefront-api/../../etc" }, { path: "/code/payments-gateway" }, "x", null] });
  assert.deepEqual(parseAiDraft(text, candidates).repos, [{ path: "/code/payments-gateway" }]);
});

test("a repository listed twice is kept once", () => {
  const text = JSON.stringify({ repos: [{ path: "/code/payments-gateway" }, { path: "/code/payments-gateway", reason: "again" }] });
  assert.deepEqual(parseAiDraft(text, candidates).repos, [{ path: "/code/payments-gateway" }]);
});

test("every text is trimmed and cut to the length the dialog takes", () => {
  const text = JSON.stringify({
    title: `  ${"t".repeat(200)}  `,
    goal: "g".repeat(2000),
    instructions: "i".repeat(20_000),
    repos: [{ path: "/code/payments-gateway", reason: "r".repeat(300) }],
  });
  const draft = parseAiDraft(text, candidates);
  assert.equal(draft.title.length, 80);
  assert.equal(draft.goal.length, 500);
  assert.equal(draft.instructions.length, 4000);
  assert.equal(draft.repos[0]?.reason?.length, 60);
});

test("missing or mistyped fields come back empty", () => {
  assert.deepEqual(parseAiDraft(JSON.stringify({ title: 3, repos: "all" }), candidates), { title: "", goal: "", instructions: "", repos: [] });
});

test("the AI's fields fill the draft, its empty ones keep the rule values", () => {
  const rule = { title: "결제 단계가 느리다", goal: "rule goal", repos: ["/code/storefront-api"], instructions: "" };
  const { draft, reasons } = withAiDraft(rule, {
    title: "",
    goal: "AI goal",
    instructions: "Measure first.",
    repos: [{ path: "/code/payments-gateway", reason: "payment calls" }],
  });
  assert.deepEqual(draft, { title: "결제 단계가 느리다", goal: "AI goal", repos: ["/code/storefront-api", "/code/payments-gateway"], instructions: "Measure first." });
  assert.deepEqual(reasons, { "/code/payments-gateway": "payment calls" });
});

test("a repository the prompt names carries no reason even when the AI gives one", () => {
  const rule = { title: "x", goal: "", repos: ["/code/storefront-api"], instructions: "" };
  const { reasons } = withAiDraft(rule, { title: "", goal: "", instructions: "", repos: [{ path: "/code/storefront-api", reason: "named" }] });
  assert.deepEqual(reasons, {});
});

test("the draft prompt hands the AI the user's text and only the offered repositories", () => {
  const text = aiDraftPrompt("Speed up checkout", candidates);
  assert.match(text, /Speed up checkout/);
  assert.match(text, /\/code\/storefront-api/);
  assert.match(text, /\/code\/payments-gateway/);
  assert.match(text, /JSON/);
});

test("drafts run on the newest Sonnet the provider lists, else on its default model", () => {
  const models = [
    { id: "claude-opus-5-5", isDefault: true },
    { id: "claude-sonnet-5", legacy: true },
    { id: "claude-sonnet-5-5" },
  ];
  assert.equal(draftModel(models)?.id, "claude-sonnet-5-5");
  assert.equal(draftModel([{ id: "claude-sonnet-5", legacy: true }, { id: "claude-opus-5-5", isDefault: true }])?.id, "claude-sonnet-5");
  assert.equal(draftModel([{ id: "opus" }, { id: "claude-opus-5-5", isDefault: true }])?.id, "claude-opus-5-5");
  assert.equal(draftModel([]), undefined);
});

test("the draft agent runs hidden in a folder of its own and its workspace is archived after it answers", async () => {
  const root = mkdtempSync(join(tmpdir(), "streams-"));
  const { calls, created, context } = fakePaseo([], [], { finish: { status: "idle", lastMessage: answer, error: null } });
  assert.equal(await askClaude(context.paseo, "draft this", { root, timeoutMs: 1000 }), answer);
  assert.equal(created[0]?.background, true);
  assert.equal(created[0]?.config.provider, "claude/claude-sonnet-5-5");
  assert.equal(created[0]?.config.modeId, "default");
  assert.match(created[0]?.cwd ?? "", new RegExp(`^${join(root, ".drafts")}/`));
  assert.ok(calls.includes("archive workspace ws-new-1"));
  assert.deepEqual(readdirSync(join(root, ".drafts")), []);
});

test("a draft that times out or stops on a permission fails, and its agent is still archived", async () => {
  for (const status of ["timeout", "permission", "error"] as const) {
    const root = mkdtempSync(join(tmpdir(), "streams-"));
    const { calls, context } = fakePaseo([], [], { finish: { status, lastMessage: null, error: status === "error" ? "boom" : null } });
    await assert.rejects(askClaude(context.paseo, "draft this", { root, timeoutMs: 1000 }), /draft/i);
    assert.ok(calls.includes("archive workspace ws-new-1"), status);
    assert.deepEqual(readdirSync(join(root, ".drafts")), [], status);
  }
});

test("the draft call returns only what survives validation", async () => {
  const leaky = JSON.stringify({ title: "T", repos: [{ path: "/Users/me/.ssh" }, { path: "/code/storefront-api", reason: "named" }] });
  const draft = await draftStream({ prompt: "p", candidates }, fakePaseo().context, async () => leaky);
  assert.deepEqual(draft.repos, [{ path: "/code/storefront-api", reason: "named" }]);
});
