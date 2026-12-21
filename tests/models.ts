/// <reference types="node" />
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { askDraftModel } from "../server/draft";
import { createStreamFolder, listStreams, updateStream, writeRecord } from "../server/folders";
import { createStream, restartStream } from "../server/streams";
import {
  type SnapshotProviderLike,
  allCatalogModels,
  catalogFromSnapshot,
  chooseModeId,
  findCatalogModel,
  formatModelLabel,
  keepValidEffort,
  loadProviderCatalog,
  modelEffortOptions,
  parseQualifiedModelId,
  pickCoordinatorModel,
  pickDraftModel,
  pickerCatalogProviders,
  qualifyModelId,
} from "../shared/models";
import { ROLE_LABEL, STREAM_LABEL, keptEffort, threadEffortOptions } from "../shared/streams";
import { fakePaseo } from "./fakes/paseo";

const ANTIGRAVITY_ONLY: SnapshotProviderLike[] = [
  {
    provider: "claude",
    label: "Claude",
    enabled: true,
    status: "unavailable",
    error: "CLI not logged in",
    models: [],
  },
  {
    provider: "disabled-provider",
    label: "Disabled",
    enabled: false,
    status: "ready",
    models: [{ id: "disabled-1", label: "Disabled 1", isDefault: true }],
  },
  {
    provider: "antigravity",
    label: "Antigravity",
    enabled: true,
    status: "ready",
    defaultModeId: "default",
    modes: [{ id: "default", label: "Default" }, { id: "auto", label: "Auto" }],
    models: [
      {
        id: "gemini-4-neon",
        label: "Gemini 4 Neon",
        isDefault: true,
        isSelectable: true,
        thinkingOptions: [
          { id: "low", label: "Low" },
          { id: "medium", label: "Medium" },
          { id: "high", label: "High" },
          { id: "xhigh", label: "Extra High" },
        ],
        defaultThinkingOptionId: "high",
      },
      {
        id: "gemini-4-flash",
        label: "Gemini 4 Flash",
        isSelectable: true,
        thinkingOptions: [{ id: "low", label: "Low" }],
      },
      {
        id: "hidden-internal",
        label: "Internal",
        isSelectable: false,
      },
      {
        id: "gemini-3-old",
        label: "Gemini 3 Old",
        legacy: true,
      },
    ],
  },
  {
    provider: "codex",
    label: "Codex",
    enabled: true,
    status: "ready",
    defaultModeId: "workspace-write",
    modes: [{ id: "workspace-write", label: "Workspace Write" }],
    models: [
      {
        id: "gpt-5-codex",
        label: "GPT-5 Codex",
        isDefault: true,
        thinkingOptions: [
          { id: "medium", label: "Medium" },
          { id: "high", label: "High" },
        ],
      },
    ],
  },
];

const root = () => mkdtempSync(join(tmpdir(), "streams-models-"));

test("qualifyModelId and parseQualifiedModelId handle nested slashes and avoid double-prefixing", () => {
  assert.equal(qualifyModelId("antigravity", "gemini-4-neon"), "antigravity/gemini-4-neon");
  assert.equal(qualifyModelId("antigravity", "antigravity/gemini-4-neon"), "antigravity/gemini-4-neon");
  assert.deepEqual(parseQualifiedModelId("antigravity/gemini-4-neon"), {
    provider: "antigravity",
    modelId: "gemini-4-neon",
  });
  assert.deepEqual(parseQualifiedModelId("openrouter/anthropic/claude-4"), {
    provider: "openrouter",
    modelId: "anthropic/claude-4",
  });
  assert.equal(parseQualifiedModelId("bare-id"), null);
  assert.equal(parseQualifiedModelId(null), null);
});

test("catalogFromSnapshot filters disabled, unavailable, and non-selectable models across providers", () => {
  const catalog = catalogFromSnapshot(ANTIGRAVITY_ONLY);
  assert.deepEqual(
    catalog.map((provider) => provider.provider),
    ["antigravity", "codex"],
  );
  assert.deepEqual(
    catalog[0]?.models.map((model) => model.qualifiedId),
    ["antigravity/gemini-4-neon", "antigravity/gemini-4-flash", "antigravity/gemini-3-old"],
  );
  assert.deepEqual(
    pickerCatalogProviders(catalog)[0]?.models.map((model) => model.qualifiedId),
    ["antigravity/gemini-4-neon", "antigravity/gemini-4-flash"],
  );
  // A saved legacy model remains visible when currently selected.
  assert.deepEqual(
    pickerCatalogProviders(catalog, "antigravity/gemini-3-old")[0]?.models.map((model) => model.qualifiedId),
    ["antigravity/gemini-4-neon", "antigravity/gemini-4-flash", "antigravity/gemini-3-old"],
  );
});

test("effort options and keepValidEffort work for Antigravity xhigh and any provider without claude prefix assumptions", () => {
  const catalog = catalogFromSnapshot(ANTIGRAVITY_ONLY);
  const models = allCatalogModels(catalog);

  assert.deepEqual(
    modelEffortOptions(models, "antigravity/gemini-4-neon").map((option) => option.id),
    ["low", "medium", "high", "xhigh"],
  );
  assert.equal(keepValidEffort(models, "antigravity/gemini-4-neon", "xhigh"), "xhigh");
  assert.equal(keepValidEffort(models, "antigravity/gemini-4-flash", "xhigh"), null);
  assert.equal(keepValidEffort(models, "codex/gpt-5-codex", "high"), "high");

  // shared/streams helpers also work with provider-qualified non-Claude models.
  assert.deepEqual(
    threadEffortOptions(models, "antigravity/gemini-4-neon").map((option) => option.id),
    ["low", "medium", "high", "xhigh"],
  );
  assert.equal(keptEffort(models, "antigravity/gemini-4-neon", "xhigh"), "xhigh");
  assert.equal(keptEffort(models, "codex/gpt-5-codex", "xhigh"), null);
});

test("formatModelLabel and findCatalogModel preserve unknown/unavailable saved models cleanly", () => {
  const models = allCatalogModels(catalogFromSnapshot(ANTIGRAVITY_ONLY));
  assert.equal(formatModelLabel(models, "antigravity/gemini-4-neon"), "Antigravity / Gemini 4 Neon");
  assert.equal(formatModelLabel(models, "claude/claude-opus-5-5"), "claude/claude-opus-5-5");
  assert.equal(findCatalogModel(models, "claude/claude-opus-5-5"), undefined);
});

test("chooseModeId respects provider declared modes instead of forcing claude-only mode ids", () => {
  const catalog = catalogFromSnapshot(ANTIGRAVITY_ONLY);
  assert.equal(chooseModeId(catalog[0]!, "coordinator"), "auto");
  assert.equal(chooseModeId(catalog[0]!, "draft"), "default");
  // Codex declares only workspace-write; falls back to its defaultModeId instead of "auto".
  assert.equal(chooseModeId(catalog[1]!, "coordinator"), "workspace-write");
  assert.equal(chooseModeId(catalog[1]!, "draft"), "workspace-write");
});

test("pickCoordinatorModel and pickDraftModel succeed when Claude is unavailable", () => {
  const catalog = catalogFromSnapshot(ANTIGRAVITY_ONLY);
  assert.deepEqual(pickCoordinatorModel(catalog), {
    provider: "antigravity",
    modelId: "gemini-4-neon",
    qualifiedId: "antigravity/gemini-4-neon",
    modeId: "auto",
  });
  assert.deepEqual(pickCoordinatorModel(catalog, "antigravity/gemini-4-neon", "xhigh"), {
    provider: "antigravity",
    modelId: "gemini-4-neon",
    qualifiedId: "antigravity/gemini-4-neon",
    thinkingOptionId: "xhigh",
    modeId: "auto",
  });
  // Explicit unavailable model returns null rather than silently overriding to another provider.
  assert.equal(pickCoordinatorModel(catalog, "claude/claude-opus-5-5", "high"), null);
  assert.deepEqual(pickDraftModel(catalog), {
    provider: "antigravity",
    modelId: "gemini-4-neon",
    qualifiedId: "antigravity/gemini-4-neon",
    modeId: "default",
  });
});

test("loadProviderCatalog backfills ready providers with empty snapshot models via listModels without failing on errors", async () => {
  const catalog = await loadProviderCatalog({
    snapshot: async () => ({
      entries: [
        { provider: "broken", status: "ready", enabled: true, models: [] },
        { provider: "antigravity", label: "Antigravity", status: "ready", enabled: true, models: [] },
      ],
    }),
    listModels: async (provider) => {
      if (provider === "broken") throw new Error("provider crashed");
      return {
        models: [
          {
            id: "gemini-4-neon",
            label: "Gemini 4 Neon",
            isDefault: true,
            thinkingOptions: [{ id: "xhigh", label: "Extra High" }],
          },
        ],
      };
    },
  });
  assert.deepEqual(
    catalog.map((entry) => [entry.provider, entry.models.map((model) => model.qualifiedId)]),
    [["antigravity", ["antigravity/gemini-4-neon"]]],
  );
});

test("createStream, restartStream, and askDraftModel work on an Antigravity-only host with xhigh effort", async () => {
  const base = root();
  const { created, context } = fakePaseo([], [], {
    providersSnapshot: ANTIGRAVITY_ONLY,
    finish: { status: "idle", lastMessage: '{"title":"T","goal":"G","instructions":"","repos":[]}', error: null },
  });

  // 1. Create stream with explicit antigravity/gemini-4-neon + xhigh
  const record = await createStream(
    {
      name: "neon-stream",
      title: "Neon Stream",
      goal: "Coordinate tasks",
      repos: [],
      coordinatorModel: "antigravity/gemini-4-neon",
      coordinatorThinking: "xhigh",
    },
    context,
    base,
  );
  assert.equal(record.coordinatorModel, "antigravity/gemini-4-neon");
  assert.equal(record.coordinatorThinking, "xhigh");
  assert.equal(created[0]?.config.provider, "antigravity/gemini-4-neon");
  assert.equal(created[0]?.config.thinkingOptionId, "xhigh");

  // 2. Restart uses saved coordinatorModel and coordinatorThinking
  const restarted = await restartStream({ name: "neon-stream" }, context, base);
  assert.equal(restarted.coordinatorModel, "antigravity/gemini-4-neon");
  assert.equal(created[1]?.config.provider, "antigravity/gemini-4-neon");
  assert.equal(created[1]?.config.thinkingOptionId, "xhigh");

  // 3. AI draft works on non-Claude provider
  const draftAnswer = await askDraftModel(context.paseo, "draft prompt", { root: base, timeoutMs: 1000 });
  assert.match(draftAnswer, /"title":"T"/);
  assert.equal(created[2]?.config.provider, "antigravity/gemini-4-neon");
});

test("updating coordinatorModel in settings persists in stream.json and takes effect on restart without overwriting saved claude settings", async () => {
  const base = root();
  const initial = createStreamFolder(base, { name: "legacy", goal: "", repos: [] });
  writeRecord(base, {
    ...initial,
    workspaceId: "ws-1",
    coordinatorId: "c-1",
    threadModel: "claude/claude-sonnet-5-5",
  });

  // Updating coordinatorModel leaves threadModel untouched.
  updateStream(base, "legacy", { coordinatorModel: "antigravity/gemini-4-neon", coordinatorThinking: "xhigh" });
  const [saved] = listStreams(base);
  assert.equal(saved?.coordinatorModel, "antigravity/gemini-4-neon");
  assert.equal(saved?.coordinatorThinking, "xhigh");
  assert.equal(saved?.threadModel, "claude/claude-sonnet-5-5");

  const { created, context } = fakePaseo(
    [{ id: "c-1", workspaceId: "ws-1", labels: { [STREAM_LABEL]: "legacy", [ROLE_LABEL]: "coordinator" } }],
    [],
    { providersSnapshot: ANTIGRAVITY_ONLY },
  );
  await restartStream({ name: "legacy" }, context, base);
  assert.equal(created[0]?.config.provider, "antigravity/gemini-4-neon");
  assert.equal(created[0]?.config.thinkingOptionId, "xhigh");
});
