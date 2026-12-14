import { useEffect } from "react";
import type {
  CloudRun,
  PendingApproval,
  CloudTask,
  CloudTaskId,
  FolderId,
  HydrationRule,
  RuthThread,
} from "@avenire/contracts";

export type ActivityItem =
  | {
      readonly kind: "chat";
      readonly id: string;
      readonly title: string;
      readonly folderId: FolderId | null;
      readonly at: string;
      readonly href: string;
      readonly thread: RuthThread;
    }
  | {
      readonly kind: "run";
      readonly id: string;
      readonly title: string;
      readonly folderId: FolderId | null;
      readonly at: string;
      readonly href: string;
      readonly run: CloudRun;
    };

/** First notebook a task reads, for the row's notebook chip. */
export function taskFolderIds(rules: readonly HydrationRule[]): FolderId[] {
  const ids = new Set<FolderId>();
  for (const { selector } of rules) {
    for (const id of selector.explicit?.folderIds ?? []) ids.add(id);
    for (const id of selector.filters?.folderIds ?? []) ids.add(id);
  }
  return [...ids];
}

export function runTime(run: CloudRun): string {
  return run.finishedAt ?? run.startedAt ?? run.scheduledFor;
}

type RunTitleStyle = { separator?: string; preserveCase?: boolean };

function runTitle(
  taskTitle: string,
  { separator = ": ", preserveCase }: RunTitleStyle = {},
): string {
  return /^overnight\b/i.test(taskTitle)
    ? taskTitle
    : `Overnight${separator}${preserveCase ? taskTitle : lowerFirst(taskTitle)}`;
}

function lowerFirst(text: string) {
  return text.length > 1 && text[1] === text[1]!.toLowerCase()
    ? text[0]!.toLowerCase() + text.slice(1)
    : text;
}

/** Where a run row goes: the morning report when it produced something, else the task. */
export function runHref(run: CloudRun): string {
  return run.status === "succeeded" ? `/report/${run.id}` : `/tasks/${run.taskId}`;
}

export function buildActivity(
  threads: readonly RuthThread[],
  runs: readonly CloudRun[],
  tasks: readonly CloudTask[],
  style?: RunTitleStyle,
): ActivityItem[] {
  const taskFolder = new Map<CloudTaskId, FolderId | null>(
    tasks.map((task) => [task.id, taskFolderIds(task.preHydration)[0] ?? null]),
  );
  const chats: ActivityItem[] = threads
    .filter((thread) => thread.kind === "chat")
    .map((thread) => ({
      kind: "chat",
      id: thread.id,
      title: thread.title || "New chat",
      folderId: thread.folderId,
      at: thread.lastMessageAt ?? thread.updatedAt,
      href: `/chat/${thread.id}`,
      thread,
    }));
  const overnight: ActivityItem[] = runs.map((run) => ({
    kind: "run",
    id: run.id,
    title: runTitle(run.taskTitle, style),
    folderId: run.folderId ?? taskFolder.get(run.taskId) ?? null,
    at: runTime(run),
    href: runHref(run),
    run,
  }));
  return [...chats, ...overnight].sort((a, b) => b.at.localeCompare(a.at));
}

export function recentToastRun(runs: readonly CloudRun[] | undefined, now = Date.now()) {
  return runs
    ?.filter(
      (run) =>
        run.finishedAt &&
        now - Date.parse(run.finishedAt) < 86_400_000 &&
        now >= Date.parse(run.finishedAt) &&
        ((run.status === "succeeded" && run.assets.length > 0) || run.status === "failed"),
    )
    .sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))[0];
}

export type ActivityFilter = "all" | "chats" | "overnight" | "scheduled";

export function activityList(
  items: readonly ActivityItem[],
  scheduled: readonly CloudTask[],
  approvals: readonly PendingApproval[],
  filter: ActivityFilter,
  needle = "",
  now = new Date(),
) {
  const query = needle.trim().toLowerCase();
  const matches = (title: string) => !query || title.toLowerCase().includes(query);
  const tasks =
    filter === "all" || filter === "scheduled"
      ? scheduled.filter((task) => matches(task.title))
      : [];
  const pendingByRun = new Map<string, number>();
  for (const approval of approvals)
    if (approval.status === "pending")
      pendingByRun.set(approval.runId, (pendingByRun.get(approval.runId) ?? 0) + 1);
  const counts = {
    all: items.length + scheduled.length,
    chats: 0,
    overnight: 0,
    scheduled: scheduled.length,
  };
  const groups = new Map<string, ActivityItem[]>();
  for (const item of items) {
    const kind = item.kind === "chat" ? "chats" : "overnight";
    counts[kind]++;
    if ((filter !== "all" && filter !== kind) || !matches(item.title)) continue;
    const label = groupLabel(item.at, now);
    const group = groups.get(label);
    if (group) group.push(item);
    else groups.set(label, [item]);
  }
  return { groups: [...groups], counts, tasks, pendingByRun, query };
}

export function groupLabel(at: string, now = new Date()) {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const days = (day(now) - day(new Date(at))) / 86_400_000;
  return days <= 0 ? "Today" : days < 7 ? "This week" : days < 31 ? "This month" : "Earlier";
}

export function useLiveRuns(
  runs: readonly CloudRun[] | undefined,
  refetch: () => Promise<unknown>,
  enabled: boolean,
  visible?: () => boolean,
) {
  const live = runs?.some((run) => ["scheduled", "provisioning", "running"].includes(run.status));
  useEffect(() => {
    if (!enabled || !live) return;
    const timer = setInterval(() => {
      if (!visible || visible()) void refetch();
    }, 8_000);
    return () => clearInterval(timer);
  }, [enabled, live, refetch, visible]);
}
