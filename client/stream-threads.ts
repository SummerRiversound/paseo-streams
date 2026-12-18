import { type AgentRef, useAgents, useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { threadStateRpc } from "../shared/rpc";
import { GROUPS, type Group, type PullRequestLike, groupOf, resolutionOf, waitingQuestionOf } from "../shared/status";
import { type AgentLike, ROLE_LABEL, STREAM_LABEL, isThreadOf } from "../shared/streams";

export interface DaemonState {
  pullRequests: Readonly<Record<string, PullRequestLike | null>>;
  awaitingPermission: Readonly<Record<string, boolean>>;
}
const EMPTY_STATE: DaemonState = { pullRequests: {}, awaitingPermission: {} };

/**
 * Pull requests and pending permissions live on the daemon, not in the app's agent snapshots,
 * so callers ask for them every 15 seconds.
 */
export function useDaemonState(agentIds: readonly string[], workspaceIds: readonly string[]): DaemonState {
  const readState = useRpc(threadStateRpc);
  const query = useQuery({
    queryKey: ["streams", "thread-state", agentIds, workspaceIds],
    queryFn: () => readState({ agentIds: [...agentIds], workspaceIds: [...workspaceIds] }),
    refetchInterval: 15_000,
    enabled: agentIds.length > 0,
  });
  return query.data ?? EMPTY_STATE;
}

type ThreadAgent = AgentLike & { title?: string | null };

/** The threads `include` picks, in Claude Projects' groups and order, empty groups left out. */
export function useThreadGroups(include: (agent: ThreadAgent) => boolean, search = "") {
  const needle = search.trim().toLowerCase();
  const where = (agent: ThreadAgent) => include(agent) && (!needle || (agent.title ?? "").toLowerCase().includes(needle));
  const byWorkspace = useAgents({ where, groupBy: (agent) => agent.workspaceId });
  const state = useDaemonState(
    byWorkspace.flatMap((group) => group.items.map((item) => item.id)),
    byWorkspace.map((group) => group.key),
  );
  const groups = useAgents({
    where,
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (agent) =>
      groupOf(
        {
          ...agent,
          attentionReason: state.awaitingPermission[agent.id] ? "permission" : agent.attentionReason,
          waitingQuestion: waitingQuestionOf(agent.metadata),
        },
        state.pullRequests[agent.workspaceId] ?? null,
        Date.now(),
        resolutionOf(agent.metadata),
      ),
  });
  const ordered: { group: Group; items: readonly AgentRef[] }[] = [...groups]
    .sort((a, b) => GROUPS.indexOf(a.key as Group) - GROUPS.indexOf(b.key as Group))
    .map(({ key, items }) => ({ group: key as Group, items }));
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  return { ordered, total, pullRequests: state.pullRequests };
}

/** A stream's threads in Claude Projects' groups and order, empty groups left out. */
export function useStreamThreads(coordinator: AgentLike | null, search = "") {
  return useThreadGroups((agent) => coordinator !== null && isThreadOf(agent, coordinator), search);
}

/** Threads of every stream in `streams` (by name), grouped the same way. */
export function useAllStreamThreads(streams: readonly string[]) {
  return useThreadGroups(
    (agent) =>
      agent.labels[ROLE_LABEL] !== "coordinator" &&
      agent.labels[STREAM_LABEL] !== undefined &&
      streams.includes(agent.labels[STREAM_LABEL]),
  );
}

/** Threads of every stream that wait on the user: a question it ended on, a pending permission or an error. */
export function useWaitingCount(): number {
  const threads = useAgents({
    where: (agent) => Boolean(agent.labels[STREAM_LABEL]) && agent.labels[ROLE_LABEL] !== "coordinator",
    groupBy: (agent) =>
      agent.status === "error" || agent.attentionReason === "error" ||
      (agent.status !== "running" && agent.status !== "initializing" && waitingQuestionOf(agent.metadata))
        ? "failed"
        : "other",
  });
  const failed = threads.find((group) => group.key === "failed")?.items.length ?? 0;
  const others = threads.find((group) => group.key === "other")?.items.map((item) => item.id) ?? [];
  const state = useDaemonState(others, []);
  return failed + Object.values(state.awaitingPermission).filter(Boolean).length;
}

export function ringColor(theme: PluginTheme, group: Group): string {
  switch (group) {
    case "ready":
    case "landing":
      return theme.colors.statusSuccess;
    case "waiting":
      return theme.colors.statusWarning;
    case "working":
      return theme.colors.accent;
    default:
      return theme.colors.foregroundMuted;
  }
}
