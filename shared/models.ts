import { draftModel } from "./draft";

export interface ThinkingOption {
  id: string;
  label: string;
  description?: string;
  isDefault?: boolean;
}

export interface CatalogModel {
  provider: string;
  providerLabel: string;
  id: string;
  /** Canonical provider-qualified id, e.g. "antigravity/gemini-4-neon". */
  qualifiedId: string;
  label: string;
  description?: string;
  aliases?: readonly string[];
  isDefault?: boolean;
  isSelectable?: boolean;
  legacy?: boolean;
  thinkingOptions: readonly ThinkingOption[];
  defaultThinkingOptionId?: string;
}

export interface CatalogMode {
  id: string;
  label?: string;
  isUnattended?: boolean;
}

export interface CatalogProvider {
  provider: string;
  label: string;
  status: string;
  enabled: boolean;
  error?: string;
  defaultModeId?: string | null;
  modes?: readonly CatalogMode[];
  models: readonly CatalogModel[];
}

export interface SnapshotModelLike {
  provider?: string;
  id: string;
  label?: string;
  description?: string;
  aliases?: readonly string[];
  isDefault?: boolean;
  isSelectable?: boolean;
  legacy?: boolean;
  thinkingOptions?: readonly ThinkingOption[];
  defaultThinkingOptionId?: string;
}

export interface SnapshotProviderLike {
  provider: string;
  status?: string;
  enabled?: boolean;
  error?: string;
  label?: string;
  defaultModeId?: string | null;
  modes?: readonly CatalogMode[];
  shownModels?: readonly string[];
  models?: readonly SnapshotModelLike[];
}

/** Structural slice of `paseo.providers` usable from both server handlers and client components. */
export interface ProviderSourceLike {
  snapshot?: () => Promise<{ entries?: readonly SnapshotProviderLike[] }>;
  waitForReady?: (options?: { timeoutMs?: number }) => Promise<{ entries?: readonly SnapshotProviderLike[] }>;
  listAvailable?: () => Promise<{ providers?: readonly { provider: string; available?: boolean; label?: string }[] }>;
  listModels?: (provider: string) => Promise<{ models?: readonly SnapshotModelLike[] }>;
}

export interface ResolvedAgentModel {
  provider: string;
  modelId: string;
  qualifiedId: string;
  thinkingOptionId?: string;
  modeId?: string;
}

/** Joins provider and model id as `provider/model`, avoiding double-prefixing if already qualified. */
export function qualifyModelId(provider: string, modelId: string): string {
  const prefix = `${provider}/`;
  return modelId.startsWith(prefix) ? modelId : `${prefix}${modelId}`;
}

/** Splits a provider-qualified id at its first slash so nested model ids (e.g. `openrouter/a/b`) survive intact. */
export function parseQualifiedModelId(value: string | null | undefined): { provider: string; modelId: string } | null {
  if (!value) return null;
  const trimmed = value.trim();
  const slash = trimmed.indexOf("/");
  if (slash <= 0 || slash === trimmed.length - 1) return null;
  return { provider: trimmed.slice(0, slash), modelId: trimmed.slice(slash + 1) };
}

export function providerDisplayLabel(provider: string, explicitLabel?: string): string {
  const cleaned = explicitLabel?.trim();
  if (cleaned) return cleaned;
  return provider ? provider.charAt(0).toUpperCase() + provider.slice(1) : provider;
}

/**
 * Normalizes Paseo's provider snapshot into enabled, ready providers with selectable deduplicated models.
 * Providers that are disabled, loading, errored, unavailable, or have no selectable models are omitted.
 */
export function catalogFromSnapshot(entries: readonly SnapshotProviderLike[]): CatalogProvider[] {
  const providers: CatalogProvider[] = [];
  const seenProviders = new Set<string>();
  for (const entry of entries) {
    if (!entry.provider || seenProviders.has(entry.provider)) continue;
    if (entry.enabled === false) continue;
    if (entry.status !== undefined && entry.status !== "ready") continue;
    const providerLabel = providerDisplayLabel(entry.provider, entry.label);
    const seenModels = new Set<string>();
    const models: CatalogModel[] = [];
    for (const raw of entry.models ?? []) {
      if (!raw.id || raw.isSelectable === false) continue;
      const qualifiedId = qualifyModelId(entry.provider, raw.id);
      if (seenModels.has(qualifiedId)) continue;
      seenModels.add(qualifiedId);
      models.push({
        provider: entry.provider,
        providerLabel,
        id: raw.id,
        qualifiedId,
        label: raw.label?.trim() || raw.id,
        description: raw.description,
        aliases: raw.aliases,
        isDefault: raw.isDefault,
        isSelectable: raw.isSelectable,
        legacy: raw.legacy,
        thinkingOptions: raw.thinkingOptions ? [...raw.thinkingOptions] : [],
        defaultThinkingOptionId: raw.defaultThinkingOptionId,
      });
    }
    if (models.length === 0) continue;
    seenProviders.add(entry.provider);
    providers.push({
      provider: entry.provider,
      label: providerLabel,
      status: entry.status ?? "ready",
      enabled: true,
      error: entry.error,
      defaultModeId: entry.defaultModeId,
      modes: entry.modes,
      models,
    });
  }
  return providers;
}

export function allCatalogModels(providers: readonly CatalogProvider[]): CatalogModel[] {
  return providers.flatMap((provider) => provider.models);
}

/**
 * Filters a provider catalog for UI pickers: omits legacy models unless `keepQualifiedId` currently
 * points to one, and drops providers left with no visible models.
 */
export function pickerCatalogProviders(
  providers: readonly CatalogProvider[],
  keepQualifiedId?: string | null,
): CatalogProvider[] {
  const result: CatalogProvider[] = [];
  for (const provider of providers) {
    const models = provider.models.filter((model) => !model.legacy || model.qualifiedId === keepQualifiedId);
    if (models.length > 0) result.push({ ...provider, models });
  }
  return result;
}

export function findCatalogModel(
  models: readonly CatalogModel[],
  value: string | null | undefined,
): CatalogModel | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const exact = models.find((model) => model.qualifiedId === trimmed);
  if (exact) return exact;
  const parsed = parseQualifiedModelId(trimmed);
  if (parsed) {
    return models.find(
      (model) =>
        model.provider === parsed.provider &&
        (model.id === parsed.modelId || model.aliases?.includes(parsed.modelId)),
    );
  }
  return models.find((model) => model.id === trimmed || model.aliases?.includes(trimmed));
}

export function defaultCatalogModel(providers: readonly CatalogProvider[]): { provider: CatalogProvider; model: CatalogModel } | null {
  for (const provider of providers) {
    const current = provider.models.filter((model) => !model.legacy);
    const chosen = current.find((model) => model.isDefault) ?? current[0] ?? provider.models.find((model) => model.isDefault) ?? provider.models[0];
    if (chosen) return { provider, model: chosen };
  }
  return null;
}

export function modelEffortOptions(
  models: readonly CatalogModel[],
  qualifiedModel: string | null,
  fallbackToDefault = true,
): ThinkingOption[] {
  if (qualifiedModel) {
    return [...(findCatalogModel(models, qualifiedModel)?.thinkingOptions ?? [])];
  }
  if (!fallbackToDefault) return [];
  const current = models.filter((model) => !model.legacy);
  const fallback = current.find((model) => model.isDefault) ?? current[0] ?? models[0];
  return [...(fallback?.thinkingOptions ?? [])];
}

export function keepValidEffort(
  models: readonly CatalogModel[],
  qualifiedModel: string | null,
  effort: string | null,
  fallbackToDefault = true,
): string | null {
  if (!effort) return null;
  return modelEffortOptions(models, qualifiedModel, fallbackToDefault).some((option) => option.id === effort)
    ? effort
    : null;
}

export function formatModelLabel(
  models: readonly CatalogModel[],
  value: string | null | undefined,
  options: { showProvider?: boolean } = {},
): string | null {
  if (!value) return null;
  const found = findCatalogModel(models, value);
  if (!found) return value;
  return options.showProvider === false ? found.label : `${found.providerLabel} / ${found.label}`;
}

/**
 * Picks a safe `modeId` for the target provider: uses `"auto"` / `"default"` only when the provider
 * declares that mode (or for legacy Claude fallback when modes are absent), otherwise falls back to
 * the provider's own `defaultModeId` or omits `modeId` so the daemon chooses.
 */
export function chooseModeId(
  provider: Pick<CatalogProvider, "provider" | "defaultModeId" | "modes">,
  role: "coordinator" | "draft",
): string | undefined {
  const wanted = role === "coordinator" ? "auto" : "default";
  if (provider.modes && provider.modes.length > 0) {
    if (provider.modes.some((mode) => mode.id === wanted)) return wanted;
    if (provider.defaultModeId) return provider.defaultModeId;
    return undefined;
  }
  return provider.provider === "claude" ? wanted : (provider.defaultModeId ?? undefined);
}

/**
 * Resolves the coordinator's provider, model, thinking effort, and mode from the live provider catalog.
 * When `configuredModel` is set it is respected strictly (returning null if unavailable instead of
 * silently switching providers); when unset, picks the first available provider's default model.
 */
export function pickCoordinatorModel(
  providers: readonly CatalogProvider[],
  configuredModel?: string | null,
  configuredThinking?: string | null,
): ResolvedAgentModel | null {
  const trimmedModel = configuredModel?.trim() || null;
  const trimmedThinking = configuredThinking?.trim() || null;
  if (trimmedModel) {
    const models = allCatalogModels(providers);
    const model = findCatalogModel(models, trimmedModel);
    if (!model) return null;
    const provider = providers.find((entry) => entry.provider === model.provider);
    if (!provider) return null;
    const thinkingOptionId = trimmedThinking
      ? model.thinkingOptions.length === 0 || model.thinkingOptions.some((option) => option.id === trimmedThinking)
        ? trimmedThinking
        : undefined
      : undefined;
    return {
      provider: provider.provider,
      modelId: model.id,
      qualifiedId: model.qualifiedId,
      ...(thinkingOptionId ? { thinkingOptionId } : {}),
      modeId: chooseModeId(provider, "coordinator"),
    };
  }
  const fallback = defaultCatalogModel(providers);
  if (!fallback) return null;
  const thinkingOptionId = trimmedThinking
    ? fallback.model.thinkingOptions.some((option) => option.id === trimmedThinking)
      ? trimmedThinking
      : undefined
    : undefined;
  return {
    provider: fallback.provider.provider,
    modelId: fallback.model.id,
    qualifiedId: fallback.model.qualifiedId,
    ...(thinkingOptionId ? { thinkingOptionId } : {}),
    modeId: chooseModeId(fallback.provider, "coordinator"),
  };
}

/**
 * Picks a deterministic model for AI stream drafting across any available provider.
 * Preserves Claude's current-Sonnet preference when Claude is the selected provider, and falls back
 * cleanly to the first usable non-Claude provider's default/first model when Claude is unavailable.
 */
export function pickDraftModel(providers: readonly CatalogProvider[]): ResolvedAgentModel | null {
  for (const provider of providers) {
    const model = draftModel(provider.models);
    if (!model) continue;
    return {
      provider: provider.provider,
      modelId: model.id,
      qualifiedId: model.qualifiedId,
      modeId: chooseModeId(provider, "draft"),
    };
  }
  return null;
}

/**
 * Loads the normalized provider catalog from Paseo. Uses `providers.snapshot()` (waiting briefly if
 * lazy provider discovery is still loading), backfills empty ready entries via `listModels`, and
 * degrades cleanly to `listAvailable` / `listModels("claude")` on legacy hosts or test fakes.
 */
export async function loadProviderCatalog(source: ProviderSourceLike): Promise<CatalogProvider[]> {
  if (typeof source.snapshot === "function") {
    let snap = await source.snapshot();
    const entries = snap.entries ?? [];
    const needsWait =
      entries.length === 0 ||
      entries.some((entry) => entry.enabled !== false && entry.status === "loading");
    if (needsWait && typeof source.waitForReady === "function") {
      try {
        snap = await source.waitForReady({ timeoutMs: 4_000 });
      } catch {
        // Keep the snapshot we already received if waitForReady times out.
      }
    }
    const rawEntries = snap.entries ?? [];
    const enriched = await Promise.all(
      rawEntries.map(async (entry) => {
        if (
          entry.enabled === false ||
          (entry.status !== undefined && entry.status !== "ready") ||
          (entry.models && entry.models.length > 0) ||
          typeof source.listModels !== "function"
        ) {
          return entry;
        }
        try {
          const listed = await source.listModels(entry.provider);
          return { ...entry, models: listed.models ?? [] };
        } catch {
          return entry;
        }
      }),
    );
    return catalogFromSnapshot(enriched);
  }

  if (typeof source.listAvailable === "function" && typeof source.listModels === "function") {
    const available = (await source.listAvailable()).providers ?? [];
    const entries = await Promise.all(
      available
        .filter((item) => item.available !== false)
        .map(async (item): Promise<SnapshotProviderLike> => {
          try {
            const listed = await source.listModels!(item.provider);
            return { provider: item.provider, label: item.label, status: "ready", enabled: true, models: listed.models ?? [] };
          } catch {
            return { provider: item.provider, label: item.label, status: "unavailable", enabled: true, models: [] };
          }
        }),
    );
    return catalogFromSnapshot(entries);
  }

  if (typeof source.listModels === "function") {
    try {
      const listed = await source.listModels("claude");
      return catalogFromSnapshot([{ provider: "claude", label: "Claude", status: "ready", enabled: true, models: listed.models ?? [] }]);
    } catch {
      return [];
    }
  }

  return [];
}
