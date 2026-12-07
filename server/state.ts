import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { threadStateRpc } from "../shared/rpc";

type Output = RpcOutput<typeof threadStateRpc>;

/** Reads each workspace's pull request and each agent's pending permissions from the daemon. */
export async function threadState(
  { agentIds, workspaceIds }: RpcInput<typeof threadStateRpc>,
  { paseo }: PluginHandlerContext,
): Promise<Output> {
  const pullRequests = await Promise.all(
    workspaceIds.map(async (id): Promise<[string, Output["pullRequests"][string]]> => {
      const pr = (await paseo.workspaces.ref(id).refresh())?.githubRuntime?.pullRequest;
      return [
        id,
        pr ? { number: pr.number, state: pr.state, isMerged: pr.isMerged, isDraft: pr.isDraft, reviewDecision: pr.reviewDecision } : null,
      ];
    }),
  );
  const awaiting = await Promise.all(
    agentIds.map(async (id): Promise<[string, boolean]> => {
      const result = await paseo.agents.ref(id).refresh();
      return [id, (result?.agent.pendingPermissions.length ?? 0) > 0];
    }),
  );
  return { pullRequests: Object.fromEntries(pullRequests), awaitingPermission: Object.fromEntries(awaiting) };
}
