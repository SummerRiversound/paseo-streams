import { openExternalUrl, usePaseo, useRpc, useTranslation } from "@getpaseo/plugin/client";
import { Icon, WorkspaceRowBadge, useToast } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import { Platform, Text, View } from "react-native";
import type { InboxItem, InboxKind } from "../shared/inbox";
import { inboxAnswerRpc, inboxListRpc } from "../shared/rpc";
import { RESOLUTION_KEY, agoParts } from "../shared/status";
import { EmptyNote } from "./list-parts";
import { Press, PulseDot } from "./motion";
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

/** Who asks: the coordinator or the thread's title. */
function itemAgent(t: Translate, item: InboxItem): string {
  return item.agentId === item.coordinatorId ? t("inbox.coordinator") : (item.agentTitle ?? t("usage.untitled"));
}

export function itemFrom(t: Translate, item: InboxItem): string {
  const age = agoParts(Date.now() - Date.parse(item.at));
  const parts = [itemAgent(t, item), t(`age.${age.unit}`, { n: age.n })];
  if (item.blocks.length > 0) parts.push(t("inbox.blocks", { count: item.blocks.length }));
  return parts.join(" · ");
}

export function makeInboxStyles(theme: PluginTheme) {
  const c = theme.colors;
  const button = { minHeight: 28, paddingHorizontal: 10, borderRadius: 8, flexDirection: "row" as const, gap: 6, justifyContent: "center" as const, alignItems: "center" as const };
  return {
    // Full width with 1px dividers; the negative margin keeps the text in line with the rows around it.
    row: { gap: 6, paddingVertical: 12, paddingHorizontal: 14, marginHorizontal: -14, borderTopWidth: 1, borderTopColor: c.border },
    rowFirst: { borderTopWidth: 0 },
    rowSelected: { backgroundColor: c.surface2 },
    top: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, flexWrap: "wrap" as const },
    line: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
    mark: { width: 12, alignItems: "center" as const },
    kind: { color: c.foreground, fontSize: 12, fontWeight: "500" as const, flexShrink: 0 },
    from: { flexDirection: "row" as const, flex: 1, minWidth: 0 },
    meta: { color: c.foregroundMuted, fontSize: 12, flexShrink: 1 },
    metaFixed: { color: c.foregroundMuted, fontSize: 12, flexShrink: 0, fontVariant: ["tabular-nums" as const] },
    blocks: { color: c.statusWarning, fontSize: 12, flexShrink: 0 },
    // Lines under the first start where its text does, past the mark column.
    indent: { paddingLeft: 20 },
    text: { color: c.foreground, fontSize: 14 },
    command: {
      color: c.foreground,
      fontSize: 13,
      fontFamily: Platform.select({ web: "ui-monospace, SFMono-Regular, Menlo, monospace", ios: "Menlo", default: "monospace" }),
      backgroundColor: c.surface1,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 6,
    },
    buttons: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6 },
    button: { ...button, backgroundColor: c.surface2 },
    textButton: { ...button, paddingHorizontal: 6 },
    buttonText: { color: c.foreground, fontSize: 13 },
    textButtonText: { color: c.foregroundMuted, fontSize: 13 },
    disabled: { opacity: 0.5 },
  };
}
export function KindBadge({ kind }: { kind: InboxKind }) {
  const { t } = useTranslation(messages);
  return <WorkspaceRowBadge label={t(`inbox.kind.${kind}`)} tone={KIND_TONE[kind]} />;
}

/** The sidebar's marks: an answer you owe pulses, a review is a ready dot, a failure a `statusDanger` dot. */
function KindMark({ kind, theme }: { kind: InboxKind; theme: PluginTheme }) {
  const c = theme.colors;
  if (kind === "decision" || kind === "permission") return <PulseDot color={c.statusWarning} size={8} />;
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: kind === "review" ? c.statusSuccess : c.statusDanger }} />;
}

/** The one-press answers an item offers: its quick answers, allow or deny, or the pull request. */
export function QuickAnswers(props: {
  item: InboxItem;
  theme: PluginTheme;
  onOpenAgent: (item: InboxItem) => void;
  onAnswered?: (item: InboxItem) => void;
}) {
  const { item, theme, onOpenAgent, onAnswered } = props;
  const { t } = useTranslation(messages);
  const styles = useMemo(() => makeInboxStyles(theme), [theme]);
  const answer = useInboxAnswer();
  const busy = answer.isPending;
  const button = (key: string, label: string, onPress: () => void, options: { icon?: string; text?: boolean } = {}) => (
    <Press
      key={key}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      style={[options.text ? styles.textButton : styles.button, busy && styles.disabled]}
      onPress={onPress}
    >
      {options.icon ? <Icon name={options.icon} size={14} color={theme.colors.foreground} /> : null}
      <Text style={options.text ? styles.textButtonText : styles.buttonText}>{label}</Text>
    </Press>
  );
  const done = { onSuccess: () => onAnswered?.(item) };
  const send = (text: string) => answer.mutate({ item, answer: text }, done);
  const resolve = () => answer.mutate({ item, answer: t("inbox.markResolved"), resolve: true }, done);
  const buttons =
    item.kind === "permission"
      ? [button("allow", t("inbox.allow"), () => send("allow"), { icon: "ShieldCheck" }), button("deny", t("inbox.deny"), () => send("deny"), { text: true })]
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

/**
 * One inbox item as a full-width row: its mark and kind, who asks and for how long, how many threads it
 * holds up, the question (a permission's command in a code block) and its answers. `first` drops the divider above.
 */
export function InboxRow(props: {
  item: InboxItem;
  theme: PluginTheme;
  onSelect: (item: InboxItem) => void;
  onOpenAgent: (item: InboxItem) => void;
  onAnswered?: (item: InboxItem) => void;
  selected?: boolean;
  first?: boolean;
}) {
  const { item, theme, onSelect, onOpenAgent, onAnswered, selected, first } = props;
  const { t } = useTranslation(messages);
  const styles = useMemo(() => makeInboxStyles(theme), [theme]);
  const text = itemText(t, item);
  const age = agoParts(Date.now() - Date.parse(item.at));
  return (
    <View style={[styles.row, first && styles.rowFirst, selected && styles.rowSelected]}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${t(`inbox.kind.${item.kind}`)}, ${text}, ${itemFrom(t, item)}`}
        accessibilityState={selected ? { selected: true } : undefined}
        pressScale={1}
        style={{ gap: 6 }}
        onPress={() => onSelect(item)}
      >
        <View style={styles.line}>
          <View style={styles.mark}>
            <KindMark kind={item.kind} theme={theme} />
          </View>
          <Text style={styles.kind}>{t(`inbox.kind.${item.kind}`)}</Text>
          {/* The thread's title gives way first, so the time and the blocked count stay whole. */}
          <View style={styles.from}>
            <Text style={styles.meta} numberOfLines={1}>
              {itemAgent(t, item)}
            </Text>
            <Text style={styles.metaFixed}>{` · ${t(`age.${age.unit}`, { n: age.n })}`}</Text>
          </View>
          {item.blocks.length > 0 ? <Text style={styles.blocks}>{t("inbox.blocks", { count: item.blocks.length })}</Text> : null}
        </View>
        <View style={styles.indent}>
          <Text style={item.kind === "permission" ? styles.command : styles.text} numberOfLines={3}>
            {text}
          </Text>
        </View>
      </Press>
      <View style={styles.indent}>
        <QuickAnswers item={item} theme={theme} onOpenAgent={onOpenAgent} onAnswered={onAnswered} />
      </View>
    </View>
  );
}

/**
 * A stream's inbox as rows, at most `limit` of them, or the empty, loading or error line. A refetch keeps
 * the rows shown; "Loading" appears only before the first read.
 */
export function InboxRows(props: {
  stream: string;
  theme: PluginTheme;
  onSelect: (item: InboxItem) => void;
  onOpenAgent: (item: InboxItem) => void;
  limit?: number;
}) {
  const { stream, theme, onSelect, onOpenAgent, limit } = props;
  const { t } = useTranslation(messages);
  const { items, loading, error } = useInbox(stream);
  const muted = { color: theme.colors.foregroundMuted, fontSize: 13 };
  if (loading) return <Text style={muted}>{t("loading")}</Text>;
  if (error && items.length === 0) return <Text style={muted}>{t("inbox.readError", { message: error.message })}</Text>;
  if (items.length === 0) return <EmptyNote icon="CircleCheck" text={t("inbox.empty")} theme={theme} />;
  return (
    <View>
      {items.slice(0, limit).map((item, index) => (
        <InboxRow key={item.id} item={item} theme={theme} onSelect={onSelect} onOpenAgent={onOpenAgent} first={index === 0} />
      ))}
    </View>
  );
}
