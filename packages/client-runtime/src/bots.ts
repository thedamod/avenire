import type { ChatBot, CloudRun, CloudTask, RuthThread } from "@avenire/contracts";

export const bots = [
  { id: "ava", name: "Ava", role: "Helps you study your notes and sources", color: "#52BAA9" },
  { id: "researcher", name: "Researcher", role: "Finds and compares sources", color: "#9566F2" },
] as const satisfies readonly { id: ChatBot; name: string; role: string; color: string }[];
export type Bot = (typeof bots)[number];
export const botFor = (id?: string) => bots.find((bot) => bot.id === id) ?? bots[0];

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
