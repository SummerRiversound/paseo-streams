import type { PluginServerContext } from "@getpaseo/plugin/server";
import { readInstructions } from "./server/folders";
import { threadState } from "./server/state";
import { threadStateRpc } from "./shared/rpc";
import { streamOpen } from "./shared/streams";

export default function contribute(server: PluginServerContext) {
  server.addHook("agent.open.before", async ({ request }) => streamOpen(request, readInstructions));
  server.handle(threadStateRpc, threadState);
  return () => {};
}
