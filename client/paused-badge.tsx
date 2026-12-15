import { useTranslation } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Text, View } from "react-native";
import { messages } from "./i18n";

/** The "Paused" mark a paused stream carries on its card and in its Overview heading. */
export function PausedBadge({ theme }: { theme: PluginTheme }) {
  const { t } = useTranslation(messages);
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 999,
        backgroundColor: theme.colors.surface2,
      }}
    >
      <Text style={{ color: theme.colors.statusWarning, fontSize: 12, fontWeight: "600" }}>{t("pause.badge")}</Text>
    </View>
  );
}
