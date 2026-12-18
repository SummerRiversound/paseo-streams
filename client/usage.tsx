import { type AgentRef, useAgent, useRpc, useTranslation } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Text, View } from "react-native";
import { type UsageRow, streamUsageRpc } from "../shared/rpc";
import type { Group } from "../shared/status";
import { type RankedRow, rankUsage } from "../shared/usage";
import { Mark, makeStyles as makeMarkStyles } from "./sidebar-rows";
import { SectionHeader, useListStyles } from "./list-parts";
import { Press } from "./motion";
import { formatPercent, formatUsd } from "./format";
import { messages } from "./i18n";

/** A live thread of the stream: its current group (for the sidebar's mark) and its reference (to open it). */
export type LiveThread = { group: Group; reference: AgentRef };

function makeStyles(theme: PluginTheme) {
  const c = theme.colors;
  return {
    label: { color: c.foregroundMuted, fontSize: 12 },
    total: { color: c.foreground, fontSize: 48, fontWeight: "600" as const, fontVariant: ["tabular-nums" as const] },
    note: { color: c.foregroundMuted, fontSize: 13 },
    error: { color: c.statusDanger, fontSize: 13 },
    row: { height: 34 },
    // The title column stays 240px so the bars start together; on a phone it gives way.
    title: { width: 240, flexShrink: 1, fontSize: 14, color: c.foreground },
    cell: { flex: 1, flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minWidth: 0 },
    bar: { height: 6, borderTopRightRadius: 3, borderBottomRightRadius: 3, backgroundColor: c.foregroundMuted },
    unknown: { color: c.foregroundMuted, fontSize: 12, flexShrink: 1 },
    amount: { width: 72, textAlign: "right" as const, color: c.foreground, fontSize: 13, fontVariant: ["tabular-nums" as const] },
  };
}

function UsageAgentRow(props: {
  row: RankedRow<UsageRow>;
  live: LiveThread | undefined;
  theme: PluginTheme;
  styles: ReturnType<typeof makeStyles>;
  onOpen: (agentId: string, workspaceId: string) => void;
}) {
  const { row, live, theme, styles, onOpen } = props;
  const { t, locale } = useTranslation(messages);
  const list = useListStyles(theme);
  const markStyles = useMemo(() => makeMarkStyles(theme), [theme]);
  const agent = useAgent(live?.reference ?? "", (a) => ({ workspaceId: a.workspaceId, failed: a.status === "error" || a.attentionReason === "error" }));
  const c = theme.colors;
  const title = row.role === "coordinator" ? t("coordinator") : (row.title ?? t("usage.untitled"));
  const opens = !row.archived && row.role === "thread" && agent !== null;
  const mark = row.archived ? (
    <Icon name="Archive" size={12} color={c.foregroundMuted} />
  ) : row.role === "coordinator" ? (
    <Icon name="Bot" size={14} color={c.accent} />
  ) : live ? (
    <Mark group={live.group} theme={theme} styles={markStyles} color={agent?.failed ? c.statusDanger : undefined} />
  ) : null;
  const amount = formatUsd(row.costUsd, locale);
  const label = [
    title,
    row.archived ? t("usage.archived") : null,
    row.share === null ? t("usage.noCost") : `${amount}, ${t("usage.share", { share: formatPercent(row.share, locale) })}`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Press
      accessibilityRole={opens ? "button" : undefined}
      accessibilityLabel={label}
      disabled={!opens}
      pressScale={1}
      hoverStyle={opens ? list.hover : undefined}
      style={[list.row, styles.row]}
      onPress={() => agent && onOpen(row.id, agent.workspaceId)}
    >
      <View style={list.mark}>{mark}</View>
      <Text style={[styles.title, row.archived && { color: c.foregroundMuted }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.cell}>
        {row.width === null ? (
          <>
            <Icon name="Info" size={12} color={c.foregroundMuted} />
            <Text style={styles.unknown} numberOfLines={1}>
              {t("usage.noCost")}
            </Text>
          </>
        ) : (
          <View style={[styles.bar, { width: `${row.width * 100}%` }]} />
        )}
      </View>
      <Text style={[styles.amount, row.costUsd === null && { color: c.foregroundMuted }]}>{amount}</Text>
    </Press>
  );
}

/**
 * What the stream cost: the total, then every agent ranked by cost with a bar, archived ones included. An agent
 * that reports no cost shows "—" and stays out of the total, never $0. `threads` gives a live thread's mark.
 */
export function UsageTab(props: {
  name: string;
  threads: ReadonlyMap<string, LiveThread>;
  theme: PluginTheme;
  onOpen: (agentId: string, workspaceId: string) => void;
}) {
  const { name, threads, theme, onOpen } = props;
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t, locale } = useTranslation(messages);
  const read = useRpc(streamUsageRpc);
  const usage = useQuery({ queryKey: ["streams", "usage", name], queryFn: () => read({ name }) });
  const ranked = useMemo(() => (usage.data ? rankUsage(usage.data.rows) : null), [usage.data]);
  if (!ranked) {
    return usage.error ? (
      <Text style={styles.error}>{t("usage.error", { message: usage.error.message })}</Text>
    ) : (
      <Text style={styles.note}>{t("loading")}</Text>
    );
  }
  const counts = [
    t("usage.agents", { count: ranked.agents }),
    ranked.archived ? t("usage.archivedIncluded", { count: ranked.archived }) : null,
    ranked.unknown ? t("usage.leftOut", { count: ranked.unknown }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View>
      <Text style={styles.label}>{t("usage.totalCost")}</Text>
      <Text style={styles.total} numberOfLines={1} adjustsFontSizeToFit>
        {formatUsd(ranked.totalUsd, locale)}
      </Text>
      <Text style={styles.note}>{counts}</Text>
      <SectionHeader title={t("usage.byAgent")} count={ranked.agents} note={t("usage.byCost")} theme={theme} />
      {ranked.rows.map((row) => (
        <UsageAgentRow key={row.id} row={row} live={threads.get(row.id)} theme={theme} styles={styles} onOpen={onOpen} />
      ))}
    </View>
  );
}
