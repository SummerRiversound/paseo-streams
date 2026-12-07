import type { PluginServerContext } from "@getpaseo/plugin/server";
import { coordinatorOpen } from "./shared/streams";

export default function contribute(server: PluginServerContext) {
  server.addHook("agent.open.before", async ({ request }) => coordinatorOpen(request));
  return () => {};
}
