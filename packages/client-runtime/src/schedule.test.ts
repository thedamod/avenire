import { describe, expect, it } from "@effect/vitest";
import { FileId, FolderId, type HydrationRule } from "@avenire/contracts";
import {
  captureLabel,
  describeSchedule,
  fromSchedule,
  fromRules,
  toRules,
  toSchedule,
} from "./schedule.ts";
import { routineApproval, routineTitle } from "./bots.ts";

describe("Ava routines", () => {
  it("preserves exact minutes and weekdays across midnight", () => {
    for (const [readyBy, expression] of [
      ["00:00", "0 22 * * 0-4"],
      ["01:59", "59 23 * * 0-4"],
      ["02:00", "0 0 * * 1-5"],
      ["23:47", "47 21 * * 1-5"],
    ] as const) {
      const schedule = toSchedule("weeknights", readyBy);
      expect(schedule).toEqual({ _tag: "cron", expression });
      expect(fromSchedule(schedule)).toEqual({ repeat: "weeknights", readyBy });
      expect(describeSchedule(schedule)).toContain("Weeknights");
    }
  });
  it("uses a rolling day so the morning run includes the previous evening", () => {
    expect(toSchedule("weeknights", "07:00")).toEqual({ _tag: "cron", expression: "0 5 * * 1-5" });
    const rules = toRules([], true);
    expect(rules).toEqual([
      { selector: { time: { lastDays: 1, events: ["captured", "uploaded"] } } },
    ]);
    expect(fromRules(rules).captures).toBe(true);
    expect(captureLabel(rules)).toContain("24 hours");
  });
  it("keeps legacy calendar windows and chat files when changing notebooks", () => {
    const fileId = FileId.make("paper");
    const folder = FolderId.make("waves");
    const legacy: HydrationRule = { selector: { time: { today: true } } };
    const saved = [legacy, { selector: { explicit: { fileIds: [fileId], folderIds: [folder] } } }];
    expect(captureLabel(saved)).toBe("Today's captures");
    expect(toRules([], true, saved)).toEqual([
      { selector: { explicit: { fileIds: [fileId] } } },
      legacy,
    ]);
    expect(toRules([], false, [legacy])).toEqual([]);
  });
  it("derives a short name and surfaces the request, local time and source window for approval", () => {
    const prompt = "Compare my sources. Include citations.";
    const title = routineTitle("", prompt);
    expect(title).toBe("Compare my sources");
    expect(routineTitle("My review", prompt)).toBe("My review");
    expect(
      routineApproval({
        title,
        prompt,
        readyBy: "07:00",
        timeZone: "Asia/Kolkata",
        repeat: "weeknights",
        sources: "captures",
      }),
    ).toEqual({
      label: title,
      detail:
        "Mon–Fri · ready by 07:00 (Asia/Kolkata) · Captures from the last 24 hours\n" + prompt,
    });
  });
});
