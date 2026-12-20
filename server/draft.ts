import type { RpcInput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type AiDraft, aiDraftPrompt, parseAiDraft } from "../shared/draft";
import { loadProviderCatalog, pickDraftModel } from "../shared/models";
import type { streamDraftRpc } from "../shared/rpc";
import { ROLE_LABEL } from "../shared/streams";
import { STREAMS_ROOT } from "./folders";

type Paseo = PluginHandlerContext["paseo"];
/** Sends one prompt to a model and returns its final answer; tests pass a fake. */
export type Ask = (paseo: Paseo, prompt: string) => Promise<string>;

const DRAFT_TIMEOUT_MS = 60_000;

/**
 * Plugins have no direct model call, so a draft is one turn of a short-lived background agent on the
 * first usable provider. It runs in a folder of its own under ~/Streams/.drafts, so its background
 * workspace holds only it and is archived whole once it answers, times out or fails; archiving only
 * the agent would make Paseo open a fresh one in that workspace.
 */
export async function askDraftModel(
  paseo: Paseo,
  prompt: string,
  { root = STREAMS_ROOT, timeoutMs = DRAFT_TIMEOUT_MS }: { root?: string; timeoutMs?: number } = {},
): Promise<string> {
  const catalog = await loadProviderCatalog(paseo.providers);
  const chosen = pickDraftModel(catalog);
  if (!chosen) throw new Error("Paseo lists no available model to draft with.");
  const cwd = join(root, ".drafts", randomUUID());
  mkdirSync(cwd, { recursive: true });
  let agent: Awaited<ReturnType<Paseo["agents"]["create"]>> | undefined;
  try {
    agent = await paseo.agents.create({
      config: {
        provider: chosen.qualifiedId,
        ...(chosen.modeId ? { modeId: chosen.modeId } : {}),
      },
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

/** Compatibility alias retained for existing callers and tests. */
export const askClaude = askDraftModel;

/** streams.draft: asks the AI for a draft and returns only what passes validation against the offered repositories. */
export async function draftStream(
  { prompt, candidates }: RpcInput<typeof streamDraftRpc>,
  { paseo }: PluginHandlerContext,
  ask: Ask = askDraftModel,
): Promise<AiDraft> {
  return parseAiDraft(await ask(paseo, aiDraftPrompt(prompt, candidates)), candidates);
}
