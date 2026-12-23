import { type PluginClientContext, type PluginSidebarItemProps, useComposers, useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { Platform } from "react-native";
import { streamsListRpc } from "../shared/rpc";
import { makeArrivals, stayInWorkspace, streamOnScreen } from "./arrivals";
import { goToStream } from "./navigate";

/**
 * Shows a stream on the Streams screen when its coordinator is opened from Paseo's workspace list, which
 * gives plugins no press handler. It renders nothing and lives in the sidebar item, mounted beside that list.
 */
export function OpenFromList({ client, currentScreen }: { client: PluginClientContext } & Pick<PluginSidebarItemProps, "currentScreen">) {
  const list = useRpc(streamsListRpc);
  const { data } = useQuery({ queryKey: ["streams", "list"], queryFn: () => list({}), refetchInterval: 30_000 });
  // Read only to run the effect below when another agent comes on screen.
  const [focused] = useComposers({ focused: true });
  const see = useMemo(() => makeArrivals((stream) => goToStream(client, stream)), []);
  const onStreams = currentScreen?.screenId === "streams";

  // In native apps going back from the Streams screen can land on the workspace under it, and opening the
  // stream again would leave no way back. In browsers going back skips that workspace.
  useEffect(() => {
    if (Platform.OS !== "web" && onStreams) return () => stayInWorkspace();
  }, [onStreams]);

  useEffect(() => {
    if (data) see(streamOnScreen(client, data.streams));
  }, [see, data, focused]);
  return null;
}
