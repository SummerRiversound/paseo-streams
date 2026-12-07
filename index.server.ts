import type { PluginServerContext } from "@getpaseo/plugin/server";
import { readInstructions } from "./server/folders";
import { streamOpen } from "./shared/streams";

export default function contribute(server: PluginServerContext) {
  server.addHook("agent.open.before", async ({ request }) => streamOpen(request, readInstructions));
  return () => {};
}
