import * as Schema from "effect/Schema";
import { CloudBoxes, type CloudBox } from "@avenire/cloud/cloud-box";
import { MobileRegistration, UserId } from "@avenire/contracts";
import { Database, DatabaseLive } from "@avenire/database/client";
import {
  user,
  session,
  mobilePush,
  cloudRun,
  cloudTask,
  userSettings,
} from "@avenire/database/schema";
import { eq } from "drizzle-orm";
import { expect, it } from "@effect/vitest";
import { randomUUID } from "node:crypto";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { desktopFrame } from "./computer.ts";
import { deliveryWindow, payload } from "./mobilePush.ts";
import { defaultSettings } from "./settings.ts";
const databaseUrl = Effect.runSync(
  Config.option(Config.Redacted("BOT_ORCHESTRATION_TEST_DATABASE_URL")),
);
const withDatabase = Option.isSome(databaseUrl);
const TestDatabase = DatabaseLive.pipe(
  Layer.provide(
    Layer.succeed(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromUnknown({
        DATABASE_URL: Option.map(databaseUrl, (url) => Redacted.value(url)).pipe(
          Option.getOrElse(() => ""),
        ),
      }),
    ),
  ),
);

it("accepts Expo registrations and opt-out, rejecting arbitrary destinations", () => {
  const allowed = Schema.is(MobileRegistration);
  expect(allowed({ token: "ExponentPushToken[abc_12345-xyz]" })).toBe(true);
  expect(allowed({ token: null })).toBe(true);
  expect(allowed({ token: "https://example.invalid/" })).toBe(false);
});
it.effect.skipIf(!withDatabase)(
  "fences desktop views and scopes notification windows to live sessions and enabled events",
  () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const id = UserId.make(randomUUID());
      const now = new Date();
      const before = new Date(now.getTime() - 30000);
      const after = new Date(now.getTime() + 60000);
      const sessionId = randomUUID();
      const runId = randomUUID();
      const taskId = randomUUID();
      const token = "ExpoPushToken[" + randomUUID() + "]";
      yield* Effect.acquireRelease(
        db.use((client) =>
          client.insert(user).values({
            id,
            name: "Test",
            email: id + "@example.invalid",
            createdAt: now,
            updatedAt: now,
          }),
        ),
        () => db.use((client) => client.delete(user).where(eq(user.id, id))).pipe(Effect.orDie),
      );
      yield* db.useTransaction(async (tx) => {
        await tx.insert(session).values({
          id: sessionId,
          userId: id,
          token: randomUUID(),
          createdAt: before,
          updatedAt: before,
          expiresAt: after,
        });
        await tx.insert(mobilePush).values({ sessionId, token, checkedAt: before });
        await tx.insert(cloudTask).values({
          id: taskId,
          userId: id,
          title: "Private title",
          prompt: "Private notes",
          schedule: { _tag: "once", at: before.toISOString() },
          delivery: { email: false },
        });
        await tx.insert(cloudRun).values({
          id: runId,
          userId: id,
          taskId,
          scheduledFor: before,
          leasedBy: "lease",
          leaseExpiresAt: after,
          sandboxId: "box",
          status: "running",
        });
      });
      let frames = 0;
      let boxId = "other";
      const boxes = {
        running: () =>
          Effect.succeed(
            Option.some({
              userId: id,
              id: boxId,
              sandbox: {
                computerUse: {
                  screenshot: {
                    takeCompressed: async () => {
                      frames++;
                      return { screenshot: "iVBORw0KGgo=" };
                    },
                  },
                },
              },
            } as unknown as CloudBox),
          ),
      } as unknown as CloudBoxes["Service"];
      const screen = (owner = id) =>
        desktopFrame(owner, runId).pipe(Effect.provideService(CloudBoxes, boxes));
      expect((yield* screen().pipe(Effect.result))._tag).toBe("Failure");
      boxId = "box";
      expect((yield* screen(UserId.make("different")).pipe(Effect.result))._tag).toBe("Failure");
      expect(frames).toBe(0);
      const response = yield* screen();
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(frames).toBe(1);
      yield* db.use((client) =>
        client.update(cloudRun).set({ leaseExpiresAt: before }).where(eq(cloudRun.id, runId)),
      );
      expect((yield* screen().pipe(Effect.result))._tag).toBe("Failure");
      yield* db.use((client) =>
        client
          .update(cloudRun)
          .set({ status: "failed", finishedAt: new Date(now.getTime() - 10000) })
          .where(eq(cloudRun.id, runId)),
      );
      const deliveries = yield* deliveryWindow();
      const item = deliveries.find((x) => x.token === token)!;
      expect(payload(item)).toMatchObject({ data: { path: "tasks/" + taskId }, to: token });
      expect(JSON.stringify(payload(item))).not.toContain("Private");
      expect((yield* deliveryWindow()).filter((x) => x.token === token)).toHaveLength(0);
      const prefs = defaultSettings();
      yield* db.useTransaction(async (tx) => {
        await tx.insert(userSettings).values({
          userId: id,
          preferences: { ...prefs, notifications: { ...prefs.notifications, runFailed: false } },
        });
        await tx
          .update(mobilePush)
          .set({ checkedAt: before })
          .where(eq(mobilePush.sessionId, sessionId));
      });
      expect((yield* deliveryWindow()).filter((x) => x.token === token)).toHaveLength(0);
      yield* db.use((client) => client.delete(session).where(eq(session.id, sessionId)));
      expect(
        yield* db.use((client) =>
          client.select().from(mobilePush).where(eq(mobilePush.sessionId, sessionId)),
        ),
      ).toHaveLength(0);
    }).pipe(Effect.scoped, Effect.provide(TestDatabase)),
);
