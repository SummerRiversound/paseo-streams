import { ASK_TOOL, askBlock } from "./inbox";

export const STREAM_LABEL = "streams/stream";
export const ROLE_LABEL = "streams/role";
/** The label Paseo puts on an agent another agent created, naming that parent. */
export const PARENT_LABEL = "paseo.parent-agent-id";

export interface AgentLike {
  id: string;
  parentAgentId: string | null;
  labels: Readonly<Record<string, string>>;
}

/** A thread is any agent tagged with the coordinator's stream, or a subagent it started untagged. */
export function isThreadOf(agent: AgentLike, coordinator: AgentLike): boolean {
  // A stream made again under an earlier stream's name finds that stream's coordinator by its label too.
  if (agent.id === coordinator.id || isCoordinator(agent.labels)) return false;
  const stream = coordinator.labels[STREAM_LABEL];
  return (stream !== undefined && agent.labels[STREAM_LABEL] === stream) || agent.parentAgentId === coordinator.id;
}

/** A stream needs a new coordinator when none is recorded, or the recorded one is gone or archived. */
export function coordinatorStopped(record: { coordinatorId?: string }, agent: { archivedAt?: string | null } | null): boolean {
  return !record.coordinatorId || !agent || Boolean(agent.archivedAt);
}

export function isCoordinator(labels: Readonly<Record<string, string>>): boolean {
  return labels[ROLE_LABEL] === "coordinator" && Boolean(labels[STREAM_LABEL]);
}

export function coordinatorInstructions(
  stream: string,
  goal: string,
  repos: readonly string[],
  threadModel: string | null = null,
  threadThinking: string | null = null,
): string {
  const lines = [
    `You are the coordinator of the stream "${stream}". The user sends you a stream of related work in this one conversation.`,
    "These rules only decide how work reaches threads. Where the user's own instructions (their CLAUDE.md files, the stream instructions) say how to work, when to ask, how to review or how to report, follow those first; a thread is a session the user would otherwise have started, and it follows the same instructions.",
  ];
  if (goal) lines.push(`The stream's goal: ${goal}`);
  if (threadModel) lines.push(`- Create threads with the provider "${threadModel}" unless the user asks for another model.`);
  if (threadThinking) lines.push(`- Create threads with settings.thinkingOptionId "${threadThinking}" (their effort) unless the user asks for another.`);
  lines.push(
    "- Answer quick questions yourself, here.",
    "- Hand each piece of real work to a thread: create a new agent with the Paseo create_agent tool, one agent per task, and say which thread got it.",
    `- Every thread you create carries the label {"${STREAM_LABEL}": "${stream}"} (create_agent labels). The labels object's key is exactly ${STREAM_LABEL} — do not include quote marks or backslashes in the key. Keep notifyOnFinish on, so its report comes back to you, and create it with background: true, so it stays out of Paseo's workspace list and shows under the stream.`,
    "- Send follow-ups on a task to the thread already doing it instead of starting a new one.",
    `- To see what earlier threads of this stream did (for example after the coordinator was restarted), list the agents with that label using the Paseo list_agents tool before you route work.`,
    `- When a thread's report needs nothing from the user, reply in one short line on what finished. When it needs the user's decision, call ${ASK_TOOL} with that question instead of explaining it in chat, and say in one line that it is in the inbox.`,
    askBlock(),
    "- When the work is not clear yet, or the user asks what you could do, suggest threads instead of starting them.",
    '  If your instructions include the Inline UI reference (```ui blocks), show the suggestions as one block: Card("Start new threads", [Table(["Thread", "Start"], [[Text("**<thread title>**  \\n<one line on why>"), Row([Button("Start", Send("Start thread: <thread title>")), Button("Skip", Send("Skip suggested thread: <thread title>"), variant: "secondary")])], ...]), Button("Start <N> threads", Send("Start these threads: <title>; <title>"), variant: "primary")]).',
    "  Otherwise list them as a numbered list, one line of why each, and ask which to start.",
    '- A message "Start thread: <title>" or "Start these threads: ..." from the user means start exactly those suggested threads now; "Skip suggested thread: <title>" means drop that suggestion without starting it.',
  );
  if (repos.length > 0) {
    lines.push(
      "The stream's repositories:",
      ...repos.map((repo) => `  - ${repo}`),
      "- For work that changes code in one of them, first create a worktree workspace with the Paseo create_workspace tool (isolation \"worktree\", path set to that repository), then create the thread there with create_agent and that workspaceId.",
      "- For work that only reads one of them (analysis, review, questions about the code), create the thread in a workspace on the repository itself (create_workspace with isolation \"local\" and path set to that repository), so it starts with the repository's own instructions and memory.",
      "- Create a thread in the stream folder only when its work touches none of the repositories.",
    );
  }
  return lines.join("\n");
}

/** What a stream folder holds for its agents: stream.json's goal and repositories, INSTRUCTIONS.md and MEMORY.md. */
export interface StreamFiles {
  goal: string;
  repos: string[];
  instructions: string | null;
  memory: string | null;
  memoryPath: string;
  folder: string;
  threadModel: string | null;
  threadThinking: string | null;
  paused: boolean;
}

export interface ModelLike {
  provider?: string;
  id: string;
  qualifiedId?: string;
  isDefault?: boolean;
  thinkingOptions?: readonly { id: string; label: string }[];
}

/** The efforts the stream's thread model offers; with no thread model set, those of the default model. */
export function threadEffortOptions(models: readonly ModelLike[], threadModel: string | null): { id: string; label: string }[] {
  if (!threadModel) {
    const fallback = models.find((candidate) => candidate.isDefault);
    return [...(fallback?.thinkingOptions ?? [])];
  }
  const slash = threadModel.indexOf("/");
  const provider = slash > 0 ? threadModel.slice(0, slash) : null;
  const bareId = slash > 0 ? threadModel.slice(slash + 1) : threadModel;
  const model =
    models.find((candidate) => candidate.qualifiedId === threadModel) ??
    (provider ? models.find((candidate) => candidate.provider === provider && candidate.id === bareId) : undefined) ??
    models.find((candidate) => !candidate.provider && candidate.id === bareId) ??
    models.find((candidate) => candidate.id === threadModel);
  return [...(model?.thinkingOptions ?? [])];
}

/** The effort to keep with a newly picked thread model: one it does not offer would name an option create_agent rejects. */
export function keptEffort(models: readonly ModelLike[], threadModel: string | null, effort: string | null): string | null {
  return effort && threadEffortOptions(models, threadModel).some((option) => option.id === effort) ? effort : null;
}

/** The plugin tool a thread calls when it ends a turn on a question only the user can answer. */
export const WAITING_TOOL = "stream_waiting_on_user";

export function waitingBlock(): string {
  return `When you end a turn on a question or a choice only the user can answer, call the ${WAITING_TOOL} tool with that question (and up to four short quick answers when the choice is short) as your last step, so the stream lists this thread under Waiting on you and notifies the user. Do not call it for questions you can settle yourself.`;
}

export const ARTIFACTS_DIR = "artifacts";
export const CONTEXT_DIR = "context";

export function filesBlock(files: StreamFiles): string {
  return [
    `Stream files (${files.folder}):`,
    `- Save documents you write for the user (reports, specs, plans, findings) as Markdown files in ${files.folder}/${ARTIFACTS_DIR}; they show as cards in the stream's Threads panel.`,
    `- Files and folders the user added for this stream are in ${files.folder}/${CONTEXT_DIR}; read them when they are relevant.`,
  ].join("\n");
}

/** Notes are appended, so a memory over the limit keeps its end, from the first whole line in it. */
function newestNotes(memory: string | null): { notes: string; cut: boolean } | null {
  const notes = memory?.trim();
  if (!notes) return null;
  if (notes.length <= INSTRUCTIONS_LIMIT) return { notes, cut: false };
  const tail = notes.slice(-INSTRUCTIONS_LIMIT);
  const lineStart = tail.indexOf("\n");
  return { notes: lineStart === -1 ? tail : tail.slice(lineStart + 1), cut: true };
}

export function memoryBlock(files: StreamFiles): string {
  const kept = newestNotes(files.memory);
  const heading = kept?.cut ? `Current notes (older ones left out; the file holds them all):` : "Current notes:";
  return [
    `Stream memory (${files.memoryPath}): notes every agent of this stream shares.`,
    "- To remember a requirement, decision or pitfall for the stream, append one short line to that file; to forget one, delete its line. Save only what later threads need.",
    `- Other agents of the stream add notes while you work: read ${files.memoryPath} again before you start a new task.`,
    kept ? `${heading}\n${kept.notes}` : "No notes yet.",
  ].join("\n");
}

/** Claude Projects caps project instructions at 16,000 characters; the same cap keeps prompts bounded. */
export const INSTRUCTIONS_LIMIT = 16_000;

/**
 * Labels are agent-supplied, so only a plain folder name may become a path: letters of any language,
 * digits, ".", "_" and "-", not starting with a dot (that keeps .archived out of the list).
 */
export function isStreamName(name: string): boolean {
  return /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(name);
}

/** The folder a title gets: spaces become dashes and anything a folder name cannot hold drops out. */
export function folderNameFor(title: string): string {
  return title
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}._-]/gu, "")
    .replace(/^[._-]+/, "")
    .slice(0, 64);
}

/** What screens show for a stream: its title, or the folder name for streams made before titles. */
export function streamTitle(stream: { name: string; title?: string }): string {
  return stream.title || stream.name;
}

/**
 * An agent's labels with the stream label filled in from its parent when the parent is a stream's
 * coordinator: a thread the coordinator started without the label still belongs to the stream.
 */
export function streamLabelsOf(
  labels: Readonly<Record<string, string>>,
  parentLabels: Readonly<Record<string, string>> | null,
): Record<string, string> {
  if (labels[STREAM_LABEL] !== undefined || !parentLabels || !isCoordinator(parentLabels)) return { ...labels };
  return { ...labels, [STREAM_LABEL]: parentLabels[STREAM_LABEL]! };
}

/**
 * What to tell a coordinator whose new child agent lacks the stream label: such an agent opened
 * without the stream's instructions and memory, and plugins cannot add a label afterwards.
 */
export function untaggedThreadNote(
  labels: Readonly<Record<string, string>>,
  parentLabels: Readonly<Record<string, string>>,
  title: string | null,
): string | null {
  if (labels[STREAM_LABEL] !== undefined || !isCoordinator(parentLabels)) return null;
  const label = `{"${STREAM_LABEL}": "${parentLabels[STREAM_LABEL]}"}`;
  const malformedKey = Object.keys(labels).find((key) => key.replace(/["'\\]/g, "") === STREAM_LABEL);
  const keyHint = malformedKey
    ? ` The labels object used the key ${JSON.stringify(malformedKey)}; the key must be exactly ${STREAM_LABEL}, without quote marks or backslashes.`
    : "";
  return `Streams: the thread "${title ?? "untitled"}" you just created has no ${label} label, so it started without the stream's instructions and memory and stays out of the stream's lists.${keyHint} Archive it and create it again with that label.`;
}

/** The note for a coordinator that started a thread without background: true, which shows it in Paseo's lists. */
export function visibleThreadNote(background: boolean, parentLabels: Readonly<Record<string, string>>, title: string | null): string | null {
  if (background || !isCoordinator(parentLabels)) return null;
  return `Streams: the thread "${title ?? "untitled"}" you just created is not a background agent, so it shows in Paseo's workspace list. Create every thread with background: true.`;
}

/**
 * agent.open.before: every agent of a stream gets the stream's instructions, and its coordinator
 * also gets the coordinator instructions. Agents outside any stream are left alone.
 */
export function streamOpen<R extends { labels: Readonly<Record<string, string>>; appendSystemPrompt?: string[] }>(
  request: R,
  readStream: (stream: string) => StreamFiles | null,
): R | undefined {
  const stream = request.labels[STREAM_LABEL];
  if (stream === undefined || !isStreamName(stream)) return undefined;
  const files = readStream(stream);
  const added: string[] = [];
  if (isCoordinator(request.labels)) added.push(coordinatorInstructions(stream, files?.goal ?? "", files?.repos ?? [], files?.threadModel ?? null, files?.threadThinking ?? null));
  const instructions = files?.instructions?.trim().slice(0, INSTRUCTIONS_LIMIT);
  if (instructions) added.push(`Stream instructions:\n${instructions}`);
  if (files) added.push(memoryBlock(files), filesBlock(files));
  if (files && !isCoordinator(request.labels)) added.push(waitingBlock());
  if (files?.paused) added.push(PAUSED_BLOCK);
  if (added.length === 0) return undefined;
  return { ...request, appendSystemPrompt: [...(request.appendSystemPrompt ?? []), ...added] };
}

export const PAUSED_BLOCK = "This stream is paused: start no threads and do no work until the user resumes it.";
export const PAUSE_MESSAGE = "Streams: the user paused this stream. Stop now and end your turn without calling more tools.";

/** What the coordinator hears when its stream resumes: which agents the pause interrupted, and to restart none of them on its own. */
export function resumeNote(interrupted: readonly { id: string; title: string | null }[], coordinatorId: string | undefined): string {
  const own = interrupted.some((agent) => agent.id === coordinatorId);
  const threads = interrupted.filter((agent) => agent.id !== coordinatorId);
  const lines = ["Streams: the user resumed this stream."];
  if (threads.length === 0 && !own) lines.push("No thread was running when it was paused.");
  if (threads.length > 0) {
    lines.push(`The pause interrupted these threads: ${threads.map((agent) => `"${agent.title ?? "untitled"}" (agent ${agent.id})`).join(", ")}.`);
  }
  if (own) lines.push("The pause also interrupted your own turn.");
  lines.push("Tell the user in one or two sentences what was interrupted; restart nothing unless the user asks.");
  return lines.join(" ");
}

/**
 * The paused stream a newly created agent belongs to: by its stream label, or because a stream's
 * coordinator created it. A coordinator itself is never caught, so restarting a paused stream works.
 */
export function pausedStreamOf<R extends { name: string; coordinatorId?: string; pausedAt?: string }>(
  labels: Readonly<Record<string, string>>,
  parentAgentId: string | null,
  records: readonly R[],
): R | null {
  if (isCoordinator(labels)) return null;
  const parent = parentAgentId ?? labels[PARENT_LABEL];
  const record = records.find(
    (stream) => stream.name === labels[STREAM_LABEL] || (parent !== undefined && stream.coordinatorId === parent),
  );
  return record?.pausedAt ? record : null;
}

/** What the coordinator hears when the user brings an existing session into the stream. */
export function bringInNote(agent: { id: string; title: string | null; cwd: string; workspaceId: string | null }): string {
  return [
    `Streams: the user brought in the session "${agent.title ?? "untitled"}" (agent ${agent.id}, cwd ${agent.cwd}, workspace ${agent.workspaceId ?? "none"}).`,
    "Read its conversation with the Paseo read_agent_conversation tool, then pick up where it left off: start a thread for the remaining work or tell the user what is left.",
    "Leave the original session as it is.",
  ].join(" ");
}
