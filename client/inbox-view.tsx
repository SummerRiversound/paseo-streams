import { type PluginAgentPanelProps, type PluginClientContext, useAgent, useTranslation } from "@getpaseo/plugin/client";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { z } from "zod";
import { INBOX_FILTERS, type InboxFilter, type InboxItem, inboxFilter, nextAfterAnswer } from "../shared/inbox";
import { STREAM_LABEL } from "../shared/streams";
import { type Answered, KindBadge, QuickAnswers, itemFrom, itemText, makeInboxStyles, useAnswered, useInbox, useInboxAnswer } from "./inbox";
import { Press } from "./motion";
import { openThread } from "./navigate";
import { messages } from "./i18n";

/** `item` selects an inbox item; `at` makes a repeated open of the same item a new request. */
export const inboxPanelParams = z.object({ item: z.string().optional(), at: z.string().optional() });

function makeStyles(theme: PluginTheme, compact: boolean) {
  const c = theme.colors;
  return {
    ...makeInboxStyles(theme),
    screen: { flex: 1, flexDirection: "row" as const, backgroundColor: c.surface0 },
    left: compact ? { flex: 1 } : { width: 320, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderRightColor: c.border },
    leftBody: { paddingVertical: 16, paddingHorizontal: 12, gap: 2 },
    right: { flex: 1, minWidth: 0 },
    rightBody: { paddingVertical: 22, paddingHorizontal: compact ? 16 : 32, gap: 14 },
    chips: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6, marginBottom: 8 },
    chip: { paddingHorizontal: 10, minHeight: 28, borderRadius: 14, borderWidth: 1, borderColor: c.border, justifyContent: "center" as const },
    chipOn: { backgroundColor: c.surface2, borderColor: c.foregroundMuted },
    chipText: { color: c.foreground, fontSize: 12 },
    row: { gap: 4, padding: 8, borderRadius: 7, minHeight: 44 },
    rowHover: { backgroundColor: c.surface1 },
    rowSelected: { backgroundColor: c.surface2 },
    rowText: { color: c.foreground, fontSize: 14 },
    title: { color: c.foreground, fontSize: 20, fontWeight: "600" as const },
    section: { color: c.foregroundMuted, fontSize: 12, fontWeight: "600" as const },
    body: { color: c.foreground, fontSize: 14 },
    note: { color: c.foregroundMuted, fontSize: 13 },
    done: { color: c.statusSuccess, fontSize: 13 },
    input: {
      minHeight: 64,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface1,
      color: c.foreground,
      fontSize: 14,
    },
    filled: { minHeight: 32, paddingHorizontal: 12, borderRadius: 8, justifyContent: "center" as const, alignItems: "center" as const, backgroundColor: c.accent },
    filledText: { color: c.accentForeground, fontSize: 13, fontWeight: "600" as const },
    back: { flexDirection: "row" as const, alignItems: "center" as const, gap: 4, alignSelf: "flex-start" as const, minHeight: 32 },
  };
}
type Styles = ReturnType<typeof makeStyles>;

/** A thread the item names, pressable to open it. */
function RelatedThread({ id, styles, onOpen }: { id: string; styles: Styles; onOpen: (id: string, workspaceId: string) => void }) {
  const thread = useAgent(id, (agent) => ({ title: agent.title, workspaceId: agent.workspaceId, status: agent.status }));
  const { t } = useTranslation(messages);
  if (!thread) return null;
  return (
    <Press accessibilityRole="button" style={styles.row} hoverStyle={styles.rowHover} pressScale={0.99} onPress={() => onOpen(id, thread.workspaceId)}>
      <Text style={styles.rowText} numberOfLines={1}>
        └ {thread.title ?? t("usage.untitled")}
      </Text>
    </Press>
  );
}

function Detail(props: {
  item: InboxItem;
  styles: Styles;
  theme: PluginTheme;
  onAnswered: (item: InboxItem) => void;
  onOpen: (id: string, workspaceId: string) => void;
}) {
  const { item, styles, theme, onAnswered, onOpen } = props;
  const { t } = useTranslation(messages);
  const [draft, setDraft] = useState("");
  const answer = useInboxAnswer();
  useEffect(() => setDraft(""), [item.id]);
  const isCoordinator = item.agentId === item.coordinatorId;
  const related = isCoordinator ? item.blocks : [item.agentId];
  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    answer.mutate({ item, answer: text }, { onSuccess: () => onAnswered(item) });
  };
  return (
    <>
      <View style={styles.top}>
        <KindBadge kind={item.kind} />
        <Text style={styles.meta}>{itemFrom(t, item)}</Text>
      </View>
      <Text style={styles.title}>{itemText(t, item)}</Text>
      {item.why ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.section}>{t("inbox.why")}</Text>
          <Text style={styles.body}>{item.why}</Text>
        </View>
      ) : null}
      {related.length > 0 ? (
        <View style={{ gap: 2 }}>
          <Text style={styles.section}>{t("inbox.related")}</Text>
          {related.map((id) => (
            <RelatedThread key={id} id={id} styles={styles} onOpen={onOpen} />
          ))}
        </View>
      ) : null}
      <QuickAnswers item={item} styles={styles} onOpenAgent={(target) => onOpen(target.agentId, target.agentWorkspaceId)} onAnswered={onAnswered} />
      {item.kind === "permission" ? null : (
        <View style={{ gap: 8 }}>
          <Text style={styles.section}>{t("inbox.reply")}</Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            placeholder={t("inbox.replyPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            accessibilityLabel={t("inbox.reply")}
            style={styles.input}
          />
          <View style={styles.buttons}>
            <Press
              accessibilityRole="button"
              disabled={!draft.trim() || answer.isPending}
              style={[styles.filled, (!draft.trim() || answer.isPending) && styles.disabled]}
              onPress={submit}
            >
              <Text style={styles.filledText}>{t("inbox.send")}</Text>
            </Press>
            {isCoordinator ? null : (
              <Press accessibilityRole="button" style={styles.button} onPress={() => onOpen(item.agentId, item.agentWorkspaceId)}>
                <Text style={styles.buttonText}>{t("inbox.openThread")}</Text>
              </Press>
            )}
          </View>
        </View>
      )}
    </>
  );
}

function AnsweredRow({ entry, styles }: { entry: Answered; styles: Styles }) {
  const { t } = useTranslation(messages);
  const to = entry.item.agentId === entry.item.coordinatorId ? t("inbox.coordinator") : (entry.item.agentTitle ?? t("usage.untitled"));
  return (
    <View style={styles.row}>
      <Text style={styles.rowText} numberOfLines={2}>
        {itemText(t, entry.item)}
      </Text>
      <Text style={styles.done} numberOfLines={1}>
        {t("inbox.sentTo", { name: to, answer: entry.answer })}
      </Text>
    </View>
  );
}

/**
 * The stream's inbox wide: a list with filters on the left and the selected item on the right.
 * Paseo gives plugins no way to widen a pane, so this is its own tab, opened in the chat's pane.
 */
export function makeInboxPanel(client: PluginClientContext) {
  return function InboxPanel({ theme, layout, params, navigation, workspaceId, revision }: PluginAgentPanelProps<z.output<typeof inboxPanelParams>>) {
    const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
    const { t } = useTranslation(messages);
    const stream = useAgent(params.agentId, (agent) => agent.labels[STREAM_LABEL] ?? null);
    const { items, loading, error } = useInbox(stream ?? "");
    const answered = useAnswered().filter((entry) => entry.item.stream === stream);
    const [filter, setFilter] = useState<InboxFilter>("all");
    const [showDone, setShowDone] = useState(false);
    const [selected, setSelected] = useState<string | null>(params.item ?? null);
    // A notification or card opening this tab again selects its item.
    useEffect(() => {
      if (params.item) {
        setSelected(params.item);
        setFilter("all");
        setShowDone(false);
      }
    }, [params.item, params.at, revision]);
    const shown = items.filter((item) => inboxFilter(filter, item.kind));
    const current = shown.find((item) => item.id === selected) ?? (layout.compact ? null : (shown[0] ?? null));
    const open = (agentId: string, agentWorkspaceId: string) =>
      openThread(client, navigation, { threadId: agentId, threadWorkspaceId: agentWorkspaceId, coordinatorId: params.agentId, coordinatorWorkspaceId: workspaceId });
    const onAnswered = (item: InboxItem) => setSelected(nextAfterAnswer(shown, item.id));

    const list = (
      <ScrollView style={styles.left} contentContainerStyle={styles.leftBody}>
        <View style={styles.chips}>
          {INBOX_FILTERS.map((name) => (
            <Press
              key={name}
              accessibilityRole="button"
              accessibilityState={{ selected: !showDone && filter === name }}
              style={[styles.chip, !showDone && filter === name && styles.chipOn]}
              onPress={() => {
                setFilter(name);
                setShowDone(false);
              }}
            >
              <Text style={styles.chipText}>{name === "all" ? t("filter.all") : t(`inbox.kind.${name}`)}</Text>
            </Press>
          ))}
          <Press
            accessibilityRole="button"
            accessibilityState={{ selected: showDone }}
            style={[styles.chip, showDone && styles.chipOn]}
            onPress={() => setShowDone(!showDone)}
          >
            <Text style={styles.chipText}>{t("inbox.done", { count: answered.length })}</Text>
          </Press>
        </View>
        {showDone ? (
          answered.length > 0 ? (
            answered.map((entry) => <AnsweredRow key={`${entry.item.id}:${entry.at}`} entry={entry} styles={styles} />)
          ) : (
            <Text style={styles.note}>{t("inbox.noneDone")}</Text>
          )
        ) : error ? (
          <Text style={styles.note}>{t("inbox.readError", { message: error.message })}</Text>
        ) : loading ? (
          <Text style={styles.note}>{t("loading")}</Text>
        ) : shown.length === 0 ? (
          <Text style={styles.note}>{t("inbox.empty")}</Text>
        ) : (
          shown.map((item) => (
            <Press
              key={item.id}
              accessibilityRole="button"
              accessibilityState={{ selected: item.id === current?.id }}
              style={[styles.row, item.id === current?.id && styles.rowSelected]}
              hoverStyle={item.id === current?.id ? undefined : styles.rowHover}
              pressScale={0.99}
              onPress={() => setSelected(item.id)}
            >
              <View style={styles.top}>
                <KindBadge kind={item.kind} />
                <Text style={styles.meta} numberOfLines={1}>
                  {itemFrom(t, item)}
                </Text>
              </View>
              <Text style={styles.rowText} numberOfLines={2}>
                {itemText(t, item)}
              </Text>
            </Press>
          ))
        )}
      </ScrollView>
    );
    const detail = current ? (
      <ScrollView style={styles.right} contentContainerStyle={styles.rightBody}>
        {layout.compact ? (
          <Press accessibilityRole="button" style={styles.back} onPress={() => setSelected(null)}>
            <Icon name="ChevronLeft" size={16} color={theme.colors.foregroundMuted} />
            <Text style={styles.note}>{t("inbox.tab")}</Text>
          </Press>
        ) : null}
        <Detail item={current} styles={styles} theme={theme} onAnswered={onAnswered} onOpen={open} />
      </ScrollView>
    ) : null;
    if (layout.compact) return <View style={styles.screen}>{current && !showDone ? detail : list}</View>;
    return (
      <View style={styles.screen}>
        {list}
        {showDone ? null : detail}
      </View>
    );
  };
}
