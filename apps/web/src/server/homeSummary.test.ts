import { randomUUID } from "node:crypto";
import { HomeSummary, UserId } from "@avenire/contracts";
import { Database, DatabaseLive } from "@avenire/database/client";
import {
  asset,
  cloudRun,
  cloudTask,
  file,
  fileFolder,
  folder,
  ruthMessage,
  ruthThread,
  user,
} from "@avenire/database/schema";
import { Storage } from "@avenire/storage/storage";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { inArray } from "drizzle-orm";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { Library, LibraryLive } from "./library.ts";

const url = Effect.runSync(Config.option(Config.Redacted("HOME_TEST_DATABASE_URL")));
const database = DatabaseLive.pipe(
  Layer.provide(
    Layer.succeed(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromUnknown({
        DATABASE_URL: Option.isSome(url) ? Redacted.value(url.value) : "",
      }),
    ),
  ),
);
const services = LibraryLive.pipe(
  Layer.provideMerge(
    Layer.mergeAll(database, NodeServices.layer, Layer.succeed(Storage, {} as Storage["Service"])),
  ),
);

it.effect.skipIf(Option.isNone(url))(
  "Home scopes and bounds activity, excludes archived files and preserves the latest report",
  () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const library = yield* Library;
      const owner = UserId.make(randomUUID());
      const other = UserId.make(randomUUID());
      const now = DateTime.toDateUtc(yield* DateTime.now);
      const ids = [owner, other];
      yield* Effect.acquireRelease(
        db.use((client) =>
          client.insert(user).values(
            ids.map((id) => ({
              id,
              name: "Home test",
              email: id + "@example.invalid",
              createdAt: now,
              updatedAt: now,
            })),
          ),
        ),
        () =>
          db.use((client) => client.delete(user).where(inArray(user.id, ids))).pipe(Effect.orDie),
      );
      const group = randomUUID();
      const task = randomUUID();
      const report = randomUUID();
      const chats = Array.from({ length: 9 }, (_, i) => ({
        id: randomUUID(),
        userId: owner,
        title: "Chat " + i,
        updatedAt: new Date(now.getTime() - 1000 * (i + 1)),
      }));
      yield* db.use(async (client) => {
        await client.insert(folder).values({ id: group, name: "Lab", userId: owner });
        await client.insert(file).values([
          { id: owner + "a", userId: owner, title: "Private note", kind: "note", dedupeKey: "a" },
          { id: owner + "b", userId: owner, title: "Document", kind: "pdf", dedupeKey: "b" },
          {
            id: owner + "c",
            userId: owner,
            title: "Archived",
            kind: "note",
            dedupeKey: "c",
            placement: "archived",
          },
          {
            id: other + "d",
            userId: other,
            title: "Different owner",
            kind: "note",
            dedupeKey: "d",
          },
        ]);
        await client
          .insert(fileFolder)
          .values(
            ["a", "b", "c"].map((k) => ({ userId: owner, folderId: group, fileId: owner + k })),
          );
        await client
          .insert(ruthThread)
          .values([
            ...chats,
            { id: other, userId: other, title: "Other owner" },
            { id: owner, userId: owner, title: "Cloud", kind: "ruth-cloud" },
          ]);
        await client
          .insert(ruthMessage)
          .values({
            id: randomUUID(),
            userId: owner,
            threadId: chats[8]!.id,
            role: "assistant",
            parts: [{ type: "text", text: "Sensitive reply" }],
            createdAt: now,
          });
        await client
          .insert(cloudTask)
          .values({
            id: task,
            userId: owner,
            title: "Recap",
            prompt: "Sensitive prompt",
            delivery: { email: false },
            schedule: { _tag: "cron", expression: "0 3 * * *" },
          });
        await client
          .insert(cloudRun)
          .values([
            {
              id: report,
              userId: owner,
              taskId: task,
              status: "succeeded",
              scheduledFor: now,
              finishedAt: now,
            },
            ...chats.map(({ id }, i) => ({
              id,
              userId: owner,
              taskId: task,
              status: "scheduled" as const,
              scheduledFor: new Date(now.getTime() + 1000 * (i + 1)),
            })),
          ]);
        await client
          .insert(asset)
          .values({
            id: randomUUID(),
            userId: owner,
            runId: report,
            title: "Reading guide",
            kind: "pdf",
            mediaType: "application/pdf",
            sizeBytes: 100,
            storageKey: "private/key",
            contentHash: "hash",
          });
      });
      const summary = yield* library.home(owner);
      expect(Schema.is(HomeSummary)(summary)).toBe(true);
      expect(summary).toMatchObject({ noteCount: 1, sourceCount: 1, active: true });
      expect(summary.threads).toHaveLength(6);
      expect(summary.threads[0]?.id).toBe(chats[8]!.id);
      expect(summary.runs).toHaveLength(6);
      expect(summary.runs.find((r) => r.id === report)?.assets).toEqual([
        { title: "Reading guide" },
      ]);
      expect(JSON.stringify(summary)).not.toMatch(
        /Sensitive|Other owner|private\/key|Private note/,
      );
      expect(yield* library.listFolders(owner)).toMatchObject([
        { fileCount: 2, noteCount: 1, sourceCount: 1 },
      ]);
      expect((yield* library.home(other)).runs).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(services)),
);
