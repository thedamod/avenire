import {
  Conflict,
  type ChatBot,
  type ChatScope,
  type CloudTaskSchedule,
  type RoutineRequest,
  type UserId,
} from "@avenire/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { validateSchedule } from "./occurrence.ts";
import type { CloudTasks } from "./tasks.ts";

export const scheduleRoutine = Effect.fn("Cloud.scheduleRoutine")(function* (
  tasks: CloudTasks["Service"],
  userId: UserId,
  botId: ChatBot,
  scope: ChatScope | undefined,
  request: RoutineRequest,
  approval: { threadId: string; toolCallId: string },
) {
  const { title, prompt, readyBy, repeat, timeZone, sources } = request;
  const [hour, minute] = readyBy.split(":").map(Number);
  const recurring: CloudTaskSchedule = {
    _tag: "cron",
    expression: `${minute} ${hour! - 2} * * ${repeat === "weeknights" ? "1-5" : "*"}`,
  };
  const occurrence = yield* validateSchedule(recurring, timeZone, yield* DateTime.now);
  if (Option.isNone(occurrence)) return yield* new Conflict({ reason: "No upcoming start time." });
  if (sources === "selection" && !scope?.fileIds?.length && !scope?.folderIds?.length)
    return yield* new Conflict({
      reason: "Select a notebook or file before scheduling this routine.",
    });
  const task = yield* tasks.create(
    userId,
    {
      title,
      prompt,
      botId,
      timeZone,
      enabled: true,
      delivery: { email: false },
      schedule:
        repeat === "tonight"
          ? { _tag: "once", at: DateTime.formatIso(occurrence.value) }
          : recurring,
      preHydration:
        sources === "selection" && scope
          ? [{ selector: { explicit: scope } }]
          : sources === "captures"
            ? [{ selector: { time: { today: true, events: ["captured", "uploaded"] } } }]
            : [],
    },
    approval,
  );
  if (!task.nextRunAt) return yield* new Conflict({ reason: "This routine has no upcoming run." });
  return { taskId: task.id, nextRunAt: task.nextRunAt };
});
