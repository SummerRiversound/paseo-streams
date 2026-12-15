import type { PluginServerContext } from "@getpaseo/plugin/server";
import { untaggedThreadNote } from "../shared/streams";

/**
 * Only agent.create.after carries a new agent's parent, so this is where a thread the coordinator
 * started without the stream label is caught; the note reaches the coordinator in its running turn.
 */
export function addUntaggedThreadCheck(server: PluginServerContext) {
  return server.addHook("agent.create.after", async ({ agent }, { paseo }) => {
    if (!agent.background || !agent.parentAgentId) return;
    const labels = (await paseo.agents.ref(agent.id).refresh())?.agent.labels ?? {};
    const parentLabels = (await paseo.agents.ref(agent.parentAgentId).refresh())?.agent.labels ?? {};
    const note = untaggedThreadNote(labels, parentLabels, agent.title);
    if (note) await paseo.agents.ref(agent.parentAgentId).send(note, { activeTurnBehavior: "steer" });
  });
}
