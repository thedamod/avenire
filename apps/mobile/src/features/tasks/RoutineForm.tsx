import { useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { call } from "@avenire/client-runtime/rpc";
import { BotAvatar, useBotSettings } from "../bots/BotEditor";
import {
  botFor,
  delegationOptions,
  routineIdeas,
  routineTitle,
} from "@avenire/client-runtime/bots";
import type { ChatBot, CloudTask, FolderId } from "@avenire/contracts";
import { useApi } from "../../state/api";
import { colors } from "../../theme/tokens";
import {
  Button,
  ErrorState,
  Icon,
  Input,
  Pressable,
  ScrollFade,
  SkeletonRow,
  Switch,
  Text,
  errorMessage,
  type IconName,
} from "../../ui";
import { ChoiceSheet, FeatureSheetHeader as SheetHeader } from "./FeatureOverlay";
import { notebookColor } from "./notebookColor";
import { useScheduleData } from "./data";
import {
  READY_TIMES,
  formatClock,
  captureLabel,
  fromRules,
  fromSchedule,
  repeatLabel,
  toRules,
  toSchedule,
  type Repeat,
} from "@avenire/client-runtime/schedule";
import { TASK_OUTPUTS, readTaskOutputs, writeTaskOutputs, type TaskOutput } from "./task-outputs";

const outputIcons: readonly IconName[] = ["doc", "quiz", "lines", "widget", "video", "image"];
function OptionButton({
  label,
  selected,
  onPress,
  icon,
  swatch,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: IconName;
  swatch?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={[styles.option, { backgroundColor: selected ? colors["surface-4"] : "transparent" }]}
    >
      {swatch ? (
        <View style={{ width: 7, height: 9, borderRadius: 1, backgroundColor: swatch }} />
      ) : null}
      {icon ? <Icon name={icon} size={13} color={selected ? colors.fg : colors["fg-2"]} /> : null}
      <Text
        style={{
          fontSize: 12,
          lineHeight: 16,
          fontWeight: selected ? "500" : "400",
          color: selected ? colors.fg : colors["fg-2"],
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Creation and editing use the same prompt encoding and hydration rules as web. */
export function RoutineForm({
  task,
  botId = task?.botId ?? "ava",
  onClose,
  onSaved,
}: {
  botId?: ChatBot;
  task?: CloudTask;
  onClose: () => void;
  onSaved?: (task: CloudTask) => void;
}) {
  const api = useApi();
  const preferences = useBotSettings();
  const bot = botFor(botId, preferences);
  const { folders, settings } = useScheduleData();
  const [delegate, setDelegate] = useState(task?.delegateTo ?? "auto");
  const delegates = delegationOptions(preferences);
  const canDelegate = botId === "ava" && !task?.builtin && bot.delegation;
  const selected = delegates.find((option) => option.value === delegate);
  const [initial] = useState(() => ({
    ...(task
      ? fromSchedule(task.schedule)
      : {
          repeat: "weeknights" as Repeat,
          readyBy: undefined,
        }),
    ...(task ? fromRules(task.preHydration) : { folderIds: [] as FolderId[], captures: true }),
    ...(task ? readTaskOutputs(task.prompt) : { instructions: "", outputs: [] as TaskOutput[] }),
  }));
  const [title, setTitle] = useState(task?.title ?? "");
  const [instructions, setInstructions] = useState(initial.instructions);
  const [outputs, setOutputs] = useState<TaskOutput[]>(initial.outputs);
  const [folderIds, setFolderIds] = useState<FolderId[]>(initial.folderIds);
  const [captures, setCaptures] = useState(initial.captures);
  const [network, setNetwork] = useState(task?.network ?? "packages");
  const [repeat, setRepeat] = useState<Repeat>(initial.repeat);
  const [customTime, setReadyBy] = useState(initial.readyBy);
  const readyBy = customTime ?? settings.data?.settings.resultsReadyBy ?? "07:00";
  const [scopeChanged, setScopeChanged] = useState(false);
  const [scheduleChanged, setScheduleChanged] = useState(false);
  const [email, setEmail] = useState(task?.delivery.email ?? false);
  const [keepWorkspace, setKeepWorkspace] = useState((task?.workspace ?? "keep") === "keep");
  const [advanced, setAdvanced] = useState(false);
  const [more, setMore] = useState(false);
  const [choice, setChoice] = useState<"repeat" | "time" | "delegate">();
  const [scrolled, setScrolled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const locked = useRef(false);
  const prompt = writeTaskOutputs(instructions, outputs);
  const valid = instructions.trim().length > 0 && prompt.length > 0 && prompt.length <= 20_000;
  const activeFolders = (folders.data ?? []).filter(
    (folder) => folder.archivedAt === null || folderIds.includes(folder.id),
  );
  const visibleFolders = more
    ? activeFolders
    : activeFolders.filter((folder, i) => i < 2 || folderIds.includes(folder.id));
  async function save() {
    if (!valid || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    const input = {
      ...(canDelegate && selected ? { delegateTo: delegate === "auto" ? null : delegate } : {}),
      title: routineTitle(title, instructions),
      prompt,
      network,
      schedule: task && !scheduleChanged ? task.schedule : toSchedule(repeat, readyBy),
      timeZone:
        task && !scheduleChanged
          ? task.timeZone
          : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      preHydration:
        task && !scopeChanged
          ? task.preHydration
          : toRules(folderIds, captures, task?.preHydration),
      delivery: { email },
      workspace: keepWorkspace ? ("keep" as const) : ("delete" as const),
    };
    try {
      const saved = task
        ? await call(api, (client) => client["cloud.updateTask"]({ taskId: task.id, patch: input }))
        : await call(api, (client) =>
            client["cloud.createTask"]({ ...input, botId, enabled: true }),
          );
      onSaved?.(saved);
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.sheet }}>
      <SheetHeader title={task ? "Edit routine" : "New routine"} onClose={onClose} />
      <ScrollFade color={colors.sheet} top={scrolled}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          onScroll={(event) => setScrolled(event.nativeEvent.contentOffset.y > 2)}
          scrollEventThrottle={32}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 6,
            paddingBottom: 24,
            gap: 18,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <BotAvatar bot={bot} size={38} />
            <Text color="fg">{bot.name}</Text>
            {canDelegate ? (
              <Text variant="meta">{selected?.label ?? "Specialist unavailable"}</Text>
            ) : null}
          </View>
          <Input
            accessibilityLabel="Routine instructions"
            value={instructions}
            onChangeText={setInstructions}
            maxLength={20_000}
            multiline
            placeholder={`What should ${bot.name} do for you?`}
            style={styles.multiline}
          />
          {!task && !instructions ? (
            <View style={styles.options}>
              {routineIdeas.map((idea) => (
                <OptionButton
                  key={idea.label}
                  label={idea.label}
                  selected={false}
                  onPress={() => setInstructions(idea.prompt)}
                />
              ))}
            </View>
          ) : null}
          <View style={{ gap: 8 }}>
            <Text variant="label">Sources</Text>
            {folders.loading && !folders.data ? (
              <SkeletonRow />
            ) : folders.error && !folders.data ? (
              <ErrorState
                message="Couldn't load notebooks."
                onRetry={() => void folders.refetch()}
              />
            ) : null}
            <View style={styles.options}>
              {visibleFolders.map((folder) => (
                <OptionButton
                  key={folder.id}
                  label={folder.name}
                  swatch={notebookColor(folder.color)}
                  selected={folderIds.includes(folder.id)}
                  onPress={() => {
                    setScopeChanged(true);
                    setFolderIds((ids) =>
                      ids.includes(folder.id)
                        ? ids.filter((id) => id !== folder.id)
                        : [...ids, folder.id],
                    );
                  }}
                />
              ))}
              <OptionButton
                label={captureLabel(task?.preHydration)}
                selected={captures}
                onPress={() => {
                  setScopeChanged(true);
                  setCaptures(!captures);
                }}
              />
              <OptionButton
                label="The web"
                selected={network === "open"}
                onPress={() => setNetwork(network === "open" ? "packages" : "open")}
              />
              {activeFolders.length > 2 ? (
                <OptionButton
                  label={more ? "Less" : "More"}
                  icon={more ? "chevU" : "plus"}
                  selected={false}
                  onPress={() => setMore(!more)}
                />
              ) : null}
            </View>
            {!folderIds.length && !captures ? (
              <Text variant="meta">No notebooks or captures selected.</Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: advanced }}
            onPress={() => setAdvanced(!advanced)}
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              minHeight: 44,
              alignItems: "center",
            }}
          >
            <Text color="fg">More options</Text>
            <Icon name={advanced ? "chevU" : "chevD"} size={15} />
          </Pressable>
          {advanced ? (
            <>
              {canDelegate && (
                <View style={{ gap: 8 }}>
                  <Text variant="label">Delegation</Text>
                  <Button
                    variant="secondary"
                    onPress={() => setChoice("delegate")}
                    style={{ height: 44 }}
                    accessibilityLabel="Choose delegation"
                  >
                    <Text color="fg" style={{ flex: 1 }}>
                      {selected?.label ?? "Specialist unavailable"}
                    </Text>
                    <Icon name="chevD" size={12} />
                  </Button>
                  <Text variant="meta">{bot.name} takes over if the specialist is busy.</Text>
                </View>
              )}
              <Input
                label="Routine name"
                maxLength={200}
                value={title}
                onChangeText={setTitle}
                placeholder={instructions ? routineTitle("", instructions) : "Optional"}
              />
              <View style={{ gap: 8 }}>
                <Text variant="label">Include in the report</Text>
                <View style={styles.options}>
                  {TASK_OUTPUTS.map((output, index) => (
                    <OptionButton
                      key={output}
                      label={output}
                      icon={outputIcons[index]!}
                      selected={outputs.includes(output)}
                      onPress={() =>
                        setOutputs((items) =>
                          items.includes(output)
                            ? items.filter((item) => item !== output)
                            : [...items, output],
                        )
                      }
                    />
                  ))}
                </View>
              </View>
              <View
                style={{
                  minHeight: 48,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  borderTopWidth: 1,
                  borderTopColor: colors.line,
                  paddingTop: 12,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text color="fg">Email me when it's ready</Text>
                  <Text variant="meta">The report is always on home.</Text>
                </View>
                <View style={{ minHeight: 44, justifyContent: "center" }}>
                  <Switch
                    value={email}
                    onValueChange={setEmail}
                    accessibilityLabel="Email me when it's ready"
                  />
                </View>
              </View>
              <View
                style={{
                  minHeight: 48,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  borderTopWidth: 1,
                  borderTopColor: colors.line,
                  paddingTop: 12,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text color="fg">Keep {bot.name}’s workspace</Text>
                  <Text variant="meta">
                    Off deletes the sandbox after each run. Your report and files stay.
                  </Text>
                </View>
                <View style={{ minHeight: 44, justifyContent: "center" }}>
                  <Switch
                    value={keepWorkspace}
                    onValueChange={setKeepWorkspace}
                    accessibilityLabel={`Keep ${bot.name}’s workspace`}
                  />
                </View>
              </View>
            </>
          ) : null}
          {error ? <ErrorState message={error} /> : null}
          {prompt.length > 20_000 ? (
            <ErrorState message="Instructions and output choices must fit within 20,000 characters." />
          ) : null}
        </ScrollView>
      </ScrollFade>
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: colors.line,
          paddingHorizontal: 20,
          paddingTop: 14,
          paddingBottom: 12,
          gap: 16,
        }}
      >
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Button
            variant="secondary"
            accessibilityLabel="Choose repeat schedule"
            hitSlop={6}
            onPress={() => setChoice("repeat")}
            style={{ flex: 1, height: 36 }}
          >
            <Text color="fg" style={{ flex: 1, fontSize: 14 }}>
              {repeatLabel(repeat)}
            </Text>
            <Icon name="chevD" size={12} />
          </Button>
          <Button
            variant="secondary"
            accessibilityLabel="Choose ready by time"
            hitSlop={6}
            onPress={() => setChoice("time")}
            style={{ flex: 1, height: 36 }}
          >
            <Text color="fg" style={{ flex: 1, fontSize: 14 }}>
              By {formatClock(readyBy)}
            </Text>
            <Icon name="chevD" size={12} />
          </Button>
        </View>
        <Button
          accessibilityLabel={task ? "Save changes" : "Create routine"}
          hitSlop={6}
          busy={busy}
          disabled={!valid}
          onPress={() => void save()}
          style={{ height: 44, borderRadius: 22 }}
        >
          {task ? "Save changes" : "Create routine"}
        </Button>
      </View>
      <ChoiceSheet
        title="Delegation"
        visible={choice === "delegate"}
        value={delegate}
        options={delegates}
        onChange={setDelegate}
        onClose={() => setChoice(undefined)}
      />
      <ChoiceSheet
        title="Repeat"
        visible={choice === "repeat"}
        value={repeat}
        options={(["tonight", "nightly", "weeknights"] as const).map((value) => ({
          value,
          label: repeatLabel(value),
        }))}
        onChange={(value) => {
          setRepeat(value);
          setScheduleChanged(true);
        }}
        onClose={() => setChoice(undefined)}
      />
      <ChoiceSheet
        title="Ready by"
        visible={choice === "time"}
        value={readyBy}
        options={[...new Set([...READY_TIMES, readyBy])]
          .sort()
          .map((value) => ({ value, label: formatClock(value) }))}
        onChange={(value) => {
          setReadyBy(value);
          setScheduleChanged(true);
        }}
        onClose={() => setChoice(undefined)}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  multiline: {
    height: 100,
    paddingVertical: 11,
    fontSize: 15,
    lineHeight: 21,
    textAlignVertical: "top",
    borderRadius: 8,
  },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  option: {
    minHeight: 38,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors["line-2"],
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
});
