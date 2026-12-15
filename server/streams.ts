import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { join } from "node:path";
import type { StreamRecord, streamArchiveRpc, streamCreateRpc, streamRestartRpc, streamUpdateRpc } from "../shared/rpc";
import { PARENT_LABEL, ROLE_LABEL, STREAM_LABEL, coordinatorStopped, streamTitle } from "../shared/streams";
import {
  STREAMS_ROOT,
  archiveStreamFolder,
  createStreamFolder,
  listStreams,
  removeStreamFolder,
  updateStream,
  writeRecord,
} from "./folders";

export async function listStreamRecords(): Promise<{ streams: StreamRecord[] }> {
  return { streams: listStreams(STREAMS_ROOT) };
}

type Paseo = PluginHandlerContext["paseo"];

/**
 * Starts the stream's coordinator, in auto mode on Paseo's default Claude model, and records it in
 * stream.json. Given a workspace it starts there; otherwise in a new workspace titled after the stream.
 */
export async function startCoordinator(paseo: Paseo, root: string, record: StreamRecord, workspaceId?: string): Promise<StreamRecord> {
  const models = (await paseo.providers.listModels("claude")).models ?? [];
  const model = models.find((candidate) => candidate.isDefault) ?? models[0];
  if (!model) throw new Error("Paseo lists no Claude model for the coordinator.");
  const options = {
    config: { provider: `claude/${model.id}`, modeId: "auto" },
    title: `${streamTitle(record)} · coordinator`,
    // Like a Claude project, a stream's agents stay out of Paseo's lists, tabs and notifications;
    // threads inherit it, Streams shows them and server/notify.ts sends their notifications.
    background: true,
    labels: { [STREAM_LABEL]: record.name, [ROLE_LABEL]: "coordinator" },
  };
  const coordinator = workspaceId
    ? await paseo.workspaces.ref(workspaceId).agents.create(options)
    : await paseo.agents.create({ ...options, cwd: join(root, record.name) });
  const placed = coordinator.workspaceId ?? (await coordinator.refresh())?.agent.workspaceId;
  if (!placed) throw new Error("The coordinator agent has no workspace.");
  // Paseo titles a workspace after its folder; the header should read the stream's own title.
  if (!workspaceId) await paseo.workspaces.ref(placed).setTitle(streamTitle(record));
  const started: StreamRecord = { ...record, workspaceId: placed, coordinatorId: coordinator.id };
  writeRecord(root, started);
  return started;
}

function findStream(root: string, name: string): StreamRecord {
  const record = listStreams(root).find((stream) => stream.name === name);
  if (!record) throw new Error(`Stream "${name}" does not exist.`);
  return record;
}

/** Makes the stream folder, then its coordinator agent in a workspace of its own. */
export async function createStream(
  input: RpcInput<typeof streamCreateRpc>,
  { paseo }: PluginHandlerContext,
  root = STREAMS_ROOT,
): Promise<StreamRecord> {
  const record = createStreamFolder(root, {
    name: input.name.trim(),
    title: input.title,
    goal: input.goal.trim(),
    repos: input.repos.map((repo) => repo.trim()).filter(Boolean),
    context: input.context,
  });
  try {
    return await startCoordinator(paseo, root, record);
  } catch (error) {
    console.error(`Creating the coordinator of stream "${record.name}" failed; removing its new folder.`, error);
    removeStreamFolder(root, record.name);
    throw error;
  }
}

/**
 * Starts a new coordinator and archives the old one. While the old one and its workspace are live the
 * new one starts in that workspace first: archiving a workspace's only agent makes Paseo open a fresh
 * agent there. Paseo archives an archived agent's children in its workspace too, so the stream's threads
 * are detached from the old coordinator first; they keep the stream label, so the new one finds them.
 */
export async function restartStream(
  { name }: RpcInput<typeof streamRestartRpc>,
  { paseo }: PluginHandlerContext,
  root = STREAMS_ROOT,
): Promise<StreamRecord> {
  const record = findStream(root, name);
  const old = record.coordinatorId ? ((await paseo.agents.ref(record.coordinatorId).refresh())?.agent ?? null) : null;
  const live = old && !coordinatorStopped(record, old) ? old : null;
  const workspace = live?.workspaceId ? await paseo.workspaces.ref(live.workspaceId).refresh() : null;
  const started = await startCoordinator(paseo, root, record, workspace && !workspace.archivingAt ? workspace.id : undefined);
  if (live) {
    // shortcut: reads the first 200 threads, like streams.threads; page through when a stream holds more.
    const { entries } = await paseo.agents.list({
      filter: { labels: { [STREAM_LABEL]: name }, includeBackground: true },
      page: { limit: 200 },
    });
    for (const { agent } of entries) {
      if (!agent.archivedAt && agent.labels[PARENT_LABEL] === live.id) await paseo.agents.ref(agent.id).detach();
    }
    await paseo.agents.ref(live.id).archive();
  }
  return started;
}

/** Saves stream settings; a new title also retitles the coordinator's workspace. The folder name never changes. */
export async function updateStreamSettings(
  { name, ...patch }: RpcInput<typeof streamUpdateRpc>,
  { paseo }: PluginHandlerContext,
  root = STREAMS_ROOT,
) {
  const record = updateStream(root, name, patch);
  if (patch.title !== undefined && record.workspaceId) await paseo.workspaces.ref(record.workspaceId).setTitle(streamTitle(record));
  return { ok: true as const };
}

/**
 * Archives a stream: its agents and the workspaces that hold only its agents, then moves its folder
 * under .archived. A workspace shared with other agents keeps them; only the stream's agents leave it.
 * Archiving just the coordinator is not enough: Paseo then opens a fresh agent in its workspace.
 */
export async function archiveStream({ name }: RpcInput<typeof streamArchiveRpc>, { paseo }: PluginHandlerContext) {
  const record = findStream(STREAMS_ROOT, name);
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
