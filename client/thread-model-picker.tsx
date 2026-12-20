import { usePaseo, useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Modal, ProviderIcon, TextInput } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import {
  type CatalogProvider,
  allCatalogModels,
  defaultCatalogModel,
  findCatalogModel,
  formatModelLabel,
  keepValidEffort,
  loadProviderCatalog,
  modelEffortOptions,
  pickerCatalogProviders,
} from "../shared/models";
import { messages } from "./i18n";
import { Press } from "./motion";
import { Choice, OpenRow, PickerBody, PickerButtons } from "./pickers";

/** Loads all enabled, ready providers and their selectable models from Paseo's provider snapshot. */
export function useProviderCatalog() {
  const paseo = usePaseo();
  return useQuery({
    queryKey: ["streams", "provider-catalog"],
    queryFn: () => loadProviderCatalog(paseo.providers),
  });
}

export interface ModelPickerModalProps {
  theme: PluginTheme;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  providers: readonly CatalogProvider[] | undefined;
  providersError: Error | null;
  model: string | null;
  thinking: string | null;
  defaultChoiceLabel: string;
  defaultChoiceHint: string;
  autoEffortLabel: string;
  /** When true, selecting the default/auto model still offers the fallback default model's effort levels. */
  fallbackEffortWhenUnset?: boolean;
  onApply: (next: { model: string | null; thinking: string | null }) => void;
}

/**
 * Provider-neutral model and effort picker modal grouped by provider, with search filtering for long
 * catalogs and preserved display of any saved model unavailable on the current host.
 */
export function ModelPickerModal(props: ModelPickerModalProps) {
  const {
    theme,
    open,
    onOpenChange,
    title: modalTitle,
    providers,
    providersError,
    model,
    thinking,
    defaultChoiceLabel,
    defaultChoiceHint,
    autoEffortLabel,
    fallbackEffortWhenUnset = true,
    onApply,
  } = props;
  const c = theme.colors;
  const { t } = useTranslation(messages);
  const [picked, setPicked] = useState<string | null>(model);
  const [effort, setEffort] = useState<string | null>(thinking);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!open) return;
    setPicked(model);
    setEffort(thinking);
    setSearch("");
  }, [open, model, thinking]);

  const allModels = useMemo(() => allCatalogModels(providers ?? []), [providers]);
  const visibleProviders = useMemo(
    () => pickerCatalogProviders(providers ?? [], picked),
    [providers, picked],
  );
  const needle = search.trim().toLowerCase();
  const filteredProviders = useMemo(() => {
    if (!needle) return visibleProviders;
    return visibleProviders
      .map((provider) => ({
        ...provider,
        models: provider.models.filter((item) => {
          const haystack = `${provider.label} ${provider.provider} ${item.label} ${item.id} ${item.qualifiedId} ${item.description ?? ""}`.toLowerCase();
          return haystack.includes(needle);
        }),
      }))
      .filter((provider) => provider.models.length > 0);
  }, [visibleProviders, needle]);

  const showSearch = allModels.length > 6 || visibleProviders.length > 1;
  const savedUnavailable = Boolean(picked && providers !== undefined && !findCatalogModel(allModels, picked));

  const pick = (value: string | null) => {
    setPicked(value);
    setEffort((current) => keepValidEffort(allModels, value, current, fallbackEffortWhenUnset));
  };

  const efforts = modelEffortOptions(allModels, picked, fallbackEffortWhenUnset);
  const titleText = (text: string) => <Text style={{ color: c.foreground, fontSize: 13, fontWeight: "600" }}>{text}</Text>;
  const lineText = (text: string, color = c.foregroundMuted) => (
    <Text style={{ color, fontSize: 12, lineHeight: 17 }}>{text}</Text>
  );

  const levels =
    efforts.length > 0 ? (
      <View style={{ gap: 6 }}>
        <Text style={{ color: c.foreground, fontSize: 12, fontWeight: "600" }}>{t("settings.effort")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {[{ id: "", label: autoEffortLabel }, ...efforts].map((option) => {
            const on = (effort ?? "") === option.id;
            return (
              <Press
                key={option.id || "auto"}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setEffort(option.id || null)}
                style={{
                  minHeight: 30,
                  justifyContent: "center",
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? c.surface2 : "transparent",
                }}
              >
                <Text style={{ color: c.foreground, fontSize: 12 }}>{option.label}</Text>
              </Press>
            );
          })}
        </View>
      </View>
    ) : null;

  return (
    <Modal title={modalTitle} open={open} onOpenChange={onOpenChange}>
      <PickerBody
        c={c}
        footer={
          <>
            {levels}
            <PickerButtons
              c={c}
              cancel={t("cancel")}
              apply={t("settings.apply")}
              onCancel={() => onOpenChange(false)}
              disabled={providers === undefined && !providersError}
              onApply={() => {
                onApply({ model: picked, thinking: effort });
                onOpenChange(false);
              }}
            />
          </>
        }
      >
        {showSearch ? (
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t("settings.modelsSearch")}
            placeholderTextColor={c.foregroundMuted}
            accessibilityLabel={t("settings.modelsSearch")}
            style={{
              minHeight: 34,
              paddingHorizontal: 10,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface0,
              color: c.foreground,
              fontSize: 13,
            }}
          />
        ) : null}

        {!needle ? (
          <Choice c={c} on={picked === null} onPress={() => pick(null)}>
            {titleText(defaultChoiceLabel)}
            {lineText(defaultChoiceHint)}
          </Choice>
        ) : null}

        {savedUnavailable && picked ? (
          <Choice c={c} on onPress={() => pick(picked)}>
            {titleText(picked)}
            {lineText(t("settings.modelUnavailable"), c.statusWarning)}
          </Choice>
        ) : null}

        {providersError ? lineText(t("settings.modelsError", { message: providersError.message }), c.statusDanger) : null}
        {providers === undefined && !providersError ? lineText(t("loading")) : null}
        {providers !== undefined && !providersError && visibleProviders.length === 0
          ? lineText(t("settings.modelsEmpty"))
          : null}
        {needle && filteredProviders.length === 0 ? lineText(t("dialog.noMatch")) : null}

        {filteredProviders.map((provider) => (
          <View key={provider.provider} style={{ gap: 4, marginTop: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 4, paddingVertical: 2 }}>
              <ProviderIcon provider={provider.provider} size={14} color={c.foregroundMuted} />
              <Text style={{ color: c.foregroundMuted, fontSize: 12, fontWeight: "600", flex: 1 }} numberOfLines={1}>
                {provider.label}
              </Text>
              <Text style={{ color: c.foregroundMuted, fontSize: 11, fontVariant: ["tabular-nums"] }}>
                {provider.models.length}
              </Text>
            </View>
            {provider.models.map((item) => {
              const subtitle = item.description
                ? `${item.qualifiedId} · ${item.description}`
                : item.qualifiedId;
              return (
                <Choice
                  key={item.qualifiedId}
                  c={c}
                  on={picked === item.qualifiedId}
                  onPress={() => pick(item.qualifiedId)}
                >
                  {titleText(item.label)}
                  {lineText(subtitle)}
                </Choice>
              );
            })}
          </View>
        ))}
      </PickerBody>
    </Modal>
  );
}

/** Formats the current model + effort display summary for settings rows and dialog selectors. */
export function summarizeModelSelection(
  providers: readonly CatalogProvider[] | undefined,
  model: string | null,
  thinking: string | null,
  unsetLabel: string,
): string {
  const allModels = allCatalogModels(providers ?? []);
  const modelText = formatModelLabel(allModels, model) ?? unsetLabel;
  const effortText = thinking
    ? (modelEffortOptions(allModels, model).find((option) => option.id === thinking)?.label ?? thinking)
    : null;
  return [modelText, effortText].filter(Boolean).join(" · ");
}

/**
 * The model and effort new threads start on, as one row naming both. Lists every enabled available
 * provider grouped by provider, with effort options kept in sync with the picked model.
 */
export function ThreadModelRow(props: {
  theme: PluginTheme;
  providers: readonly CatalogProvider[] | undefined;
  providersError: Error | null;
  threadModel: string | null;
  threadThinking: string | null;
  onApply: (patch: { threadModel: string | null; threadThinking: string | null }) => void;
}) {
  const { theme, providers, providersError, threadModel, threadThinking, onApply } = props;
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  const now = summarizeModelSelection(providers, threadModel, threadThinking, t("settings.coordinatorChoose"));

  return (
    <>
      <OpenRow
        c={theme.colors}
        label={t("settings.threads")}
        hint={t("settings.threadsHint")}
        now={now}
        onPress={() => setOpen(true)}
      />
      <ModelPickerModal
        theme={theme}
        open={open}
        onOpenChange={setOpen}
        title={t("settings.threads")}
        providers={providers}
        providersError={providersError}
        model={threadModel}
        thinking={threadThinking}
        defaultChoiceLabel={t("settings.coordinatorChoose")}
        defaultChoiceHint={t("settings.coordinatorChooseHint")}
        autoEffortLabel={t("settings.coordinatorChoose")}
        onApply={({ model, thinking }) => onApply({ threadModel: model, threadThinking: thinking })}
      />
    </>
  );
}

/**
 * The model and effort the stream's coordinator starts on. Stored as provider-qualified `provider/model`;
 * changes take effect the next time the coordinator starts or restarts.
 */
export function CoordinatorModelRow(props: {
  theme: PluginTheme;
  providers: readonly CatalogProvider[] | undefined;
  providersError: Error | null;
  coordinatorModel: string | null;
  coordinatorThinking: string | null;
  onApply: (patch: { coordinatorModel: string | null; coordinatorThinking: string | null }) => void;
}) {
  const { theme, providers, providersError, coordinatorModel, coordinatorThinking, onApply } = props;
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  const fallback = providers ? defaultCatalogModel(providers) : null;
  const unsetLabel = fallback
    ? t("settings.coordinatorAutoWithModel", { model: `${fallback.provider.label} / ${fallback.model.label}` })
    : t("settings.coordinatorAuto");
  const now = summarizeModelSelection(providers, coordinatorModel, coordinatorThinking, unsetLabel);

  return (
    <>
      <OpenRow
        c={theme.colors}
        label={t("settings.coordinatorModel")}
        hint={t("settings.coordinatorModelHint")}
        now={now}
        onPress={() => setOpen(true)}
      />
      <ModelPickerModal
        theme={theme}
        open={open}
        onOpenChange={setOpen}
        title={t("settings.coordinatorModel")}
        providers={providers}
        providersError={providersError}
        model={coordinatorModel}
        thinking={coordinatorThinking}
        defaultChoiceLabel={t("settings.coordinatorAuto")}
        defaultChoiceHint={
          fallback
            ? t("settings.coordinatorAutoHintWithModel", { model: `${fallback.provider.label} / ${fallback.model.label}` })
            : t("settings.coordinatorAutoHint")
        }
        autoEffortLabel={t("settings.effortDefault")}
        onApply={({ model, thinking }) => onApply({ coordinatorModel: model, coordinatorThinking: thinking })}
      />
    </>
  );
}
