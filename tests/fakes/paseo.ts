import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { SnapshotProviderLike } from "../../shared/models";
import { PARENT_LABEL } from "../../shared/streams";

export interface FakeAgent {
  id: string;
  workspaceId: string;
  title?: string | null;
  cwd?: string;
  labels: Record<string, string>;
  archivedAt?: string | null;
  status?: "initializing" | "idle" | "running" | "error" | "closed";
  lastUsage?: { totalCostUsd?: number; inputTokens?: number };
  metadata?: Record<string, unknown>;
  pendingPermissions?: { id: string; name: string; title?: string }[];
  lastError?: string;
}

/**
 * The slice of Paseo's API the stream handlers call, over agents and workspaces held in memory.
 * Like the daemon, a workspace lookup misses an archived workspace, an agent lookup still finds an
 * archived agent with its archivedAt set, a list leaves archived agents out unless asked, and detach
 * drops the parent label. Not imitated: archiving a parent does not cascade to its children here, and
 * waitForFinish answers `finish` at once instead of waiting for a turn. `calls` records each change in
 * order and `created` the options of each agents.create.
 */
export function fakePaseo(
  agents: FakeAgent[] = [],
  archivedWorkspaces: string[] = [],
  options: {
    finish?: { status: "idle" | "error" | "permission" | "timeout"; lastMessage: string | null; error: string | null };
    providersSnapshot?: readonly SnapshotProviderLike[];
  } = {},
) {
  const byId = new Map(agents.map((agent) => [agent.id, { ...agent }]));
  const workspaces = new Set(agents.map((agent) => agent.workspaceId).filter((id) => !archivedWorkspaces.includes(id)));
  const calls: string[] = [];
  /** Messages sent to agents, with how each meets a running turn. */
  const sent: { to: string; text: string; activeTurnBehavior?: string }[] = [];
  const created: {
    cwd?: string;
    background?: boolean;
    prompt?: string;
    config: { provider: string; modeId?: string; thinkingOptionId?: string };
  }[] = [];
  let next = 0;
  const handle = (agent: FakeAgent) => ({
    id: agent.id,
    workspaceId: agent.workspaceId,
    refresh: async () => ({ agent: byId.get(agent.id)! }),
    waitForFinish: async () => ({ final: null, ...(options.finish ?? { status: "idle", lastMessage: null, error: null }) }),
    archive: async () => {
      calls.push(`archive ${agent.id}`);
      byId.get(agent.id)!.archivedAt = "2026-12-15T00:00:00.000Z";
      return { archivedAt: "2026-12-15T00:00:00.000Z" };
    },
  });
  const add = (workspaceId: string, options: { title?: string; labels?: Record<string, string> }) => {
    const agent = { id: `agent-${++next}`, workspaceId, title: options.title ?? null, labels: options.labels ?? {}, archivedAt: null };
    byId.set(agent.id, agent);
    calls.push(`create ${agent.id} in ${workspaceId}`);
    return handle(agent);
  };
  const paseo = {
    providers: options.providersSnapshot
      ? {
          snapshot: async () => ({ entries: [...options.providersSnapshot!] }),
          listModels: async (provider: string) => ({
            models: options.providersSnapshot!.find((entry) => entry.provider === provider)?.models ?? [],
          }),
        }
      : {
          listModels: async () => ({ models: [{ id: "claude-opus-5-5", isDefault: true }, { id: "claude-sonnet-5-5" }] }),
        },
    agents: {
      list: async ({ filter }: { filter?: { labels?: Record<string, string>; includeArchived?: boolean } }) => ({
        entries: [...byId.values()]
          .filter((agent) => filter?.includeArchived || !agent.archivedAt)
          .filter((agent) => Object.entries(filter?.labels ?? {}).every(([key, value]) => agent.labels[key] === value))
          .map((agent) => ({
            agent: {
              status: "idle",
              updatedAt: "2026-12-18T09:00:00.000Z",
              pendingPermissions: [],
              ...agent,
              archivedAt: agent.archivedAt ?? null,
            },
          })),
        pageInfo: { hasMore: false, nextCursor: null },
      }),
      create: async (options: { title?: string; labels?: Record<string, string> } & (typeof created)[number]) => {
        created.push(options);
        const workspaceId = `ws-new-${++next}`;
        workspaces.add(workspaceId);
        return add(workspaceId, options);
      },
      ref: (id: string) => ({
        refresh: async () => (byId.has(id) ? { agent: byId.get(id)! } : null),
        send: async (text: string, options?: { activeTurnBehavior?: string }) => {
          calls.push(`send ${id} ${options?.activeTurnBehavior}`);
          sent.push({ to: id, text, activeTurnBehavior: options?.activeTurnBehavior });
        },
        respondToPermission: async ({ requestId, response }: { requestId: string; response: { behavior: string } }) => {
          calls.push(`${response.behavior} ${requestId} on ${id}`);
          const agent = byId.get(id)!;
          agent.pendingPermissions = agent.pendingPermissions?.filter((permission) => permission.id !== requestId);
        },
        /** Like the daemon: top-level keys replace, null removes the key. */
        setMetadata: async (patch: Record<string, unknown>) => {
          const agent = byId.get(id)!;
          const metadata = { ...agent.metadata };
          for (const [key, value] of Object.entries(patch)) {
            if (value === null) delete metadata[key];
            else metadata[key] = value;
          }
          agent.metadata = metadata;
        },
        detach: async () => {
          calls.push(`detach ${id}`);
          const { [PARENT_LABEL]: _parent, ...labels } = byId.get(id)!.labels;
          byId.get(id)!.labels = labels;
        },
        archive: async () => {
          calls.push(`archive ${id}`);
          byId.get(id)!.archivedAt = "2026-12-15T00:00:00.000Z";
          return { archivedAt: "2026-12-15T00:00:00.000Z" };
        },
      }),
    },
    workspaces: {
      ref: (id: string) => ({
        refresh: async () => (workspaces.has(id) ? { id, archivingAt: null } : null),
        archive: async () => {
          calls.push(`archive workspace ${id}`);
          workspaces.delete(id);
          return { workspaceId: id, archivedAt: "2026-12-15T00:00:00.000Z", error: null };
        },
        setTitle: async (title: string | null) => {
          calls.push(`title ${id} ${title}`);
          return { title };
        },
        agents: {
          create: async (options: { title?: string; labels?: Record<string, string>; config?: (typeof created)[number]["config"] }) => {
            if (!workspaces.has(id)) throw new Error(`Workspace ${id} has no available directory`);
            if (options.config) created.push({ config: options.config });
            return add(id, options);
          },
        },
      }),
    },
  };
  return { calls, sent, created, agents: byId, context: { paseo } as unknown as PluginHandlerContext };
}
