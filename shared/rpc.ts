import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const pullRequest = z.object({
  number: z.number().optional(),
  state: z.string(),
  isMerged: z.boolean(),
  isDraft: z.boolean().optional(),
  reviewDecision: z.enum(["pending", "approved", "changes_requested"]).nullable().optional(),
});

/** The latest ended turn of a thread, recorded by the plugin so Completed survives a daemon restart. */
export const settledOutcomeSchema = z.enum(["completed", "failed"]);
export type SettledOutcome = z.infer<typeof settledOutcomeSchema>;
const settledThread = z.object({
  id: z.string(),
  outcome: settledOutcomeSchema,
  settledAt: z.string(),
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
  title: z.string().optional(),
  goal: z.string(),
  repos: z.array(z.string()),
  createdAt: z.string(),
  workspaceId: z.string().optional(),
  coordinatorId: z.string().optional(),
  coordinatorModel: z.string().optional(),
  /** Thinking option id (effort) the coordinator starts with. */
  coordinatorThinking: z.string().optional(),
  threadModel: z.string().optional(),
  /** Thinking option id (effort) new threads start with. */
  threadThinking: z.string().optional(),
  /** When the user paused the stream; absent while it runs. */
  pausedAt: z.string().optional(),
  /** Agents the pause interrupted mid-turn, named to the coordinator on resume. */
  pausedAgents: z.array(z.string()).optional(),
  /** The latest settled turn per thread; bounded history so stream.json stays small. */
  settledThreads: z.array(settledThread).max(200).optional(),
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
    title: z.string().max(80).optional(),
    goal: z.string().max(500),
    repos: z.array(z.string().min(1)).max(20),
    context: z.array(z.string().min(1)).max(20).optional(),
    /** Written to INSTRUCTIONS.md; the same 16,000-character cap as the Settings tab. */
    instructions: z.string().max(16_000).optional(),
    /** Provider-qualified model id for the coordinator (e.g. "antigravity/gemini-4-neon"). */
    coordinatorModel: z.string().max(200).optional(),
    /** Thinking option id (effort) for the coordinator (e.g. "xhigh"). */
    coordinatorThinking: z.string().max(50).optional(),
  }),
  output: streamRecord,
});

/** Asks an AI for a new stream's name, goal, instructions and repositories, picked only from the candidates. */
export const streamDraftRpc = defineRpc({
  name: "streams.draft",
  input: z.object({
    prompt: z.string().min(1).max(8000),
    candidates: z.array(z.object({ name: z.string().max(200), path: z.string().min(1).max(1024) })).max(300),
  }),
  output: z.object({
    title: z.string(),
    goal: z.string(),
    instructions: z.string(),
    repos: z.array(z.object({ path: z.string(), reason: z.string().optional() })),
  }),
});

/** Folders under a typed path, for the repository and context pickers (plugins cannot open a file dialog). */
export const foldersSuggestRpc = defineRpc({
  name: "folders.suggest",
  input: z.object({ prefix: z.string().max(1024) }),
  output: z.object({ paths: z.array(z.string()) }),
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
    /** Saved repositories whose folder is not on disk. */
    missingRepos: z.array(z.string()),
  }),
});

export const streamUpdateRpc = defineRpc({
  name: "streams.update",
  input: z.object({
    name: z.string(),
    /** The title screens show; blank falls back to the folder name, which never changes. */
    title: z.string().max(80).optional(),
    goal: z.string().max(500).optional(),
    repos: z.array(z.string().min(1)).max(20).optional(),
    coordinatorModel: z.string().max(200).nullable().optional(),
    coordinatorThinking: z.string().max(50).nullable().optional(),
    threadModel: z.string().max(200).nullable().optional(),
    threadThinking: z.string().max(50).nullable().optional(),
    instructions: z.string().optional(),
    memory: z.string().optional(),
  }),
  output: z.object({ ok: z.literal(true) }),
});

const streamThread = z.object({
  id: z.string(),
  title: z.string().nullable(),
  workspaceId: z.string(),
  stream: z.string(),
  streamTitle: z.string(),
  coordinatorId: z.string(),
  coordinatorWorkspaceId: z.string(),
  group: z.enum(["ready", "waiting", "working", "landing", "idle", "resolved"]),
  lastActivityAt: z.string(),
  waitingQuestion: z.string().nullable().optional(),
  failed: z.boolean().optional(),
  awaitingPermission: z.boolean().optional(),
  /** The latest recorded turn result; absent for older threads or one that has never ended. */
  settledOutcome: settledOutcomeSchema.optional(),
  settledAt: z.string().optional(),
});
export type StreamThread = z.output<typeof streamThread>;

/** Every stream's threads with their group, newest activity first, and the pull request of each thread workspace. */
export const streamThreadsRpc = defineRpc({
  name: "streams.threads",
  input: z.object({}),
  output: z.object({
    threads: z.array(streamThread),
    pullRequests: z.record(z.string(), z.object({ number: z.number().optional(), url: z.string() }).nullable()),
  }),
});

export const streamArchiveRpc = defineRpc({
  name: "streams.archive",
  input: z.object({ name: z.string() }),
  output: z.object({ ok: z.literal(true) }),
});

/** Starts a new coordinator for the stream, in its workspace while that is still open, and archives the old one. */
export const streamRestartRpc = defineRpc({
  name: "streams.restart",
  input: z.object({ name: z.string() }),
  output: streamRecord,
});

/** Interrupts the stream's running agents and archives any agent the stream starts until it resumes. */
export const streamPauseRpc = defineRpc({
  name: "streams.pause",
  input: z.object({ name: z.string() }),
  output: z.object({ ok: z.literal(true) }),
});

/** Lifts the pause and tells the coordinator which agents the pause interrupted. */
export const streamResumeRpc = defineRpc({
  name: "streams.resume",
  input: z.object({ name: z.string() }),
  output: z.object({ ok: z.literal(true) }),
});

const usageRow = z.object({
  id: z.string(),
  title: z.string().nullable(),
  role: z.enum(["coordinator", "thread"]),
  archived: z.boolean(),
  /** The session's cumulative cost as Claude reports it; null when the agent reports none. */
  costUsd: z.number().nullable(),
});
export type UsageRow = z.output<typeof usageRow>;

/** What each agent of the stream cost, archived ones included: coordinators first, then threads by cost. */
export const streamUsageRpc = defineRpc({
  name: "streams.usage",
  input: z.object({ name: z.string() }),
  output: z.object({
    rows: z.array(usageRow),
    /** Sum of the known costs; null when no agent reports one. */
    totalUsd: z.number().nullable(),
    /** Agents whose cost is unknown, left out of the total. */
    unknown: z.number(),
  }),
});

/** Hands an existing Paseo session to the stream's coordinator, which reads it and picks up the work. */
export const streamBringInRpc = defineRpc({
  // RPC names are lower case only.
  name: "streams.bring-in",
  input: z.object({ name: z.string(), agentId: z.string().min(1) }),
  output: z.object({ ok: z.literal(true) }),
});

const archivedStream = z.object({
  /** The folder under ~/Streams/.archived, "<name>-<UTC stamp>". */
  folder: z.string(),
  name: z.string(),
  title: z.string().optional(),
  goal: z.string(),
  archivedAt: z.string(),
});
export type ArchivedStream = z.output<typeof archivedStream>;

/** Archived streams, newest first. */
export const streamsArchivedRpc = defineRpc({
  name: "streams.archived",
  input: z.object({}),
  output: z.object({ streams: z.array(archivedStream) }),
});

/** Moves an archived stream back and starts its coordinator in a new workspace; its old workspaces stay archived. */
export const streamUnarchiveRpc = defineRpc({
  name: "streams.unarchive",
  input: z.object({ folder: z.string() }),
  output: streamRecord,
});

/** Deletes a stream folder for good: a live stream by name (archived first), an archived one by folder. */
export const streamDeleteRpc = defineRpc({
  name: "streams.delete",
  input: z.union([z.object({ name: z.string() }), z.object({ folder: z.string() })]),
  output: z.object({ ok: z.literal(true) }),
});

/** Sends the user's answer to the agent that waits on it: a coordinator's inbox question by id, a permission, or a thread's waiting question. */
export const inboxAnswerRpc = defineRpc({
  name: "inbox.answer",
  input: z.object({
    agentId: z.string().min(1),
    questionId: z.string().min(1).optional(),
    /** A pending permission; `answer` is then "allow" or "deny". */
    permissionId: z.string().min(1).optional(),
    answer: z.string().trim().min(1).max(4000),
  }),
  output: z.object({ ok: z.literal(true) }),
});

const inboxItem = z.object({
  id: z.string(),
  kind: z.enum(["decision", "permission", "review", "failure"]),
  stream: z.string(),
  streamTitle: z.string(),
  coordinatorId: z.string(),
  coordinatorWorkspaceId: z.string(),
  agentId: z.string(),
  agentTitle: z.string().nullable(),
  agentWorkspaceId: z.string(),
  questionId: z.string().optional(),
  permissionId: z.string().optional(),
  text: z.string(),
  why: z.string().optional(),
  options: z.array(z.string()),
  blocks: z.array(z.string()),
  at: z.string(),
  pr: z.object({ number: z.number().optional(), url: z.string().optional() }).optional(),
});

/** What waits on the user, in one stream or all of them, the items holding up the most threads first. */
export const inboxListRpc = defineRpc({
  name: "inbox.list",
  input: z.object({ stream: z.string().optional() }),
  output: z.object({ items: z.array(inboxItem) }),
});
