import { defaultBots, profiles, UserId } from "@avenire/contracts";
import { Database } from "@avenire/database/client";
import { CloudTasks } from "@avenire/ai/scheduler";
import { expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { recordingDatabase } from "../../../../packages/ai/src/cloud-test-support.ts";
import { Settings, SettingsLive, defaultSettings, quotaWeek } from "./settings.ts";

it.effect(
  "settings update reschedules the builtin digest two hours before results in the user's zone",
  () => {
    const f = recordingDatabase();
    const viewer = { id: UserId.make("owner"), name: "Owner", email: "owner@test" };
    f.rows("user").push({ id: viewer.id });
    f.rows("user_settings").push({ userId: viewer.id, preferences: defaultSettings() });
    f.rows("cloud_task").push(
      { id: "digest", userId: viewer.id, builtin: "nightly-digest", enabled: true },
      {
        id: "custom",
        userId: viewer.id,
        builtin: null,
        schedule: { _tag: "cron", expression: "0 1 * * *" },
      },
    );
    const tasks = { ensureDefaultTask: () => Effect.void } as unknown as CloudTasks["Service"];
    return Effect.gen(function* () {
      const service = yield* Settings;
      const preferences = yield* service.update(viewer, {
        resultsReadyBy: "01:30",
        timeZone: "America/New_York",
        notifications: { morningReport: false },
      });
      expect(preferences.notifications).toEqual({
        morningReport: false,
        needsYou: true,
        runFailed: true,
      });
      expect(f.rows("cloud_task")[0]).toMatchObject({
        schedule: { _tag: "cron", expression: "30 23 * * *" },
        timeZone: "America/New_York",
        nextRunAt: expect.any(Date),
      });
      expect(f.rows("cloud_task")[1]!.schedule).toEqual({ _tag: "cron", expression: "0 1 * * *" });
      expect(
        yield* service.update(viewer, { timeZone: "not/a/zone" }).pipe(Effect.result),
      ).toMatchObject({ failure: { _tag: "Conflict" } });
      const week = quotaWeek("America/New_York", DateTime.makeUnsafe("2026-03-08T12:00:00Z"));
      expect(week.start.toISOString()).toBe("2026-03-02T05:00:00.000Z");
      expect(week.resetsAt).toBe("2026-03-09T04:00:00.000Z");
    }).pipe(
      Effect.provide(
        SettingsLive.pipe(
          Layer.provide(
            Layer.mergeAll(Layer.succeed(Database, f.database), Layer.succeed(CloudTasks, tasks)),
          ),
        ),
      ),
    );
  },
);

it.effect("onboarding merges preferences and preserves the first completion timestamp", () => {
  const f = recordingDatabase();
  const viewer = { id: UserId.make("new-user"), name: "New", email: "new@test" };
  f.rows("user").push({ id: viewer.id, onboardingCompletedAt: null });
  f.rows("user_settings").push({ userId: viewer.id, preferences: defaultSettings() });
  f.rows("cloud_task").push({ id: "digest", userId: viewer.id, builtin: "nightly-digest" });
  const tasks = { ensureDefaultTask: () => Effect.void } as unknown as CloudTasks["Service"];
  return Effect.gen(function* () {
    const service = yield* Settings;
    const first = yield* service.completeOnboarding(viewer, {
      studyDescription: "Physics",
      materialSources: ["pdf", "notes"],
      resultsReadyBy: "08:30",
      notifications: { morningReport: false },
    });
    expect(first.onboardingCompletedAt).toEqual(expect.any(String));
    expect(first.settings).toMatchObject({
      studyDescription: "Physics",
      materialSources: ["pdf", "notes"],
      resultsReadyBy: "08:30",
      notifications: { morningReport: false, needsYou: true, runFailed: true },
    });
    expect(f.rows("cloud_task")[0]).toMatchObject({
      schedule: { _tag: "cron", expression: "30 6 * * *" },
    });
    const writes = f.writes.filter((w) => w.table === "user").length;
    const second = yield* service.completeOnboarding(viewer, {});
    expect(second).toEqual(first);
    expect(f.writes.filter((w) => w.table === "user")).toHaveLength(writes);
    expect(f.rows("user")[0]!.onboardingCompletedAt).toEqual(
      new Date(first.onboardingCompletedAt!),
    );
  }).pipe(
    Effect.provide(
      SettingsLive.pipe(
        Layer.provide(
          Layer.mergeAll(Layer.succeed(Database, f.database), Layer.succeed(CloudTasks, tasks)),
        ),
      ),
    ),
  );
});

it.effect("saves bot profiles without replacing other bots or unrelated preferences", () => {
  const f = recordingDatabase();
  const viewer = { id: UserId.make("student"), name: "Student", email: "student@test" };
  f.rows("user").push({ id: viewer.id });
  f.rows("user_settings").push({ userId: viewer.id, preferences: defaultSettings() });
  const tasks = { ensureDefaultTask: () => Effect.void } as unknown as CloudTasks["Service"];
  return Effect.gen(function* () {
    const service = yield* Settings;
    const bot = { ...defaultBots[1]!, id: "bot_1234567890abcdef", name: "Pip" };
    yield* service.update(viewer, { bot });
    yield* service.update(viewer, { bot: { ...defaultBots[0]!, delegation: false } });
    const settings = yield* service.update(viewer, {
      bot: { ...bot, name: "  Nova  ", accessory: "Sprout" },
    });
    expect(profiles(settings)).toMatchObject([
      { id: "ava", delegation: false },
      { id: "researcher" },
      { id: bot.id, name: "Nova", accessory: "Sprout" },
    ]);
    expect(settings.notifications).toEqual(defaultSettings().notifications);
    expect(settings).not.toHaveProperty("bot");
  }).pipe(
    Effect.provide(
      SettingsLive.pipe(
        Layer.provide(
          Layer.mergeAll(Layer.succeed(Database, f.database), Layer.succeed(CloudTasks, tasks)),
        ),
      ),
    ),
  );
});
