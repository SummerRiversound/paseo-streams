import { useRpc, useTranslation, useWorkspaceLayout } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { View } from "react-native";
import { type StreamFile, streamFilesRpc } from "../shared/rpc";
import { ARTIFACTS_DIR, CONTEXT_DIR } from "../shared/streams";
import { EmptyNote, FileRow, SectionHeader } from "./list-parts";
import { messages } from "./i18n";

/** How many artifacts a short list (Summary, the Overview pane) shows before its See all. */
const SHORT_LIST = 3;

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

/**
 * The newest artifacts as file rows, at most three, under an Artifacts header whose See all (`onSeeAll`)
 * opens the whole list. Shows nothing while there are none.
 */
export function ArtifactsRow(props: {
  files: StreamFile[];
  theme: PluginTheme;
  workspaceId: string;
  onOpened?: () => void;
  onSeeAll?: () => void;
  /** Sized for a side pane. */
  pane?: boolean;
  /** The first section of its view, without the gap above. */
  first?: boolean;
  /** The header, "Artifacts" unless set. */
  title?: string;
}) {
  const { files, theme, workspaceId, onOpened, onSeeAll, pane, first, title } = props;
  const openFile = useOpenFile(workspaceId, onOpened);
  const { t } = useTranslation(messages);
  if (files.length === 0) return null;
  return (
    <View>
      <SectionHeader
        title={title ?? t("artifacts")}
        count={files.length}
        first={first}
        action={onSeeAll ? { label: t("files.seeAll"), accessibilityLabel: t("files.seeAllLabel"), onPress: onSeeAll } : undefined}
        theme={theme}
      />
      {files.slice(0, SHORT_LIST).map((file) => (
        <FileRow key={file.path} file={file} pane={pane} onOpen={openFile} theme={theme} />
      ))}
    </View>
  );
}

/** The Artifacts tab and pane: what threads made, then the files added to the stream, each as file rows. */
export function ContextTab(props: {
  folder: string;
  context: StreamFile[];
  artifacts: StreamFile[];
  theme: PluginTheme;
  workspaceId: string;
  onOpened?: () => void;
  /** Sized for a side pane. */
  pane?: boolean;
}) {
  const { folder, context, artifacts, theme, workspaceId, onOpened, pane } = props;
  const openFile = useOpenFile(workspaceId, onOpened);
  const { t } = useTranslation(messages);
  const section = (title: string, files: StreamFile[], hint: string, icon: string, first: boolean) => (
    <View>
      <SectionHeader title={title} count={files.length} first={first} theme={theme} />
      {files.length === 0 ? (
        <EmptyNote icon={icon} text={hint} theme={theme} />
      ) : (
        files.map((file) => <FileRow key={file.path} file={file} pane={pane} onOpen={openFile} theme={theme} />)
      )}
    </View>
  );
  return (
    <View>
      {section(t("files.fromThreads"), artifacts, t("files.fromThreadsHint", { path: `${folder}/${ARTIFACTS_DIR}` }), "FileText", true)}
      {section(t("files.added"), context, t("files.addedHint", { path: `${folder}/${CONTEXT_DIR}` }), "Folder", false)}
    </View>
  );
}
