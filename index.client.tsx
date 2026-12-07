import { type PluginClientContext, type PluginSidebarItemProps, useTranslation } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { PulseDot } from "./client/motion";
import { makeHeaderButtons } from "./client/header";
import { messages } from "./client/i18n";
import { streamPane } from "./client/navigate";
import { StreamSettingsScreen } from "./client/settings-screen";
import { makeThreadChrome } from "./client/thread-chrome";
import { addThreadLines } from "./client/thread-line";
import { makeStreamsSidebarView } from "./client/sidebar-view";
import { useWaitingCount } from "./client/stream-threads";
import { makeStreamsScreen } from "./client/streams-screen";
import { makeThreadsPanel } from "./client/threads";

function StreamsItem({ currentScreen, openScreen, theme }: PluginSidebarItemProps) {
  const waiting = useWaitingCount();
  const { t } = useTranslation(messages);
  return (
    <SidebarRow
      icon="Waves"
      label={t("streams")}
      active={currentScreen?.screenId === "streams"}
      onPress={() => openScreen({ screenId: "streams" })}
      trailing={
        waiting ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <PulseDot color={theme.colors.statusWarning} size={6} />
            <Text style={{ color: theme.colors.statusWarning, fontSize: 12 }}>{waiting}</Text>
          </View>
        ) : undefined
      }
    />
  );
}

export default function contribute(client: PluginClientContext) {
  const headers = makeHeaderButtons(client);
  void headers.sync();
  const timer = setInterval(() => void headers.sync(), 30_000);
  client.addScreen({ id: "streams", title: messages.message("streams"), Component: makeStreamsScreen(client, headers.sync) });
  client.addScreen({ id: "settings", title: messages.message("streamSettings"), Component: StreamSettingsScreen });
  client.addSidebarHeaderItem({ id: "streams", title: messages.message("streams"), Component: StreamsItem });
  client.addSidebarView({
    id: "streams",
    title: messages.message("streams"),
    description: messages.message("sidebarViewDescription"),
    Component: makeStreamsSidebarView(client),
  });
  addThreadLines(client);
  const disposeThreadChrome = makeThreadChrome(client);
  client.addAgentPanel({ id: "threads", title: messages.message("overview"), icon: "ListTree", Component: makeThreadsPanel(client) });
  client.addCommandCenterItem({
    id: "open-threads",
    title: messages.message("openStreamThreads"),
    icon: "ListTree",
    context: "agent",
    onSelect({ workspaceLayout, agent }) {
      streamPane(workspaceLayout, agent.id);
    },
  });
  return () => {
    clearInterval(timer);
    headers.dispose();
    disposeThreadChrome();
  };
}
