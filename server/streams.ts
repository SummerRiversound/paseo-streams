import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { basename, join } from "node:path";
import type {
  StreamRecord,
  streamArchiveRpc,
  streamBringInRpc,
  streamCreateRpc,
  streamDeleteRpc,
  streamPauseRpc,
  streamRestartRpc,
  streamResumeRpc,
  streamUnarchiveRpc,
  streamUpdateRpc,
  streamUsageRpc,
  UsageRow,
} from "../shared/rpc";
import { loadProviderCatalog, pickCoordinatorModel } from "../shared/models";
import {
  PARENT_LABEL,
  PAUSE_MESSAGE,
  ROLE_LABEL,
  STREAM_LABEL,
  bringInNote,
  coordinatorStopped,
  isCoordinator,
  resumeNote,
  streamTitle,
} from "../shared/streams";
import {
  STREAMS_ROOT,
  archiveStreamFolder,
  createStreamFolder,
  deleteArchivedFolder,
  listArchived,
  listStreams,
  removeStreamFolder,
  unarchiveFolder,
  updateStream,
  writeRecord,
} from "./folders";

export async function listStreamRecords(): Promise<{ streams: StreamRecord[] }> {
  return { streams: listStreams(STREAMS_ROOT) };
}

type Paseo = PluginHandlerContext["paseo"];

/**
 * Starts the stream's coordinator on the configured provider/model (or the first available model as
 * fallback) and records it in stream.json. Given a workspace it starts there; otherwise in a new
 * workspace titled after the stream.
 */
export async function startCoordinator(paseo: Paseo, root: string, record: StreamRecord, workspaceId?: string): Promise<StreamRecord> {
  const catalog = await loadProviderCatalog(paseo.providers);
  const chosen = pickCoordinatorModel(catalog, record.coordinatorModel, record.coordinatorThinking);
  if (!chosen) {
    throw new Error(
      record.coordinatorModel
        ? `Configured coordinator model "${record.coordinatorModel}" is not available on this host.`
        : "Paseo lists no available model for the coordinator.",
    );
  }
  const options = {
    config: {
      provider: chosen.qualifiedId,
      ...(chosen.modeId ? { modeId: chosen.modeId } : {}),
      ...(chosen.thinkingOptionId ? { thinkingOptionId: chosen.thinkingOptionId } : {}),
    },
    title: `${streamTitle(record)} · coordinator`,
    // The coordinator is a visible agent, so boards such as Better Paseo's Tasks show it with its threads
    // beneath; its threads are started in the background (coordinatorBlock) and stay out of Paseo's lists.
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
    instructions: input.instructions,
    coordinatorModel: input.coordinatorModel,
    coordinatorThinking: input.coordinatorThinking,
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

/** Every agent Paseo holds, background ones included; archived ones only when asked. */
async function listAgents(paseo: Paseo, includeArchived = false) {
  const agents = [];
  for (let cursor: string | undefined, page = 0; page < 50; page++) {
    // The daemon serves at most 200 agents a page.
    const result = await paseo.agents.list({ filter: { includeBackground: true, includeArchived }, page: { limit: 200, cursor } });
    agents.push(...result.entries.map(({ agent }) => agent));
    if (!result.pageInfo.hasMore || !result.pageInfo.nextCursor) break;
    cursor = result.pageInfo.nextCursor;
  }
  return includeArchived ? agents : agents.filter((agent) => !agent.archivedAt);
}

/** An agent of the stream: it carries the stream label, or it is the recorded coordinator. */
const isOfStream = (record: StreamRecord) => (agent: { id: string; labels: Readonly<Record<string, string>> }) =>
  agent.labels[STREAM_LABEL] === record.name || agent.id === record.coordinatorId;

/**
 * Marks the stream paused before interrupting anything, so an agent created meanwhile is caught by
 * the pause guard; then interrupts each of its agents mid-turn and records which ones it stopped.
 */
export async function pauseStream({ name }: RpcInput<typeof streamPauseRpc>, { paseo }: PluginHandlerContext, root = STREAMS_ROOT) {
  const record = findStream(root, name);
  writeRecord(root, { ...record, pausedAt: record.pausedAt ?? new Date().toISOString() });
  const running = (await listAgents(paseo))
    .filter(isOfStream(record))
    .filter((agent) => agent.status === "running" || agent.status === "initializing");
  for (const agent of running) await paseo.agents.ref(agent.id).send(PAUSE_MESSAGE, { activeTurnBehavior: "interrupt" });
  const pausedAgents = [...new Set([...(record.pausedAgents ?? []), ...running.map((agent) => agent.id)])];
  writeRecord(root, { ...findStream(root, name), pausedAgents });
  return { ok: true as const };
}

/** Lifts the pause and queues the coordinator a note on what the pause interrupted; it restarts nothing itself. */
export async function resumeStream({ name }: RpcInput<typeof streamResumeRpc>, { paseo }: PluginHandlerContext, root = STREAMS_ROOT) {
  const { pausedAt: _pausedAt, pausedAgents = [], ...record } = findStream(root, name);
  writeRecord(root, record);
  if (!record.coordinatorId) return { ok: true as const };
  const interrupted = await Promise.all(
    pausedAgents.map(async (id) => ({ id, title: (await paseo.agents.ref(id).refresh())?.agent.title ?? null })),
  );
  await paseo.agents.ref(record.coordinatorId).send(resumeNote(interrupted, record.coordinatorId), { activeTurnBehavior: "queue" });
  return { ok: true as const };
}

/**
 * What each agent of the stream cost. lastUsage.totalCostUsd is the session's running total, while
 * lastUsage's token counts cover only the last turn, so only the cost is read.
 */
export async function streamUsage({ name }: RpcInput<typeof streamUsageRpc>, { paseo }: PluginHandlerContext, root = STREAMS_ROOT) {
  const record = findStream(root, name);
  const rows: UsageRow[] = (await listAgents(paseo, true)).filter(isOfStream(record)).map((agent) => ({
    id: agent.id,
    title: agent.title ?? null,
    role: isCoordinator(agent.labels) || agent.id === record.coordinatorId ? "coordinator" : "thread",
    archived: Boolean(agent.archivedAt),
    costUsd: agent.lastUsage?.totalCostUsd ?? null,
  }));
  const rank = (row: UsageRow) => (row.id === record.coordinatorId ? 0 : row.role === "coordinator" ? 1 : 2);
  rows.sort((a, b) => rank(a) - rank(b) || (b.costUsd ?? -1) - (a.costUsd ?? -1));
  const known = rows.flatMap((row) => (row.costUsd === null ? [] : [row.costUsd]));
  return {
    rows,
    totalUsd: known.length > 0 ? known.reduce((sum, cost) => sum + cost, 0) : null,
    unknown: rows.length - known.length,
  };
}

/** Like Claude Projects' "Continue in project": the coordinator reads the session and carries its work on; the session itself is left as it is. */
export async function bringIn({ name, agentId }: RpcInput<typeof streamBringInRpc>, { paseo }: PluginHandlerContext, root = STREAMS_ROOT) {
  const record = findStream(root, name);
  const coordinator = record.coordinatorId ? ((await paseo.agents.ref(record.coordinatorId).refresh())?.agent ?? null) : null;
  if (!record.coordinatorId || coordinatorStopped(record, coordinator)) {
    throw new Error(`Stream "${name}" has no coordinator running; restart it first.`);
  }
  const agent = (await paseo.agents.ref(agentId).refresh())?.agent;
  if (!agent) throw new Error(`Session ${agentId} does not exist.`);
  if (agent.archivedAt) throw new Error(`Session "${agent.title ?? agentId}" is archived.`);
  if (isOfStream(record)(agent) || agent.labels[PARENT_LABEL] === record.coordinatorId) {
    throw new Error(`Session "${agent.title ?? agentId}" is already part of this stream.`);
  }
  const note = bringInNote({ ...agent, workspaceId: agent.workspaceId ?? null });
  await paseo.agents.ref(record.coordinatorId).send(note, { activeTurnBehavior: "queue" });
  return { ok: true as const };
}

/**
 * Archives a stream: its agents and the workspaces that hold only its agents, then moves its folder
 * under .archived. A workspace shared with other agents keeps them; only the stream's agents leave it.
 * Archiving just the coordinator is not enough: Paseo then opens a fresh agent in its workspace.
 */
export async function archiveStream({ name }: RpcInput<typeof streamArchiveRpc>, { paseo }: PluginHandlerContext, root = STREAMS_ROOT) {
  await archiveAgentsAndFolder(paseo, root, name);
  return { ok: true as const };
}

/** The archive steps; returns the folder name under .archived. */
async function archiveAgentsAndFolder(paseo: Paseo, root: string, name: string): Promise<string> {
  const record = findStream(root, name);
  const live = await listAgents(paseo);
  const ofStream = isOfStream(record);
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
  return basename(archiveStreamFolder(root, name));
}

export async function listArchivedStreams() {
  return { streams: listArchived(STREAMS_ROOT) };
}

/**
 * Moves an archived stream back under its name and starts its coordinator in a new workspace: archived
 * workspaces cannot be reopened through the API, so the old ones stay archived.
 */
export async function unarchiveStream(
  { folder }: RpcInput<typeof streamUnarchiveRpc>,
  { paseo }: PluginHandlerContext,
  root = STREAMS_ROOT,
): Promise<StreamRecord> {
  return startCoordinator(paseo, root, unarchiveFolder(root, folder));
}

/** Deletes a stream folder for good. A live stream is archived first, so its agents stop before its files go. */
export async function deleteStream(input: RpcInput<typeof streamDeleteRpc>, { paseo }: PluginHandlerContext, root = STREAMS_ROOT) {
  const folder = "folder" in input ? input.folder : await archiveAgentsAndFolder(paseo, root, input.name);
  deleteArchivedFolder(root, folder);
  return { ok: true as const };
}
