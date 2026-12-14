import { ClockTime } from "@avenire/contracts";
import * as Schema from "effect/Schema";
import type { ChatBot, CloudTask, FolderId, UserSettings } from "@avenire/contracts";
import { botFor, delegationOptions, routineTitle } from "./bots.ts";
import { fromRules, fromSchedule, toRules, toSchedule, type Repeat } from "./schedule.ts";
import { call, type ClientRuntime } from "./rpc.ts";

export const TASK_OUTPUTS = [
  "Summary",
  "Quiz",
  "Revision",
  "Widget",
  "Animation",
  "Diagram",
] as const;
export type TaskOutput = (typeof TASK_OUTPUTS)[number];
const PREFIX = "Requested outputs: ";

/** Keep output choices in the existing prompt contract, including when editing a saved task. */
export function readTaskOutputs(prompt: string) {
  const match = prompt.match(/(?:^|\n\n)Requested outputs: ([^\n]+)\.$/);
  if (!match) return { instructions: prompt, outputs: [] as TaskOutput[] };
  const labels = match[1]!.split(", ");
  if (!labels.every((label) => TASK_OUTPUTS.includes(label as TaskOutput))) {
    return { instructions: prompt, outputs: [] as TaskOutput[] };
  }
  return {
    instructions: prompt.slice(0, match.index).trimEnd(),
    outputs: labels as TaskOutput[],
  };
}

export function writeTaskOutputs(instructions: string, outputs: readonly TaskOutput[]) {
  return [instructions.trim(), outputs.length ? `${PREFIX}${outputs.join(", ")}.` : ""]
    .filter(Boolean)
    .join("\n\n");
}

export function routineDraft(task?: CloudTask, initialPrompt = "") {
  return {
    ...readTaskOutputs(task?.prompt ?? initialPrompt),
    ...(task
      ? fromSchedule(task.schedule)
      : { repeat: "weeknights" as Repeat, readyBy: undefined }),
    ...(task ? fromRules(task.preHydration) : { folderIds: [] as FolderId[], captures: true }),
    delegate: task?.delegateTo ?? "auto",
    title: task?.title ?? "",
    email: task?.delivery.email ?? false,
    keepWorkspace: (task?.workspace ?? "keep") === "keep",
    scheduleChanged: false,
    scopeChanged: false,
  };
}

export function routineForm(
  draft: ReturnType<typeof routineDraft>,
  botId: ChatBot,
  settings?: UserSettings,
  task?: CloudTask,
) {
  const bot = botFor(botId, settings);
  const delegates = delegationOptions(settings);
  const canDelegate = botId === "ava" && !task?.builtin && bot.delegation;
  const selected = delegates.find((option) => option.value === draft.delegate);
  const readyBy = draft.readyBy ?? settings?.resultsReadyBy ?? "07:00";
  const prompt = writeTaskOutputs(draft.instructions, draft.outputs);
  const valid =
    Schema.is(ClockTime)(readyBy) &&
    draft.instructions.trim().length > 0 &&
    prompt.length <= 20_000;

  // Leave custom schedules, time zones, and file selections intact on unrelated edits.
  function save(api: ClientRuntime, network?: CloudTask["network"]) {
    const timing = task && !draft.scheduleChanged ? task : undefined;
    const input = {
      ...(canDelegate && selected
        ? { delegateTo: draft.delegate === "auto" ? null : draft.delegate }
        : {}),
      ...(network ? { network } : {}),
      title: routineTitle(draft.title, draft.instructions),
      prompt,
      schedule: timing?.schedule ?? toSchedule(draft.repeat, readyBy),
      timeZone: timing?.timeZone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
      preHydration:
        task && !draft.scopeChanged
          ? task.preHydration
          : toRules(draft.folderIds, draft.captures, task?.preHydration),
      delivery: { email: draft.email },
      workspace: draft.keepWorkspace ? ("keep" as const) : ("delete" as const),
    };
    return task
      ? call(api, (client) => client["cloud.updateTask"]({ taskId: task.id, patch: input }))
      : call(api, (client) => client["cloud.createTask"]({ ...input, botId, enabled: true }));
  }
  return {
    bot,
    delegates,
    canDelegate,
    readyBy,
    prompt,
    valid,
    save,
    delegateLabel: selected?.label ?? "Specialist unavailable",
    placeholder: draft.instructions ? routineTitle("", draft.instructions) : "Optional",
  };
}

export function toggleChoice<A>(items: readonly A[], item: A): A[] {
  return items.includes(item) ? items.filter((value) => value !== item) : [...items, item];
}
