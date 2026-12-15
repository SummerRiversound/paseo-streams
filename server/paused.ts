import type { PluginServerContext } from "@getpaseo/plugin/server";
import { pausedStreamOf } from "../shared/streams";
import { STREAMS_ROOT, listStreams } from "./folders";

/**
 * While a stream is paused, an agent it starts (by its label, or created by its coordinator) is
 * archived as soon as it exists, and the coordinator hears why in its running turn.
 */
export function addPauseGuard(server: PluginServerContext) {
  return server.addHook("agent.create.after", async ({ agent }, { paseo }) => {
    const streams = listStreams(STREAMS_ROOT);
    if (!streams.some((stream) => stream.pausedAt)) return;
    const labels = (await paseo.agents.ref(agent.id).refresh())?.agent.labels ?? {};
    const record = pausedStreamOf(labels, agent.parentAgentId, streams);
    if (!record) return;
    await paseo.agents.ref(agent.id).archive();
    if (record.coordinatorId) {
      const note = `Streams: this stream is paused, so the agent "${agent.title ?? "untitled"}" you just created was archived. Start no threads until the user resumes the stream.`;
      await paseo.agents.ref(record.coordinatorId).send(note, { activeTurnBehavior: "steer" });
    }
  });
}
