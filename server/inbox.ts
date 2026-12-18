import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { type PluginHandlerContext, type PluginServerContext, defineAgentTool } from "@getpaseo/plugin/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ASK_TOOL, INBOX_KEY, RESOLVE_TOOL, type InboxQuestion, answerNote, questionsOf } from "../shared/inbox";
import type { inboxAnswerRpc } from "../shared/rpc";
import { STREAM_LABEL } from "../shared/streams";
import { send } from "./notify";

type Paseo = PluginHandlerContext["paseo"];

async function questions(paseo: Paseo, agentId: string): Promise<InboxQuestion[]> {
  return questionsOf((await paseo.agents.ref(agentId).refresh())?.agent.metadata ?? {});
}

// shortcut: read-then-write, so two writes to one coordinator's list in the same instant can drop one; a lock per agent would close it.
async function writeQuestions(paseo: Paseo, agentId: string, list: InboxQuestion[]) {
  await paseo.agents.ref(agentId).setMetadata({ [INBOX_KEY]: list.length > 0 ? (list as never) : null });
}

/** The coordinator's tool for a decision only the user can make: it goes to the stream's inbox. */
export function askTool(server: PluginServerContext, stream: string) {
  return defineAgentTool({
    name: ASK_TOOL,
    title: "Ask the user",
    description:
      "Post a question only the user can answer to the stream's inbox and notify the user. Several may be pending; the answer arrives later as a user message.",
    input: z.object({
      question: z.string().trim().min(1).max(2000),
      why: z.string().trim().max(2000).optional().describe("What each answer changes, in one or two sentences."),
      options: z.array(z.string().trim().min(1).max(200)).max(4).optional().describe("Quick answers the user can press."),
      blocks: z.array(z.string().min(1)).max(50).optional().describe("Agent ids of the threads that wait on the answer."),
    }),
    async execute({ question, why, options, blocks }, { agent, paseo }) {
      const item: InboxQuestion = {
        id: randomUUID().slice(0, 8),
        question,
        ...(why ? { why } : {}),
        options: options ?? [],
        blocks: blocks ?? [],
        askedAt: new Date().toISOString(),
      };
      await writeQuestions(paseo, agent.id, [...(await questions(paseo, agent.id)), item]);
      await send(server, { ...agent, labels: { [STREAM_LABEL]: stream } }, { kind: "waiting", text: question }, `ask:${agent.id}:${item.id}`);
      return { text: `Posted to the inbox as question ${item.id}. Go on with work that does not depend on it, or end your turn.` };
    },
  });
}

export function resolveTool() {
  return defineAgentTool({
    name: RESOLVE_TOOL,
    title: "Take a question off the inbox",
    description: "Remove a question you posted to the inbox once the user answered it in chat or it no longer matters.",
    input: z.object({ id: z.string().min(1) }),
    async execute({ id }, { agent, paseo }) {
      const list = await questions(paseo, agent.id);
      if (!list.some((item) => item.id === id)) return { text: `No pending question ${id}.`, isError: true };
      await writeQuestions(paseo, agent.id, list.filter((item) => item.id !== id));
      return { text: `Question ${id} is off the inbox.` };
    },
  });
}

/**
 * Sends the user's answer to the agent that waits on it. A coordinator question leaves the inbox at
 * once; a thread's waiting question clears when the answer starts its next turn.
 */
export async function answerInbox(
  { agentId, questionId, answer }: RpcInput<typeof inboxAnswerRpc>,
  { paseo }: PluginHandlerContext,
): Promise<RpcOutput<typeof inboxAnswerRpc>> {
  if (questionId === undefined) {
    await paseo.agents.ref(agentId).send(answer, { activeTurnBehavior: "queue" });
    return { ok: true };
  }
  const list = await questions(paseo, agentId);
  const item = list.find((entry) => entry.id === questionId);
  if (!item) throw new Error("This question was already answered.");
  await writeQuestions(paseo, agentId, list.filter((entry) => entry.id !== questionId));
  await paseo.agents.ref(agentId).send(answerNote(item.question, answer), { activeTurnBehavior: "queue" });
  return { ok: true };
}
