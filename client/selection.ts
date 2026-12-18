import { useSyncExternalStore } from "react";

/** The stream and thread the Streams screen shows, so the Streams sidebar view can highlight them. */
export interface Picked {
  stream: string | null;
  thread: string | null;
}

let current: Picked = { stream: null, thread: null };
const listeners = new Set<() => void>();

export function getPicked(): Picked {
  return current;
}

/** Notifies only on a change, so a screen that sets the same values on every render does not loop. */
export function setPicked(next: Picked) {
  if (next.stream === current.stream && next.thread === current.thread) return;
  current = next;
  for (const listener of listeners) listener();
}

export function subscribePicked(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function usePicked(): Picked {
  return useSyncExternalStore(subscribePicked, getPicked);
}
