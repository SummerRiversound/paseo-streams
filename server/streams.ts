import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { join } from "node:path";
import type { StreamRecord, streamArchiveRpc, streamCreateRpc } from "../shared/rpc";
import { ROLE_LABEL, STREAM_LABEL, streamTitle } from "../shared/streams";
import { STREAMS_ROOT, archiveStreamFolder, createStreamFolder, listStreams, removeStreamFolder, writeRecord } from "./folders";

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
    title: input.title,
    goal: input.goal.trim(),
    repos: input.repos.map((repo) => repo.trim()).filter(Boolean),
    context: input.context,
  });
  try {
    const models = (await paseo.providers.listModels("claude")).models ?? [];
    const model = models.find((candidate) => candidate.isDefault) ?? models[0];
    if (!model) throw new Error("Paseo lists no Claude model for the coordinator.");
    const coordinator = await paseo.agents.create({
      config: { provider: `claude/${model.id}`, modeId: "auto" },
      cwd: join(STREAMS_ROOT, record.name),
      title: `${streamTitle(record)} · coordinator`,
      // Like a Claude project, a stream's agents stay out of Paseo's lists, tabs and notifications;
      // threads inherit it, Streams shows them and server/notify.ts sends their notifications.
      background: true,
      labels: { [STREAM_LABEL]: record.name, [ROLE_LABEL]: "coordinator" },
    });
    const workspaceId = coordinator.workspaceId ?? (await coordinator.refresh())?.agent.workspaceId;
    if (!workspaceId) throw new Error("The coordinator agent has no workspace.");
    // Paseo titles a workspace after its folder; the header should read the stream's own title.
    await paseo.workspaces.ref(workspaceId).setTitle(streamTitle(record));
    const created: StreamRecord = { ...record, workspaceId, coordinatorId: coordinator.id };
    writeRecord(STREAMS_ROOT, created);
    return created;
  } catch (error) {
    console.error(`Creating the coordinator of stream "${record.name}" failed; removing its new folder.`, error);
    removeStreamFolder(STREAMS_ROOT, record.name);
    throw error;
  }
}

/**
 * Archives a stream: its agents and the workspaces that hold only its agents, then moves its folder
 * under .archived. A workspace shared with other agents keeps them; only the stream's agents leave it.
 * Archiving just the coordinator is not enough: Paseo then opens a fresh agent in its workspace.
 */
export async function archiveStream({ name }: RpcInput<typeof streamArchiveRpc>, { paseo }: PluginHandlerContext) {
  const record = listStreams(STREAMS_ROOT).find((stream) => stream.name === name);
  if (!record) throw new Error(`Stream "${name}" does not exist.`);
  const entries = [];
  for (let cursor: string | undefined, page = 0; page < 50; page++) {
    // The daemon serves at most 200 agents a page.
    const result = await paseo.agents.list({ filter: { includeBackground: true }, page: { limit: 200, cursor } });
    entries.push(...result.entries);
    if (!result.pageInfo.hasMore || !result.pageInfo.nextCursor) break;
    cursor = result.pageInfo.nextCursor;
  }
  const live = entries.map(({ agent }) => agent).filter((agent) => !agent.archivedAt);
  const ofStream = (agent: (typeof live)[number]) =>
    agent.labels[STREAM_LABEL] === name || agent.id === record.coordinatorId;
  const workspaces = new Set(live.filter(ofStream).map((agent) => agent.workspaceId).filter((id): id is string => Boolean(id)));
  if (record.workspaceId) workspaces.add(record.workspaceId);
  for (const id of workspaces) {
    const others = live.some((agent) => agent.workspaceId === id && !ofStream(agent));
    if (!others) await paseo.workspaces.ref(id).archive();
  }
  for (const agent of live) {
    if (ofStream(agent) && agent.workspaceId && live.some((other) => other.workspaceId === agent.workspaceId && !ofStream(other))) {
      await paseo.agents.ref(agent.id).archive();
    }
  }
  archiveStreamFolder(STREAMS_ROOT, name);
  return { ok: true as const };
}
