import type { RpcOutput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { StreamThread, streamThreadsRpc } from "../shared/rpc";
import { type PullRequestLike, groupOf, resolutionOf, waitingQuestionOf } from "../shared/status";
import { STREAM_LABEL, isCoordinator, streamTitle } from "../shared/streams";
import { STREAMS_ROOT, listStreams } from "./folders";

type Output = RpcOutput<typeof streamThreadsRpc>;

/** Lists each stream's threads by its label and groups them the way the Threads panel does. */
export async function streamThreads(_input: unknown, { paseo }: PluginHandlerContext, root = STREAMS_ROOT): Promise<Output> {
  const now = Date.now();
  const pulls = new Map<string, (PullRequestLike & { url: string }) | null>();
  const pullRequestOf = async (workspaceId: string) => {
    if (!pulls.has(workspaceId)) {
      const pr = (await paseo.workspaces.ref(workspaceId).refresh().catch(() => null))?.githubRuntime?.pullRequest;
      pulls.set(workspaceId, pr ?? null);
    }
    return pulls.get(workspaceId) ?? null;
  };
  const threads: StreamThread[] = [];
  for (const stream of listStreams(root)) {
    const { workspaceId: coordinatorWorkspaceId, coordinatorId } = stream;
    if (!coordinatorWorkspaceId || !coordinatorId) continue;
    const settled = new Map((stream.settledThreads ?? []).map((entry) => [entry.id, entry]));
    const { entries } = await paseo.agents.list({
      // Threads of a background coordinator are background too.
      filter: { labels: { [STREAM_LABEL]: stream.name }, includeBackground: true },
      page: { limit: 200 },
    });
    for (const { agent } of entries) {
      if (agent.id === coordinatorId || isCoordinator(agent.labels) || !agent.workspaceId || agent.archivedAt) continue;
      // Threads beside the coordinator share its workspace, whose pull request is not theirs.
      const pr = agent.workspaceId === coordinatorWorkspaceId ? null : await pullRequestOf(agent.workspaceId);
      const waitingQuestion = waitingQuestionOf(agent.metadata ?? {});
      const waitsOnPermission = agent.pendingPermissions.length > 0;
      const failed = agent.status === "error" || agent.attentionReason === "error";
      const settledEntry = settled.get(agent.id);
      // The app's lastActivityAt is not on the wire; updatedAt moves with every turn and status change.
      const lastActivityAt = agent.updatedAt;
      threads.push({
        id: agent.id,
        title: agent.title ?? null,
        workspaceId: agent.workspaceId,
        stream: stream.name,
        streamTitle: streamTitle(stream),
        coordinatorId,
        coordinatorWorkspaceId,
        group: groupOf(
          {
            ...agent,
            lastActivityAt,
            attentionReason: waitsOnPermission ? "permission" : (agent.attentionReason ?? null),
            waitingQuestion,
          },
          pr,
          now,
          resolutionOf(agent.metadata ?? {}),
        ),
        lastActivityAt,
        waitingQuestion,
        failed,
        awaitingPermission: waitsOnPermission,
        settledOutcome: settledEntry?.outcome,
        settledAt: settledEntry?.settledAt,
      });
    }
  }
  threads.sort((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt));
  const pullRequests: Output["pullRequests"] = {};
  for (const [id, pr] of pulls) pullRequests[id] = pr ? { number: pr.number, url: pr.url } : null;
  return { threads, pullRequests };
}
