import { useRpc, useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import {
  Icon,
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
import { type ComponentProps, useEffect, useMemo, useRef, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import {
  streamBringInRpc,
  streamPauseRpc,
  streamReadRpc,
  streamRestartRpc,
  streamResumeRpc,
  streamUpdateRpc,
} from "../shared/rpc";
import { INSTRUCTIONS_LIMIT, streamTitle } from "../shared/streams";
import { BringInPicker } from "./bring-in";
import { countTone, formatCount } from "./format";
import { EmptyNote, TAB_BODY_MAX_WIDTH } from "./list-parts";
import { Press } from "./motion";
import { messages } from "./i18n";
import { PickerBody, PickerButtons, pickerListHeight } from "./pickers";
import { PathPicker, RepoRow } from "./repo-picker";
import { CoordinatorModelRow, ThreadModelRow, useProviderCatalog } from "./thread-model-picker";

type Styles = ReturnType<typeof makeStyles>;
type Patch = {
  title?: string;
  goal?: string;
  repos?: string[];
  coordinatorModel?: string | null;
  coordinatorThinking?: string | null;
  threadModel?: string | null;
  threadThinking?: string | null;
  instructions?: string;
  memory?: string;
};

function makeStyles(theme: PluginTheme) {
  const c = theme.colors;
  return {
    body: { gap: 24, maxWidth: TAB_BODY_MAX_WIDTH, width: "100%" as const, paddingTop: 8 },
    /** A borderless text box inside a card; its 1px line shows only while it has focus. */
    field: {
      paddingHorizontal: 8,
      paddingVertical: 6,
      marginHorizontal: -8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: "transparent",
      color: c.foreground,
      fontSize: 13,
      lineHeight: 19,
      textAlignVertical: "top" as const,
    },
    focused: { borderColor: c.border },
    block: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
    blockHead: { flexDirection: "row" as const, alignItems: "flex-start" as const, gap: 12 },
    description: { flex: 1, color: c.foregroundMuted, fontSize: 13, lineHeight: 19 },
    count: { color: c.foregroundMuted, fontSize: 12, lineHeight: 19, fontVariant: ["tabular-nums" as const] },
    actions: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
    footer: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, marginTop: 8 },
    button: { minHeight: 32, paddingHorizontal: 12, borderRadius: 8, justifyContent: "center" as const },
    plain: { height: 28, paddingHorizontal: 10, borderRadius: 8, justifyContent: "center" as const, backgroundColor: c.surface2 },
    textButton: { minHeight: 28, justifyContent: "center" as const },
    mutedText: { color: c.foregroundMuted, fontSize: 13 },
    danger: { backgroundColor: c.statusDanger },
    dangerText: { color: c.accentForeground, fontSize: 13, fontWeight: "600" as const },
    secondary: { backgroundColor: c.surface2 },
    secondaryText: { color: c.foreground, fontSize: 13 },
    hint: { color: c.foregroundMuted, fontSize: 13 },
    usageRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 12, paddingVertical: 6 },
    usageTitle: { flex: 1, color: c.foreground, fontSize: 13 },
    usageCost: { color: c.foreground, fontSize: 13, fontVariant: ["tabular-nums" as const] },
    error: { color: c.statusDanger, fontSize: 13 },
    modalText: { color: c.foreground, fontSize: 14, lineHeight: 21 },
  };
}

/** A multi-line text box with no frame of its own; a 1px `border` line appears while it has focus. */
function Field({ styles, style, ...props }: ComponentProps<typeof TextInput> & { styles: Styles }) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      {...props}
      multiline
      onFocus={(event) => (setFocused(true), props.onFocus?.(event))}
      onBlur={(event) => (setFocused(false), props.onBlur?.(event))}
      style={[styles.field, focused && styles.focused, style]}
    />
  );
}

/** Discard (a text button) and Save changes (a plain button) for a section's trailing slot while it differs. */
function SaveActions(props: { styles: Styles; saving: boolean; blocked?: boolean; onDiscard: () => void; onSave: () => void }) {
  const { styles, saving, blocked = false, onDiscard, onSave } = props;
  const { t } = useTranslation(messages);
  const disabled = saving || blocked;
  return (
    <View style={styles.actions}>
      <Press accessibilityRole="button" pressScale={1} hitSlop={6} style={styles.textButton} onPress={onDiscard}>
        <Text style={styles.mutedText}>{t("settings.discard")}</Text>
      </Press>
      <Press
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        style={[styles.plain, disabled && { opacity: 0.5 }]}
        onPress={onSave}
      >
        <Text style={styles.secondaryText}>{saving ? t("settings.saving") : t("settings.save")}</Text>
      </Press>
    </View>
  );
}

/**
 * A section holding one long text: what it is for and a "52 / 16,000" count, then the text. The count warns past
 * 90%; `hardLimit` text cannot be saved past the limit, other text (memory) is only cut for agents.
 */
function TextSection(props: {
  title: string;
  description: string;
  saved: string;
  hardLimit: boolean;
  placeholder: string;
  theme: PluginTheme;
  styles: Styles;
  saving: boolean;
  onSave: (text: string) => void;
}) {
  const { title, description, saved, hardLimit, placeholder, theme, styles, saving, onSave } = props;
  const { locale } = useTranslation(messages);
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const tone = countTone(draft.length, INSTRUCTIONS_LIMIT);
  const c = theme.colors;
  const countColor = tone === "plain" ? c.foregroundMuted : tone === "over" && hardLimit ? c.statusDanger : c.statusWarning;
  return (
    <SettingsSection
      title={title}
      trailing={
        draft !== saved ? (
          <SaveActions
            styles={styles}
            saving={saving}
            blocked={hardLimit && tone === "over"}
            onDiscard={() => setDraft(saved)}
            onSave={() => onSave(draft)}
          />
        ) : undefined
      }
    >
      <SettingsCard>
        <View style={styles.block}>
          <View style={styles.blockHead}>
            <Text style={styles.description}>{description}</Text>
            <Text style={[styles.count, { color: countColor }]}>
              {`${formatCount(draft.length, locale)} / ${formatCount(INSTRUCTIONS_LIMIT, locale)}`}
            </Text>
          </View>
          <Field
            styles={styles}
            value={draft}
            onChangeText={setDraft}
            placeholder={placeholder}
            placeholderTextColor={c.foregroundMuted}
            accessibilityLabel={title}
            scrollEnabled
            // A memory of thousands of notes scrolls inside the box instead of stretching the screen.
            style={{ minHeight: 160, maxHeight: 400 }}
          />
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

/** Matches the server's cap on a stream's repositories. */
const MAX_REPOS = 20;

/** A stream's name, goal, thread model, instructions, memory, repositories and advanced actions. */
export function StreamSettings({ name, theme }: { name: string; theme: PluginTheme }) {
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation(messages);
  const placeholderTextColor = theme.colors.foregroundMuted;
  const { height } = useWindowDimensions();
  const read = useRpc(streamReadRpc);
  const update = useRpc(streamUpdateRpc);
  const toast = useToast();
  const queryClient = useQueryClient();
  const stream = useQuery({
    queryKey: ["streams", "settings", name],
    queryFn: () => read({ name }),
  });
  const providers = useProviderCatalog();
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

      <SettingsSection
        title={t("settings.general")}
        trailing={
          titleChanged || goalChanged ? (
            <SaveActions styles={styles} saving={save.isPending} onDiscard={discardGeneral} onSave={saveGeneral} />
          ) : undefined
        }
      >
        <SettingsCard>
          <SettingsInput
            ref={titleInput}
            label={t("settings.name")}
            hint={t("settings.nameHint", { folder })}
            initialValue={streamTitle(record)}
            placeholder={record.name}
            onChangeText={setTitle}
          />
          <View>
            <SettingsRow label={t("settings.goal")} hint={t("settings.goalHint")} />
            <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
              <Field
                styles={styles}
                value={goal ?? record.goal}
                onChangeText={setGoal}
                placeholder={t("screen.goalPlaceholder")}
                placeholderTextColor={placeholderTextColor}
                accessibilityLabel={t("settings.goal")}
                maxLength={500}
                style={{ minHeight: 60 }}
              />
            </View>
          </View>
          <CoordinatorModelRow
            theme={theme}
            providers={providers.data}
            providersError={providers.error}
            coordinatorModel={record.coordinatorModel ?? null}
            coordinatorThinking={record.coordinatorThinking ?? null}
            onApply={(patch) => save.mutate(patch)}
          />
          <ThreadModelRow
            theme={theme}
            providers={providers.data}
            providersError={providers.error}
            threadModel={record.threadModel ?? null}
            threadThinking={record.threadThinking ?? null}
            onApply={(patch) => save.mutate(patch)}
          />
        </SettingsCard>
      </SettingsSection>

      <TextSection
        title={t("settings.instructions")}
        description={t("settings.instructionsInfo")}
        saved={instructions ?? ""}
        hardLimit
        placeholder={t("settings.instructionsPlaceholder")}
        theme={theme}
        styles={styles}
        saving={save.isPending}
        onSave={(text) => save.mutate({ instructions: text })}
      />

      <TextSection
        title={t("settings.memory")}
        description={`${t("settings.memoryInfo")} ${t("settings.memoryNote")}`}
        saved={memory ?? ""}
        hardLimit={false}
        placeholder={t("settings.memoryPlaceholder")}
        theme={theme}
        styles={styles}
        saving={save.isPending}
        onSave={(text) => save.mutate({ memory: text })}
      />

      <SettingsSection
        title={t("settings.repositories")}
        info={t("settings.repositoriesInfo")}
        trailing={
          record.repos.length < MAX_REPOS ? (
            <Press
              accessibilityRole="button"
              accessibilityLabel={t("settings.addRepo")}
              disabled={save.isPending}
              pressScale={1}
              hitSlop={6}
              style={[styles.textButton, styles.actions, { gap: 4 }]}
              onPress={() => setAddingRepo(true)}
            >
              <Icon name="Plus" size={13} color={theme.colors.foregroundMuted} />
              <Text style={styles.mutedText}>{t("settings.addRepo")}</Text>
            </Press>
          ) : (
            <Text style={styles.mutedText}>{t("settings.repositoriesFull")}</Text>
          )
        }
      >
        <SettingsCard>
          {record.repos.length === 0 ? (
            <View style={styles.block}>
              <EmptyNote icon="FolderGit2" text={t("settings.repositoriesNone")} theme={theme} />
            </View>
          ) : null}
          {record.repos.map((path) => (
            <RepoRow
              key={path}
              path={path}
              missing={missingRepos.includes(path)}
              theme={theme}
              onRemove={() => save.mutate({ repos: record.repos.filter((item) => item !== path) })}
            />
          ))}
        </SettingsCard>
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
              style={[styles.button, styles.danger, restart.isPending && { opacity: 0.5 }]}
              onPress={() => restart.mutate()}
            >
              <Text style={styles.dangerText}>{restart.isPending ? t("restart.busy") : t("restart.button")}</Text>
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
