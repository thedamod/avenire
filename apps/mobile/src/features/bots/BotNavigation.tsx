import { botActivity, botFor, bots, type Bot } from "@avenire/client-runtime/bots";
import { call, invalidate } from "@avenire/client-runtime/rpc";
import type { FolderId, RuthThread } from "@avenire/contracts";
import { BlurView, BlurTargetView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Keyboard, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { G, Path, Rect, Svg } from "react-native-svg";
import { useIsFocused } from "@react-navigation/native";
import Animated, { FadeIn } from "react-native-reanimated";
import type { ScreenProps } from "../../navigation";
import { useApi } from "../../state/api";
import { colors } from "../../theme/tokens";
import { GlassButton, Icon, Pressable, Text, errorMessage, type IconName } from "../../ui";
import { useBotActivity } from "../tasks/data";
import { describeSchedule } from "../tasks/schedule";

type Navigation = ScreenProps<"Chat">["navigation"] | ScreenProps<"Home">["navigation"];
type Page = "Navigation" | "Activity" | "Details" | "Computer" | "Routines" | "Advanced";

function Avatar({ bot, size }: { bot: Bot; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      {bot.id === "ava" ? (
        <G>
          <Path
            d="M34 10C40 17 37 30 29 35C21 40 9 36 5 28C1 19 6 9 14 5C22 1 30 4 34 10Z"
            fill={bot.color}
          />
          <Path
            d="M26 8q5 2 6.5 6"
            fill="none"
            stroke="#152524"
            strokeWidth={2.1}
            strokeLinecap="round"
          />
        </G>
      ) : (
        <Rect
          x={5}
          y={6}
          width={30}
          height={29}
          rx={7}
          transform="rotate(-15 20 20)"
          fill={bot.color}
        />
      )}
      <G transform="rotate(-22 20 21)" fill="#18151F">
        <Rect x={15} y={17} width={3} height={8} rx={1.5} />
        <Rect x={22} y={17} width={3} height={8} rx={1.5} />
      </G>
    </Svg>
  );
}

export function BotNavigation({
  thread,
  navigation,
  children,
  openOutput,
}: {
  thread: RuthThread | undefined;
  navigation: Navigation;
  children: ReactNode;
  openOutput: (() => void) | undefined;
}) {
  const target = useRef<View>(null);
  const [page, setPage] = useState<"Navigation" | "Activity">();
  const bot = botFor(thread?.botId);
  const open = (next: "Navigation" | "Activity") => {
    Keyboard.dismiss();
    setPage(next);
  };
  return (
    <>
      <BlurTargetView
        ref={target}
        style={s.fill}
        accessibilityElementsHidden={!!page}
        importantForAccessibility={page ? "no-hide-descendants" : "auto"}
      >
        <View style={s.header}>
          <GlassButton
            size={44}
            icon="menu"
            accessibilityLabel="Open navigation"
            onPress={() => open("Navigation")}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${bot.name} activity`}
            style={s.center}
            onPress={() => open("Activity")}
          >
            <Avatar bot={bot} size={46} />
            <Text variant="label" style={s.name}>
              {bot.name}
            </Text>
          </Pressable>
          {openOutput ? (
            <GlassButton
              size={44}
              accessibilityLabel="Open outputs"
              icon="panel"
              onPress={openOutput}
            />
          ) : (
            <GlassButton
              size={44}
              accessibilityLabel="Back"
              icon="back"
              onPress={() =>
                navigation.canGoBack() ? navigation.goBack() : navigation.navigate("Home")
              }
            />
          )}
        </View>
        {children}
      </BlurTargetView>
      {page && (
        <BotOverlay
          initial={page}
          activeBot={bot}
          folderId={thread?.folderId}
          navigation={navigation}
          close={() => setPage(undefined)}
          target={target}
        />
      )}
    </>
  );
}

export function BotOverlay({
  initial,
  activeBot,
  folderId,
  navigation,
  close,
  target,
}: {
  initial: "Navigation" | "Activity";
  activeBot: Bot;
  folderId: FolderId | null | undefined;
  navigation: Navigation;
  close: () => void;
  target: React.RefObject<View | null>;
}) {
  const api = useApi();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<Page>(initial);
  const [bot, setBot] = useState(activeBot);
  const [filter, setFilter] = useState<"All" | "Chats" | "Runs">("All");
  const [query, setQuery] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();
  const { threads, runs, tasks } = useBotActivity();
  const { history, routines, sessions, active } = botActivity(
    bot,
    threads.data,
    tasks.data,
    runs.data,
  );
  const glass = page === "Navigation";
  const focused = useIsFocused();
  const back = () => {
    if (glass && query !== undefined) {
      setQuery(undefined);
      return;
    }
    if (page === initial) {
      close();
      return;
    }
    setPage(page === "Activity" ? "Navigation" : page === "Details" ? "Activity" : "Details");
  };
  useEffect(() => {
    if (!focused) return;
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => handler.remove();
  });
  const start = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const thread = await call(api, (c) =>
        c["ruth.createThread"]({ botId: bot.id, ...(folderId ? { folderId } : {}) }),
      );
      invalidate(api, ["threads"]);
      close();
      navigation.push("Chat", { threadId: thread.id });
    } catch (cause) {
      setError(errorMessage(cause));
      setCreating(false);
    }
  };
  const row = (title: string, detail: string, icon: IconName, action: () => void, key = title) => (
    <Pressable accessibilityRole="button" key={key} onPress={action} style={s.row}>
      <View style={s.fill}>
        <Text variant="rowTitle" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="chat" color="fg-2" numberOfLines={2}>
          {detail}
        </Text>
      </View>
      <View style={s.tile}>
        <Icon name={icon} size={19} color={colors.fg} />
      </View>
    </Pressable>
  );
  const cloudThread = threads.data?.find((t) => t.kind === "ruth-cloud");
  const chats = (threads.data ?? []).filter(
    (t) => t.kind === "chat" && t.title.toLowerCase().includes(query?.toLowerCase() ?? ""),
  );
  const shown = history.filter(
    (item) => filter === "All" || (filter === "Chats" ? item.kind === "chat" : item.kind === "run"),
  );
  const newChat = (
    <Pressable
      accessibilityRole="button"
      disabled={creating}
      style={s.newChat}
      onPress={() => void start()}
    >
      <Icon name="compose" size={20} color={colors.bg} />
      <Text variant="rowTitle" color="bg">
        {creating ? "Starting…" : glass ? "New" : `Chat with ${bot.name}`}
      </Text>
    </Pressable>
  );
  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: glass ? "transparent" : colors.bg,
          paddingBottom: Math.max(12, insets.bottom),
          paddingHorizontal: 16,
        },
      ]}
    >
      {glass && (
        <>
          <BlurView
            tint="dark"
            intensity={80}
            blurTarget={target}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={["#303030DE", "#101010B8"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0.35 }}
            style={StyleSheet.absoluteFill}
          />
        </>
      )}
      <View style={s.bar}>
        <GlassButton
          icon={page === initial ? "close" : "back"}
          size={44}
          accessibilityLabel={page === initial ? "Close" : "Back"}
          onPress={back}
        />
        {page === "Activity" && (
          <View style={s.tools}>
            <GlassButton
              size={44}
              icon="filter"
              accessibilityLabel={`Filter activity, ${filter}`}
              onPress={() =>
                setFilter(filter === "All" ? "Chats" : filter === "Chats" ? "Runs" : "All")
              }
            />
            <GlassButton
              size={44}
              icon="more"
              accessibilityLabel="Bot details"
              onPress={() => setPage("Details")}
            />
          </View>
        )}
      </View>
      <ScrollView
        key={page}
        keyboardShouldPersistTaps="handled"
        style={s.fill}
        contentContainerStyle={s.content}
      >
        {glass ? (
          <>
            {query === undefined ? (
              <View style={s.nav}>
                <Pressable
                  style={s.link}
                  onPress={() => {
                    close();
                    navigation.navigate("Home");
                  }}
                >
                  <Icon name="home" size={26} color={colors.fg} />
                  <Text variant="title">Home</Text>
                </Pressable>
                {bots.map((item) => (
                  <Pressable
                    style={s.link}
                    key={item.id}
                    onPress={() => {
                      setBot(item);
                      setFilter("All");
                      setPage("Activity");
                    }}
                  >
                    <Avatar bot={item} size={28} />
                    <Text variant="title">{item.name}</Text>
                  </Pressable>
                ))}
                <Pressable
                  style={s.link}
                  onPress={() => {
                    close();
                    navigation.navigate("Tasks");
                  }}
                >
                  <Icon name="clock" size={26} color={colors.fg} />
                  <Text variant="title">Chats and tasks</Text>
                </Pressable>
              </View>
            ) : (
              <TextInput
                autoFocus
                accessibilityLabel="Search chats"
                style={s.input}
                placeholder="Search chats"
                placeholderTextColor={colors["fg-2"]}
                value={query}
                onChangeText={setQuery}
              />
            )}
            <Text variant="section" style={s.section}>
              Chats
            </Text>
            {chats.map((t) => (
              <Pressable
                key={t.id}
                style={s.chat}
                onPress={() => {
                  close();
                  navigation.navigate("Chat", { threadId: t.id });
                }}
              >
                <Text variant="chat" numberOfLines={1}>
                  {t.title}
                </Text>
              </Pressable>
            ))}
            {threads.data && !chats.length && <Text>No chats found</Text>}
          </>
        ) : (
          <>
            <View style={s.identity}>
              <Avatar bot={bot} size={72} />
              <Text variant="title">{bot.name}</Text>
              {page !== "Activity" && <Text>{bot.role}</Text>}
            </View>
            {page === "Activity" && (
              <>
                {filter !== "All" && (
                  <GlassButton
                    label={filter}
                    icon="close"
                    accessibilityLabel="Show all activity"
                    onPress={() => setFilter("All")}
                  />
                )}
                {shown.map((item) =>
                  item.kind === "chat"
                    ? row(
                        item.title,
                        item.detail,
                        "chat",
                        () => {
                          close();
                          navigation.navigate("Chat", { threadId: item.thread.id });
                        },
                        item.thread.id,
                      )
                    : row(
                        item.title,
                        item.detail,
                        "laptop",
                        () => {
                          close();
                          if (cloudThread && item.run.status === "succeeded")
                            navigation.navigate("Chat", {
                              threadId: cloudThread.id,
                              runId: item.run.id,
                            });
                          else navigation.navigate("TaskDetail", { taskId: item.run.taskId });
                        },
                        item.run.id,
                      ),
                )}
                {!shown.length && threads.data && runs.data && <Text>No activity yet.</Text>}
              </>
            )}
            {page === "Details" && (
              <>
                {row("Routines", "Manage scheduled work", "clock", () => setPage("Routines"))}
                {row("Computer", "View Cloud activity and access", "laptop", () =>
                  setPage("Computer"),
                )}
                {row("Advanced", "Identity, context and permissions", "gear", () =>
                  setPage("Advanced"),
                )}
              </>
            )}
            {page === "Advanced" && (
              <>
                <Text variant="section" style={s.section}>
                  Context
                </Text>
                <Text variant="chat">Messages in this chat and sources from your library</Text>
                <Text variant="section" style={s.section}>
                  Library access
                </Text>
                <Text variant="chat">
                  New chats ask before applying file changes. Cloud works on copies.
                </Text>
              </>
            )}
            {page === "Routines" &&
              row("New routine", `Schedule work for ${bot.name}`, "plus", () => {
                close();
                navigation.navigate("ScheduleTask", { botId: bot.id });
              })}
            {page === "Computer" && (
              <>
                <Text variant="section" style={s.section}>
                  Cloud computer
                </Text>
                <Text variant="chat">{active?.taskTitle ?? "No active session"}</Text>
                <Text variant="section" style={s.section}>
                  Network access by routine
                </Text>
              </>
            )}
            {(page === "Computer" || page === "Routines") && (
              <>
                {routines.map((t) =>
                  row(
                    t.title,
                    page === "Computer"
                      ? t.network === "open"
                        ? "Open network"
                        : "Package registries only"
                      : `${describeSchedule(t.schedule)} · ${t.enabled ? "On" : "Paused"}`,
                    "chevR",
                    () => {
                      close();
                      navigation.navigate("TaskDetail", { taskId: t.id });
                    },
                    t.id,
                  ),
                )}
                {!routines.length && tasks.data && <Text>No routines yet.</Text>}
                <Text variant="section" style={s.section}>
                  Recent runs
                </Text>
                {sessions.slice(0, 6).map((run) =>
                  row(
                    run.taskTitle,
                    run.summary || run.status,
                    "laptop",
                    () => {
                      close();
                      navigation.navigate("TaskDetail", { taskId: run.taskId });
                    },
                    run.id,
                  ),
                )}
                {!sessions.length && runs.data && <Text>No runs yet.</Text>}
              </>
            )}
          </>
        )}
        {[tasks, threads, runs].some((q) => q.error) && (
          <GlassButton
            label="Retry loading activity"
            accessibilityLabel="Retry loading activity"
            onPress={() => {
              void tasks.refetch();
              void threads.refetch();
              void runs.refetch();
            }}
          />
        )}
      </ScrollView>
      {error && <Text color="red">{error}</Text>}
      {glass ? (
        <View style={s.bar}>
          {newChat}
          <View style={s.tools}>
            <GlassButton
              icon={query === undefined ? "search" : "close"}
              size={44}
              accessibilityLabel={query === undefined ? "Search chats" : "End search"}
              onPress={() => setQuery(query === undefined ? "" : undefined)}
            />
            <GlassButton
              icon="gear"
              size={44}
              accessibilityLabel="Settings"
              onPress={() => {
                close();
                navigation.navigate("Settings");
              }}
            />
          </View>
        </View>
      ) : (
        (page === "Details" || page === "Activity") && newChat
      )}
    </Animated.View>
  );
}
const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: "center" },
  header: {
    height: 86,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  bar: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
    alignItems: "center",
  },
  tools: { flexDirection: "row", gap: 8 },
  name: {
    backgroundColor: colors["surface-4"],
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: 16,
    overflow: "hidden",
    color: colors.fg,
  },
  content: { paddingHorizontal: 8, paddingBottom: 24 },
  nav: { marginTop: 25 },
  link: { height: 56, flexDirection: "row", gap: 16, alignItems: "center" },
  input: {
    fontSize: 16,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors["surface-2"],
    color: colors.fg,
  },
  section: { marginTop: 24, marginBottom: 10 },
  chat: { minHeight: 48, justifyContent: "center" },
  identity: { alignItems: "center", gap: 5, paddingBottom: 26 },
  row: {
    alignItems: "center",
    gap: 16,
    flexDirection: "row",
    paddingVertical: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors["line-2"],
  },
  tile: {
    width: 46,
    height: 46,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors["surface-4"],
  },
  newChat: {
    backgroundColor: "#52BAA9",
    borderRadius: 30,
    minHeight: 48,
    paddingHorizontal: 22,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
});
