import { type ProjectRef, useProject, useProjects, useRpc, useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Platform, Text, View } from "react-native";
import { foldersSuggestRpc } from "../shared/rpc";
import { messages } from "./i18n";
import { Press } from "./motion";

/** Stream folders and Paseo's own folders are Paseo projects too, but never a stream's repository. */
export const OWN_FOLDERS = /\/(Streams|\.paseo)(\/|$)/;
export const short = (path: string) => path.replace(/^\/Users\/[^/]+/, "~");
export const lastPart = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

function makeStyles(theme: PluginTheme) {
  const c = theme.colors;
  return {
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
    chipText: { color: c.foreground, fontSize: 13 },
    why: { color: c.foregroundMuted, fontSize: 12 },
    repoRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
    repoName: { color: c.foreground, fontSize: 14 },
  };
}
type Styles = ReturnType<typeof makeStyles>;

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
 * `bare` drops the panel's own frame for a picker that sits in a modal.
 */
export function PathPicker(props: {
  mode: "repos" | "context";
  theme: PluginTheme;
  taken: readonly string[];
  onPick: (path: string) => void;
  maxHeight?: number;
  bare?: boolean;
}) {
  const { mode, theme, taken, onPick, maxHeight = 220, bare = false } = props;
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation(messages);
  const [query, setQuery] = useState("");
  const typedPath = /^[~/]/.test(query);
  const needle = query.trim().toLowerCase();
  const projects = useProjects({
    where: (project) =>
      mode === "repos" &&
      !typedPath &&
      !OWN_FOLDERS.test(project.rootPath) &&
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
    <View style={bare ? undefined : styles.panel}>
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
      {/* The results scroll on their own, so the buttons below stay on screen in a phone sheet. */}
      <ScrollView style={{ maxHeight }} keyboardShouldPersistTaps="handled">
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

/** A repository or context path as a removable chip; `missing` marks a folder that is gone from disk. */
export function PathChip(props: {
  path: string;
  kind: "repos" | "context";
  reason?: string;
  missing?: boolean;
  theme: PluginTheme;
  onRemove: () => void;
}) {
  const { path, kind, reason, missing = false, theme, onRemove } = props;
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation(messages);
  return (
    <View style={styles.chip} accessibilityLabel={`${kind === "repos" ? t("dialog.repoChip") : t("dialog.contextChip")} ${lastPart(path)}`}>
      <Icon name={kind === "repos" ? "GitBranch" : "Paperclip"} size={13} color={theme.colors.foregroundMuted} />
      <Text style={styles.chipText}>{lastPart(path)}</Text>
      {missing ? <Text style={[styles.why, { color: theme.colors.statusWarning }]}>{t("settings.repoNotFound")}</Text> : null}
      {reason ? <Text style={styles.why}>{reason}</Text> : null}
      <Press accessibilityRole="button" accessibilityLabel={t("dialog.remove", { name: lastPart(path) })} onPress={onRemove}>
        <Icon name="X" size={12} color={theme.colors.foregroundMuted} />
      </Press>
    </View>
  );
}

/**
 * A stream's repository as a settings row: its folder name over its path, "Folder not found" when it is gone
 * from disk, and a remove X that shows on hover (always on touch devices, which have no hover).
 */
export function RepoRow(props: { path: string; missing: boolean; theme: PluginTheme; onRemove: () => void }) {
  const { path, missing, theme, onRemove } = props;
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation(messages);
  const [hovered, setHovered] = useState(false);
  return (
    <Press accessible={false} pressScale={1} style={styles.repoRow} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}>
      <Icon name="FolderGit2" size={16} color={theme.colors.foregroundMuted} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.repoName} numberOfLines={1}>
          {lastPart(path)}
        </Text>
        <Text style={styles.why} numberOfLines={1} ellipsizeMode="middle">
          {short(path)}
        </Text>
      </View>
      {missing ? <Text style={[styles.why, { color: theme.colors.statusWarning }]}>{t("settings.repoNotFound")}</Text> : null}
      <Press
        accessibilityRole="button"
        accessibilityLabel={t("dialog.remove", { name: lastPart(path) })}
        hitSlop={6}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        style={{ opacity: hovered || Platform.OS !== "web" ? 1 : 0 }}
        onPress={onRemove}
      >
        <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
      </Press>
    </Press>
  );
}
