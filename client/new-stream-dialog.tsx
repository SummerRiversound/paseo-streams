import { type ProjectRef, useProject, useProjects, useRpc, useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { type StreamRecord, foldersSuggestRpc, streamCreateRpc, streamsListRpc } from "../shared/rpc";
import { folderNameFor, isStreamName } from "../shared/streams";
import { messages } from "./i18n";
import { Press } from "./motion";

type Picker = "repos" | "context" | null;

function makeStyles(theme: PluginTheme) {
  const c = theme.colors;
  return {
    title: { fontSize: 20, fontWeight: "600" as const, color: c.foreground, paddingVertical: 4, borderWidth: 0 },
    folderRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minHeight: 24 },
    muted: { color: c.foregroundMuted, fontSize: 12 },
    link: { color: c.foregroundMuted, fontSize: 12, textDecorationLine: "underline" as const },
    folderInput: { fontSize: 12, color: c.foreground, borderBottomWidth: 1, borderColor: c.border, minWidth: 160, paddingVertical: 2 },
    goal: { fontSize: 14, color: c.foreground, paddingVertical: 6, marginTop: 6, borderWidth: 0 },
    error: { color: c.statusDanger, fontSize: 12, marginTop: 2 },
    chips: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6, marginTop: 14 },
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
    chipAddText: { color: c.foregroundMuted, fontSize: 13 },
    panel: { marginTop: 8, borderWidth: 1, borderColor: c.border, borderRadius: 10, backgroundColor: c.surface0, padding: 6 },
    search: {
      minHeight: 34,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.border,
      color: c.foreground,
      fontSize: 13,
      marginBottom: 4,
    },
    section: { color: c.foregroundMuted, fontSize: 11, marginTop: 6, marginBottom: 2, marginHorizontal: 8 },
    item: { paddingVertical: 6, paddingHorizontal: 8, borderRadius: 6 },
    itemHover: { backgroundColor: c.surface2 },
    itemTitle: { color: c.foreground, fontSize: 13 },
    itemSub: { color: c.foregroundMuted, fontSize: 11 },
    footer: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, marginTop: 18 },
    button: { minHeight: 34, paddingHorizontal: 14, borderRadius: 8, justifyContent: "center" as const },
    primary: { backgroundColor: c.accent },
    primaryText: { color: c.accentForeground, fontSize: 14, fontWeight: "600" as const },
    secondary: { backgroundColor: c.surface2 },
    secondaryText: { color: c.foreground, fontSize: 14 },
  };
}
type Styles = ReturnType<typeof makeStyles>;

/** The daemon wraps handler errors as "Request failed: … requestType=… code=…"; people need only the middle. */
const plainError = (error: Error) => error.message.replace(/^Request failed:\s*/, "").replace(/\s*requestType=.*$/s, "");
const short = (path: string) => path.replace(/^\/Users\/[^/]+/, "~");
const lastPart = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

function ProjectItem({ reference, styles, onPick }: { reference: ProjectRef; styles: Styles; onPick: (path: string) => void }) {
  const project = useProject(reference, (item) => ({ name: item.displayName, path: item.rootPath }));
  if (!project) return null;
  return (
    <Press accessibilityRole="button" style={styles.item} hoverStyle={styles.itemHover} onPress={() => onPick(project.path)}>
      <Text style={styles.itemTitle}>{project.name}</Text>
      <Text style={styles.itemSub} numberOfLines={1} ellipsizeMode="middle">
        {short(project.path)}
      </Text>
    </Press>
  );
}

/**
 * Repositories come from Paseo's projects, searched by name or path; anything else is typed as a path
 * and completed from the folders on disk, since a plugin cannot open the system file dialog.
 */
function PathPicker(props: { mode: "repos" | "context"; styles: Styles; theme: PluginTheme; taken: string[]; onPick: (path: string) => void }) {
  const { mode, styles, theme, taken, onPick } = props;
  const { t } = useTranslation(messages);
  const [query, setQuery] = useState("");
  const typedPath = /^[~/]/.test(query);
  const needle = query.trim().toLowerCase();
  const projects = useProjects({
    where: (project) =>
      mode === "repos" &&
      !typedPath &&
      !/\/(Streams|\.paseo)(\/|$)/.test(project.rootPath) &&
      !taken.includes(project.rootPath) &&
      (!needle || project.displayName.toLowerCase().includes(needle) || project.rootPath.toLowerCase().includes(needle)),
    orderBy: "displayName",
  });
  const suggest = useRpc(foldersSuggestRpc);
  const folders = useQuery({
    queryKey: ["streams", "folders", query],
    queryFn: () => suggest({ prefix: query }),
    enabled: typedPath,
  });
  const found = (folders.data?.paths ?? []).filter((path) => !taken.includes(path));
  const first = typedPath ? found[0] : undefined;
  return (
    <View style={styles.panel}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        autoFocus
        autoCapitalize="none"
        placeholder={mode === "repos" ? t("dialog.searchRepos") : t("dialog.searchContext")}
        placeholderTextColor={theme.colors.foregroundMuted}
        accessibilityLabel={mode === "repos" ? t("dialog.searchRepos") : t("dialog.searchContext")}
        onSubmitEditing={() => first && onPick(first)}
        style={styles.search}
      />
      {/* The results scroll on their own, so the dialog's buttons stay on screen in a phone sheet. */}
      <ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled">
        {projects.length > 0 ? <Text style={styles.section}>{t("dialog.projects")}</Text> : null}
        {projects.slice(0, 8).map((reference) => (
          <ProjectItem key={reference.key} reference={reference} styles={styles} onPick={onPick} />
        ))}
        {typedPath && found.length > 0 ? <Text style={styles.section}>{t("dialog.folders")}</Text> : null}
        {typedPath
          ? found.slice(0, 8).map((path) => (
              <Press key={path} accessibilityRole="button" style={styles.item} hoverStyle={styles.itemHover} onPress={() => onPick(path)}>
                <Text style={styles.itemTitle}>{lastPart(path)}</Text>
                <Text style={styles.itemSub} numberOfLines={1} ellipsizeMode="middle">
                  {short(path)}
                </Text>
              </Press>
            ))
          : null}
        {!typedPath && mode === "context" ? <Text style={[styles.itemSub, styles.item]}>{t("dialog.typePath")}</Text> : null}
        {(typedPath && folders.isSuccess && found.length === 0) || (!typedPath && mode === "repos" && projects.length === 0) ? (
          <Text style={[styles.itemSub, styles.item]}>{t("dialog.noMatch")}</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Chip(props: { path: string; kind: "repos" | "context"; styles: Styles; theme: PluginTheme; onRemove: () => void }) {
  const { path, kind, styles, theme, onRemove } = props;
  const { t } = useTranslation(messages);
  return (
    <View style={styles.chip} accessibilityLabel={`${kind === "repos" ? t("dialog.repoChip") : t("dialog.contextChip")} ${lastPart(path)}`}>
      <Icon name={kind === "repos" ? "GitBranch" : "Paperclip"} size={13} color={theme.colors.foregroundMuted} />
      <Text style={styles.chipText}>{lastPart(path)}</Text>
      <Press accessibilityRole="button" accessibilityLabel={t("dialog.remove", { name: lastPart(path) })} onPress={onRemove}>
        <Icon name="X" size={12} color={theme.colors.foregroundMuted} />
      </Press>
    </View>
  );
}

export function NewStreamDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: PluginTheme;
  onCreated: (stream: StreamRecord) => void;
  onStreamsChanged: () => void;
}) {
  const { open, onOpenChange, theme, onCreated, onStreamsChanged } = props;
  const { t } = useTranslation(messages);
  const styles = useMemo(() => makeStyles(theme), [theme]);
  // Phones have no ⌘ key; the shortcut hint shows only on wide windows.
  const wide = useWindowDimensions().width >= 600;
  const [title, setTitle] = useState("");
  const [folder, setFolder] = useState<string | null>(null);
  const [editingFolder, setEditingFolder] = useState(false);
  const [goal, setGoal] = useState("");
  const [repos, setRepos] = useState<string[]>([]);
  const [context, setContext] = useState<string[]>([]);
  const [picker, setPicker] = useState<Picker>(null);
  const list = useRpc(streamsListRpc);
  const existing = useQuery({ queryKey: ["streams", "list"], queryFn: () => list({}) });
  const create = useRpc(streamCreateRpc);
  const queryClient = useQueryClient();

  const name = folder ?? folderNameFor(title);
  const nameError = !title.trim()
    ? null
    : !name || !isStreamName(name)
      ? t("dialog.folderInvalid")
      : existing.data?.streams.some((stream) => stream.name === name)
        ? t("dialog.nameTaken")
        : null;
  const ready = Boolean(title.trim()) && !nameError;

  const reset = () => {
    setTitle("");
    setFolder(null);
    setEditingFolder(false);
    setGoal("");
    setRepos([]);
    setContext([]);
    setPicker(null);
  };
  const mutation = useMutation({
    mutationFn: () => create({ name, title: title.trim(), goal: goal.trim(), repos, context }),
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
  // ⌘Enter (Ctrl+Enter elsewhere) creates from any field, as Linear's and Claude's dialogs do.
  const onKeyPress = (event: { nativeEvent: { key: string; metaKey?: boolean; ctrlKey?: boolean } }) => {
    if (event.nativeEvent.key === "Enter" && (event.nativeEvent.metaKey || event.nativeEvent.ctrlKey)) submit();
  };
  // While the coordinator is being made the dialog stays open, so a stream never appears behind the user's back.
  const onModalChange = (next: boolean) => {
    if (!next && mutation.isPending) return;
    if (!next) reset();
    onOpenChange(next);
  };
  const pick = (path: string) => {
    if (picker === "repos") setRepos((current) => [...current, path]);
    if (picker === "context") setContext((current) => [...current, path]);
    setPicker(null);
  };

  const fields = (
    <>
        <TextInput
          value={title}
          onChangeText={setTitle}
          autoFocus
          placeholder={t("dialog.titlePlaceholder")}
          placeholderTextColor={theme.colors.foregroundMuted}
          accessibilityLabel={t("dialog.titlePlaceholder")}
          onKeyPress={onKeyPress}
          onSubmitEditing={submit}
          style={styles.title}
        />
        <View style={styles.folderRow}>
          {editingFolder ? (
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
              <Text style={styles.muted}>{t("dialog.folder", { path: `~/Streams/${name || "…"}` })}</Text>
              <Press accessibilityRole="button" onPress={() => setEditingFolder(true)}>
                <Text style={styles.link}>{t("dialog.change")}</Text>
              </Press>
            </>
          )}
        </View>
        {nameError ? <Text style={styles.error}>{nameError}</Text> : null}
        <TextInput
          value={goal}
          onChangeText={setGoal}
          placeholder={t("screen.goal")}
          placeholderTextColor={theme.colors.foregroundMuted}
          accessibilityLabel={t("screen.goal")}
          onKeyPress={onKeyPress}
          style={styles.goal}
        />
        <View style={styles.chips}>
          {repos.map((path) => (
            <Chip key={`r:${path}`} path={path} kind="repos" styles={styles} theme={theme} onRemove={() => setRepos((current) => current.filter((item) => item !== path))} />
          ))}
          {context.map((path) => (
            <Chip key={`c:${path}`} path={path} kind="context" styles={styles} theme={theme} onRemove={() => setContext((current) => current.filter((item) => item !== path))} />
          ))}
          {(["repos", "context"] as const).map((mode) => (
            <Press
              key={mode}
              accessibilityRole="button"
              accessibilityState={{ expanded: picker === mode }}
              style={[styles.chip, styles.chipAdd, picker === mode && styles.chipOn]}
              onPress={() => setPicker((current) => (current === mode ? null : mode))}
            >
              <Text style={styles.chipAddText}>{mode === "repos" ? t("dialog.addRepo") : t("dialog.addContext")}</Text>
            </Press>
          ))}
        </View>
        {picker ? <PathPicker mode={picker} styles={styles} theme={theme} taken={[...repos, ...context]} onPick={pick} /> : null}
        {mutation.error ? <Text style={styles.error}>{t("dialog.createError", { message: plainError(mutation.error) })}</Text> : null}
    </>
  );
  const footer = (
        <View style={styles.footer}>
          <Text style={[styles.muted, { flex: 1 }]}>{mutation.isPending ? t("dialog.preparing") : wide ? t("dialog.shortcut") : ""}</Text>
          <Press
            accessibilityRole="button"
            disabled={mutation.isPending}
            style={[styles.button, styles.secondary, mutation.isPending && { opacity: 0.5 }]}
            onPress={() => onModalChange(false)}
          >
            <Text style={styles.secondaryText}>{t("cancel")}</Text>
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready || mutation.isPending }}
            disabled={!ready || mutation.isPending}
            style={[styles.button, styles.primary, (!ready || mutation.isPending) && { opacity: 0.5 }]}
            onPress={submit}
          >
            <Text style={styles.primaryText}>{mutation.isPending ? t("screen.creating") : t("screen.create")}</Text>
          </Press>
        </View>
  );

  return (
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
  );
}
