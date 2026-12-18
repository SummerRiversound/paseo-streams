import { usePaseo, useRpc, useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import {
  Modal,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  type SettingsInputHandle,
  SettingsRow,
  SettingsSection,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import {
  streamBringInRpc,
  streamPauseRpc,
  streamReadRpc,
  streamRestartRpc,
  streamResumeRpc,
  streamUpdateRpc,
  streamUsageRpc,
} from "../shared/rpc";
import { INSTRUCTIONS_LIMIT, streamTitle } from "../shared/streams";
import { BringInPicker } from "./bring-in";
import { formatCount, formatUsd } from "./format";
import { Press } from "./motion";
import { messages } from "./i18n";
import { PickerBody, PickerButtons, pickerListHeight } from "./pickers";
import { PathChip, PathPicker } from "./repo-picker";
import { ThreadModelRow } from "./thread-model-picker";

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

function makeStyles(theme: PluginTheme) {
  return {
    body: { gap: 24, maxWidth: 760, width: "100%" as const, paddingTop: 8 },
    editor: {
      minHeight: 160,
      // A memory of thousands of notes scrolls inside the box instead of stretching the screen.
      maxHeight: 360,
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
    goalRow: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
    goalLabel: { color: theme.colors.foreground, fontSize: 14 },
    goalHint: { color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 },
    goalBox: {
      minHeight: 72,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      color: theme.colors.foreground,
      fontSize: 13,
      lineHeight: 19,
      marginTop: 6,
      textAlignVertical: "top" as const,
    },
    chips: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6, alignItems: "center" as const },
    modalText: { color: theme.colors.foreground, fontSize: 14, lineHeight: 21 },
  };
}

/** A multi-line editor that shows Save changes and Discard while it differs from what is saved. */
function TextEditor(props: {
  saved: string;
  limit?: number;
  /** A line under the box in place of the count against a limit, given the text as typed. */
  note?: (text: string) => string;
  placeholder: string;
  placeholderTextColor: string;
  styles: Styles;
  saving: boolean;
  onSave: (text: string) => void;
}) {
  const { saved, limit, note, placeholder, placeholderTextColor, styles, saving, onSave } = props;
  const { t, locale } = useTranslation(messages);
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
          {note ? note(draft) : limit ? `${formatCount(draft.length, locale)} / ${formatCount(limit, locale)}` : ""}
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


/** What each agent of the stream cost; an agent that reports no cost shows "—", never $0. */
export function StreamUsage({ name, theme }: { name: string; theme: PluginTheme }) {
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t, locale } = useTranslation(messages);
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
            <Text style={[styles.usageCost, { fontWeight: "600" }]}>{formatUsd(usage.data.totalUsd, locale)}</Text>
          </View>
          {usage.data.unknown > 0 ? <Text style={styles.hint}>{t("usage.unknown", { count: usage.data.unknown })}</Text> : null}
          {usage.data.rows.map((row) => (
            <View key={row.id} style={styles.usageRow}>
              <Text style={styles.usageTitle} numberOfLines={1}>
                {row.role === "coordinator" ? t("coordinator") : (row.title ?? t("usage.untitled"))}
                {row.archived ? ` · ${t("usage.archived")}` : ""}
              </Text>
              <Text style={styles.usageCost}>{formatUsd(row.costUsd, locale)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </SettingsSection>
  );
}


/** Matches the server's cap on a stream's repositories. */
const MAX_REPOS = 20;

/** A stream's name, goal, thread model, instructions, memory, repositories and advanced actions. */
export function StreamSettings({ name, theme }: { name: string; theme: PluginTheme }) {
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t, locale } = useTranslation(messages);
  const placeholderTextColor = theme.colors.foregroundMuted;
  const { height } = useWindowDimensions();
  const read = useRpc(streamReadRpc);
  const update = useRpc(streamUpdateRpc);
  const paseo = usePaseo();
  const toast = useToast();
  const queryClient = useQueryClient();
  const stream = useQuery({
    queryKey: ["streams", "settings", name],
    queryFn: () => read({ name }),
  });
  const models = useQuery({
    queryKey: ["streams", "claude-models"],
    queryFn: async () => (await paseo.providers.listModels("claude")).models ?? [],
  });
  // Drafts of the General section; null means unchanged from what is saved.
  const [goal, setGoal] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const titleInput = useRef<SettingsInputHandle>(null);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [addingRepo, setAddingRepo] = useState(false);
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

  if (stream.error) return <Text style={styles.error}>{stream.error.message}</Text>;
  if (!stream.data) return <Text style={styles.hint}>{t("loading")}</Text>;
  const { record, folder, instructions, memory, missingRepos } = stream.data;
  const titleChanged = title !== null && title !== streamTitle(record);
  const goalChanged = goal !== null && goal !== record.goal;
  const discardGeneral = () => {
    titleInput.current?.replaceText(streamTitle(record));
    setTitle(null);
    setGoal(null);
  };
  const saveGeneral = () =>
    save.mutate(
      { ...(titleChanged ? { title: title ?? "" } : {}), ...(goalChanged ? { goal: goal ?? "" } : {}) },
      { onSuccess: () => (setTitle(null), setGoal(null)) },
    );

  return (
    <View style={styles.body}>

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
          <View style={styles.goalRow}>
            <Text style={styles.goalLabel}>{t("settings.goal")}</Text>
            <Text style={styles.goalHint}>{t("settings.goalHint")}</Text>
            <TextInput
              value={goal ?? record.goal}
              onChangeText={setGoal}
              multiline
              placeholder={t("screen.goalPlaceholder")}
              placeholderTextColor={placeholderTextColor}
              accessibilityLabel={t("settings.goal")}
              maxLength={500}
              style={styles.goalBox}
            />
          </View>
          {titleChanged || goalChanged ? (
            <SettingsRow label={t("settings.unsaved")}>
              <View style={styles.footer}>
                <Press accessibilityRole="button" style={[styles.button, styles.secondary]} onPress={discardGeneral}>
                  <Text style={styles.secondaryText}>{t("settings.discard")}</Text>
                </Press>
                <Press
                  accessibilityRole="button"
                  accessibilityState={{ disabled: save.isPending }}
                  disabled={save.isPending}
                  style={[styles.button, styles.primary, save.isPending && { opacity: 0.5 }]}
                  onPress={saveGeneral}
                >
                  <Text style={styles.primaryText}>{save.isPending ? t("settings.saving") : t("settings.save")}</Text>
                </Press>
              </View>
            </SettingsRow>
          ) : null}
          <ThreadModelRow
            theme={theme}
            models={models.data}
            modelsError={models.error}
            threadModel={record.threadModel ?? null}
            threadThinking={record.threadThinking ?? null}
            onApply={(patch) => save.mutate(patch)}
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
          note={(text) => `${t("settings.memoryCount", { chars: formatCount(text.length, locale) })} · ${t("settings.memoryNote")}`}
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
        <View style={styles.chips}>
          {record.repos.length === 0 ? <Text style={styles.hint}>{t("settings.repositoriesNone")}</Text> : null}
          {record.repos.map((path) => (
            <PathChip
              key={path}
              path={path}
              kind="repos"
              missing={missingRepos.includes(path)}
              theme={theme}
              onRemove={() => save.mutate({ repos: record.repos.filter((item) => item !== path) })}
            />
          ))}
          {record.repos.length < MAX_REPOS ? (
            <Press
              accessibilityRole="button"
              disabled={save.isPending}
              style={[styles.button, styles.secondary, { minHeight: 30 }]}
              onPress={() => setAddingRepo(true)}
            >
              <Text style={styles.secondaryText}>{t("dialog.addRepo")}</Text>
            </Press>
          ) : (
            <Text style={styles.hint}>{t("settings.repositoriesFull")}</Text>
          )}
        </View>
      </SettingsSection>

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
          <SettingsAction
            label={t("restart.menu")}
            hint={t("restart.hint")}
            actionLabel={t("restart.button")}
            onPress={() => setConfirmRestart(true)}
          />
        </SettingsCard>
      </SettingsSection>
      <Modal title={t("dialog.addRepoTitle")} open={addingRepo} onOpenChange={setAddingRepo}>
        <PickerBody
          c={theme.colors}
          scroll={false}
          footer={<PickerButtons c={theme.colors} cancel={t("cancel")} onCancel={() => setAddingRepo(false)} />}
        >
          <PathPicker
            mode="repos"
            theme={theme}
            taken={record.repos}
            bare
            maxHeight={pickerListHeight(height)}
            onPick={(path) => {
              setAddingRepo(false);
              save.mutate({ repos: [...record.repos, path] });
            }}
          />
        </PickerBody>
      </Modal>
      <Modal title={t("restart.title")} open={confirmRestart} onOpenChange={(next) => !restart.isPending && setConfirmRestart(next)}>
        <Modal.Content>
          <Text style={styles.modalText}>{t("restart.body")}</Text>
          <View style={[styles.footer, { justifyContent: "flex-end" }]}>
            <Press
              accessibilityRole="button"
              disabled={restart.isPending}
              style={[styles.button, styles.secondary]}
              onPress={() => setConfirmRestart(false)}
            >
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
        </Modal.Content>
      </Modal>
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
    </View>
  );
}
