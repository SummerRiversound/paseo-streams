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
