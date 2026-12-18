/** Which stream the Streams screen previews, which pane and tab it shows, and its route params. */

/** `thread` is the agent id of a thread shown in place of the coordinator chat. */
export type Selection = { kind: "live"; name: string; thread?: string } | { kind: "archived"; folder: string };
export type Pane = "empty" | "live" | "stopped" | "archived";

export const TABS = ["chat", "summary", "inbox", "threads", "artifacts", "usage", "settings"] as const;
export type Tab = (typeof TABS)[number];

export type Confirm = "archive" | "remove" | "restart";

/** What can open beside the coordinator chat on the Streams screen. */
export const SIDES = ["threads", "inbox", "summary", "artifacts"] as const;
export type Side = (typeof SIDES)[number];

/** Pressing the open side's button closes it; another side's button switches to that side. */
export function toggleSide(current: Side | null, pressed: Side): Side | null {
  return current === pressed ? null : pressed;
}

/** Beside a chat the tab bar drops the tabs that open beside it; with no chat it has every tab but Chat. */
export function visibleTabs(chatting: boolean): Tab[] {
  return TABS.filter((tab) => (chatting ? !(SIDES as readonly string[]).includes(tab) : tab !== "chat"));
}

/** The current selection while that stream exists, else the first live stream, else none. */
export function selectionFor(
  live: readonly { name: string }[],
  archived: readonly { folder: string }[],
  current: Selection | null,
): Selection | null {
  if (current?.kind === "live" && live.some((stream) => stream.name === current.name)) return current;
  if (current?.kind === "archived" && archived.some((stream) => stream.folder === current.folder)) return current;
  return live[0] ? { kind: "live", name: live[0].name } : null;
}

export function paneFor(selection: Selection | null, coordinatorStopped: boolean): Pane {
  if (!selection) return "empty";
  if (selection.kind === "archived") return "archived";
  return coordinatorStopped ? "stopped" : "live";
}

/** Widths of the Streams screen's columns, and the narrowest the chat may get beside a pane. */
export const LIST_WIDTH = 320;
export const RAIL_WIDTH = 56;
export const SIDE_WIDTH = 360;
const PREVIEW_PADDING = 64;
const SIDE_GAP = 12;
const MIN_CHAT = 480;

/**
 * Whether the stream list folds to a column of initials: only while a pane is open beside the chat
 * and the full list would leave the chat narrower than MIN_CHAT. A width of 0 is not measured yet.
 */
export function listFolds(screenWidth: number, sideOpen: boolean): boolean {
  if (!sideOpen || screenWidth <= 0) return false;
  return screenWidth - LIST_WIDTH - PREVIEW_PADDING - SIDE_WIDTH - SIDE_GAP < MIN_CHAT;
}

/**
 * The colours a stream's initial can take: the accent and neutral surfaces only, so no healthy
 * stream reads as stopped (danger), waiting (warning) or done (success).
 */
export function avatarPalette(c: { accent: string; accentForeground: string; foreground: string; foregroundMuted: string; surface0: string; surface2: string }) {
  return [
    { bg: c.accent, fg: c.accentForeground },
    { bg: c.foregroundMuted, fg: c.surface0 },
    { bg: c.surface2, fg: c.foreground },
  ];
}

/** A stable index into an avatar palette of `size` colours, from the stream's folder name. */
export function avatarIndex(name: string, size: number): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return hash % size;
}

/** The first character of a title (a whole emoji or syllable, not half of one), upper-cased. */
export function initialOf(title: string): string {
  const first = Array.from(title.trim())[0];
  return first ? first.toUpperCase() : "?";
}

export function tabFromParam(value: string | undefined): Tab {
  return (TABS as readonly string[]).includes(value ?? "") ? (value as Tab) : "summary";
}

/**
 * Params that open the Streams screen on a stream, or on one of its threads in the Chat tab; `at` makes
 * a repeated request a new visit.
 */
export function selectParams(name: string, options: { tab?: Tab; confirm?: Confirm; thread?: string } = {}): Record<string, string> {
  const params: Record<string, string> = { select: name, at: String(Date.now()) };
  const tab = options.tab ?? (options.thread ? "chat" : undefined);
  if (tab) params.tab = tab;
  if (options.thread) params.thread = options.thread;
  if (options.confirm) params.confirm = options.confirm;
  return params;
}

export function selectionFromParams(params: Readonly<Record<string, string>>): Selection | null {
  if (!params.select) return null;
  return params.thread ? { kind: "live", name: params.select, thread: params.thread } : { kind: "live", name: params.select };
}
