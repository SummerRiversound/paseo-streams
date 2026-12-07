import { type PluginScreenProps, usePaseo, useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import {
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { streamReadRpc, streamUpdateRpc } from "../shared/rpc";
import { INSTRUCTIONS_LIMIT } from "../shared/streams";

type Styles = ReturnType<typeof makeStyles>;
type Patch = { goal?: string; repos?: string[]; threadModel?: string | null; instructions?: string; memory?: string };

function makeStyles(theme: PluginTheme, compact: boolean) {
  return {
    screen: { flex: 1, backgroundColor: theme.colors.surface0 },
    body: { padding: compact ? 16 : 32, gap: 24, maxWidth: 760, width: "100%" as const, alignSelf: "center" as const },
    title: { color: theme.colors.foreground, fontSize: compact ? 22 : 26, fontWeight: "600" as const },
    editor: {
      minHeight: 160,
      padding: 12,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
      fontSize: 13,
      textAlignVertical: "top" as const,
    },
    footer: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, marginTop: 8 },
    count: { color: theme.colors.foregroundMuted, fontSize: 12, flex: 1 },
    over: { color: theme.colors.statusDanger },
    button: { minHeight: 32, paddingHorizontal: 12, borderRadius: 8, justifyContent: "center" as const },
    primary: { backgroundColor: theme.colors.accent },
    primaryText: { color: theme.colors.accentForeground, fontSize: 13, fontWeight: "600" as const },
    secondary: { backgroundColor: theme.colors.surface2 },
    secondaryText: { color: theme.colors.foreground, fontSize: 13 },
    hint: { color: theme.colors.foregroundMuted, fontSize: 13 },
    error: { color: theme.colors.statusDanger, fontSize: 13 },
  };
}

/** A multi-line editor that shows Save changes and Discard while it differs from what is saved. */
function TextEditor(props: {
  saved: string;
  limit?: number;
  placeholder: string;
  styles: Styles;
  saving: boolean;
  onSave: (text: string) => void;
}) {
  const { saved, limit, placeholder, styles, saving, onSave } = props;
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const dirty = draft !== saved;
  const tooLong = limit !== undefined && draft.length > limit;
  return (
    <View>
      <TextInput value={draft} onChangeText={setDraft} placeholder={placeholder} multiline style={styles.editor} />
      <View style={styles.footer}>
        <Text style={[styles.count, tooLong && styles.over]}>
          {limit ? `${draft.length.toLocaleString()} / ${limit.toLocaleString()}` : ""}
        </Text>
        {dirty ? (
          <>
            <Pressable
              accessibilityRole="button"
              style={[styles.button, styles.secondary]}
              onPress={() => setDraft(saved)}
            >
              <Text style={styles.secondaryText}>Discard</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: tooLong || saving }}
              disabled={tooLong || saving}
              style={[styles.button, styles.primary, (tooLong || saving) && { opacity: 0.5 }]}
              onPress={() => onSave(draft)}
            >
              <Text style={styles.primaryText}>{saving ? "Saving…" : "Save changes"}</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

export function StreamSettingsScreen({ theme, layout, params }: PluginScreenProps) {
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const name = params.name ?? "";
  const read = useRpc(streamReadRpc);
  const update = useRpc(streamUpdateRpc);
  const paseo = usePaseo();
  const toast = useToast();
  const queryClient = useQueryClient();
  const stream = useQuery({
    queryKey: ["streams", "settings", name],
    queryFn: () => read({ name }),
    enabled: Boolean(name),
  });
  const models = useQuery({
    queryKey: ["streams", "claude-models"],
    queryFn: async () => (await paseo.providers.listModels("claude")).models ?? [],
  });
  const [goal, setGoal] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (patch: Patch) => update({ name, ...patch }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["streams"] });
      toast.show("Saved", { variant: "success" });
    },
    onError: (error) => toast.error(error.message),
  });

  if (!name)
    return <Text style={[styles.hint, { padding: 24 }]}>Open stream settings from a stream's header menu.</Text>;
  if (stream.error) return <Text style={[styles.error, { padding: 24 }]}>{stream.error.message}</Text>;
  if (!stream.data) return <Text style={[styles.hint, { padding: 24 }]}>Loading…</Text>;
  const { record, folder, instructions, memory } = stream.data;
  const modelOptions = [
    { label: "Let the coordinator choose", value: "" },
    ...(models.data ?? [])
      .filter((model) => !model.legacy)
      .map((model) => ({ label: model.label, value: `claude/${model.id}` })),
  ];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
      <Text style={styles.title}>{record.name} settings</Text>

      <SettingsSection title="General">
        <SettingsCard>
          <SettingsRow label="Name" hint={`The folder ${folder}`} />
          <SettingsInput
            label="Goal"
            hint="One line the coordinator works toward."
            initialValue={record.goal}
            placeholder="Hold p95 API latency under 200 ms"
            onChangeText={setGoal}
          />
          {goal !== null && goal !== record.goal ? (
            <SettingsRow label="">
              <Pressable
                accessibilityRole="button"
                style={[styles.button, styles.primary]}
                onPress={() => save.mutate({ goal }, { onSuccess: () => setGoal(null) })}
              >
                <Text style={styles.primaryText}>Save goal</Text>
              </Pressable>
            </SettingsRow>
          ) : null}
          <SettingsSelect
            label="Threads"
            hint="The model the coordinator starts new threads on."
            value={record.threadModel ?? ""}
            options={modelOptions}
            onValueChange={(value) => save.mutate({ threadModel: value || null })}
          />
          <SettingsRow label="Coordinator" hint="Change its model with the model picker in the coordinator chat." />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title="Instructions"
        info="Sent to every agent of the stream when it opens. Changes reach agents the next time they open."
      >
        <TextEditor
          saved={instructions ?? ""}
          limit={INSTRUCTIONS_LIMIT}
          placeholder={
            "What the stream is for, which branch to start from, how a thread checks its work, what needs your go-ahead."
          }
          styles={styles}
          saving={save.isPending}
          onSave={(text) => save.mutate({ instructions: text })}
        />
      </SettingsSection>

      <SettingsSection
        title="Memory"
        info="Notes the stream's agents keep, one per line. Agents add to it when asked to remember something."
      >
        <TextEditor
          saved={memory ?? ""}
          limit={INSTRUCTIONS_LIMIT}
          placeholder="- The checkout API is owned by the payments team"
          styles={styles}
          saving={save.isPending}
          onSave={(text) => save.mutate({ memory: text })}
        />
      </SettingsSection>

      <SettingsSection
        title="Repositories"
        info="One absolute path per line. Threads that change code work in a worktree of these."
      >
        <TextEditor
          saved={record.repos.join("\n")}
          placeholder="/Users/you/code/shop"
          styles={styles}
          saving={save.isPending}
          onSave={(text) =>
            save.mutate({
              repos: text
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean),
            })
          }
        />
      </SettingsSection>
    </ScrollView>
  );
}
