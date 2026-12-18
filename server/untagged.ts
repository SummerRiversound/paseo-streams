import type { PluginServerContext } from "@getpaseo/plugin/server";
import { untaggedThreadNote, visibleThreadNote } from "../shared/streams";

/**
 * Only agent.create.after carries a new agent's parent, so this is where a thread the coordinator
 * started without the stream label, or not in the background, is caught; the notes reach the
 * coordinator in its running turn. A plugin hook cannot set background, so the coordinator must.
 */
export function addUntaggedThreadCheck(server: PluginServerContext) {
  return server.addHook("agent.create.after", async ({ agent }, { paseo }) => {
    if (!agent.parentAgentId) return;
    const labels = (await paseo.agents.ref(agent.id).refresh())?.agent.labels ?? {};
    const parentLabels = (await paseo.agents.ref(agent.parentAgentId).refresh())?.agent.labels ?? {};
    const notes = [untaggedThreadNote(labels, parentLabels, agent.title), visibleThreadNote(agent.background, parentLabels, agent.title)];
    for (const note of notes) if (note) await paseo.agents.ref(agent.parentAgentId).send(note, { activeTurnBehavior: "steer" });
  });
}
