/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyDraft, draftGoal, draftName, reposNamedIn, ruleDraft } from "../shared/draft";

const prompt =
  "결제 단계가 느리다는 얘기가 많아. storefront-api랑 storefront-web 둘 다 보면서 원인 찾고, 작은 수정부터 PR로 올려줘. 측정 결과는 문서로 남기고.";
const projects = [
  { name: "storefront-api", path: "/code/storefront-api" },
  { name: "Storefront Web", path: "/code/storefront-web" },
  { name: "api", path: "/code/api" },
  { name: "payments-gateway", path: "/code/payments-gateway" },
];

test("the name is the prompt's first sentence without its full stop", () => {
  assert.equal(draftName(prompt), "결제 단계가 느리다는 얘기가 많아");
  assert.equal(draftName("Fix the flaky login test!\nIt fails on CI."), "Fix the flaky login test");
});

test("a long first sentence is cut at a word to at most 40 characters", () => {
  const name = draftName("Look into why the nightly export job keeps timing out on large tenants since Monday");
  assert.equal(name, "Look into why the nightly export job");
  assert.ok(name.length <= 40);
  assert.equal(draftName("x".repeat(60)).length, 40);
});

test("the goal is the first two sentences when they are short, else the first", () => {
  assert.equal(draftGoal(prompt), "결제 단계가 느리다는 얘기가 많아. storefront-api랑 storefront-web 둘 다 보면서 원인 찾고, 작은 수정부터 PR로 올려줘.");
  const long = `${"word ".repeat(50).trim()}. Second sentence.`;
  assert.equal(draftGoal(long), `${"word ".repeat(50).trim()}.`);
});

test("the goal fits the 500 characters a stream's goal allows", () => {
  assert.equal(draftGoal("a".repeat(900)).length, 500);
});

test("an empty prompt drafts nothing", () => {
  assert.deepEqual(ruleDraft("   ", projects), { title: "", goal: "", repos: [], instructions: "" });
});

test("repositories are the projects whose name or folder appears in the prompt as a whole word", () => {
  assert.deepEqual(reposNamedIn(prompt, projects), ["/code/storefront-api", "/code/storefront-web"]);
});

test("a project name inside a longer name or path does not count", () => {
  assert.deepEqual(reposNamedIn("see storefront-api-v2 and my-api", projects), []);
  assert.deepEqual(reposNamedIn("Check API.", projects), ["/code/api"]);
});

test("a project already named twice is listed once", () => {
  assert.deepEqual(reposNamedIn("storefront-api, again storefront-api", projects), ["/code/storefront-api"]);
});

test("a fresh draft replaces only the fields the user has not edited", () => {
  const current = { title: "My name", goal: "old goal", repos: ["/code/api"], instructions: "" };
  const next = { title: "New", goal: "new goal", repos: ["/code/storefront-api"], instructions: "Measure first." };
  assert.deepEqual(applyDraft(current, next, new Set(["title"])), {
    title: "My name",
    goal: "new goal",
    repos: ["/code/storefront-api"],
    instructions: "Measure first.",
  });
  assert.deepEqual(applyDraft(current, next, new Set(["repos", "goal"])).repos, ["/code/api"]);
});
