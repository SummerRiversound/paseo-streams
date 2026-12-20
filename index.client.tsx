import { type PluginClientContext, type PluginSidebarItemProps, useTranslation } from "@getpaseo/plugin/client";
import { Icon, SidebarRow } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { Press, PulseDot } from "./client/motion";
import {
  makeBoardPanel,
  makeBoardScreen,
  makeBoardSidebarItem,
  makeCoordinatorBoardPill,
  setKnownCoordinators,
} from "./client/board";
import { makeHeaderButtons } from "./client/header";
import { messages } from "./client/i18n";
import { SIDEBAR_VIEW, goToStream, openBoardPane, openInbox, streamPane } from "./client/navigate";
import { inboxPanelParams, makeInboxPanel } from "./client/inbox-view";
import { makeThreadChrome } from "./client/thread-chrome";
import { addThreadLines } from "./client/thread-line";
import { makeStreamsSidebarView } from "./client/sidebar-view";
import { makeStreamCommands } from "./client/stream-commands";
import { useWaitingCount } from "./client/stream-threads";
import { makeStreamsScreen } from "./client/streams-screen";
import { makeThreadsPanel } from "./client/threads";
import { streamsListRpc } from "./shared/rpc";

function makeStreamsItem(client: PluginClientContext) {
  // Hosts before 0.21 have no sidebar view controller; there the view is chosen under Settings → Sidebar.
  const views = client.sidebarView as PluginClientContext["sidebarView"] | undefined;
  return function StreamsItem({ currentScreen, openScreen, theme }: PluginSidebarItemProps) {
    const waiting = useWaitingCount();
    const { t } = useTranslation(messages);
    return (
      <SidebarRow
        icon="Waves"
        label={t("streams")}
        active={currentScreen?.screenId === "streams"}
        onPress={() => openScreen({ screenId: "streams" })}
        trailing={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {waiting ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <PulseDot color={theme.colors.statusWarning} size={6} />
                <Text style={{ color: theme.colors.statusWarning, fontSize: 12 }}>{waiting}</Text>
              </View>
            ) : null}
            {views ? (
              <Press
                accessibilityRole="button"
                accessibilityLabel={t("sidebar.toggleView")}
                hitSlop={6}
                onPress={() => void views.toggle(SIDEBAR_VIEW)}
              >
                <Icon name="PanelLeft" size={14} color={theme.colors.foregroundMuted} />
              </Press>
            ) : null}
          </View>
        }
      />
    );
  };
}

export default function contribute(client: PluginClientContext) {
  const headers = makeHeaderButtons(client);
  const commands = makeStreamCommands((item) => client.addCommandCenterItem(item), (stream) => goToStream(client, stream));
  const sync = () => {
    void headers.sync();
    client
      .rpc(streamsListRpc, {})
      .then(({ streams }) => {
        setKnownCoordinators(streams);
        commands.sync(streams);
      })
      .catch((error) => console.error("Streams: could not update Command Center rows", error));
  };
  sync();
  const timer = setInterval(sync, 30_000);
  client.addScreen({ id: "streams", title: messages.message("streams"), Component: makeStreamsScreen(client, sync) });
  client.addScreen({ id: "board", title: messages.message("board.title"), Component: makeBoardScreen(client) });
  client.addSidebarHeaderItem({ id: "streams", title: messages.message("streams"), Component: makeStreamsItem(client) });
  client.addSidebarHeaderItem({ id: "board", title: messages.message("board.title"), Component: makeBoardSidebarItem() });
  client.addSidebarView({
    id: SIDEBAR_VIEW,
    title: messages.message("streams"),
    description: messages.message("sidebarViewDescription"),
    Component: makeStreamsSidebarView(client),
  });
  addThreadLines(client);
  const disposeThreadChrome = makeThreadChrome(client);
  client.addAgentPanel({ id: "threads", title: messages.message("overview"), icon: "ListTree", Component: makeThreadsPanel(client) });
  client.addAgentPanel({ id: "board", title: messages.message("board.title"), icon: "ListTree", Component: makeBoardPanel(client) });
  // Hosts before 0.21 have no declarative composer pill items.
  const disposeBoardPill =
    typeof client.addComposerPillItem === "function"
      ? client.addComposerPillItem({
          id: "board",
          title: messages.message("board.title"),
          Component: makeCoordinatorBoardPill(client),
        })
      : () => {};
  client.addAgentPanel({
    id: "inbox",
    title: messages.message("inbox.tab"),
    icon: "Inbox",
    params: inboxPanelParams,
    identity: (params) => params.agentId,
    Component: makeInboxPanel(client),
  });
  // Hosts before 0.21.6 have no notification handler; their notifications open the agent instead.
  const offNotificationOpen =
    typeof client.onNotificationOpen === "function"
      ? client.onNotificationOpen(({ event, navigation }) => {
          const { workspaceId, coordinatorId, item } = event.data ?? {};
          if (typeof workspaceId !== "string" || typeof coordinatorId !== "string" || typeof item !== "string") return;
          openInbox(client, navigation, { workspaceId, coordinatorId, item });
        })
      : () => {};
  client.addCommandCenterItem({
    id: "open-threads",
    title: messages.message("openStreamThreads"),
    icon: "ListTree",
    context: "agent",
    onSelect({ workspaceLayout, agent }) {
      streamPane(workspaceLayout, agent.id);
    },
  });
  client.addCommandCenterItem({
    id: "open-board",
    title: messages.message("board.openCommand"),
    icon: "ListTree",
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "board" });
    },
  });
  client.addCommandCenterItem({
    id: "open-board-pane",
    title: messages.message("board.openInSidebar"),
    icon: "PanelRight",
    context: "agent",
    onSelect({ workspaceLayout, agent }) {
      openBoardPane(workspaceLayout, agent.id);
    },
  });
  return () => {
    clearInterval(timer);
    headers.dispose();
    commands.dispose();
    disposeThreadChrome();
    disposeBoardPill();
    offNotificationOpen();
  };
}
