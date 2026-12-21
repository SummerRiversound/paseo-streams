import { usePaseo, useRpc, useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Modal, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Text, View, useWindowDimensions } from "react-native";
import { type StreamRecord, streamCreateRpc, streamDraftRpc, streamsListRpc } from "../shared/rpc";
import { type DraftField, type RepoCandidate, type StreamDraft, applyDraft, ruleDraft, withAiDraft } from "../shared/draft";
import { defaultCatalogModel } from "../shared/models";
import { folderNameFor, isStreamName } from "../shared/streams";
import { draftShortcutKeys } from "./format";
import { messages } from "./i18n";
import { Press } from "./motion";
import { OWN_FOLDERS, PathChip, PathPicker } from "./repo-picker";
import { ModelPickerModal, summarizeModelSelection, useProviderCatalog } from "./thread-model-picker";

type Picker = "repos" | "context" | null;

function makeStyles(theme: PluginTheme) {
  const c = theme.colors;
  return {
    prompt: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 14,
      lineHeight: 21,
      color: c.foreground,
      backgroundColor: c.surface0,
      textAlignVertical: "top" as const,
    },
    again: { alignSelf: "flex-end" as const, marginTop: 6 },
    label: { color: c.foregroundMuted, fontSize: 12, marginTop: 12, marginBottom: 4 },
    field: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      fontSize: 14,
      color: c.foreground,
      backgroundColor: c.surface0,
      textAlignVertical: "top" as const,
    },
    collapsed: {
      flexDirection: "row" as const,
      justifyContent: "space-between" as const,
      alignItems: "center" as const,
      marginTop: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 8,
    },
    folderRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minHeight: 24 },
    muted: { color: c.foregroundMuted, fontSize: 12 },
    link: { color: c.foregroundMuted, fontSize: 12, textDecorationLine: "underline" as const },
    folderInput: { fontSize: 12, color: c.foreground, borderBottomWidth: 1, borderColor: c.border, minWidth: 160, paddingVertical: 2 },
    error: { color: c.statusDanger, fontSize: 12, marginTop: 2 },
    chips: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6 },
    chip: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 6,
      minHeight: 30,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface2,
    },
    chipAdd: { borderStyle: "dashed" as const, backgroundColor: "transparent" },
    chipOn: { borderColor: c.accent },
    chipText: { color: c.foreground, fontSize: 13 },
    drafting: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, marginTop: 8 },
    warning: { marginTop: 8, borderWidth: 1, borderColor: c.statusWarning, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
    warningText: { color: c.foreground, fontSize: 13 },
    chipAddText: { color: c.foregroundMuted, fontSize: 13 },
    footer: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, marginTop: 18 },
    button: { minHeight: 34, paddingHorizontal: 14, borderRadius: 8, justifyContent: "center" as const },
    primary: { backgroundColor: c.accent },
    primaryText: { color: c.accentForeground, fontSize: 14, fontWeight: "600" as const },
    secondary: { backgroundColor: c.surface2 },
    secondaryText: { color: c.foreground, fontSize: 14 },
  };
}

/** The daemon wraps handler errors as "Request failed: … requestType=… code=…"; people need only the middle. */
const plainError = (error: Error) => error.message.replace(/^Request failed:\s*/, "").replace(/\s*requestType=.*$/s, "");

/** Paseo projects a stream can draw its repositories from; stream folders and Paseo's own are left out. */
function useRepoCandidates(): RepoCandidate[] {
  const paseo = usePaseo();
  const query = useQuery({
    queryKey: ["streams", "repo-candidates"],
    queryFn: async () =>
      (await paseo.projects.list()).projects
        .filter((project) => !OWN_FOLDERS.test(project.projectRootPath))
        .map((project) => ({ name: project.projectDisplayName, path: project.projectRootPath })),
  });
  return query.data ?? [];
}

// The keys the hint names: the handler takes ⌘Enter and Ctrl+Enter alike.
const SHORTCUT_KEYS = draftShortcutKeys(Platform.OS, typeof navigator === "undefined" ? "" : (navigator.userAgent ?? ""));

const EMPTY: StreamDraft = { title: "", goal: "", repos: [], instructions: "" };

export function NewStreamDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: PluginTheme;
  onCreated: (stream: StreamRecord) => void;
  onStreamsChanged: () => void;
  /** A prompt to start from, such as an example picked on the empty Streams screen. */
  initialPrompt?: string;
}) {
  const { open, onOpenChange, theme, onCreated, onStreamsChanged, initialPrompt } = props;
  const { t } = useTranslation(messages);
  const styles = useMemo(() => makeStyles(theme), [theme]);
  // Phones have no keyboard shortcut; the hint shows only on wide windows.
  const wide = useWindowDimensions().width >= 600;
  const [prompt, setPrompt] = useState("");
  useEffect(() => {
    if (open && initialPrompt) setPrompt(initialPrompt);
  }, [open, initialPrompt]);
  const [drafted, setDrafted] = useState(false);
  const [draft, setDraft] = useState<StreamDraft>(EMPTY);
  // Fields the user changed by hand; a later draft leaves them alone. A ref, so an AI answer arriving later reads the latest.
  const edited = useRef(new Set<DraftField>());
  // Why the AI added a repository the prompt does not name, by path.
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [ai, setAi] = useState<"idle" | "drafting" | "failed">("idle");
  // Each draft gets a number; an answer to an older draft, or one after the dialog closed, is dropped.
  const run = useRef(0);
  const askDraft = useRpc(streamDraftRpc);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);
  const [editingFolder, setEditingFolder] = useState(false);
  const [context, setContext] = useState<string[]>([]);
  const [picker, setPicker] = useState<Picker>(null);
  const [coordinatorModel, setCoordinatorModel] = useState<string | null>(null);
  const [coordinatorThinking, setCoordinatorThinking] = useState<string | null>(null);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const providers = useProviderCatalog();
  const candidates = useRepoCandidates();
  const list = useRpc(streamsListRpc);
  const existing = useQuery({ queryKey: ["streams", "list"], queryFn: () => list({}) });
  const create = useRpc(streamCreateRpc);
  const queryClient = useQueryClient();

  const title = draft.title;
  const name = folder ?? folderNameFor(title);
  const nameError = !title.trim()
    ? null
    : !name || !isStreamName(name)
      ? t("dialog.folderInvalid")
      : existing.data?.streams.some((stream) => stream.name === name)
        ? t("dialog.nameTaken")
        : null;
  const ready = drafted && Boolean(title.trim()) && !nameError;

  const edit = <F extends DraftField>(field: F, value: StreamDraft[F]) => {
    setDraft((current) => ({ ...current, [field]: value }));
    edited.current.add(field);
  };
  // Rules fill at once; the AI's draft then replaces whatever the user has not edited meanwhile.
  const fill = () => {
    if (!prompt.trim()) return;
    const rule = ruleDraft(prompt, candidates);
    setDraft((current) => applyDraft(current, rule, edited.current));
    setReasons({});
    setDrafted(true);
    setAi("drafting");
    const id = ++run.current;
    askDraft({ prompt: prompt.trim().slice(0, 8000), candidates: candidates.slice(0, 300) }).then(
      (answer) => {
        if (id !== run.current) return;
        const { draft: next, reasons: why } = withAiDraft(rule, answer);
        setDraft((current) => applyDraft(current, next, edited.current));
        setReasons(why);
        setAi("idle");
      },
      () => id === run.current && setAi("failed"),
    );
  };
  const reset = () => {
    setPrompt("");
    setDrafted(false);
    setDraft(EMPTY);
    edited.current = new Set();
    setReasons({});
    setAi("idle");
    run.current++;
    setInstructionsOpen(false);
    setFolder(null);
    setEditingFolder(false);
    setContext([]);
    setPicker(null);
    setCoordinatorModel(null);
    setCoordinatorThinking(null);
    setModelPickerOpen(false);
  };
  const mutation = useMutation({
    mutationFn: () =>
      create({
        name,
        title: title.trim(),
        goal: draft.goal.trim(),
        repos: draft.repos,
        context,
        instructions: draft.instructions,
        ...(coordinatorModel ? { coordinatorModel } : {}),
        ...(coordinatorThinking ? { coordinatorThinking } : {}),
      }),
    onSuccess: async (stream) => {
      await queryClient.invalidateQueries({ queryKey: ["streams", "list"] });
      reset();
      onOpenChange(false);
      onStreamsChanged();
      onCreated(stream);
    },
  });
  // Enter and ⌘Enter can both fire for one key press, before the mutation reports pending.
  const submitting = useRef(false);
  const submit = () => {
    if (!ready || submitting.current) return;
    submitting.current = true;
    mutation.mutate(undefined, { onSettled: () => (submitting.current = false) });
  };
  // ⌘Enter (Ctrl+Enter elsewhere) presses the filled button from any field: Draft first, then Create stream.
  const onKeyPress = (event: { nativeEvent: { key: string; metaKey?: boolean; ctrlKey?: boolean } }) => {
    if (event.nativeEvent.key !== "Enter" || !(event.nativeEvent.metaKey || event.nativeEvent.ctrlKey)) return;
    if (drafted) submit();
    else fill();
  };
  // While the coordinator is being made the dialog stays open, so a stream never appears behind the user's back.
  const onModalChange = (next: boolean) => {
    if (!next && mutation.isPending) return;
    if (!next) reset();
    onOpenChange(next);
  };
  const pick = (path: string) => {
    if (picker === "repos") edit("repos", [...draft.repos, path]);
    if (picker === "context") setContext((current) => [...current, path]);
    setPicker(null);
  };
  const lines = draft.instructions.split("\n").filter((line) => line.trim()).length;
  const fallbackModel = providers.data ? defaultCatalogModel(providers.data) : null;
  const unsetCoordinatorLabel = fallbackModel
    ? t("settings.coordinatorAutoWithModel", { model: `${fallbackModel.provider.label} / ${fallbackModel.model.label}` })
    : t("settings.coordinatorAuto");
  const coordinatorSummary = summarizeModelSelection(
    providers.data,
    coordinatorModel,
    coordinatorThinking,
    unsetCoordinatorLabel,
  );
  // While the AI writes, a field the rules filled shows ✓ and an empty one "Writing…".
  const status = (filled: boolean) => (ai !== "drafting" ? "" : filled ? "  ✓" : `  · ${t("dialog.writing")}`);

  const fields = (
    <>
      <TextInput
        value={prompt}
        onChangeText={setPrompt}
        autoFocus
        multiline
        placeholder={t("dialog.promptPlaceholder")}
        placeholderTextColor={theme.colors.foregroundMuted}
        accessibilityLabel={t("dialog.promptLabel")}
        onKeyPress={onKeyPress}
        style={[styles.prompt, { minHeight: drafted ? 64 : 120 }]}
      />
      {drafted ? (
        <>
          {ai === "drafting" ? (
            <View style={styles.drafting} accessibilityLiveRegion="polite">
              <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
              <Text style={styles.muted}>{t("dialog.drafting")}</Text>
            </View>
          ) : ai === "failed" ? (
            <View style={styles.warning} accessibilityLiveRegion="polite">
              <Text style={styles.warningText}>{t("dialog.draftFailed")}</Text>
              <Press accessibilityRole="button" style={{ alignSelf: "flex-start" }} disabled={!prompt.trim()} onPress={fill}>
                <Text style={styles.link}>{t("dialog.tryAgain")}</Text>
              </Press>
            </View>
          ) : (
            <Press accessibilityRole="button" style={styles.again} disabled={!prompt.trim()} onPress={fill}>
              <Text style={styles.link}>{t("dialog.draftAgain")}</Text>
            </Press>
          )}
          <Text style={styles.label}>
            {t("dialog.name")}
            {status(Boolean(title.trim()))}
          </Text>
          <TextInput
            value={title}
            onChangeText={(value) => edit("title", value)}
            placeholder={t("dialog.titlePlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            accessibilityLabel={t("dialog.name")}
            onKeyPress={onKeyPress}
            onSubmitEditing={submit}
            style={styles.field}
          />
          {nameError ? <Text style={styles.error}>{nameError}</Text> : null}
          <Text style={styles.label}>
            {t("dialog.goal")}
            {status(Boolean(draft.goal.trim()))}
          </Text>
          <TextInput
            value={draft.goal}
            onChangeText={(value) => edit("goal", value)}
            placeholder={t("screen.goalPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            accessibilityLabel={t("dialog.goal")}
            onKeyPress={onKeyPress}
            multiline
            style={[styles.field, { minHeight: 64 }]}
          />
          <Text style={styles.label}>
            {t("dialog.repositories")}
            {status(draft.repos.length > 0)}
          </Text>
          <View style={styles.chips}>
            {draft.repos.map((path) => (
              <PathChip
                key={`r:${path}`}
                path={path}
                kind="repos"
                reason={reasons[path]}
                theme={theme}
                onRemove={() => edit("repos", draft.repos.filter((item) => item !== path))}
              />
            ))}
            {context.map((path) => (
              <PathChip key={`c:${path}`} path={path} kind="context" theme={theme} onRemove={() => setContext((current) => current.filter((item) => item !== path))} />
            ))}
            {(["repos", "context"] as const).map((mode) => (
              <Press
                key={mode}
                accessibilityRole="button"
                accessibilityLabel={mode === "repos" ? t("dialog.addRepo") : t("dialog.addContext")}
                accessibilityState={{ expanded: picker === mode }}
                style={[styles.chip, styles.chipAdd, picker === mode && styles.chipOn]}
                onPress={() => setPicker((current) => (current === mode ? null : mode))}
              >
                <Text style={styles.chipAddText}>{mode === "repos" ? "+" : t("dialog.addContext")}</Text>
              </Press>
            ))}
          </View>
          {picker ? <PathPicker mode={picker} theme={theme} taken={[...draft.repos, ...context]} onPick={pick} /> : null}
          <Press
            accessibilityRole="button"
            accessibilityState={{ expanded: instructionsOpen }}
            style={styles.collapsed}
            onPress={() => setInstructionsOpen((current) => !current)}
          >
            <Text style={styles.chipText}>
              {t("dialog.instructions")}{" "}
              <Text style={styles.muted}>
                · {lines > 0 ? t("dialog.lines", { count: lines }) : ai === "drafting" ? t("dialog.writing") : t("dialog.none")}
              </Text>
            </Text>
            <Text style={styles.muted}>{instructionsOpen ? t("dialog.collapse") : t("dialog.expand")}</Text>
          </Press>
          {instructionsOpen ? (
            <TextInput
              value={draft.instructions}
              onChangeText={(value) => edit("instructions", value)}
              multiline
              placeholder={t("dialog.instructionsPlaceholder")}
              placeholderTextColor={theme.colors.foregroundMuted}
              accessibilityLabel={t("dialog.instructions")}
              onKeyPress={onKeyPress}
              style={[styles.field, { minHeight: 96 }]}
            />
          ) : null}
          <Press
            accessibilityRole="button"
            accessibilityLabel={`${t("settings.coordinatorModel")}: ${coordinatorSummary}`}
            style={styles.collapsed}
            onPress={() => setModelPickerOpen(true)}
          >
            <Text style={[styles.chipText, { flex: 1, marginRight: 8 }]} numberOfLines={1}>
              {t("settings.coordinatorModel")}{" "}
              <Text style={styles.muted}>· {coordinatorSummary}</Text>
            </Text>
            <Text style={styles.muted}>{t("dialog.change")}</Text>
          </Press>
        </>
      ) : null}
      {mutation.error ? <Text style={styles.error}>{t("dialog.createError", { message: plainError(mutation.error) })}</Text> : null}
    </>
  );
  const hint = mutation.isPending ? (
    <Text style={styles.muted}>{t("dialog.preparing")}</Text>
  ) : !drafted ? (
    <Text style={styles.muted}>{wide ? t("dialog.draftShortcut", { keys: SHORTCUT_KEYS }) : ""}</Text>
  ) : editingFolder ? (
    <>
      <Text style={styles.muted}>~/Streams/</Text>
      <TextInput
        value={name}
        onChangeText={setFolder}
        autoFocus
        autoCapitalize="none"
        accessibilityLabel={t("dialog.folderLabel")}
        onKeyPress={onKeyPress}
        style={styles.folderInput}
      />
    </>
  ) : (
    <>
      <Text style={styles.muted} numberOfLines={1}>
        {t("dialog.folder", { path: `~/Streams/${name || "…"}` })}
      </Text>
      <Press accessibilityRole="button" onPress={() => setEditingFolder(true)}>
        <Text style={styles.link}>{t("dialog.change")}</Text>
      </Press>
    </>
  );
  const busy = mutation.isPending;
  const primaryDisabled = drafted ? !ready || busy : !prompt.trim();
  const footer = (
    <View style={styles.footer}>
      <View style={[styles.folderRow, { flex: 1, minWidth: 0 }]}>{hint}</View>
      <Press
        accessibilityRole="button"
        disabled={busy}
        style={[styles.button, styles.secondary, busy && { opacity: 0.5 }]}
        onPress={() => onModalChange(false)}
      >
        <Text style={styles.secondaryText}>{t("cancel")}</Text>
      </Press>
      <Press
        accessibilityRole="button"
        accessibilityState={{ disabled: primaryDisabled }}
        disabled={primaryDisabled}
        style={[styles.button, styles.primary, primaryDisabled && { opacity: 0.5 }]}
        onPress={drafted ? submit : fill}
      >
        <Text style={styles.primaryText}>{!drafted ? t("dialog.draft") : busy ? t("screen.creating") : t("screen.create")}</Text>
      </Press>
    </View>
  );

  return (
    <>
      <Modal title={t("newStream")} open={open} onOpenChange={onModalChange}>
        {wide ? (
          <Modal.Content>
            {fields}
            {footer}
          </Modal.Content>
        ) : (
          // In a phone sheet the fields scroll and the buttons stay pinned below them.
          <Modal.Content scrollable={false} contentContainerStyle={{ padding: 0, gap: 0 }}>
            <View style={{ flex: 1, minHeight: 0 }}>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 24 }} keyboardShouldPersistTaps="handled">
                {fields}
              </ScrollView>
              <View style={{ paddingHorizontal: 24, paddingBottom: 16 }}>{footer}</View>
            </View>
          </Modal.Content>
        )}
      </Modal>
      <ModelPickerModal
        theme={theme}
        open={modelPickerOpen}
        onOpenChange={setModelPickerOpen}
        title={t("settings.coordinatorModel")}
        providers={providers.data}
        providersError={providers.error}
        model={coordinatorModel}
        thinking={coordinatorThinking}
        defaultChoiceLabel={t("settings.coordinatorAuto")}
        defaultChoiceHint={
          fallbackModel
            ? t("settings.coordinatorAutoHintWithModel", {
                model: `${fallbackModel.provider.label} / ${fallbackModel.model.label}`,
              })
            : t("settings.coordinatorAutoHint")
        }
        autoEffortLabel={t("settings.effortDefault")}
        onApply={({ model, thinking }) => {
          setCoordinatorModel(model);
          setCoordinatorThinking(thinking);
        }}
      />
    </>
  );
}
