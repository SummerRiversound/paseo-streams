import type { PluginServerContext } from "@getpaseo/plugin/server";
import { join } from "node:path";
import { STREAMS_ROOT, listStreamFiles, readStream } from "./server/folders";
import { threadState } from "./server/state";
import { createStream, listStreamRecords } from "./server/streams";
import { streamCreateRpc, streamFilesRpc, streamsListRpc, threadStateRpc } from "./shared/rpc";
import { streamOpen } from "./shared/streams";

export default function contribute(server: PluginServerContext) {
  server.addHook("agent.open.before", async ({ request }) =>
    streamOpen(request, (stream) => readStream(STREAMS_ROOT, stream)),
  );
  server.handle(threadStateRpc, threadState);
  server.handle(streamsListRpc, listStreamRecords);
  server.handle(streamCreateRpc, createStream);
  server.handle(streamFilesRpc, async ({ name }) => ({
    folder: join(STREAMS_ROOT, name),
    ...listStreamFiles(STREAMS_ROOT, name),
  }));
  return () => {};
}
