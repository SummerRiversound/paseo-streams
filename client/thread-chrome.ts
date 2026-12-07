import { type PluginButton, type PluginButtonRegistration, type PluginClientContext, openExternalUrl } from "@getpaseo/plugin/client";
import { type StreamThread, streamThreadsRpc } from "../shared/rpc";
import { RESOLUTION_KEY, nextWaiting, stateLine } from "../shared/status";
import { goToStream } from "./navigate";

type Data = Awaited<ReturnType<typeof fetchThreads>>;

function fetchThreads(client: PluginClientContext) {
  return client.rpc(streamThreadsRpc, {});
}

interface Registered {
  workspaceId: string;
  pills: PluginButtonRegistration[];
  header: PluginButtonRegistration[];
}

function openNext(client: PluginClientContext, data: Data, thread: StreamThread) {
  const waiting = data.threads.filter((other) => other.stream === thread.stream && other.group === "waiting");
  const next = waiting.find((other) => other.id === nextWaiting(waiting.map((item) => item.id), thread.id));
  if (next) goToStream(client, next.stream, { id: next.id, workspaceId: next.workspaceId });
}

function nextPill(client: PluginClientContext, data: Data, thread: StreamThread): PluginButton {
  const others = data.threads.filter(
    (other) => other.stream === thread.stream && other.group === "waiting" && other.id !== thread.id,
  ).length;
  return {
    title: "Open the next thread that waits on you",
    icon: "BellDot",
    label: `${others} waiting · Next ›`,
    visible: others > 0,
    behavior: { kind: "action", onPress: () => openNext(client, data, thread) },
  };
}

function threadMenu(client: PluginClientContext, data: Data, thread: StreamThread, sync: () => Promise<void>): PluginButton {
  const pr = data.pullRequests[thread.workspaceId];
  const resolved = thread.group === "resolved";
  const agent = () => client.paseo.agents.ref(thread.id);
  return {
    title: "Thread actions",
    icon: "ListTree",
    label: "Thread",
    behavior: {
      kind: "menu",
      items: [
        {
          kind: "item",
          id: "resolve",
          title: resolved ? "Reopen" : "Mark resolved",
          icon: resolved ? "RotateCcw" : "CircleCheck",
          behavior: {
            kind: "action",
            onPress: async () => {
              await agent().setMetadata({ [RESOLUTION_KEY]: resolved ? "open" : "resolved" });
              await sync();
            },
          },
        },
        {
          kind: "item",
          id: "open-pr",
          title: pr?.number ? `Open PR #${pr.number}` : "Open pull request",
          icon: "GitPullRequest",
          visible: Boolean(pr?.url),
          behavior: { kind: "action", onPress: () => (pr ? openExternalUrl(pr.url) : undefined) },
        },
        {
          kind: "item",
          id: "coordinator",
          title: "Show in coordinator chat",
          icon: "MessagesSquare",
          behavior: { kind: "action", onPress: () => goToStream(client, thread.stream) },
        },
        { kind: "separator", id: "archive-divider" },
        {
          kind: "item",
          id: "archive",
          title: "Archive thread",
          icon: "Archive",
          behavior: {
            kind: "action",
            onPress: async () => {
              await agent().archive();
              await sync();
            },
          },
        },
      ],
    },
  };
}

/** A thread in its own worktree workspace gets the stream's way back, its state and its pull request up top. */
function headerButtons(client: PluginClientContext, data: Data, thread: StreamThread, now: number): Record<string, PluginButton> {
  const pr = data.pullRequests[thread.workspaceId];
  const back = () => goToStream(client, thread.stream);
  return {
    "thread-back": {
      title: `Back to ${thread.stream}`,
      icon: "ArrowLeft",
      label: thread.stream,
      behavior: { kind: "action", onPress: back },
    },
    "thread-state": {
      title: "Open the stream's Threads list",
      icon: "CircleDot",
      label: stateLine(thread.group, now - Date.parse(thread.lastActivityAt)),
      behavior: { kind: "action", onPress: back },
    },
    "thread-pr": {
      title: pr?.number ? `Open PR #${pr.number}` : "Open pull request",
      icon: "GitPullRequest",
      label: pr?.number ? `#${pr.number}` : "PR",
      visible: Boolean(pr?.url),
      behavior: { kind: "action", onPress: () => (pr ? openExternalUrl(pr.url) : undefined) },
    },
  };
}

/**
 * Adds a thread's back button, state and actions to every stream thread's tab: composer pills on all of
 * them, header buttons where the thread has a workspace of its own. Re-reads the threads when any agent
 * changes and every 10 seconds (ages and pull requests change without an agent update).
 */
export function makeThreadChrome(client: PluginClientContext) {
  const registered = new Map<string, Registered>();
  let running: Promise<void> | null = null;

  function remove(id: string) {
    const entry = registered.get(id);
    for (const registration of [...(entry?.pills ?? []), ...(entry?.header ?? [])]) registration.remove();
    registered.delete(id);
  }

  async function apply() {
    const data = await fetchThreads(client);
    const now = Date.now();
    const live = new Set<string>();
    for (const thread of data.threads) {
      live.add(thread.id);
      const pills = { next: nextPill(client, data, thread), "thread-menu": threadMenu(client, data, thread, sync) };
      const header = thread.workspaceId !== thread.coordinatorWorkspaceId ? headerButtons(client, data, thread, now) : {};
      let entry = registered.get(thread.id);
      if (entry && entry.workspaceId !== thread.workspaceId) {
        remove(thread.id);
        entry = undefined;
      }
      if (entry) {
        Object.values(pills).forEach((button, index) => entry.pills[index]?.update(button));
        Object.values(header).forEach((button, index) => entry.header[index]?.update(button));
        continue;
      }
      registered.set(thread.id, {
        workspaceId: thread.workspaceId,
        pills: Object.entries(pills).map(([id, button]) =>
          client.addComposerPill({ id, workspaceId: thread.workspaceId, agentId: thread.id, button }),
        ),
        header: Object.entries(header).map(([id, button]) =>
          client.addHeaderButton({ id, workspaceId: thread.workspaceId, button }),
        ),
      });
    }
    for (const id of [...registered.keys()]) if (!live.has(id)) remove(id);
  }

  // One read at a time; a change during a read starts one more read shortly after it.
  let again = false;
  async function sync(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    running = apply()
      .catch((error) => console.error("Streams: could not update thread buttons", error))
      .finally(() => {
        running = null;
        if (again) {
          again = false;
          // Busy agents send updates every few seconds; read at most every 2 seconds.
          setTimeout(() => void sync(), 2_000);
        }
      });
    return running;
  }

  void sync();
  const timer = setInterval(() => void sync(), 10_000);
  let unsubscribe: (() => void) | null = null;
  try {
    unsubscribe = client.paseo.agents.subscribe(() => void sync());
  } catch (error) {
    console.error("Streams: could not follow agent updates; thread buttons refresh every 10 seconds", error);
  }
  return () => {
    clearInterval(timer);
    unsubscribe?.();
    for (const id of [...registered.keys()]) remove(id);
  };
}
