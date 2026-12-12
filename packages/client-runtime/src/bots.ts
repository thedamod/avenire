import {
  defaultBots,
  profiles,
  type BotProfile,
  type CloudRun,
  type CloudTask,
  type RuthThread,
  type UserSettings,
} from "@avenire/contracts";

export type Bot = BotProfile;
export const botFor = (id?: string, settings?: UserSettings) =>
  profiles(settings).find((b) => b.id === (id ?? "ava")) ?? defaultBots[0]!;
export const newBot = (suffix: string): Bot => ({
  ...defaultBots[1]!,
  id: "bot_" + suffix,
  name: "",
  role: "",
  instructions: "",
  shape: "Bloom",
  color: "#FF9976",
  accessory: "Glasses",
});
export const shapePaths = {
  Pebble: "M34 10C40 17 37 30 29 35C21 40 9 36 5 28C1 19 6 9 14 5C22 1 30 4 34 10Z",
  Block: "M9 6L25 3Q32 2 34 10L37 25Q38 32 30 34L14 37Q7 38 5 31L2 15Q1 8 9 6Z",
  Bloom:
    "M20 6C28 -1 37 6 34 15C43 20 38 31 31 31C29 40 18 41 14 35C4 38 -1 27 5 21C-1 12 8 3 14 7Q17 3 20 6Z",
  Drop: "M20 2C25 2 37 17 37 24C37 43 3 43 3 24C3 16 15 2 20 2Z",
} as const;
export const accessoryPaths = {
  None: "",
  Glasses:
    "M19 21a6 6 0 1 1-12 0a6 6 0 1 1 12 0M33 21a6 6 0 1 1-12 0a6 6 0 1 1 12 0M19 20h2M7 20H4M33 20h3",
  Headphones: "M3 22C1 -3 39 -3 37 22M3 18v9M37 18v9",
  Sprout: "M20 10V4Q13 0 12 2Q13 6 20 6Q26 1 28 2Q27 6 20 7",
};
export function botActivity(
  bot: Bot,
  threads: readonly RuthThread[] = [],
  tasks: readonly CloudTask[] = [],
  runs: readonly CloudRun[] = [],
) {
  const owns = (item: { botId?: string }) => (item.botId ?? "ava") === bot.id;
  const chats = threads.filter((t) => t.kind === "chat" && owns(t));
  const routines = tasks.filter(owns);
  const sessions = runs.filter(owns);
  const active = sessions.find((run) => run.status === "running" || run.status === "provisioning");
  const history = [
    ...chats.map((thread) => ({
      kind: "chat" as const,
      thread,
      title: thread.title,
      detail: thread.preview || "New chat",
      at: thread.lastMessageAt ?? thread.updatedAt,
    })),
    ...sessions.map((run) => ({
      kind: "run" as const,
      run,
      title: run.taskTitle,
      detail: run.summary || run.error || run.status,
      at: run.finishedAt ?? run.startedAt ?? run.scheduledFor,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return { chats, routines, sessions, active, history };
}
