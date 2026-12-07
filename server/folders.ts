/// <reference types="node" />
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// shortcut: every stream lives in ~/Streams/<name>; make the root a setting when New stream (M4) picks folders.
export const STREAMS_ROOT = join(homedir(), "Streams");

export function readInstructions(stream: string): string | null {
  try {
    return readFileSync(join(STREAMS_ROOT, stream, "INSTRUCTIONS.md"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
