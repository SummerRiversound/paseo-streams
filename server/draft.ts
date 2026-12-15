import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type AiDraft, aiDraftPrompt, draftModel, parseAiDraft } from "../shared/draft";
import type { streamDraftRpc } from "../shared/rpc";
import { ROLE_LABEL } from "../shared/streams";
import { STREAMS_ROOT } from "./folders";

type Paseo = PluginHandlerContext["paseo"];
/** Sends one prompt to a model and returns its final answer; tests pass a fake. */
export type Ask = (paseo: Paseo, prompt: string) => Promise<string>;

const DRAFT_TIMEOUT_MS = 60_000;

/**
 * Plugins have no direct model call, so a draft is one turn of a short-lived Claude agent. It is a
 * background agent (out of Paseo's lists, tabs and notifications) in a folder of its own under
 * ~/Streams/.drafts, so its background workspace holds only it and is archived whole once it answers,
 * times out or fails; archiving only the agent would make Paseo open a fresh one in that workspace.
 * It runs in "Always Ask" mode, so a tool call stops it on a permission prompt instead of running.
 */
export async function askClaude(
  paseo: Paseo,
  prompt: string,
  { root = STREAMS_ROOT, timeoutMs = DRAFT_TIMEOUT_MS }: { root?: string; timeoutMs?: number } = {},
): Promise<string> {
  const model = draftModel((await paseo.providers.listModels("claude")).models ?? []);
  if (!model) throw new Error("Paseo lists no Claude model to draft with.");
  const cwd = join(root, ".drafts", randomUUID());
  mkdirSync(cwd, { recursive: true });
  let agent: Awaited<ReturnType<Paseo["agents"]["create"]>> | undefined;
  try {
    agent = await paseo.agents.create({
      config: { provider: `claude/${model.id}`, modeId: "default" },
      cwd,
      title: "Streams · new stream draft",
      background: true,
      labels: { [ROLE_LABEL]: "draft" },
      prompt,
    });
    const result = await agent.waitForFinish(timeoutMs);
    if (result.status === "timeout") throw new Error("The draft took longer than a minute.");
    if (result.status !== "idle") throw new Error(`The draft stopped (${result.error ?? result.status}).`);
    if (!result.lastMessage) throw new Error("The draft came back empty.");
    return result.lastMessage;
  } finally {
    if (agent) {
      // Archiving the workspace interrupts an agent still running after a timeout.
      const workspaceId = agent.workspaceId ?? (await agent.refresh().catch(() => null))?.agent.workspaceId;
      await (workspaceId ? paseo.workspaces.ref(workspaceId).archive() : agent.archive()).catch((error: unknown) =>
        console.error(`Archiving the draft agent ${agent?.id} failed.`, error),
      );
    }
    rmSync(cwd, { recursive: true, force: true });
  }
}

/** streams.draft: asks the AI for a draft and returns only what passes validation against the offered repositories. */
export async function draftStream(
  { prompt, candidates }: RpcInput<typeof streamDraftRpc>,
  { paseo }: PluginHandlerContext,
  ask: Ask = askClaude,
): Promise<AiDraft> {
  return parseAiDraft(await ask(paseo, aiDraftPrompt(prompt, candidates)), candidates);
}
