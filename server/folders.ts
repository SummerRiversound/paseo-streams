/// <reference types="node" />
import { mkdirSync, openSync, readFileSync, readSync, closeSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { extname, isAbsolute, join } from "node:path";
import { type StreamFile, type StreamRecord, streamRecord } from "../shared/rpc";
import { ARTIFACTS_DIR, CONTEXT_DIR, type StreamFiles, isStreamName } from "../shared/streams";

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

export function createStreamFolder(
  root: string,
  input: { name: string; goal: string; repos: string[] },
): StreamRecord {
  if (!isStreamName(input.name)) throw new Error(`Stream name "${input.name}" must be letters, digits, ".", "_" or "-".`);
  for (const repo of input.repos) {
    if (!isAbsolute(repo)) throw new Error(`Repository "${repo}" must be an absolute path.`);
    if (!statSync(repo, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`Repository "${repo}" is not a directory.`);
  }
  mkdirSync(root, { recursive: true });
  try {
    mkdirSync(join(root, input.name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new Error(`Stream "${input.name}" already exists.`);
    throw error;
  }
  mkdirSync(join(root, input.name, ARTIFACTS_DIR));
  mkdirSync(join(root, input.name, CONTEXT_DIR));
  const record: StreamRecord = { ...input, createdAt: new Date().toISOString() };
  writeRecord(root, record);
  return record;
}

export function writeRecord(root: string, record: StreamRecord): void {
  writeFileSync(join(root, record.name, "stream.json"), `${JSON.stringify(record, null, 2)}\n`);
}

/** Undo for a create that failed after its folder was made; never called on an existing stream. */
export function removeStreamFolder(root: string, name: string): void {
  if (!isStreamName(name)) throw new Error(`Stream name "${name}" is not a plain name.`);
  rmSync(join(root, name), { recursive: true, force: true });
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
