import { openExternalUrl, usePaseo, useRpc, useTranslation } from "@getpaseo/plugin/client";
import { WorkspaceRowBadge, useToast } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { type InboxItem, type InboxKind, inboxStreams } from "../shared/inbox";
import { inboxAnswerRpc, inboxListRpc } from "../shared/rpc";
import { RESOLUTION_KEY, agoParts } from "../shared/status";
import { Press } from "./motion";
import { type Translate, messages } from "./i18n";

const INBOX_QUERY = ["streams", "inbox"] as const;

/** What the user answered on this client, newest first; an answered item stays hidden while the daemon catches up. */
export interface Answered {
  item: InboxItem;
  answer: string;
  at: number;
}
let answered: Answered[] = [];
const listeners = new Set<() => void>();
const HIDE_MS = 60_000;

function remember(item: InboxItem, answer: string) {
  answered = [{ item, answer, at: Date.now() }, ...answered.filter((entry) => entry.item.id !== item.id)].slice(0, 50);
  for (const listener of listeners) listener();
}

export function useAnswered(): Answered[] {
  return useSyncExternalStore(
    (listener) => (listeners.add(listener), () => listeners.delete(listener)),
    () => answered,
  );
}

/** The inbox of one stream, or of every stream without one, with what this client just answered left out. */
export function useInbox(stream?: string) {
  const list = useRpc(inboxListRpc);
  const query = useQuery({
    queryKey: [...INBOX_QUERY, stream ?? ""],
    queryFn: () => list(stream === undefined ? {} : { stream }),
    refetchInterval: 10_000,
  });
  const done = useAnswered();
  const items = useMemo(() => {
    const hidden = new Set(done.filter((entry) => Date.now() - entry.at < HIDE_MS).map((entry) => entry.item.id));
    return (query.data?.items ?? []).filter((item) => !hidden.has(item.id));
  }, [query.data, done]);
  return { items, loading: query.isLoading, error: query.error };
}

/** Sends an answer, or marks a failed or reviewed thread resolved, and drops the item everywhere on this client. */
export function useInboxAnswer() {
  const answerRpc = useRpc(inboxAnswerRpc);
  const paseo = usePaseo();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { t } = useTranslation(messages);
  return useMutation({
    mutationFn: async ({ item, answer, resolve }: { item: InboxItem; answer: string; resolve?: boolean }) => {
      if (resolve) await paseo.agents.ref(item.agentId).setMetadata({ [RESOLUTION_KEY]: "resolved" });
      else await answerRpc({ agentId: item.agentId, questionId: item.questionId, permissionId: item.permissionId, answer });
    },
    onSuccess: (_result, { item, answer }) => {
      remember(item, answer);
      void queryClient.invalidateQueries({ queryKey: ["streams"] });
    },
    onError: (error) => toast.error(t("inbox.answerFailed", { message: error.message })),
  });
}

export const KIND_TONE: Record<InboxKind, "warning" | "danger" | "info"> = {
  decision: "warning",
  permission: "warning",
  review: "info",
  failure: "danger",
};

export function itemText(t: Translate, item: InboxItem): string {
  if (item.kind === "review") return item.pr?.number ? t("summary.readyNumber", { number: item.pr.number }) : t("summary.ready");
  return item.text || (item.kind === "failure" ? t("summary.failed") : t("summary.approval"));
}

export function itemFrom(t: Translate, item: InboxItem, withStream = false): string {
  const name = item.agentId === item.coordinatorId ? t("inbox.coordinator") : (item.agentTitle ?? t("usage.untitled"));
  const age = agoParts(Date.now() - Date.parse(item.at));
  const parts = [...(withStream ? [item.streamTitle] : []), name, t(`age.${age.unit}`, { n: age.n })];
  if (item.blocks.length > 0) parts.push(t("inbox.blocks", { count: item.blocks.length }));
  return parts.join(" · ");
}

export function makeInboxStyles(theme: PluginTheme) {
  const c = theme.colors;
  const button = { minHeight: 32, paddingHorizontal: 12, borderRadius: 8, justifyContent: "center" as const, alignItems: "center" as const };
  return {
    card: { gap: 6, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface1 },
    cardHover: { borderColor: c.foregroundMuted },
    top: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, flexWrap: "wrap" as const },
    meta: { color: c.foregroundMuted, fontSize: 12, flexShrink: 1 },
    text: { color: c.foreground, fontSize: 14 },
    buttons: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6 },
    button: { ...button, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface2 },
    buttonText: { color: c.foreground, fontSize: 13 },
    disabled: { opacity: 0.5 },
  };
}
type InboxStyles = ReturnType<typeof makeInboxStyles>;

export function KindBadge({ kind }: { kind: InboxKind }) {
  const { t } = useTranslation(messages);
  return <WorkspaceRowBadge label={t(`inbox.kind.${kind}`)} tone={KIND_TONE[kind]} />;
}

/** The one-press answers an item offers: its quick answers, allow or deny, or the pull request. */
export function QuickAnswers(props: {
  item: InboxItem;
  styles: InboxStyles;
  onOpenAgent: (item: InboxItem) => void;
  onAnswered?: (item: InboxItem) => void;
}) {
  const { item, styles, onOpenAgent, onAnswered } = props;
  const { t } = useTranslation(messages);
  const answer = useInboxAnswer();
  const busy = answer.isPending;
  const button = (key: string, label: string, onPress: () => void) => (
    <Press key={key} accessibilityRole="button" disabled={busy} style={[styles.button, busy && styles.disabled]} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Press>
  );
  const done = { onSuccess: () => onAnswered?.(item) };
  const send = (text: string) => answer.mutate({ item, answer: text }, done);
  const resolve = () => answer.mutate({ item, answer: t("inbox.markResolved"), resolve: true }, done);
  const buttons =
    item.kind === "permission"
      ? [button("allow", t("inbox.allow"), () => send("allow")), button("deny", t("inbox.deny"), () => send("deny"))]
      : item.kind === "decision"
        ? item.options.map((option) => button(option, option, () => send(option)))
        : item.kind === "review"
          ? [
              item.pr?.url ? button("pr", t("inbox.openPr"), () => void openExternalUrl(item.pr!.url!)) : null,
              button("resolve", t("inbox.markResolved"), resolve),
            ]
          : [button("open", t("inbox.openThread"), () => onOpenAgent(item)), button("resolve", t("inbox.markResolved"), resolve)];
  const shown = buttons.filter(Boolean);
  return shown.length > 0 ? <View style={styles.buttons}>{shown}</View> : null;
}

/** One inbox item as a card: its kind, who asks and for how long, the question and its quick answers. */
export function InboxCard(props: {
  item: InboxItem;
  theme: PluginTheme;
  onSelect: (item: InboxItem) => void;
  onOpenAgent: (item: InboxItem) => void;
  withStream?: boolean;
}) {
  const { item, theme, onSelect, onOpenAgent, withStream } = props;
  const { t } = useTranslation(messages);
  const styles = useMemo(() => makeInboxStyles(theme), [theme]);
  const text = itemText(t, item);
  return (
    <View style={styles.card}>
      <Press accessibilityRole="button" accessibilityLabel={`${t(`inbox.kind.${item.kind}`)}, ${text}`} pressScale={0.99} onPress={() => onSelect(item)}>
        <View style={styles.top}>
          <KindBadge kind={item.kind} />
          <Text style={styles.meta} numberOfLines={1}>
            {itemFrom(t, item, withStream)}
          </Text>
        </View>
        <Text style={[styles.text, { marginTop: 6 }]} numberOfLines={4}>
          {text}
        </Text>
      </Press>
      <QuickAnswers item={item} styles={styles} onOpenAgent={onOpenAgent} />
    </View>
  );
}

/** A stream's inbox as cards, or the empty, loading or error line. */
export function InboxCards(props: {
  stream: string;
  theme: PluginTheme;
  onSelect: (item: InboxItem) => void;
  onOpenAgent: (item: InboxItem) => void;
}) {
  const { stream, theme, onSelect, onOpenAgent } = props;
  const { t } = useTranslation(messages);
  const { items, loading, error } = useInbox(stream);
  const muted = { color: theme.colors.foregroundMuted, fontSize: 13, marginTop: 8 };
  if (error) return <Text style={muted}>{t("inbox.readError", { message: error.message })}</Text>;
  if (loading) return <Text style={muted}>{t("loading")}</Text>;
  if (items.length === 0) return <Text style={muted}>{t("inbox.empty")}</Text>;
  return (
    <View style={{ gap: 8 }}>
      {items.map((item) => (
        <InboxCard key={item.id} item={item} theme={theme} onSelect={onSelect} onOpenAgent={onOpenAgent} />
      ))}
    </View>
  );
}

/**
 * Every stream's inbox in one list, items holding up the most threads first, with a stream filter.
 * With a `current` stream the filter starts on it, so a stream's summary leads with its own items.
 */
export function AllStreamsInbox(props: {
  current?: { stream: string; title: string };
  theme: PluginTheme;
  onSelect: (item: InboxItem) => void;
  onOpenAgent: (item: InboxItem) => void;
}) {
  const { current, theme, onSelect, onOpenAgent } = props;
  const { t } = useTranslation(messages);
  const { items, loading, error } = useInbox();
  const [only, setOnly] = useState<string | null>(current?.stream ?? null);
  const streams = inboxStreams(items, current);
  const shown = only ? items.filter((item) => item.stream === only) : items;
  const c = theme.colors;
  const muted = { color: c.foregroundMuted, fontSize: 13 };
  const chip = (key: string, label: string, on: boolean, onPress: () => void) => (
    <Press
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[
        { paddingHorizontal: 10, minHeight: 28, borderRadius: 14, borderWidth: 1, borderColor: c.border, justifyContent: "center" as const },
        on && { backgroundColor: c.surface2, borderColor: c.foregroundMuted },
      ]}
      onPress={onPress}
    >
      <Text style={{ color: c.foreground, fontSize: 12 }}>{label}</Text>
    </Press>
  );
  if (error) return <Text style={muted}>{t("inbox.readError", { message: error.message })}</Text>;
  if (loading) return <Text style={muted}>{t("loading")}</Text>;
  if (items.length === 0) return <Text style={muted}>{t("inbox.empty")}</Text>;
  return (
    <View style={{ gap: 8 }}>
      {streams.length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {chip("all", t("inbox.allStreams", { count: items.length }), only === null, () => setOnly(null))}
          {streams.map((entry) => chip(entry.stream, `${entry.title} ${entry.count}`, only === entry.stream, () => setOnly(entry.stream)))}
        </View>
      ) : null}
      {shown.length === 0 ? <Text style={muted}>{t("inbox.empty")}</Text> : null}
      {shown.map((item) => (
        <InboxCard key={item.id} item={item} theme={theme} onSelect={onSelect} onOpenAgent={onOpenAgent} withStream={only === null} />
      ))}
    </View>
  );
}
