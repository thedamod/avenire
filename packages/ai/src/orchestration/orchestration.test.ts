import { AVA_BOT_ID, BotId, CloudRunId, ThreadId, UserId } from "@avenire/contracts";
import { Database, DatabaseLive } from "@avenire/database/client";
import { botRun, cloudRun, cloudTask, ruthThread, user } from "@avenire/database/schema";
import { expect, it } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import * as Config from "effect/Config";
import { ThreadStore, ThreadStoreLive } from "../agents/threads.ts";
import { fakeCrypto } from "../cloud-test-support.ts";
import * as Crypto from "effect/Crypto";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Redacted from "effect/Redacted";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { claimRun } from "../scheduler/index.ts";
import { BotOrchestrator, BotOrchestratorLive } from "./store.ts";
import { BotExecutor, executeBotClaim } from "./worker.ts";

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
const TestLayer = BotOrchestratorLive.pipe(Layer.provideMerge(TestDatabase));
const researcher = BotId.make("test-researcher");

const fixture = Effect.gen(function* () {
  const db = yield* Database;
  const userId = UserId.make(randomUUID());
  const now = DateTime.toDateUtc(yield* DateTime.now);
  yield* Effect.acquireRelease(
    db.use((sql) =>
      sql.insert(user).values({
        id: userId,
        name: "Test",
        email: `${userId}@example.invalid`,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    () => db.use((sql) => sql.delete(user).where(eq(user.id, userId))).pipe(Effect.orDie),
  );
  const makeThread = Effect.fn(function* (botId = AVA_BOT_ID) {
    const threadId = ThreadId.make(randomUUID());
    yield* db.use((sql) =>
      sql.insert(ruthThread).values({ id: threadId, userId, title: "Test", botId }),
    );
    return threadId;
  });
  return { db, userId, makeThread };
});

const request = (threadId: ThreadId) => ({
  threadId,
  message: { id: randomUUID(), role: "user", parts: [{ type: "text", text: "What did we find?" }] },
  page: {
    surface: "chat",
    platform: "web",
    contentWidthPx: 600,
    colorScheme: "light",
    themeTokens: {},
    fonts: { body: "sans-serif", mono: "monospace" },
  } as const,
});

it.effect.skipIf(!withDatabase)(
  "queues a handoff behind direct chat and gives Ava source-linked results once",
  () =>
    Effect.gen(function* () {
      const { userId, makeThread } = yield* fixture;
      const store = yield* BotOrchestrator;
      const researchChat = yield* store.submit(userId, request(yield* makeThread(researcher)));
      const original = request(yield* makeThread());
      const ava = yield* store.submit(userId, original, "send");
      expect(yield* store.submit(userId, original, "send")).toEqual(ava);

      const direct = Option.getOrThrow(yield* store.claimNext());
      expect(direct.id).toBe(researchChat.runId);
      const parent = Option.getOrThrow(yield* store.claimNext());
      expect(parent.id).toBe(ava.runId);
      const child = yield* store.delegate(parent, researcher, "call", "Check the notes");
      expect(yield* store.delegate(parent, researcher, "call", "Check the notes")).toEqual(child);
      expect(child.threadId).not.toBe(direct.threadId);
      expect(yield* store.claimNext()).toEqual(Option.none());
      yield* store.finish(parent, { status: "completed", text: "Researcher is checking." });
      expect((yield* store.get(userId, ava.runId)).status).toBe("waiting-for-children");

      yield* store.finish(direct, {
        status: "completed",
        text: "Direct chat found the original paper.",
      });
      const delegated = Option.getOrThrow(yield* store.claimNext());
      expect(delegated.id).toBe(child.runId);
      const denied = yield* store.evidence(delegated, AVA_BOT_ID).pipe(Effect.result);
      expect(denied._tag).toBe("Failure");
      yield* store.finish(delegated, {
        status: "completed",
        text: "The paper says the null result replicated.",
      });

      const resumed = Option.getOrThrow(yield* store.claimNext());
      expect(resumed.id).toBe(ava.runId);
      yield* executeBotClaim(resumed).pipe(
        Effect.provideService(
          BotExecutor,
          BotExecutor.of({
            execute: (claim) =>
              Effect.gen(function* () {
                const evidence = yield* store.evidence(claim, researcher);
                expect(evidence.chats.map((chat) => chat.runId)).toEqual(
                  expect.arrayContaining([direct.id, delegated.id]),
                );
                expect(claim.results).toEqual([
                  {
                    runId: child.runId,
                    botId: researcher,
                    status: "completed",
                    text: "The paper says the null result replicated.",
                  },
                ]);
                const text = claim.results.map((result) => result.text).join("\n");
                yield* store.chunks(claim, [{ type: "text-delta", id: "answer", delta: text }]);
                return { status: "completed", text } as const;
              }),
          }),
        ),
      );
      const events = yield* store.events(userId, ava.runId);
      expect(events.filter(({ event }) => event.type === "delegated")).toHaveLength(1);
      expect(events.filter(({ event }) => event.type === "child-result")).toHaveLength(1);
      expect((yield* store.get(userId, ava.runId)).result).toBe(
        "The paper says the null result replicated.",
      );
      expect(yield* store.claimNext()).toEqual(Option.none());
      const otherUser = UserId.make(randomUUID());
      expect((yield* store.events(otherUser, ava.runId).pipe(Effect.result))._tag).toBe("Failure");
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
);

it.effect.skipIf(!withDatabase)(
  "fences expired leases and admits Cloud and chat through the same slot",
  () =>
    Effect.gen(function* () {
      const { db, userId, makeThread } = yield* fixture;
      const store = yield* BotOrchestrator;
      const threadId = yield* makeThread();
      const cloudRunId = CloudRunId.make(randomUUID());
      const taskId = randomUUID();
      const now = yield* DateTime.now;
      const date = DateTime.toDateUtc(now);
      yield* db.use((sql) =>
        sql.insert(cloudTask).values({
          id: taskId,
          userId,
          title: "Nightly",
          prompt: "Study",
          schedule: { _tag: "once", at: date.toISOString() },
          delivery: { email: false },
        }),
      );
      const chat = yield* store.submit(userId, request(threadId));
      const races = yield* Effect.all([store.claimNext(), store.claimNext()], { concurrency: 2 });
      expect(races.filter(Option.isSome)).toHaveLength(1);
      const claim = Option.getOrThrow(races.find(Option.isSome)!);
      yield* db.use((sql) =>
        sql.insert(cloudRun).values({
          id: cloudRunId,
          userId,
          taskId,
          status: "scheduled",
          scheduledFor: date,
          notBefore: date,
        }),
      );
      expect(yield* claimRun(cloudRunId, userId, now)).toEqual(Option.none());
      yield* db.use((sql) =>
        sql
          .update(botRun)
          .set({ leaseExpiresAt: new Date(0) })
          .where(eq(botRun.id, claim.id)),
      );
      yield* store.recover();
      expect((yield* store.get(userId, chat.runId)).status).toBe("interrupted");
      expect((yield* store.chunks(claim, [{ type: "finish" }]).pipe(Effect.result))._tag).toBe(
        "Failure",
      );
      expect(Option.isSome(yield* claimRun(cloudRunId, userId, now))).toBe(true);
      yield* store.submit(userId, request(threadId));
      expect(yield* store.claimNext()).toEqual(Option.none());
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
);

it.effect.skipIf(!withDatabase)(
  "parks for an answer and replays a cancelled turn after the worker releases its slot",
  () =>
    Effect.gen(function* () {
      const { userId, makeThread } = yield* fixture;
      const store = yield* BotOrchestrator;
      const threadId = yield* makeThread();
      const first = yield* store.submit(userId, request(threadId));
      const active = Option.getOrThrow(yield* store.claimNext());
      const messageId = randomUUID();
      yield* store.chunks(active, [{ type: "start", messageId }, { type: "finish" }]);
      yield* store.finish(active, { status: "needs-input", text: "Which paper?", messageId });
      expect((yield* store.get(userId, first.runId)).status).toBe("needs-input");

      const answer = yield* store.submit(userId, {
        ...request(threadId),
        message: { id: messageId, role: "assistant", parts: [] },
      });
      const answering = Option.getOrThrow(yield* store.claimNext());
      expect(answering.id).toBe(answer.runId);
      yield* store.finish(answering, { status: "completed", text: "I used the original paper." });
      expect((yield* store.get(userId, first.runId)).status).toBe("completed");

      const stopped = yield* store.submit(userId, request(threadId));
      const claim = Option.getOrThrow(yield* store.claimNext());
      const observer = yield* store.stream(userId, stopped.runId);
      yield* Effect.promise(() => observer.cancel());
      const next = yield* store.submit(userId, request(threadId));
      yield* store.cancel(userId, stopped.runId);
      expect(yield* store.claimNext()).toEqual(Option.none());
      expect(yield* store.heartbeat(claim)).toBe(false);
      yield* store.finish(claim, { status: "completed", text: "Finished concurrently with Stop." });
      expect((yield* store.get(userId, stopped.runId)).status).toBe("cancelled");
      const replay = yield* store.stream(userId, stopped.runId);
      expect(
        yield* Effect.promise(async () => {
          const reader = replay.getReader();
          const first = await reader.read();
          const second = await reader.read();
          reader.releaseLock();
          return [first.value, second.done];
        }),
      ).toEqual([{ type: "abort" }, true]);
      expect(Option.getOrThrow(yield* store.claimNext()).id).toBe(next.runId);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
);

it.effect.skipIf(!withDatabase)(
  "persists the selected bot on a new chat and admits it alongside Ava",
  () =>
    Effect.gen(function* () {
      const { userId } = yield* fixture;
      const threads = yield* ThreadStore;
      const store = yield* BotOrchestrator;
      const ava = yield* threads.createThread(userId);
      const specialist = yield* threads.createThread(userId, "Lab", undefined, "researcher");
      expect(ava.botId).toBe("ava");
      expect(specialist.botId).toBe("researcher");
      expect(specialist.fullAccess).toBe(false);
      expect((yield* threads.getThread(userId, specialist.id)).botId).toBe("researcher");
      expect((yield* threads.listThreads(userId)).map((t) => t.botId).sort()).toEqual([
        "ava",
        "researcher",
      ]);
      yield* store.submit(userId, request(ava.id));
      yield* store.submit(userId, request(specialist.id));
      const first = Option.getOrThrow(yield* store.claimNext());
      const second = Option.getOrThrow(yield* store.claimNext());
      expect([first.botId, second.botId].sort()).toEqual(["ava", "researcher"]);
      for (const claim of [first, second])
        yield* store.finish(claim, { status: "completed", text: "Done" });
    }).pipe(
      Effect.scoped,
      Effect.provide(ThreadStoreLive),
      Effect.provide(TestLayer),
      Effect.provideService(Crypto.Crypto, fakeCrypto),
    ),
);
