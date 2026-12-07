import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { join } from "node:path";
import type { StreamRecord, streamCreateRpc } from "../shared/rpc";
import { ROLE_LABEL, STREAM_LABEL } from "../shared/streams";
import { STREAMS_ROOT, createStreamFolder, listStreams, removeStreamFolder, writeRecord } from "./folders";

export async function listStreamRecords(): Promise<{ streams: StreamRecord[] }> {
  return { streams: listStreams(STREAMS_ROOT) };
}

/** Makes the stream folder, then its coordinator agent in a workspace of its own, in auto mode. */
export async function createStream(
  input: RpcInput<typeof streamCreateRpc>,
  { paseo }: PluginHandlerContext,
): Promise<StreamRecord> {
  const record = createStreamFolder(STREAMS_ROOT, {
    name: input.name.trim(),
    goal: input.goal.trim(),
    repos: input.repos.map((repo) => repo.trim()).filter(Boolean),
  });
  try {
    const models = (await paseo.providers.listModels("claude")).models ?? [];
    const model = models.find((candidate) => candidate.isDefault) ?? models[0];
    if (!model) throw new Error("Paseo lists no Claude model for the coordinator.");
    const coordinator = await paseo.agents.create({
      config: { provider: `claude/${model.id}`, modeId: "auto" },
      cwd: join(STREAMS_ROOT, record.name),
      title: `${record.name} · coordinator`,
      labels: { [STREAM_LABEL]: record.name, [ROLE_LABEL]: "coordinator" },
    });
    const workspaceId = coordinator.workspaceId ?? (await coordinator.refresh())?.agent.workspaceId;
    if (!workspaceId) throw new Error("The coordinator agent has no workspace.");
    const created: StreamRecord = { ...record, workspaceId, coordinatorId: coordinator.id };
    writeRecord(STREAMS_ROOT, created);
    return created;
  } catch (error) {
    console.error(`Creating the coordinator of stream "${record.name}" failed; removing its new folder.`, error);
    removeStreamFolder(STREAMS_ROOT, record.name);
    throw error;
  }
}
