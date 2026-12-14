import { DesktopView } from "./DesktopView";
import { botActivity, botFor, type Bot } from "@avenire/client-runtime/bots";
import { call, invalidate } from "@avenire/client-runtime/rpc";
import type { UserSettings, FolderId, RuthThread } from "@avenire/contracts";
import { BlurView, BlurTargetView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Keyboard, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { profiles } from "@avenire/contracts";
import { BotAvatar as Avatar, BotEditor, blankBot } from "./BotEditor";
import { StackActions, useIsFocused } from "@react-navigation/native";
import Animated, {
  Easing,
  FadeIn,
  SlideInLeft,
  SlideOutLeft,
  useReducedMotion,
  useAnimatedStyle,
  useAnimatedScrollHandler,
  useSharedValue,
  clamp,
} from "react-native-reanimated";
import type { ScreenProps } from "../../navigation";
import { useApi } from "../../state/api";
import { colors } from "../../theme/tokens";
import { Screen, GlassButton, Icon, Pressable, Text, errorMessage, type IconName } from "../../ui";
import { useBotActivity } from "../tasks/data";
import { describeSchedule } from "@avenire/client-runtime/schedule";

type Navigation = ScreenProps<"Chat">["navigation"] | ScreenProps<"Home">["navigation"];
type Page = "Navigation" | "Activity" | "Details" | "Computer" | "Routines" | "Bots";

const destinations = [
  ["Home", "home", "notebooks"],
  ["Notebooks", "folder", "notebooks"],
  ["Notes", "note", "notes"],
  ["Sources", "doc", "sources"],
] as const;

function DrawerScroll({ children }: { children: ReactNode }) {
  const offset = useSharedValue(0);
  const viewport = useSharedValue(0);
  const content = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    offset.value = event.contentOffset.y;
  });
  const indicator = useAnimatedStyle(() => {
    const track = viewport.value;
    const overflow = content.value - track;
    if (overflow <= 0 || track <= 0) return { opacity: 0 };
    const height = Math.min(track, Math.max(32, (track * track) / content.value));
    return {
      opacity: 0.32,
      height,
      transform: [{ translateY: clamp(offset.value / overflow, 0, 1) * (track - height) }],
    };
  });
  return (
    <View
      style={s.fill}
      onLayout={(e) => {
        viewport.value = e.nativeEvent.layout.height;
      }}
    >
      <Animated.ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onContentSizeChange={(_, height) => {
          content.value = height;
        }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={s.content}
      >
        {children}
      </Animated.ScrollView>
      <Animated.View pointerEvents="none" style={[s.thumb, indicator]} />
    </View>
  );
}

export function BotNavigation({
  thread,
  settings,
  navigation,
  children,
  openOutput,
}: {
  thread: RuthThread | undefined;
  settings: UserSettings | undefined;
  navigation: Navigation;
  children: ReactNode;
  openOutput: (() => void) | undefined;
}) {
  const target = useRef<View>(null);
  const [page, setPage] = useState<"Navigation" | "Activity">();

  const bot = botFor(thread?.botId, settings);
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
        <Screen edges={["top", "left", "right"]}>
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
              <Text variant="label" numberOfLines={1} style={s.name}>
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
          {thread?.parentThreadId && (
            <Pressable
              onPress={() => navigation.navigate("Chat", { threadId: thread.parentThreadId! })}
              style={s.bar}
            >
              <Text>← Back to {botFor(thread.parentBotId, settings).name}</Text>
            </Pressable>
          )}
          {thread?.specialists?.map((child) => (
            <Pressable
              key={child.threadId}
              disabled={child.status === "running" || child.status === "queued"}
              onPress={() => navigation.push("Chat", { threadId: child.threadId })}
              style={[
                s.tools,
                { alignItems: "center", padding: 12, backgroundColor: colors["surface-2"] },
              ]}
            >
              <Avatar
                working={child.status === "running"}
                bot={botFor(child.botId, settings)}
                size={32}
              />
              <Text style={s.fill} numberOfLines={2}>
                {botFor(child.botId, settings).name} ·{" "}
                {child.question ??
                  (child.status === "waiting-for-children"
                    ? "Waiting for specialists"
                    : child.status)}
              </Text>
              <Icon name="chevR" size={16} color={colors.fg} />
            </Pressable>
          ))}
          {children}
        </Screen>
      </BlurTargetView>
      {page && (
        <BotOverlay
          initial={page}
          // Keep the drawer on the departing chat during the single stack transition.
          selectTab={(tab) => navigation.dispatch(StackActions.popTo("Home", { tab }))}
          settings={settings}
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
  selectTab,
  settings,
  activeBot,
  folderId,
  navigation,
  close,
  target,
}: {
  settings: UserSettings | undefined;
  initial: "Navigation" | "Activity" | "Bots";
  selectTab: (tab: "notebooks" | "notes" | "sources") => void;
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
  const bots = profiles(settings);
  const reduced = useReducedMotion();
  const [draft, edit] = useState<Bot>();
  const [filter, setFilter] = useState<"All" | "Chats" | "Runs">("All");
  const [query, setQuery] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();
  const { threads, runs, tasks } = useBotActivity();
  const { history, routines, sessions, active, runDetail } = botActivity(
    bot,
    threads.data,
    tasks.data,
    runs.data,
    bots,
  );
  const glass = page === "Navigation" && !draft;
  const focused = useIsFocused();
  const back = () => {
    if (draft) {
      edit(undefined);
      return;
    }
    if (glass && query !== undefined) {
      setQuery(undefined);
      return;
    }
    if (page === initial) {
      close();
      return;
    }
    setPage(page === "Activity" ? initial : page === "Details" ? "Activity" : "Details");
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
    <>
      <Animated.View
        {...(!reduced
          ? {
              entering: glass
                ? SlideInLeft.duration(260).easing(Easing.out(Easing.cubic))
                : FadeIn.duration(180),
            }
          : {})}
        {...(glass && !reduced ? { exiting: SlideOutLeft.duration(190) } : {})}
        accessibilityViewIsModal
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: glass ? "transparent" : colors.bg,
            paddingBottom: Math.max(12, insets.bottom),
            paddingTop: insets.top,
            paddingLeft: 16 + insets.left,
            paddingRight: 16 + insets.right,
          },
        ]}
      >
        {glass && (
          <>
            <BlurView
              tint="dark"
              intensity={98}
              blurTarget={target}
              blurMethod="dimezisBlurViewSdk31Plus"
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={["#37383CC4", "#1A1B1F99", "#101115AB"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0.35 }}
              style={StyleSheet.absoluteFill}
            />
          </>
        )}
        {draft ? (
          <ScrollView
            contentContainerStyle={{ paddingTop: 4, paddingBottom: 80 }}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
          >
            <BotEditor
              owner={bots[0]!}
              initial={draft}
              onSave={(next) => {
                setBot(next);
                edit(undefined);
                setPage("Activity");
              }}
              onCancel={back}
            />
          </ScrollView>
        ) : (
          <>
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
            <DrawerScroll key={page}>
              {glass || page === "Bots" ? (
                <>
                  {query === undefined ? (
                    <View style={s.nav}>
                      {glass &&
                        destinations.map(([label, icon, tab]) => (
                          <Pressable
                            key={label}
                            accessibilityRole="button"
                            style={s.link}
                            onPress={() => selectTab(tab)}
                          >
                            <Icon name={icon} size={22} color={colors.fg} />
                            <Text variant="rowTitle">{label}</Text>
                          </Pressable>
                        ))}
                      <Text variant="section">Bots</Text>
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
                          <Avatar
                            working={!!botActivity(item, [], [], runs.data).active}
                            bot={item}
                            size={glass ? 32 : 52}
                          />
                          <View style={s.fill}>
                            <Text variant="rowTitle">{item.name}</Text>
                            {!glass && !!item.role && (
                              <Text color="fg-2" numberOfLines={2}>
                                {item.role}
                              </Text>
                            )}
                          </View>
                        </Pressable>
                      ))}
                      <Pressable style={s.link} onPress={() => edit(blankBot())}>
                        <Icon name="plus" size={22} color={colors.fg} />
                        <Text variant="rowTitle">New bot</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <TextInput
                      autoFocus
                      accessibilityLabel="Search chat titles"
                      style={s.input}
                      placeholder="Search chat titles"
                      placeholderTextColor={colors["fg-2"]}
                      value={query}
                      onChangeText={setQuery}
                    />
                  )}
                  <Text variant="section" style={s.section}>
                    {glass ? "Recent conversations" : ""}
                  </Text>
                  {glass &&
                    chats.map((t) => (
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
                    <Avatar working={!!active} bot={bot} size={72} />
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
                      {row("Edit bot", "Avatar, instructions and delegation", "pencil", () =>
                        edit(bot),
                      )}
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
                      <Text variant="chat">
                        {active ? runDetail(active, active.taskTitle) : "No active session"}
                      </Text>
                      {focused && active?.status === "running" && (
                        <DesktopView key={active.id} runId={active.id} />
                      )}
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
                          runDetail(run, run.summary || run.status),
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
            </DrawerScroll>
            {error && <Text color="red">{error}</Text>}
            {glass ? (
              <View style={s.bar}>
                {newChat}
                <View style={s.tools}>
                  <GlassButton
                    icon={query === undefined ? "search" : "close"}
                    size={44}
                    accessibilityLabel={query === undefined ? "Search chat titles" : "End search"}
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
          </>
        )}
      </Animated.View>
    </>
  );
}
const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: "center", flexShrink: 1 },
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
  thumb: {
    position: "absolute",
    right: -8,
    top: 0,
    width: 3,
    borderRadius: 2,
    backgroundColor: colors["accent-text"],
  },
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
    backgroundColor: colors.accent,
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
