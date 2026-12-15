import { type AgentRef, useAgent, useAgents, useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text, View } from "react-native";
import { STREAM_LABEL } from "../shared/streams";
import { agoParts } from "../shared/status";
import { Press } from "./motion";
import { messages } from "./i18n";

const SHOWN = 50;

function SessionOption(props: { reference: AgentRef; theme: PluginTheme; onPick: (session: { id: string; title: string }) => void }) {
  const { reference, theme, onPick } = props;
  const { t } = useTranslation(messages);
  const agent = useAgent(reference, (snapshot) => ({ id: snapshot.id, title: snapshot.title, cwd: snapshot.cwd, at: snapshot.lastActivityAt }));
  if (!agent) return null;
  const title = agent.title ?? t("bringIn.untitled");
  const age = agoParts(Date.now() - Date.parse(agent.at));
  return (
    <Press
      accessibilityRole="button"
      style={{ paddingVertical: 8, paddingHorizontal: 8, borderRadius: 8 }}
      hoverStyle={{ backgroundColor: theme.colors.surface2 }}
      onPress={() => onPick({ id: agent.id, title })}
    >
      <Text style={{ color: theme.colors.foreground, fontSize: 14 }} numberOfLines={1}>
        {title}
      </Text>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }} numberOfLines={1}>
        {agent.cwd} · {t("screen.lastActivity", { age: t(`age.${age.unit}`, { n: age.n }) })}
      </Text>
    </Press>
  );
}

/**
 * Picks an existing session outside any stream, most recent first, then confirms handing it to the
 * stream's coordinator. Used in the stream menu's popover and in a dialog on the settings screen.
 */
export function BringInPicker(props: { theme: PluginTheme; onBringIn: (agentId: string) => Promise<unknown>; onClose: () => void }) {
  const { theme, onBringIn, onClose } = props;
  const { t } = useTranslation(messages);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<{ id: string; title: string } | null>(null);
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const needle = search.trim().toLowerCase();
  // The app's agent list already leaves archived agents out; background agents are helpers Paseo hides too.
  const sessions = useAgents({
    where: (agent) =>
      !agent.background && agent.labels[STREAM_LABEL] === undefined && (!needle || (agent.title ?? "").toLowerCase().includes(needle)),
    orderBy: ["lastActivityAt", "desc"],
  });
  const button = { minHeight: 32, paddingHorizontal: 12, borderRadius: 8, justifyContent: "center" as const };
  const bring = async () => {
    if (!picked) return;
    setState({ busy: true, error: null });
    try {
      await onBringIn(picked.id);
      onClose();
    } catch (error) {
      setState({ busy: false, error: (error as Error).message });
    }
  };

  if (picked) {
    return (
      <View style={{ gap: 12 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "600" }}>{t("bringIn.confirmTitle", { title: picked.title })}</Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{t("bringIn.confirmBody")}</Text>
        {state.error ? <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{state.error}</Text> : null}
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Press accessibilityRole="button" style={[button, { backgroundColor: theme.colors.surface2 }]} onPress={() => setPicked(null)}>
            <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>{t("bringIn.back")}</Text>
          </Press>
          <Press
            accessibilityRole="button"
            accessibilityState={{ disabled: state.busy }}
            disabled={state.busy}
            style={[button, { backgroundColor: theme.colors.accent }, state.busy && { opacity: 0.5 }]}
            onPress={bring}
          >
            <Text style={{ color: theme.colors.accentForeground, fontSize: 13, fontWeight: "600" }}>
              {state.busy ? t("bringIn.busy") : t("bringIn.confirm")}
            </Text>
          </Press>
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <TextInput
        value={search}
        onChangeText={setSearch}
        autoFocus
        placeholder={t("bringIn.search")}
        placeholderTextColor={theme.colors.foregroundMuted}
        accessibilityLabel={t("bringIn.search")}
        style={{
          minHeight: 36,
          paddingHorizontal: 10,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          color: theme.colors.foreground,
          fontSize: 14,
        }}
      />
      {sessions.length === 0 ? <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{t("bringIn.none")}</Text> : null}
      <ScrollView style={{ maxHeight: 360 }}>
        {sessions.slice(0, SHOWN).map((reference) => (
          <SessionOption key={reference.key} reference={reference} theme={theme} onPick={setPicked} />
        ))}
      </ScrollView>
    </View>
  );
}
