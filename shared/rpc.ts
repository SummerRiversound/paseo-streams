import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const pullRequest = z.object({
  number: z.number().optional(),
  state: z.string(),
  isMerged: z.boolean(),
  isDraft: z.boolean().optional(),
  reviewDecision: z.enum(["pending", "approved", "changes_requested"]).nullable().optional(),
});

/** What the daemon knows about threads that agent snapshots in the app do not carry. */
export const threadStateRpc = defineRpc({
  name: "threads.state",
  input: z.object({ agentIds: z.array(z.string()).max(200), workspaceIds: z.array(z.string()).max(200) }),
  output: z.object({
    pullRequests: z.record(z.string(), pullRequest.nullable()),
    awaitingPermission: z.record(z.string(), z.boolean()),
  }),
});
