import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { StreamRecord } from "../shared/rpc";
import { streamTitle } from "../shared/streams";
import { messages } from "./i18n";

type AddItem = PluginClientContext["addCommandCenterItem"];

/**
 * One Command Center row per stream that shows it on the Streams screen, so a stream is a search away.
 * Row ids are a counter, not the stream name, which may hold any characters.
 */
export function makeStreamCommands(add: AddItem, open: (stream: string) => void) {
  const registered = new Map<string, { title: string; remove: () => void }>();
  let next = 0;

  function sync(streams: readonly StreamRecord[]) {
    const live = new Set<string>();
    for (const stream of streams) {
      if (!stream.workspaceId || !stream.coordinatorId) continue;
      live.add(stream.name);
      const title = streamTitle(stream);
      const existing = registered.get(stream.name);
      if (existing?.title === title) continue;
      existing?.remove();
      const cleanup = add({
        id: `open-stream-${next++}`,
        title: messages.message("screen.openStream", { name: title }),
        icon: "Waves",
        keywords: [stream.name, title],
        context: "global",
        onSelect: () => open(stream.name),
      });
      registered.set(stream.name, { title, remove: () => void cleanup() });
    }
    for (const [name, entry] of registered) {
      if (live.has(name)) continue;
      entry.remove();
      registered.delete(name);
    }
  }

  return {
    sync,
    dispose: () => {
      for (const entry of registered.values()) entry.remove();
      registered.clear();
    },
  };
}
