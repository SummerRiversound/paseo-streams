import { type PluginScreenProps, usePaseo, useRpc, useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import {
  Modal,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  type SettingsInputHandle,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import {
  streamBringInRpc,
  streamPauseRpc,
  streamReadRpc,
  streamRestartRpc,
  streamResumeRpc,
  streamUpdateRpc,
  streamUsageRpc,
} from "../shared/rpc";
import { INSTRUCTIONS_LIMIT, streamTitle, threadEffortOptions } from "../shared/streams";
import { BringInPicker } from "./bring-in";
import { Press } from "./motion";
import { messages } from "./i18n";

type Styles = ReturnType<typeof makeStyles>;
type Patch = {
  title?: string;
  goal?: string;
  repos?: string[];
  threadModel?: string | null;
  threadThinking?: string | null;
  instructions?: string;
  memory?: string;
};

function makeStyles(theme: PluginTheme, compact: boolean) {
  return {
    screen: { flex: 1, backgroundColor: theme.colors.surface0 },
    body: { padding: compact ? 16 : 32, gap: 24, maxWidth: 760, width: "100%" as const, alignSelf: "center" as const },
    title: { color: theme.colors.foreground, fontSize: compact ? 22 : 26, fontWeight: "600" as const },
    editor: {
      minHeight: 160,
      padding: 12,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
      color: theme.colors.foreground,
      fontSize: 13,
      textAlignVertical: "top" as const,
    },
    footer: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, marginTop: 8 },
    count: { color: theme.colors.foregroundMuted, fontSize: 12, flex: 1 },
    over: { color: theme.colors.statusDanger },
    button: { minHeight: 32, paddingHorizontal: 12, borderRadius: 8, justifyContent: "center" as const },
    primary: { backgroundColor: theme.colors.accent },
    primaryText: { color: theme.colors.accentForeground, fontSize: 13, fontWeight: "600" as const },
    secondary: { backgroundColor: theme.colors.surface2 },
    secondaryText: { color: theme.colors.foreground, fontSize: 13 },
    hint: { color: theme.colors.foregroundMuted, fontSize: 13 },
    usageRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 12, paddingVertical: 6 },
    usageTitle: { flex: 1, color: theme.colors.foreground, fontSize: 13 },
    usageCost: { color: theme.colors.foreground, fontSize: 13, fontVariant: ["tabular-nums" as const] },
    error: { color: theme.colors.statusDanger, fontSize: 13 },
  };
}

/** A multi-line editor that shows Save changes and Discard while it differs from what is saved. */
function TextEditor(props: {
  saved: string;
  limit?: number;
  placeholder: string;
  placeholderTextColor: string;
  styles: Styles;
  saving: boolean;
  onSave: (text: string) => void;
}) {
  const { saved, limit, placeholder, placeholderTextColor, styles, saving, onSave } = props;
  const { t } = useTranslation(messages);
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const dirty = draft !== saved;
  const tooLong = limit !== undefined && draft.length > limit;
  return (
    <View>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        placeholder={placeholder}
        placeholderTextColor={placeholderTextColor}
        multiline
        style={styles.editor}
      />
      <View style={styles.footer}>
        <Text style={[styles.count, tooLong && styles.over]}>
          {limit ? `${draft.length.toLocaleString()} / ${limit.toLocaleString()}` : ""}
        </Text>
        {dirty ? (
          <>
            <Press accessibilityRole="button" style={[styles.button, styles.secondary]} onPress={() => setDraft(saved)}>
              <Text style={styles.secondaryText}>{t("settings.discard")}</Text>
            </Press>
            <Press
              accessibilityRole="button"
              accessibilityState={{ disabled: tooLong || saving }}
              disabled={tooLong || saving}
              style={[styles.button, styles.primary, (tooLong || saving) && { opacity: 0.5 }]}
              onPress={() => onSave(draft)}
            >
              <Text style={styles.primaryText}>{saving ? t("settings.saving") : t("settings.save")}</Text>
            </Press>
          </>
        ) : null}
      </View>
    </View>
  );
}

const dollars = (usd: number | null) => (usd === null ? "—" : `$${usd.toFixed(2)}`);

/** What each agent of the stream cost; an agent that reports no cost shows "—", never $0. */
function UsageSection({ name, styles }: { name: string; styles: Styles }) {
  const { t } = useTranslation(messages);
  const read = useRpc(streamUsageRpc);
  const usage = useQuery({ queryKey: ["streams", "usage", name], queryFn: () => read({ name }) });
  return (
    <SettingsSection title={t("usage.title")} info={t("usage.info")}>
      {usage.error ? <Text style={styles.error}>{t("usage.error", { message: usage.error.message })}</Text> : null}
      {usage.isPending ? <Text style={styles.hint}>{t("loading")}</Text> : null}
      {usage.data ? (
        <View>
          <View style={styles.usageRow}>
            <Text style={[styles.usageTitle, { fontWeight: "600" }]}>{t("usage.total")}</Text>
            <Text style={[styles.usageCost, { fontWeight: "600" }]}>{dollars(usage.data.totalUsd)}</Text>
          </View>
          {usage.data.unknown > 0 ? <Text style={styles.hint}>{t("usage.unknown", { count: usage.data.unknown })}</Text> : null}
          {usage.data.rows.map((row) => (
            <View key={row.id} style={styles.usageRow}>
              <Text style={styles.usageTitle} numberOfLines={1}>
                {row.role === "coordinator" ? t("coordinator") : (row.title ?? t("usage.untitled"))}
                {row.archived ? ` · ${t("usage.archived")}` : ""}
              </Text>
              <Text style={styles.usageCost}>{dollars(row.costUsd)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </SettingsSection>
  );
}

export function StreamSettingsScreen({ theme, layout, params }: PluginScreenProps) {
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const { t } = useTranslation(messages);
  const placeholderTextColor = theme.colors.foregroundMuted;
  const name = params.name ?? "";
  const read = useRpc(streamReadRpc);
  const update = useRpc(streamUpdateRpc);
  const paseo = usePaseo();
  const toast = useToast();
  const queryClient = useQueryClient();
  const stream = useQuery({
    queryKey: ["streams", "settings", name],
    queryFn: () => read({ name }),
    enabled: Boolean(name),
  });
  const models = useQuery({
    queryKey: ["streams", "claude-models"],
    queryFn: async () => (await paseo.providers.listModels("claude")).models ?? [],
  });
  const [goal, setGoal] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const titleInput = useRef<SettingsInputHandle>(null);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [bringingIn, setBringingIn] = useState(false);
  const bringIn = useRpc(streamBringInRpc);
  const pauseRpc = useRpc(streamPauseRpc);
  const resumeRpc = useRpc(streamResumeRpc);
  const pause = useMutation({
    mutationFn: (paused: boolean) => (paused ? resumeRpc({ name }) : pauseRpc({ name })),
    onSuccess: async (_result, paused) => {
      await queryClient.invalidateQueries({ queryKey: ["streams"] });
      toast.show(paused ? t("pause.resumed") : t("pause.paused"), { variant: "success" });
    },
    onError: (error) => toast.error(error.message),
  });
  const restartRpc = useRpc(streamRestartRpc);
  const restart = useMutation({
    mutationFn: () => restartRpc({ name }),
    onSuccess: async () => {
      setConfirmRestart(false);
      await queryClient.invalidateQueries({ queryKey: ["streams"] });
      toast.show(t("restart.done"), { variant: "success" });
    },
    onError: (error) => toast.error(error.message),
  });
  const save = useMutation({
    mutationFn: (patch: Patch) => update({ name, ...patch }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["streams"] });
      toast.show(t("settings.saved"), { variant: "success" });
    },
    onError: (error) => toast.error(error.message),
  });

  if (!name)
    return <Text style={[styles.hint, { padding: 24 }]}>{t("settings.noStream")}</Text>;
  if (stream.error) return <Text style={[styles.error, { padding: 24 }]}>{stream.error.message}</Text>;
  if (!stream.data) return <Text style={[styles.hint, { padding: 24 }]}>{t("loading")}</Text>;
  const { record, folder, instructions, memory } = stream.data;
  const modelOptions = [
    { label: t("settings.coordinatorChoose"), value: "" },
    ...(models.data ?? [])
      .filter((model) => !model.legacy)
      .map((model) => ({ label: model.label, value: `claude/${model.id}` })),
  ];
  const efforts = (threadModel: string | null) => threadEffortOptions(models.data ?? [], threadModel);
  const effortOptions = [
    { label: t("settings.coordinatorChoose"), value: "" },
    ...efforts(record.threadModel ?? null).map((option) => ({ label: option.label, value: option.id })),
  ];
  // A saved effort the newly chosen model does not offer would name an option create_agent rejects.
  const chooseModel = (value: string) => {
    const threadModel = value || null;
    const keepsEffort = !record.threadThinking || efforts(threadModel).some((option) => option.id === record.threadThinking);
    save.mutate(keepsEffort ? { threadModel } : { threadModel, threadThinking: null });
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
      <Text style={styles.title}>{t("settings.title", { name: streamTitle(record) })}</Text>

      <SettingsSection title={t("settings.general")}>
        <SettingsCard>
          <SettingsInput
            ref={titleInput}
            label={t("settings.name")}
            hint={t("settings.nameHint", { folder })}
            initialValue={streamTitle(record)}
            placeholder={record.name}
            onChangeText={setTitle}
          />
          {title !== null && title !== streamTitle(record) ? (
            <SettingsRow label="">
              <View style={styles.footer}>
                <Press
                  accessibilityRole="button"
                  style={[styles.button, styles.secondary]}
                  onPress={() => {
                    titleInput.current?.replaceText(streamTitle(record));
                    setTitle(null);
                  }}
                >
                  <Text style={styles.secondaryText}>{t("settings.discard")}</Text>
                </Press>
                <Press
                  accessibilityRole="button"
                  style={[styles.button, styles.primary]}
                  onPress={() => save.mutate({ title }, { onSuccess: () => setTitle(null) })}
                >
                  <Text style={styles.primaryText}>{t("settings.saveName")}</Text>
                </Press>
              </View>
            </SettingsRow>
          ) : null}
          <SettingsInput
            label={t("settings.goal")}
            hint={t("settings.goalHint")}
            initialValue={record.goal}
            placeholder={t("screen.goalPlaceholder")}
            onChangeText={setGoal}
          />
          {goal !== null && goal !== record.goal ? (
            <SettingsRow label="">
              <Press
                accessibilityRole="button"
                style={[styles.button, styles.primary]}
                onPress={() => save.mutate({ goal }, { onSuccess: () => setGoal(null) })}
              >
                <Text style={styles.primaryText}>{t("settings.saveGoal")}</Text>
              </Press>
            </SettingsRow>
          ) : null}
          <SettingsSelect
            label={t("settings.threads")}
            hint={t("settings.threadsHint")}
            value={record.threadModel ?? ""}
            options={modelOptions}
            onValueChange={chooseModel}
          />
          <SettingsSelect
            label={t("settings.threadEffort")}
            hint={t("settings.threadEffortHint")}
            value={record.threadThinking ?? ""}
            options={effortOptions}
            onValueChange={(value) => save.mutate({ threadThinking: value || null })}
          />
          <SettingsRow label={t("settings.coordinator")} hint={t("settings.coordinatorHint")} />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title={t("settings.instructions")}
        info={t("settings.instructionsInfo")}
      >
        <TextEditor
          saved={instructions ?? ""}
          limit={INSTRUCTIONS_LIMIT}
          placeholder={t("settings.instructionsPlaceholder")}
          placeholderTextColor={placeholderTextColor}
          styles={styles}
          saving={save.isPending}
          onSave={(text) => save.mutate({ instructions: text })}
        />
      </SettingsSection>

      <SettingsSection
        title={t("settings.memory")}
        info={t("settings.memoryInfo")}
      >
        <TextEditor
          saved={memory ?? ""}
          limit={INSTRUCTIONS_LIMIT}
          placeholder={t("settings.memoryPlaceholder")}
          placeholderTextColor={placeholderTextColor}
          styles={styles}
          saving={save.isPending}
          onSave={(text) => save.mutate({ memory: text })}
        />
      </SettingsSection>

      <SettingsSection
        title={t("settings.repositories")}
        info={t("settings.repositoriesInfo")}
      >
        <TextEditor
          saved={record.repos.join("\n")}
          placeholder={t("settings.repositoriesPlaceholder")}
          placeholderTextColor={placeholderTextColor}
          styles={styles}
          saving={save.isPending}
          onSave={(text) =>
            save.mutate({
              repos: text
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean),
            })
          }
        />
      </SettingsSection>

      <UsageSection name={name} styles={styles} />

      <SettingsSection title={t("settings.advanced")}>
        <SettingsCard>
          <SettingsAction
            label={t("bringIn.menu")}
            hint={t("bringIn.hint")}
            actionLabel={t("bringIn.choose")}
            onPress={() => setBringingIn(true)}
          />
          <SettingsAction
            label={record.pausedAt ? t("pause.resumeMenu") : t("pause.menu")}
            hint={record.pausedAt ? t("pause.resumeHint") : t("pause.hint")}
            actionLabel={record.pausedAt ? t("pause.resumeButton") : t("pause.button")}
            disabled={pause.isPending}
            onPress={() => pause.mutate(Boolean(record.pausedAt))}
          />
          {confirmRestart ? (
            <SettingsRow label={t("restart.title")} hint={t("restart.body")}>
              <View style={styles.footer}>
                <Press accessibilityRole="button" style={[styles.button, styles.secondary]} onPress={() => setConfirmRestart(false)}>
                  <Text style={styles.secondaryText}>{t("cancel")}</Text>
                </Press>
                <Press
                  accessibilityRole="button"
                  accessibilityState={{ disabled: restart.isPending }}
                  disabled={restart.isPending}
                  style={[styles.button, styles.primary, restart.isPending && { opacity: 0.5 }]}
                  onPress={() => restart.mutate()}
                >
                  <Text style={styles.primaryText}>{restart.isPending ? t("restart.busy") : t("restart.button")}</Text>
                </Press>
              </View>
            </SettingsRow>
          ) : (
            <SettingsAction
              label={t("restart.menu")}
              hint={t("restart.hint")}
              actionLabel={t("restart.button")}
              onPress={() => setConfirmRestart(true)}
            />
          )}
        </SettingsCard>
      </SettingsSection>
      <Modal title={t("bringIn.menu")} open={bringingIn} onOpenChange={setBringingIn}>
        <Modal.Content>
          <BringInPicker
            theme={theme}
            onBringIn={async (agentId) => {
              await bringIn({ name, agentId });
              toast.show(t("bringIn.done"), { variant: "success" });
            }}
            onClose={() => setBringingIn(false)}
          />
        </Modal.Content>
      </Modal>
    </ScrollView>
  );
}
