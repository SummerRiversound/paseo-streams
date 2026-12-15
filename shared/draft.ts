/** What the New stream dialog fills from the user's prompt, and the user edits before creating. */
export interface StreamDraft {
  title: string;
  goal: string;
  repos: string[];
  instructions: string;
}
export type DraftField = keyof StreamDraft;

/** A Paseo project a stream could work in. */
export interface RepoCandidate {
  name: string;
  path: string;
}

const NAME_LIMIT = 40;
/** streams.create caps a goal at 500 characters. */
const GOAL_LIMIT = 500;
/** Up to this length the goal takes a second sentence too. */
const SHORT_GOAL = 200;

const sentences = (text: string) =>
  text
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

/** The first sentence without its closing mark, cut at a word to at most 40 characters. */
export function draftName(prompt: string): string {
  const first = (sentences(prompt)[0] ?? "").replace(/[.!?。]+$/, "");
  if (first.length <= NAME_LIMIT) return first;
  const cut = first.slice(0, NAME_LIMIT + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : first.slice(0, NAME_LIMIT)).trim();
}

/** The first sentence, with the second when both are short. */
export function draftGoal(prompt: string): string {
  const [first = "", second] = sentences(prompt);
  const goal = second && first.length + second.length < SHORT_GOAL ? `${first} ${second}` : first;
  return goal.slice(0, GOAL_LIMIT);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Projects the prompt names by display name or folder name, as a whole word: a name inside a longer
 * name or path ("storefront-api-v2", "my-api") does not count, while Korean particles may follow it.
 */
export function reposNamedIn(prompt: string, candidates: readonly RepoCandidate[]): string[] {
  const found = candidates.filter(({ name, path }) =>
    [name, path.split("/").filter(Boolean).at(-1) ?? ""].some(
      (word) => word.trim() && new RegExp(`(?<![\\w./-])${escape(word.trim())}(?![\\w-]|[./][\\w])`, "i").test(prompt),
    ),
  );
  return [...new Set(found.map((candidate) => candidate.path))];
}

/** The draft the dialog fills at once, without asking an AI. */
export function ruleDraft(prompt: string, candidates: readonly RepoCandidate[]): StreamDraft {
  return { title: draftName(prompt), goal: draftGoal(prompt), repos: reposNamedIn(prompt, candidates), instructions: "" };
}

/** A new draft fills every field the user has not edited; edited fields keep the user's value. */
export function applyDraft(current: StreamDraft, next: StreamDraft, edited: ReadonlySet<DraftField>): StreamDraft {
  return {
    title: edited.has("title") ? current.title : next.title,
    goal: edited.has("goal") ? current.goal : next.goal,
    repos: edited.has("repos") ? current.repos : next.repos,
    instructions: edited.has("instructions") ? current.instructions : next.instructions,
  };
}

/** What the AI drafts: repositories are paths from the offered list, each with an optional short reason. */
export interface AiDraft {
  title: string;
  goal: string;
  instructions: string;
  repos: { path: string; reason?: string }[];
}

/** Caps on what the AI may hand back; the title and goal match what streams.create accepts. */
const AI_LIMITS = { title: 80, goal: GOAL_LIMIT, instructions: 4000, reason: 60, repos: 20 };

/** What the draft agent is asked: the user's prompt, the repositories it may pick from, and JSON only. */
export function aiDraftPrompt(prompt: string, candidates: readonly RepoCandidate[]): string {
  return [
    "Draft a work stream from the user's description below. Do not use any tools; answer with one JSON object and nothing else:",
    '{"title": string, "goal": string, "instructions": string, "repos": [{"path": string, "reason": string}]}',
    `- title: a short name for the stream, at most ${NAME_LIMIT} characters, in the language of the description.`,
    "- goal: one sentence the stream works toward, in the language of the description.",
    "- instructions: standing rules every agent of the stream follows, one per line, taken from what the description asks for; empty when it asks for none.",
    "- repos: repositories the work needs, chosen only from the list below by their exact path. Give a reason of a few words only for a repository the description does not name.",
    "Repositories:",
    ...(candidates.length > 0 ? candidates.map((candidate) => `- ${candidate.name}: ${candidate.path}`) : ["(none)"]),
    "Description:",
    prompt,
  ].join("\n");
}

const text = (value: unknown, limit: number) => (typeof value === "string" ? value.trim().slice(0, limit) : "");

/**
 * Reads the agent's answer as untrusted input: the first JSON object in it, every text trimmed and
 * capped, and only repositories whose path was offered.
 */
export function parseAiDraft(answer: string, candidates: readonly RepoCandidate[]): AiDraft {
  let parsed: unknown;
  try {
    parsed = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1));
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The AI's answer was not a draft.");
  const draft = parsed as Record<string, unknown>;
  const offered = new Set(candidates.map((candidate) => candidate.path));
  const repos: AiDraft["repos"] = [];
  for (const repo of Array.isArray(draft.repos) ? draft.repos : []) {
    const path = repo && typeof repo === "object" ? (repo as Record<string, unknown>).path : undefined;
    if (typeof path !== "string" || !offered.has(path) || repos.some((kept) => kept.path === path)) continue;
    const reason = text((repo as Record<string, unknown>).reason, AI_LIMITS.reason);
    repos.push(reason ? { path, reason } : { path });
    if (repos.length === AI_LIMITS.repos) break;
  }
  return {
    title: text(draft.title, AI_LIMITS.title),
    goal: text(draft.goal, AI_LIMITS.goal),
    instructions: text(draft.instructions, AI_LIMITS.instructions),
    repos,
  };
}

/**
 * The draft once the AI answers: its non-empty fields replace the rule values, repositories the
 * prompt named stay, and the AI's other picks are added with their reason.
 */
export function withAiDraft(rule: StreamDraft, ai: AiDraft): { draft: StreamDraft; reasons: Record<string, string> } {
  const added = ai.repos.filter((repo) => !rule.repos.includes(repo.path));
  return {
    draft: {
      title: ai.title || rule.title,
      goal: ai.goal || rule.goal,
      repos: [...rule.repos, ...added.map((repo) => repo.path)],
      instructions: ai.instructions || rule.instructions,
    },
    reasons: Object.fromEntries(added.flatMap((repo) => (repo.reason ? [[repo.path, repo.reason]] : []))),
  };
}

/** A modest model for drafting: the first current Sonnet, else any Sonnet, else the provider's default. */
export function draftModel<M extends { id: string; isDefault?: boolean; legacy?: boolean }>(models: readonly M[]): M | undefined {
  const sonnets = models.filter((model) => model.id.includes("sonnet"));
  return sonnets.find((model) => !model.legacy) ?? sonnets[0] ?? models.find((model) => model.isDefault) ?? models[0];
}
