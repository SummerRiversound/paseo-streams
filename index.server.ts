import type { PluginServerContext } from "@getpaseo/plugin/server";
import { join } from "node:path";
import { STREAMS_ROOT, listStreamFiles, listStreams, readStream, suggestFolders, updateStream } from "./server/folders";
import { addStreamNotifications } from "./server/notify";
import { addUntaggedThreadCheck } from "./server/untagged";
import { addWaitingClear, waitingTool } from "./server/waiting";
import { threadState } from "./server/state";
import { archiveStream, createStream, listStreamRecords } from "./server/streams";
import { streamThreads } from "./server/threads";
import {
  foldersSuggestRpc,
  streamArchiveRpc,
  streamCreateRpc,
  streamFilesRpc,
  streamReadRpc,
  streamUpdateRpc,
  streamThreadsRpc,
  streamsListRpc,
  threadStateRpc,
} from "./shared/rpc";
import { STREAM_LABEL, isCoordinator, streamOpen } from "./shared/streams";

export default function contribute(server: PluginServerContext) {
  server.addHook("agent.open.before", async ({ request }) => {
    const opened = streamOpen(request, (stream) => readStream(STREAMS_ROOT, stream));
    const stream = request.labels[STREAM_LABEL];
    if (!opened || stream === undefined || isCoordinator(request.labels)) return opened;
    return { ...opened, tools: [...request.tools, waitingTool(server, stream)] };
  });
  server.handle(threadStateRpc, threadState);
  server.handle(streamsListRpc, listStreamRecords);
  server.handle(streamThreadsRpc, streamThreads);
  server.handle(streamCreateRpc, createStream);
  server.handle(streamArchiveRpc, archiveStream);
  server.handle(foldersSuggestRpc, async ({ prefix }) => ({ paths: suggestFolders(prefix) }));
  server.handle(streamFilesRpc, async ({ name }) => ({
    folder: join(STREAMS_ROOT, name),
    ...listStreamFiles(STREAMS_ROOT, name),
  }));
  server.handle(streamReadRpc, async ({ name }) => {
    const record = listStreams(STREAMS_ROOT).find((stream) => stream.name === name);
    const files = readStream(STREAMS_ROOT, name);
    if (!record || !files) throw new Error(`Stream "${name}" does not exist.`);
    return { record, folder: files.folder, instructions: files.instructions, memory: files.memory };
  });
  server.handle(streamUpdateRpc, async ({ name, ...patch }) => {
    updateStream(STREAMS_ROOT, name, patch);
    return { ok: true as const };
  });
  const offUntagged = addUntaggedThreadCheck(server);
  const offWaiting = addWaitingClear(server);
  const offNotifications = addStreamNotifications(server);
  return () => {
    offUntagged();
    offWaiting();
    offNotifications();
  };
}
