/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { answerInbox, askTool, resolveTool } from "../server/inbox";
import { addWaitingClear, waitingTool } from "../server/waiting";
import { INBOX_KEY, WAITING_OPTIONS_KEY, questionsOf, waitingOptionsOf } from "../shared/inbox";
import { ROLE_LABEL, STREAM_LABEL } from "../shared/streams";
import { WAITING_KEY } from "../shared/status";
import { fakePaseo } from "./fakes/paseo";

const coordinatorLabels = { [STREAM_LABEL]: "storefront", [ROLE_LABEL]: "coordinator" };
const notified: string[] = [];
const server = {
  notifications: { send: async ({ body }: { body: string }) => (notified.push(body), { status: "sent" }) },
} as unknown as PluginServerContext;

function setup() {
  const fake = fakePaseo([
    { id: "coord", workspaceId: "ws", title: "Coordinator", labels: coordinatorLabels },
    { id: "t1", workspaceId: "ws", title: "Fix cart", labels: { [STREAM_LABEL]: "storefront" } },
  ]);
  const paseo = (fake.context as unknown as { paseo: unknown }).paseo;
  const agent = (id: string) => ({ id, title: fake.agents.get(id)!.title, background: true, metadata: fake.agents.get(id)!.metadata ?? {} });
  const run = (tool: { execute: (input: unknown, context: never) => unknown }, id: string, input: unknown) =>
    tool.execute(input, { agent: agent(id), paseo } as never);
  return { ...fake, run };
}

const questions = (fake: ReturnType<typeof setup>) => questionsOf(fake.agents.get("coord")!.metadata ?? {});

test("a coordinator can keep several questions pending, each with its quick answers and blocked threads", async () => {
  const fake = setup();
  await fake.run(askTool(server, "storefront"), "coord", { question: "3s or 5s timeout?", options: ["3s", "5s"], blocks: ["t1"] });
  await fake.run(askTool(server, "storefront"), "coord", { question: "Ship on Friday?" });
  const pending = questions(fake);
  assert.deepEqual(pending.map(({ question, options, blocks }) => ({ question, options, blocks })), [
    { question: "3s or 5s timeout?", options: ["3s", "5s"], blocks: ["t1"] },
    { question: "Ship on Friday?", options: [], blocks: [] },
  ]);
  assert.notEqual(pending[0]!.id, pending[1]!.id);
  assert.ok(notified.includes("Coordinator: 3s or 5s timeout?"));
});

test("answering a coordinator question sends the answer to the coordinator and takes the question off the inbox", async () => {
  const fake = setup();
  await fake.run(askTool(server, "storefront"), "coord", { question: "3s or 5s timeout?" });
  await fake.run(askTool(server, "storefront"), "coord", { question: "Ship on Friday?" });
  const [first, second] = questions(fake);
  await answerInbox({ agentId: "coord", questionId: first!.id, answer: "3s" }, fake.context);
  assert.deepEqual(fake.sent, [{ to: "coord", text: 'Answer to your inbox question "3s or 5s timeout?": 3s', activeTurnBehavior: "queue" }]);
  assert.deepEqual(questions(fake).map((item) => item.id), [second!.id]);
  await assert.rejects(answerInbox({ agentId: "coord", questionId: first!.id, answer: "again" }, fake.context));
});

test("the last answered question leaves no inbox key behind", async () => {
  const fake = setup();
  await fake.run(askTool(server, "storefront"), "coord", { question: "Ship on Friday?" });
  await answerInbox({ agentId: "coord", questionId: questions(fake)[0]!.id, answer: "yes" }, fake.context);
  assert.equal(INBOX_KEY in (fake.agents.get("coord")!.metadata ?? {}), false);
});

test("a coordinator takes down a question the user answered in chat", async () => {
  const fake = setup();
  await fake.run(askTool(server, "storefront"), "coord", { question: "Ship on Friday?" });
  await fake.run(resolveTool(), "coord", { id: questions(fake)[0]!.id });
  assert.deepEqual(questions(fake), []);
  assert.equal(fake.sent.length, 0);
});

test("answering a thread's waiting question sends the answer to that thread as it is", async () => {
  const fake = setup();
  await answerInbox({ agentId: "t1", answer: "Target main" }, fake.context);
  assert.deepEqual(fake.sent, [{ to: "t1", text: "Target main", activeTurnBehavior: "queue" }]);
});

test("a thread's waiting question keeps its quick answers until its next turn starts", async () => {
  const fake = setup();
  await fake.run(waitingTool(server, "storefront"), "t1", { question: "develop or main?", options: ["develop", "main"] });
  const metadata = () => fake.agents.get("t1")!.metadata ?? {};
  assert.equal(metadata()[WAITING_KEY], "develop or main?");
  assert.deepEqual(waitingOptionsOf(metadata()), ["develop", "main"]);
  let hook: ((event: unknown, context: unknown) => Promise<void>) | undefined;
  addWaitingClear({ addHook: (_name: string, handler: typeof hook) => ((hook = handler), () => {}) } as never);
  await hook!({ agent: { id: "t1", metadata: metadata() } }, fake.context);
  assert.equal(WAITING_KEY in metadata(), false);
  assert.equal(WAITING_OPTIONS_KEY in metadata(), false);
});
