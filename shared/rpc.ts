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

/** stream.json in each stream folder. */
export const streamRecord = z.object({
  name: z.string(),
  goal: z.string(),
  repos: z.array(z.string()),
  createdAt: z.string(),
  workspaceId: z.string().optional(),
  coordinatorId: z.string().optional(),
  threadModel: z.string().optional(),
});
export type StreamRecord = z.infer<typeof streamRecord>;

export const streamsListRpc = defineRpc({
  name: "streams.list",
  input: z.object({}),
  output: z.object({ streams: z.array(streamRecord) }),
});

export const streamCreateRpc = defineRpc({
  name: "streams.create",
  input: z.object({
    name: z.string().min(1).max(64),
    goal: z.string().max(500),
    repos: z.array(z.string().min(1)).max(20),
  }),
  output: streamRecord,
});

const streamFile = z.object({
  name: z.string(),
  path: z.string(),
  isDirectory: z.boolean(),
  modifiedAt: z.string(),
  preview: z.string().nullable(),
});
export type StreamFile = z.infer<typeof streamFile>;

export const streamFilesRpc = defineRpc({
  name: "streams.files",
  input: z.object({ name: z.string() }),
  output: z.object({ folder: z.string(), artifacts: z.array(streamFile), context: z.array(streamFile) }),
});

export const streamReadRpc = defineRpc({
  name: "streams.read",
  input: z.object({ name: z.string() }),
  output: z.object({
    record: streamRecord,
    folder: z.string(),
    instructions: z.string().nullable(),
    memory: z.string().nullable(),
  }),
});

export const streamUpdateRpc = defineRpc({
  name: "streams.update",
  input: z.object({
    name: z.string(),
    goal: z.string().max(500).optional(),
    repos: z.array(z.string().min(1)).max(20).optional(),
    threadModel: z.string().max(200).nullable().optional(),
    instructions: z.string().optional(),
    memory: z.string().optional(),
  }),
  output: z.object({ ok: z.literal(true) }),
});
