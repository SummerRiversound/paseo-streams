import { type PluginServerContext, defineAgentTool } from "@getpaseo/plugin/server";
import { z } from "zod";
import { WAITING_OPTIONS_KEY, itemId } from "../shared/inbox";
import { WAITING_KEY, waitingQuestionOf } from "../shared/status";
import { STREAM_LABEL, WAITING_TOOL } from "../shared/streams";
import { send } from "./notify";

/**
 * A thread that ends its turn on a question looks idle to Paseo, which reports only permissions and
 * errors as needing attention; this tool marks the question on the thread and notifies the user.
 */
export function waitingTool(server: PluginServerContext, stream: string) {
  return defineAgentTool({
    name: WAITING_TOOL,
    title: "Wait on the user",
    description:
      "Call as your last step when you end a turn on a question or a choice only the user can answer. The stream lists this thread under Waiting on you and notifies the user with the question.",
    input: z.object({
      question: z.string().trim().min(1).max(2000),
      options: z.array(z.string().trim().min(1).max(200)).max(4).optional().describe("Quick answers the user can press."),
    }),
    async execute({ question, options }, { agent, paseo }) {
      await paseo.agents.ref(agent.id).setMetadata({ [WAITING_KEY]: question, [WAITING_OPTIONS_KEY]: options?.length ? options : null });
      await send(server, { ...agent, labels: { [STREAM_LABEL]: stream } }, { kind: "waiting", text: question }, `waiting:${agent.id}:${Date.now()}`, itemId.decision(agent.id));
      return { text: "The stream now shows this thread under Waiting on you. End your turn." };
    },
  });
}

/** The question is answered once the thread's next turn starts, whoever sent the message. */
export function addWaitingClear(server: PluginServerContext) {
  return server.addHook("agent.turn.before", async ({ agent }, { paseo }) => {
    if (waitingQuestionOf(agent.metadata)) await paseo.agents.ref(agent.id).setMetadata({ [WAITING_KEY]: null, [WAITING_OPTIONS_KEY]: null });
  });
}
