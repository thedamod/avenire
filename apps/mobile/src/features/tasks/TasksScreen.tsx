import { useCallback, useMemo, useRef, useState } from "react";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { useReducedMotion } from "react-native-reanimated";
import type { CloudTask, Folder, FolderId } from "@avenire/contracts";
import type { ScreenProps } from "../../navigation";
import { colors } from "../../theme/tokens";
import {
  Button,
  Chip,
  Divider,
  EmptyState,
  ErrorState,
  GlassButton,
  GlassHeader,
  Icon,
  Pressable,
  Screen,
  ScrollFade,
  SkeletonRow,
  Text,
  errorMessage,
} from "../../ui";
import { FeatureOverlay, FeatureSheetHeader } from "./FeatureOverlay";
import { RoutineForm } from "./RoutineForm";
import { runStatus, useTaskActions, useTaskActivity } from "./data";
import { describeSchedule } from "@avenire/client-runtime/schedule";
import { notebookColor } from "./notebookColor";

import {
  activityList,
  buildActivity,
  groupLabel,
  type ActivityFilter as Filter,
  type ActivityItem as Activity,
} from "@avenire/client-logic/activity";
function SectionLabel({ children }: { children: string }) {
  return (
    <Text
      variant="meta"
      style={{
        paddingTop: 16,
        paddingBottom: 4,
        paddingHorizontal: 20,
        fontSize: 13,
        lineHeight: 18,
      }}
    >
      {children}
    </Text>
  );
}

function ScheduledRow({
  task,
  busy,
  onOpen,
  onAction,
  onEdit,
  onMenu,
}: {
  task: CloudTask;
  busy: boolean;
  onOpen: () => void;
  onAction: (action: "run" | "toggle" | "delete") => void;
  onEdit: () => void;
  onMenu: () => void;
}) {
  const swipe = useRef<SwipeableMethods>(null);
  const reduced = useReducedMotion();
  const invoke = (fn: () => void) => {
    swipe.current?.close();
    fn();
  };
  const actions = [
    {
      label: "Run now",
      color: colors.accent,
      foreground: colors["on-accent"],
      onPress: () => onAction("run"),
    },
    {
      label: task.enabled ? "Pause" : "Resume",
      color: "#3A3A3C",
      foreground: colors.fg,
      onPress: () => onAction("toggle"),
    },
    { label: "Edit", color: "#2C2C2E", foreground: colors.fg, onPress: onEdit },
    ...(!task.builtin
      ? [
          {
            label: "Delete",
            color: "#2A1416",
            foreground: colors.red,
            onPress: () => onAction("delete"),
          },
        ]
      : []),
  ];
  return (
    <ReanimatedSwipeable
      ref={swipe}
      overshootRight={false}
      friction={2}
      rightThreshold={40}
      animationOptions={reduced ? { duration: 0 } : { damping: 24, stiffness: 240 }}
      renderRightActions={() => (
        <View style={{ flexDirection: "row" }}>
          {actions.map((action) => (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              accessibilityLabel={`${action.label} ${task.title}`}
              disabled={busy}
              onPress={() => invoke(action.onPress)}
              style={{
                width: 62,
                minHeight: 64,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: action.color,
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  lineHeight: 16,
                  fontWeight: "600",
                  color: action.foreground,
                }}
              >
                {action.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${task.title}, ${task.enabled ? describeSchedule(task.schedule) : "Paused"}. Swipe left for task actions.`}
        accessibilityHint="Long press for task actions"
        onPress={onOpen}
        onLongPress={onMenu}
        accessibilityActions={[{ name: "actions", label: "Task actions" }]}
        onAccessibilityAction={() => onMenu()}
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 12,
          paddingHorizontal: 20,
          paddingVertical: 12,
          backgroundColor: colors.bg,
        }}
      >
        <Icon name="clock" color={task.enabled ? colors.accent : colors["fg-3"]} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="rowTitle" numberOfLines={1}>
            {task.title}
          </Text>
          <Text variant="meta" style={{ fontSize: 13, lineHeight: 17 }} numberOfLines={1}>
            {task.enabled ? describeSchedule(task.schedule) : "Paused"} · asks first
          </Text>
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
}

function ActivityRow({
  item,
  folder,
  pending,
  onPress,
}: {
  item: Activity;
  folder: Folder | undefined;
  pending: number;
  onPress: () => void;
}) {
  const status = item.kind === "run" ? runStatus(item.run, pending) : undefined;
  const { title } = item;
  const at = new Date(item.at);
  const time =
    groupLabel(item.at) === "Today"
      ? at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
      : at.toLocaleDateString(undefined, { weekday: "short" });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${folder?.name ?? "All notebooks"}, ${status?.label ?? time}`}
      onPress={onPress}
      style={{ paddingHorizontal: 20, paddingTop: 11, paddingBottom: 12, gap: 3 }}
    >
      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <View style={{ width: 16, alignItems: "center" }}>
          {folder ? (
            <View
              style={{
                width: 7,
                height: 9,
                borderRadius: 1,
                backgroundColor: notebookColor(folder.color),
              }}
            />
          ) : (
            <Icon name="folder" size={13} color={colors["fg-3"]} />
          )}
        </View>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, lineHeight: 17 }}>
          {folder?.name ?? "All notebooks"}
          {item.kind === "run" ? ` · ${time}` : ""}
        </Text>
        <Text variant="meta" style={status ? { color: status.color } : undefined}>
          {status?.label ?? time}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: 7, alignItems: "center" }}>
        <View style={{ width: 16 }}>
          <Icon name={item.kind === "chat" ? "chat" : "moon"} size={15} color={colors["fg-3"]} />
        </View>
        <Text variant="rowTitle" style={{ flex: 1 }} numberOfLines={1}>
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

export function TasksScreen({ navigation }: ScreenProps<"Tasks">) {
  const activity = useTaskActivity();
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<CloudTask>();
  const [menuTask, setMenuTask] = useState<CloudTask>();
  const [scrolled, setScrolled] = useState(false);
  const { threads, tasks, runs, folders, approvals } = activity;
  const refresh = useCallback(() => {
    void threads.refetch();
    void tasks.refetch();
    void runs.refetch();
    void folders.refetch();
    void approvals.refetch();
  }, [threads.refetch, tasks.refetch, runs.refetch, folders.refetch, approvals.refetch]);
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  const actions = useTaskActions(refresh);
  const items = useMemo(
    () =>
      buildActivity(threads.data ?? [], runs.data ?? [], tasks.data ?? [], {
        separator: " · ",
        preserveCase: true,
      }),
    [threads.data, runs.data, tasks.data],
  );
  const {
    groups,
    counts,
    pendingByRun,
    tasks: scheduled,
  } = activityList(items, tasks.data ?? [], approvals.data ?? [], filter);
  const folderById = new Map<FolderId, Folder>(
    (folders.data ?? []).map((folder) => [folder.id, folder]),
  );
  const loading =
    filter === "chats"
      ? threads
      : filter === "overnight"
        ? runs
        : filter === "scheduled"
          ? tasks
          : undefined;
  const initialLoading = loading
    ? loading.loading && !loading.data
    : [threads, runs, tasks].some((query) => query.loading && !query.data);
  const deleteTask = (task: CloudTask) =>
    Alert.alert(
      "Delete this task?",
      "Ava stops running it. Past morning reports and anything you accepted stay.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete task",
          style: "destructive",
          onPress: () => void actions.mutate(task, "delete"),
        },
      ],
    );
  return (
    <Screen>
      <GlassHeader
        title=""
        leading={
          <GlassButton
            icon="back"
            accessibilityLabel="Back"
            hitSlop={2}
            onPress={() => navigation.goBack()}
          />
        }
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        trailing={[
          {
            icon: "moon",
            label: "New routine",
            accessibilityLabel: "Create a routine",
            hitSlop: 2,
            onPress: () => navigation.navigate("ScheduleTask"),
          },
        ]}
      />
      <Text
        color="fg"
        style={{
          paddingHorizontal: 20,
          paddingTop: 4,
          paddingBottom: 12,
          fontSize: 28,
          lineHeight: 34,
          fontWeight: "600",
          letterSpacing: -0.56,
        }}
      >
        Activity
      </Text>
      <View style={{ height: 44 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 6,
            paddingBottom: 6,
            gap: 12,
          }}
        >
          {(["all", "chats", "overnight", "scheduled"] as const).map((value) => (
            <Chip
              key={value}
              label={
                { all: "All", chats: "Chats", overnight: "Overnight", scheduled: "Routines" }[value]
              }
              accessibilityLabel={`Show ${value}, ${counts[value]}`}
              count={counts[value]}
              active={filter === value}
              hitSlop={9}
              onPress={() => setFilter(value)}
            />
          ))}
        </ScrollView>
      </View>
      <ScrollFade top={scrolled}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: 30 }}
          onScroll={(event) => setScrolled(event.nativeEvent.contentOffset.y > 2)}
          scrollEventThrottle={32}
          refreshControl={
            <RefreshControl
              refreshing={Boolean(
                (threads.loading || tasks.loading || runs.loading) &&
                (threads.data || tasks.data || runs.data),
              )}
              onRefresh={refresh}
              tintColor={colors["fg-2"]}
            />
          }
        >
          {[
            { label: "chats", query: threads },
            { label: "runs", query: runs },
            { label: "scheduled tasks", query: tasks },
            { label: "notebooks", query: folders },
            { label: "approvals", query: approvals },
          ]
            .filter(({ query }) => query.error)
            .map(({ label, query }) => (
              <View key={label} style={{ padding: 20 }}>
                <ErrorState
                  message={`Couldn't load ${label}. ${errorMessage(query.error)}`}
                  onRetry={() => void query.refetch()}
                />
              </View>
            ))}
          {actions.error ? (
            <View style={{ padding: 20 }}>
              <ErrorState message={actions.error} />
            </View>
          ) : null}
          {actions.notice ? (
            <Text
              accessibilityLiveRegion="polite"
              variant="meta"
              style={{ paddingHorizontal: 20, paddingVertical: 8 }}
            >
              {actions.notice}
            </Text>
          ) : null}
          {scheduled.length ? (
            <>
              <SectionLabel>Scheduled</SectionLabel>
              {scheduled.map((task) => (
                <ScheduledRow
                  key={task.id}
                  task={task}
                  busy={actions.busy}
                  onMenu={() => setMenuTask(task)}
                  onOpen={() => navigation.navigate("TaskDetail", { taskId: task.id })}
                  onEdit={() => setEditing(task)}
                  onAction={(action) =>
                    action === "delete" ? deleteTask(task) : void actions.mutate(task, action)
                  }
                />
              ))}
            </>
          ) : null}
          {initialLoading ? (
            <>
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </>
          ) : null}
          {groups.map(([label, rows]) => (
            <View key={label}>
              <SectionLabel>{label}</SectionLabel>
              {rows.map((item, index) => {
                const { folderId } = item;
                return (
                  <View key={`${item.kind}-${item.kind === "chat" ? item.thread.id : item.run.id}`}>
                    {index ? <Divider /> : null}
                    <ActivityRow
                      item={item}
                      folder={folderId ? folderById.get(folderId) : undefined}
                      pending={item.kind === "run" ? (pendingByRun.get(item.run.id) ?? 0) : 0}
                      onPress={() =>
                        item.kind === "chat"
                          ? navigation.navigate("Chat", { threadId: item.thread.id })
                          : navigation.navigate("TaskDetail", { taskId: item.run.taskId })
                      }
                    />
                  </View>
                );
              })}
            </View>
          ))}
          {!initialLoading &&
          !groups.length &&
          !scheduled.length &&
          ![threads, runs, tasks].some((query) => query.error) ? (
            <EmptyState
              title={filter === "scheduled" ? "No routines yet" : "No chats or overnight runs yet"}
              description="Ask Ava to schedule something or create a routine."
              icon="moon"
              action={
                <Button
                  accessibilityLabel="Create a routine"
                  hitSlop={6}
                  onPress={() => navigation.navigate("ScheduleTask")}
                >
                  New routine
                </Button>
              }
            />
          ) : null}
        </ScrollView>
      </ScrollFade>
      <FeatureOverlay visible={Boolean(editing)} onClose={() => setEditing(undefined)} full>
        {editing ? (
          <RoutineForm
            key={editing.id}
            task={editing}
            onClose={() => setEditing(undefined)}
            onSaved={refresh}
          />
        ) : null}
      </FeatureOverlay>
      <FeatureOverlay visible={Boolean(menuTask)} onClose={() => setMenuTask(undefined)}>
        <FeatureSheetHeader
          title={menuTask?.title ?? "Task actions"}
          onClose={() => setMenuTask(undefined)}
        />
        {menuTask
          ? [
              { label: "Run now", onPress: () => void actions.mutate(menuTask, "run") },
              {
                label: menuTask.enabled ? "Pause" : "Resume",
                onPress: () => void actions.mutate(menuTask, "toggle"),
              },
              { label: "Edit schedule", onPress: () => setEditing(menuTask) },
              ...(!menuTask.builtin
                ? [{ label: "Delete task", onPress: () => deleteTask(menuTask) }]
                : []),
            ].map((action) => (
              <Pressable
                key={action.label}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                disabled={actions.busy}
                onPress={() => {
                  setMenuTask(undefined);
                  action.onPress();
                }}
                style={{ minHeight: 48, paddingHorizontal: 20, justifyContent: "center" }}
              >
                <Text
                  color={action.label === "Delete task" ? "red" : "fg"}
                  style={{ fontSize: 15 }}
                >
                  {action.label}
                </Text>
              </Pressable>
            ))
          : null}
      </FeatureOverlay>
    </Screen>
  );
}
