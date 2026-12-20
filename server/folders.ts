/// <reference types="node" />
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join } from "node:path";
import { type ArchivedStream, type SettledOutcome, type StreamFile, type StreamRecord, streamRecord } from "../shared/rpc";
import { ARTIFACTS_DIR, CONTEXT_DIR, INSTRUCTIONS_LIMIT, type StreamFiles, isStreamName } from "../shared/streams";

// shortcut: every stream lives in ~/Streams/<name>; add a root setting when someone needs another place.
export const STREAMS_ROOT = join(homedir(), "Streams");

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function readRecord(root: string, name: string): StreamRecord | null {
  const text = readText(join(root, name, "stream.json"));
  if (text === null) return null;
  try {
    const parsed = streamRecord.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.name === name ? parsed.data : null;
  } catch {
    return null;
  }
}

export function readStream(root: string, name: string): StreamFiles | null {
  if (!isStreamName(name)) return null;
  const record = readRecord(root, name);
  if (!record) return null;
  const memoryPath = join(root, name, "MEMORY.md");
  return {
    goal: record.goal,
    repos: record.repos,
    instructions: readText(join(root, name, "INSTRUCTIONS.md")),
    memory: readText(memoryPath),
    memoryPath,
    folder: join(root, name),
    threadModel: record.threadModel ?? null,
    threadThinking: record.threadThinking ?? null,
    paused: Boolean(record.pausedAt),
  };
}

export function listStreams(root: string): StreamRecord[] {
  let names: string[];
  try {
    names = readdirSync(root);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return names
    .filter(isStreamName)
    .map((name) => readRecord(root, name))
    .filter((record): record is StreamRecord => record !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const isDirectory = (path: string) => Boolean(statSync(path, { throwIfNoEntry: false })?.isDirectory());

/** Saved repositories whose folder is no longer a directory on disk, for Settings to mark "Not found". */
export function missingRepos(repos: readonly string[]): string[] {
  return repos.filter((repo) => !isDirectory(repo));
}

function checkRepos(repos: readonly string[]): void {
  for (const repo of repos) {
    if (!isAbsolute(repo)) throw new Error(`Repository "${repo}" must be an absolute path.`);
    if (!isDirectory(repo)) throw new Error(`Repository "${repo}" is not a directory.`);
  }
}

export function createStreamFolder(
  root: string,
  input: {
    name: string;
    title?: string;
    goal: string;
    repos: string[];
    context?: string[];
    instructions?: string;
    coordinatorModel?: string;
    coordinatorThinking?: string;
  },
): StreamRecord {
  if (!isStreamName(input.name)) throw new Error(`Stream name "${input.name}" must be letters, digits, ".", "_" or "-".`);
  checkRepos(input.repos);
  checkRepos(input.context ?? []);
  mkdirSync(root, { recursive: true });
  try {
    mkdirSync(join(root, input.name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new Error(`Stream "${input.name}" already exists.`);
    throw error;
  }
  mkdirSync(join(root, input.name, ARTIFACTS_DIR));
  mkdirSync(join(root, input.name, CONTEXT_DIR));
  // Context paths are linked, not copied, so the stream reads the files as they change.
  for (const path of input.context ?? []) {
    const base = basename(path);
    let link = join(root, input.name, CONTEXT_DIR, base);
    for (let n = 2; existsSync(link); n++) link = join(root, input.name, CONTEXT_DIR, `${base}-${n}`);
    symlinkSync(path, link);
  }
  const { context: _context, instructions, coordinatorModel, coordinatorThinking, ...fields } = input;
  const record: StreamRecord = {
    ...fields,
    title: fields.title?.trim() || undefined,
    ...(coordinatorModel?.trim() ? { coordinatorModel: coordinatorModel.trim() } : {}),
    ...(coordinatorThinking?.trim() ? { coordinatorThinking: coordinatorThinking.trim() } : {}),
    createdAt: new Date().toISOString(),
  };
  writeRecord(root, record);
  if (instructions?.trim()) writeFileSync(join(root, input.name, "INSTRUCTIONS.md"), instructions.trim());
  return record;
}

const MAX_SUGGESTIONS = 20;

/** Directories that complete a typed path; "~" is the home folder, dot folders only after a typed dot. */
export function suggestFolders(prefix: string): string[] {
  const expanded = prefix.startsWith("~") ? join(homedir(), prefix.slice(1)) : prefix;
  if (!isAbsolute(expanded)) return [];
  const dir = expanded.endsWith("/") ? expanded : dirname(expanded);
  const start = expanded.endsWith("/") ? "" : basename(expanded).toLowerCase();
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((name) => name.toLowerCase().startsWith(start) && (start.startsWith(".") || !name.startsWith(".")))
    .map((name) => join(dir, name))
    .filter((path) => statSync(path, { throwIfNoEntry: false })?.isDirectory())
    .sort()
    .slice(0, MAX_SUGGESTIONS);
}

export function writeRecord(root: string, record: StreamRecord): void {
  writeFileSync(join(root, record.name, "stream.json"), `${JSON.stringify(record, null, 2)}\n`);
}

const SETTLED_HISTORY_LIMIT = 200;

/**
 * Records that a thread's turn ended, including a failed one. The board reads this shared ledger
 * after a restart, when the daemon no longer carries a one-shot attention signal. The same thread
 * replaces its earlier entry; the oldest entries fall off so stream.json stays bounded.
 */
export function settleThread(root: string, name: string, id: string, outcome: SettledOutcome): void {
  if (!isStreamName(name)) return;
  const record = readRecord(root, name);
  if (!record) return;
  const settledThreads = (record.settledThreads ?? []).filter((entry) => entry.id !== id);
  settledThreads.push({ id, outcome, settledAt: new Date().toISOString() });
  writeRecord(root, { ...record, settledThreads: settledThreads.slice(-SETTLED_HISTORY_LIMIT) });
}

export interface StreamPatch {
  title?: string;
  goal?: string;
  repos?: string[];
  coordinatorModel?: string | null;
  coordinatorThinking?: string | null;
  threadModel?: string | null;
  threadThinking?: string | null;
  instructions?: string;
  memory?: string;
}

/** Validates the whole patch before writing any file, so a refused update changes nothing. */
export function updateStream(root: string, name: string, patch: StreamPatch): StreamRecord {
  if (!isStreamName(name)) throw new Error(`Stream name "${name}" is not a plain name.`);
  const record = readRecord(root, name);
  if (!record) throw new Error(`Stream "${name}" does not exist.`);
  if (patch.repos) checkRepos(patch.repos);
  // Memory has no cap: agents append past it, and memoryBlock keeps only the newest notes in prompts.
  if (patch.instructions !== undefined && patch.instructions.length > INSTRUCTIONS_LIMIT) {
    throw new Error("Instructions must be at most 16,000 characters.");
  }
  const next: StreamRecord = { ...record };
  // Only the title changes; the folder name is the stream's label on every agent, which plugins cannot rewrite.
  if (patch.title !== undefined) {
    if (patch.title.trim()) next.title = patch.title.trim();
    else delete next.title;
  }
  if (patch.goal !== undefined) next.goal = patch.goal.trim();
  if (patch.repos !== undefined) next.repos = patch.repos;
  if (patch.coordinatorModel !== undefined) {
    if (patch.coordinatorModel) next.coordinatorModel = patch.coordinatorModel;
    else delete next.coordinatorModel;
  }
  if (patch.coordinatorThinking !== undefined) {
    if (patch.coordinatorThinking) next.coordinatorThinking = patch.coordinatorThinking;
    else delete next.coordinatorThinking;
  }
  if (patch.threadModel !== undefined) {
    if (patch.threadModel) next.threadModel = patch.threadModel;
    else delete next.threadModel;
  }
  if (patch.threadThinking !== undefined) {
    if (patch.threadThinking) next.threadThinking = patch.threadThinking;
    else delete next.threadThinking;
  }
  writeRecord(root, next);
  if (patch.instructions !== undefined) writeFileSync(join(root, name, "INSTRUCTIONS.md"), patch.instructions);
  if (patch.memory !== undefined) writeFileSync(join(root, name, "MEMORY.md"), patch.memory);
  return next;
}

/** Undo for a create that failed after its folder was made; never called on an existing stream. */
export function removeStreamFolder(root: string, name: string): void {
  if (!isStreamName(name)) throw new Error(`Stream name "${name}" is not a plain name.`);
  rmSync(join(root, name), { recursive: true, force: true });
}

/** Archived streams move under .archived (hidden from the list, since names start with a letter or digit). */
export function archiveStreamFolder(root: string, name: string, now = new Date()): string {
  if (!isStreamName(name)) throw new Error(`Stream name "${name}" is not a plain name.`);
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const target = join(root, ".archived", `${name}-${stamp}`);
  mkdirSync(join(root, ".archived"), { recursive: true });
  renameSync(join(root, name), target);
  return target;
}

/** The record of an archived folder named "<name>-<stamp>" as archiveStreamFolder names it; null for anything else. */
function readArchived(root: string, folder: string): ArchivedStream | null {
  const record = readText(join(root, ".archived", folder, "stream.json"));
  if (record === null) return null;
  try {
    const parsed = streamRecord.safeParse(JSON.parse(record));
    if (!parsed.success || !isStreamName(parsed.data.name)) return null;
    const stamp = folder.slice(parsed.data.name.length).match(/^-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
    if (!folder.startsWith(parsed.data.name) || !stamp) return null;
    const [, y, mo, d, h, mi, s] = stamp;
    const { name, title, goal } = parsed.data;
    return { folder, name, ...(title ? { title } : {}), goal, archivedAt: new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`).toISOString() };
  } catch {
    return null;
  }
}

/** Archived streams, newest first; folders without a readable stream.json are skipped. */
export function listArchived(root: string): ArchivedStream[] {
  let folders: string[];
  try {
    folders = readdirSync(join(root, ".archived"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return folders
    .map((folder) => readArchived(root, folder))
    .filter((stream): stream is ArchivedStream => stream !== null)
    .sort((a, b) => b.archivedAt.localeCompare(a.archivedAt));
}

/**
 * The path of a real directory directly under <root>/.archived, resolved through any link, so nothing
 * that moves or removes it can reach outside the streams root.
 */
function archivedPath(root: string, folder: string): string {
  const refuse = () => new Error(`"${folder}" is not an archived stream.`);
  if (!folder || folder === "." || folder === ".." || folder.includes("/") || folder.includes("\\")) throw refuse();
  const path = join(root, ".archived", folder);
  try {
    if (!lstatSync(path).isDirectory() || realpathSync(path) !== join(realpathSync(root), ".archived", folder)) throw refuse();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw refuse();
    throw error;
  }
  return path;
}

/** Moves an archived folder back to ~/Streams/<name>; refuses when that name is taken. */
export function unarchiveFolder(root: string, folder: string): StreamRecord {
  const path = archivedPath(root, folder);
  const archived = readArchived(root, folder);
  if (!archived) throw new Error(`"${folder}" is not an archived stream.`);
  const target = join(root, archived.name);
  if (existsSync(target)) throw new Error(`A stream named "${archived.name}" already exists; archive or rename it first.`);
  renameSync(path, target);
  const record = readRecord(root, archived.name);
  if (!record) throw new Error(`Stream "${archived.name}" has no readable stream.json.`);
  return record;
}

/** Removes an archived folder for good. Links in context/ are removed as links; their targets stay. */
export function deleteArchivedFolder(root: string, folder: string): void {
  rmSync(archivedPath(root, folder), { recursive: true });
}

const PREVIEW_CHARS = 400;
const TEXT_EXTENSIONS = new Set([".md", ".markdown", ".txt", ".json", ".csv", ".yaml", ".yml"]);
const MAX_LISTED = 100;

function preview(path: string): string | null {
  if (!TEXT_EXTENSIONS.has(extname(path).toLowerCase())) return null;
  const buffer = Buffer.alloc(PREVIEW_CHARS * 4);
  const fd = openSync(path, "r");
  try {
    const bytes = readSync(fd, buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytes).toString("utf8").replace(/\uFFFD+$/, "").slice(0, PREVIEW_CHARS);
  } finally {
    closeSync(fd);
  }
}

function listDir(dir: string, withPreview: boolean): StreamFile[] {
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => !name.startsWith("."));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return names
    .map((name) => {
      const path = join(dir, name);
      const stat = statSync(path);
      return {
        name,
        path,
        isDirectory: stat.isDirectory(),
        modifiedAt: stat.mtime.toISOString(),
        preview: withPreview && stat.isFile() ? preview(path) : null,
      };
    });
}

/** Artifacts newest first (with a text preview); context in name order. */
export function listStreamFiles(root: string, name: string): { artifacts: StreamFile[]; context: StreamFile[] } {
  if (!isStreamName(name)) throw new Error(`Stream name "${name}" is not a plain name.`);
  const artifacts = listDir(join(root, name, ARTIFACTS_DIR), true)
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
    .slice(0, MAX_LISTED);
  const context = listDir(join(root, name, CONTEXT_DIR), false)
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, MAX_LISTED);
  return { artifacts, context };
}
