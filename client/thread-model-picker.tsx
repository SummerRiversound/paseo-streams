import { useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Modal } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { type ModelLike, keptEffort, threadEffortOptions } from "../shared/streams";
import { messages } from "./i18n";
import { Press } from "./motion";
import { Choice, OpenRow, PickerBody, PickerButtons } from "./pickers";

type Model = ModelLike & { label: string; description?: string; legacy?: boolean };

/**
 * The model and effort new threads start on, as one row naming both. Its picker lists "Let the coordinator choose"
 * and each current Claude model with its one line; the picked model's efforts and Apply stay pinned below the list.
 * Apply saves both at once.
 */
export function ThreadModelRow(props: {
  theme: PluginTheme;
  models: readonly Model[] | undefined;
  modelsError: Error | null;
  threadModel: string | null;
  threadThinking: string | null;
  onApply: (patch: { threadModel: string | null; threadThinking: string | null }) => void;
}) {
  const { theme, models, modelsError, threadModel, threadThinking, onApply } = props;
  const c = theme.colors;
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(threadModel);
  const [effort, setEffort] = useState<string | null>(threadThinking);
  useEffect(() => {
    if (!open) return;
    setPicked(threadModel);
    setEffort(threadThinking);
  }, [open, threadModel, threadThinking]);
  const list = (models ?? []).filter((model) => !model.legacy);
  const labelOf = (value: string | null) => {
    const id = value?.replace(/^claude\//, "");
    return id ? (models?.find((model) => model.id === id)?.label ?? id) : t("settings.coordinatorChoose");
  };
  const effortLabel = (value: string | null) =>
    value ? (threadEffortOptions(models ?? [], threadModel).find((option) => option.id === value)?.label ?? value) : null;
  const now = [labelOf(threadModel), effortLabel(threadThinking)].filter(Boolean).join(" · ");
  const pick = (value: string | null) => {
    setPicked(value);
    setEffort((current) => keptEffort(models ?? [], value, current));
  };
  const efforts = threadEffortOptions(models ?? [], picked);
  const title = (text: string) => <Text style={{ color: c.foreground, fontSize: 13, fontWeight: "600" }}>{text}</Text>;
  const line = (text: string, color = c.foregroundMuted) => <Text style={{ color, fontSize: 12, lineHeight: 17 }}>{text}</Text>;
  const levels =
    efforts.length > 0 ? (
      <View style={{ gap: 6 }}>
        <Text style={{ color: c.foreground, fontSize: 12, fontWeight: "600" }}>{t("settings.effort")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {[{ id: "", label: t("settings.coordinatorChoose") }, ...efforts].map((option) => {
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
    <>
      <OpenRow c={c} label={t("settings.threads")} hint={t("settings.threadsHint")} now={now} onPress={() => setOpen(true)} />
      <Modal title={t("settings.threads")} open={open} onOpenChange={(next) => setOpen(next)}>
        <PickerBody
          c={c}
          footer={
            <>
              {levels}
              <PickerButtons
                c={c}
                cancel={t("cancel")}
                apply={t("settings.apply")}
                onCancel={() => setOpen(false)}
                disabled={models === undefined}
                onApply={() => {
                  onApply({ threadModel: picked, threadThinking: effort });
                  setOpen(false);
                }}
              />
            </>
          }
        >
          <Choice c={c} on={picked === null} onPress={() => pick(null)}>
            {title(t("settings.coordinatorChoose"))}
            {line(t("settings.coordinatorChooseHint"))}
          </Choice>
          {modelsError ? line(t("settings.modelsError", { message: modelsError.message }), c.statusDanger) : null}
          {models === undefined && !modelsError ? line(t("loading")) : null}
          {list.map((model) => (
            <Choice key={model.id} c={c} on={picked === `claude/${model.id}`} onPress={() => pick(`claude/${model.id}`)}>
              {title(model.label)}
              {model.description ? line(model.description) : null}
            </Choice>
          ))}
        </PickerBody>
      </Modal>
    </>
  );
}
