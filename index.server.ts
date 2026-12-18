import type { PluginServerContext } from "@getpaseo/plugin/server";
import { join } from "node:path";
import { STREAMS_ROOT, listStreamFiles, listStreams, missingRepos, readStream, suggestFolders } from "./server/folders";
import { draftStream } from "./server/draft";
import { addStreamNotifications } from "./server/notify";
import { addPauseGuard } from "./server/paused";
import { addUntaggedThreadCheck } from "./server/untagged";
import { addWaitingClear, waitingTool } from "./server/waiting";
import { answerInbox, askTool, listInbox, resolveTool } from "./server/inbox";
import { threadState } from "./server/state";
import {
  archiveStream,
  bringIn,
  createStream,
  deleteStream,
  listArchivedStreams,
  listStreamRecords,
  pauseStream,
  restartStream,
  resumeStream,
  streamUsage,
  unarchiveStream,
  updateStreamSettings,
} from "./server/streams";
import { streamThreads } from "./server/threads";
import {
  foldersSuggestRpc,
  streamArchiveRpc,
  streamBringInRpc,
  streamCreateRpc,
  streamDeleteRpc,
  streamDraftRpc,
  streamFilesRpc,
  streamPauseRpc,
  streamReadRpc,
  streamRestartRpc,
  streamResumeRpc,
  streamUnarchiveRpc,
  streamUsageRpc,
  streamUpdateRpc,
  streamThreadsRpc,
  streamsArchivedRpc,
  streamsListRpc,
  threadStateRpc,
  inboxAnswerRpc,
  inboxListRpc,
} from "./shared/rpc";
import { STREAM_LABEL, isCoordinator, streamOpen } from "./shared/streams";

export default function contribute(server: PluginServerContext) {
  server.addHook("agent.open.before", async ({ request }) => {
    const opened = streamOpen(request, (stream) => readStream(STREAMS_ROOT, stream));
    const stream = request.labels[STREAM_LABEL];
    if (!opened || stream === undefined) return opened;
    const tools = isCoordinator(request.labels) ? [askTool(server, stream), resolveTool()] : [waitingTool(server, stream)];
    return { ...opened, tools: [...request.tools, ...tools] };
  });
  server.handle(threadStateRpc, threadState);
  server.handle(streamsListRpc, listStreamRecords);
  server.handle(streamThreadsRpc, streamThreads);
  server.handle(streamCreateRpc, createStream);
  server.handle(streamDraftRpc, (input, context) => draftStream(input, context));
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
    return { record, folder: files.folder, instructions: files.instructions, memory: files.memory, missingRepos: missingRepos(record.repos) };
  });
  server.handle(streamUpdateRpc, updateStreamSettings);
  server.handle(streamRestartRpc, restartStream);
  server.handle(streamPauseRpc, pauseStream);
  server.handle(streamResumeRpc, resumeStream);
  server.handle(streamUsageRpc, streamUsage);
  server.handle(streamBringInRpc, bringIn);
  server.handle(streamsArchivedRpc, listArchivedStreams);
  server.handle(streamUnarchiveRpc, unarchiveStream);
  server.handle(streamDeleteRpc, deleteStream);
  server.handle(inboxAnswerRpc, answerInbox);
  server.handle(inboxListRpc, (input, context) => listInbox(input, context));
  const offUntagged = addUntaggedThreadCheck(server);
  const offPause = addPauseGuard(server);
  const offWaiting = addWaitingClear(server);
  const offNotifications = addStreamNotifications(server);
  return () => {
    offUntagged();
    offPause();
    offWaiting();
    offNotifications();
  };
}
