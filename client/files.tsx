import { useRpc, useTranslation, useWorkspaceLayout } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { ScrollView, Text, View } from "react-native";
import { type StreamFile, streamFilesRpc } from "../shared/rpc";
import { ARTIFACTS_DIR, CONTEXT_DIR } from "../shared/streams";
import { Press } from "./motion";
import { messages } from "./i18n";
import { agoParts } from "../shared/status";

type Styles = ReturnType<typeof makeStyles>;

const CARD_WIDTH = 200;
const CARD_PREVIEW_HEIGHT = 120;
/** Previews render at twice the card size and shrink by half, like a page thumbnail. */
const PREVIEW_SCALE = 0.5;

function makeStyles(theme: PluginTheme) {
  return {
    section: { color: theme.colors.foregroundMuted, fontSize: 14, marginTop: 8, marginBottom: 8 },
    cards: { gap: 10, paddingBottom: 4 },
    card: { width: CARD_WIDTH, gap: 6, borderRadius: 10, padding: 4, margin: -4 },
    cardHover: { backgroundColor: theme.colors.surface1 },
    rowHover: { backgroundColor: theme.colors.surface1 },
    preview: {
      height: CARD_PREVIEW_HEIGHT,
      padding: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
      overflow: "hidden" as const,
    },
    previewText: { color: theme.colors.foregroundMuted, fontSize: 10, lineHeight: 13 },
    cardTitle: { color: theme.colors.foreground, fontSize: 13, flex: 1 },
    cardMeta: { flexDirection: "row" as const, gap: 6 },
    age: { color: theme.colors.foregroundMuted, fontSize: 12 },
    row: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 8,
      minHeight: 40,
      paddingVertical: 6,
      paddingHorizontal: 8,
      marginHorizontal: -8,
      borderRadius: 8,
    },
    rowText: { color: theme.colors.foreground, fontSize: 14, flex: 1 },
    hint: { color: theme.colors.foregroundMuted, fontSize: 13 },
  };
}

function useAge() {
  const { t } = useTranslation(messages);
  return (iso: string) => {
    const age = agoParts(Date.now() - Date.parse(iso));
    return t(`age.${age.unit}`, { n: age.n });
  };
}

export function useStreamFiles(stream: string | undefined) {
  const readFiles = useRpc(streamFilesRpc);
  return useQuery({
    queryKey: ["streams", "files", stream],
    queryFn: () => readFiles({ name: stream! }),
    enabled: Boolean(stream),
    refetchInterval: 15_000,
  });
}

/** Opens a file as a tab of the workspace; `onOpened` lets a screen outside that workspace go there. */
function useOpenFile(workspaceId: string, onOpened?: () => void) {
  const layout = useWorkspaceLayout(workspaceId);
  return (file: StreamFile) => {
    if (file.isDirectory) return;
    layout.open({ panelId: "paseo/file", params: { path: file.path } });
    onOpened?.();
  };
}

export function ArtifactsRow({
  files,
  theme,
  workspaceId,
  onOpened,
}: {
  files: StreamFile[];
  theme: PluginTheme;
  workspaceId: string;
  onOpened?: () => void;
}) {
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const openFile = useOpenFile(workspaceId, onOpened);
  const { t } = useTranslation(messages);
  const ago = useAge();
  const [open, setOpen] = useState(true);
  if (files.length === 0) return null;
  return (
    <View>
      <Press
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={t("files.artifactsLabel", { count: files.length })}
        onPress={() => setOpen((value) => !value)}
      >
        <Text style={styles.section}>
          {t("files.artifacts", { count: files.length })} {open ? "⌄" : "›"}
        </Text>
      </Press>
      {open ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
          {files.map((file) => (
            <Press
              key={file.path}
              accessibilityRole="button"
              accessibilityLabel={t("files.open", { name: file.name })}
              style={styles.card}
              hoverStyle={styles.cardHover}
              onPress={() => openFile(file)}
            >
              <View style={styles.preview}>
                <FilePreview file={file} styles={styles} />
              </View>
              <View style={styles.cardMeta}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {file.name}
                </Text>
                <Text style={styles.age}>{ago(file.modifiedAt)}</Text>
              </View>
            </Press>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function FilePreview({ file, styles }: { file: StreamFile; styles: Styles }) {
  if (!file.preview) {
    return (
      <Text style={styles.previewText} numberOfLines={7}>
        {file.name}
      </Text>
    );
  }
  const markdown = /\.(md|markdown)$/i.test(file.name);
  return (
    <View
      pointerEvents="none"
      style={{
        width: (CARD_WIDTH - 18) / PREVIEW_SCALE,
        transform: [{ scale: PREVIEW_SCALE }],
        transformOrigin: "top left",
      }}
    >
      {markdown ? <Markdown>{file.preview}</Markdown> : <Text style={styles.previewText}>{file.preview}</Text>}
    </View>
  );
}

function FileRows({
  files,
  styles,
  onOpen,
}: {
  files: StreamFile[];
  styles: Styles;
  onOpen: (file: StreamFile) => void;
}) {
  const { t } = useTranslation(messages);
  const ago = useAge();
  return (
    <>
      {files.map((file) => (
        <Press
          key={file.path}
          accessibilityRole="button"
          accessibilityLabel={file.isDirectory ? t("files.folder", { name: file.name }) : t("files.open", { name: file.name })}
          disabled={file.isDirectory}
          style={styles.row}
          hoverStyle={styles.rowHover}
          onPress={() => onOpen(file)}
        >
          <Text style={styles.rowText} numberOfLines={1}>
            {file.isDirectory ? `${file.name}/` : file.name}
          </Text>
          <Text style={styles.age}>{ago(file.modifiedAt)}</Text>
        </Press>
      ))}
    </>
  );
}

export function ContextTab(props: {
  folder: string;
  context: StreamFile[];
  artifacts: StreamFile[];
  theme: PluginTheme;
  workspaceId: string;
  onOpened?: () => void;
}) {
  const { folder, context, artifacts, theme, workspaceId, onOpened } = props;
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const openFile = useOpenFile(workspaceId, onOpened);
  const { t } = useTranslation(messages);
  return (
    <View>
      <Text style={styles.section}>{t("files.added", { count: context.length })}</Text>
      {context.length === 0 ? (
        <Text style={styles.hint}>{t("files.addedHint", { path: `${folder}/${CONTEXT_DIR}` })}</Text>
      ) : (
        <FileRows files={context} styles={styles} onOpen={openFile} />
      )}
      <Text style={[styles.section, { marginTop: 20 }]}>{t("files.fromThreads", { count: artifacts.length })}</Text>
      {artifacts.length === 0 ? (
        <Text style={styles.hint}>{t("files.fromThreadsHint", { path: `${folder}/${ARTIFACTS_DIR}` })}</Text>
      ) : (
        <FileRows files={artifacts} styles={styles} onOpen={openFile} />
      )}
    </View>
  );
}
