import {
  defaultBots,
  profiles,
  saveProfile,
  type UserSettings,
  AVA_BOT_ID,
  BotId,
  BotRunId,
  CloudRunId,
  ThreadId,
  UserId,
} from "@avenire/contracts";
import { Database, DatabaseLive } from "@avenire/database/client";
import {
  userSettings,
  botRun,
  cloudRun,
  cloudTask,
  ruthThread,
  user,
} from "@avenire/database/schema";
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
import { routeRoutine } from "../scheduler/route.ts";
import { claimRun } from "../scheduler/index.ts";
import { BotOrchestrator, BotOrchestratorLive } from "./store.ts";
import { Ruth, type RuthChatStream } from "../agents/ruth.ts";
import { BotExecutor, ChatExecutorLive, executeBotClaim } from "./worker.ts";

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
      // An entire batch waiting behind the due Cloud run must not block another bot.
      for (let n = 0; n < 100; n++) yield* store.submit(userId, request(threadId));
      const other = yield* store.submit(userId, request(yield* makeThread(researcher)));
      const independent = Option.getOrThrow(yield* store.claimNext());
      expect(independent.id).toBe(other.runId);
      yield* store.finish(independent, { status: "completed", text: "Done" });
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

it.effect.skipIf(!withDatabase)(
  "runs nested specialists through the chat worker, routes its question and resumes the parent once",
  () =>
    Effect.gen(function* () {
      const { userId, makeThread } = yield* fixture;
      const store = yield* BotOrchestrator;
      const threads = yield* ThreadStore;
      const parent = yield* makeThread();
      const { runId } = yield* store.submit(userId, request(parent));
      const messageId = randomUUID();
      const turns: string[] = [];
      const fake = Ruth.of({
        listThreads: () => Effect.die("unexpected"),
        listMessages: () => Effect.die("unexpected"),
        setFullAccess: () => Effect.die("unexpected"),
        createThread: () => Effect.die("unexpected"),
        chat: (input, execution) =>
          Effect.gen(function* () {
            turns.push(input.threadId);
            if (input.threadId === parent && !execution?.delegatedResults?.length) {
              yield* Effect.promise(() =>
                execution!.delegate!({ botId: "researcher", brief: "Check the notes" }, "handoff"),
              );
            } else if (input.threadId === parent) {
              expect(execution!.delegatedResults).toMatchObject([
                { text: "Final reading", status: "completed" },
              ]);
              execution!.onResponse({
                id: randomUUID(),
                role: "assistant",
                parts: [{ type: "text", text: "Synthesis" }],
              });
            } else if (turns.length === 2) {
              expect(input.message).toMatchObject({
                role: "user",
                parts: [{ type: "text", text: "Check the notes" }],
              });
              yield* Effect.promise(() =>
                execution!.delegate!(
                  { botId: "bot_1234567890123456", brief: "Resolve the reading" },
                  "nested",
                ),
              );
            } else if (turns.length === 3) {
              expect(execution?.ancestors).toEqual(["researcher", "ava"]);
              expect(input.message).toMatchObject({
                parts: [{ type: "text", text: "Resolve the reading" }],
              });
              execution!.onResponse({
                id: messageId,
                role: "assistant",
                parts: [
                  {
                    type: "tool-ask_user",
                    state: "input-available",
                    toolCallId: "q",
                    input: { question: "Which reading?", allowCustom: true },
                  },
                ],
              });
            } else {
              execution!.onResponse({
                id: messageId,
                role: "assistant",
                parts: [{ type: "text", text: "Final reading" }],
              });
            }
            const stream: RuthChatStream = new ReadableStream({
              start(controller) {
                controller.enqueue({ type: "start" });
                controller.enqueue({ type: "finish" });
                controller.close();
              },
            });
            return stream;
          }),
      });
      const tick = Effect.gen(function* () {
        const claim = Option.getOrThrow(yield* store.claimNext());
        yield* executeBotClaim(claim);
      }).pipe(Effect.provide(ChatExecutorLive), Effect.provideService(Ruth, fake));
      yield* tick;
      yield* tick;
      yield* tick;
      const [middle, leaf] = (yield* threads.getThread(userId, parent)).specialists!;
      const child = leaf!;
      expect((yield* threads.getThread(userId, middle!.threadId)).parentThreadId).toBe(parent);
      expect(child.question).toBe("Which reading?");
      expect((yield* threads.getThread(userId, child.threadId)).parentThreadId).toBe(
        middle!.threadId,
      );
      expect((yield* store.submit(userId, request(parent)).pipe(Effect.result))._tag).toBe(
        "Failure",
      );
      expect((yield* store.submit(userId, request(child.threadId)).pipe(Effect.result))._tag).toBe(
        "Failure",
      );
      yield* store.submit(userId, {
        ...request(child.threadId),
        message: { id: messageId, role: "assistant", parts: [] },
      });
      yield* tick;
      yield* tick;
      yield* tick;
      expect(turns).toEqual([
        parent,
        middle!.threadId,
        child.threadId,
        child.threadId,
        middle!.threadId,
        parent,
      ]);
      expect((yield* threads.getThread(userId, parent)).specialists).toBeUndefined();
      expect((yield* store.get(userId, runId)).result).toBe("Synthesis");
      expect(yield* store.claimNext()).toEqual(Option.none());
    }).pipe(
      Effect.scoped,
      Effect.provide(ThreadStoreLive),
      Effect.provide(TestLayer),
      Effect.provideService(Crypto.Crypto, fakeCrypto),
    ),
);

it.effect.skipIf(!withDatabase)(
  "allows custom profiles only for their owner and keeps the identity on edit",
  () =>
    Effect.gen(function* () {
      const { userId, db } = yield* fixture;
      const other = yield* fixture;
      const threads = yield* ThreadStore;
      const bot = { ...defaultBots[1]!, id: "bot_1234567890abcdef", name: "Pip" };
      const settings: UserSettings = {
        timeZone: "UTC",
        resultsReadyBy: "07:00",
        fileChanges: "propose",
        sortUnfiledNightly: true,
        captureLoggedInPages: false,
        paywalledPages: "skip",
        notifications: { morningReport: true, needsYou: true, runFailed: true },
        bots: [bot],
      };
      const preferences = {
        ...settings,
        bots: saveProfile(settings, { ...bot, name: "  Finch ", accessory: "Sprout" }),
      };
      expect(profiles(preferences).map((b) => b.name)).toEqual(["Ava", "Researcher", "Finch"]);
      yield* db.use((sql) => sql.insert(userSettings).values({ userId, preferences }));
      expect((yield* threads.createThread(userId, "Study", undefined, bot.id)).botId).toBe(bot.id);
      expect(
        (yield* threads.createThread(other.userId, "Study", undefined, bot.id).pipe(Effect.result))
          ._tag,
      ).toBe("Failure");
    }).pipe(
      Effect.scoped,
      Effect.provide(ThreadStoreLive),
      Effect.provide(TestLayer),
      Effect.provideService(Crypto.Crypto, fakeCrypto),
    ),
);

it.effect.skipIf(!withDatabase)(
  "scopes child controls, prevents cycles and cancels a nested branch",
  () =>
    Effect.gen(function* () {
      const { userId, makeThread } = yield* fixture;
      const store = yield* BotOrchestrator;
      yield* store.submit(userId, request(yield* makeThread()));
      const root = Option.getOrThrow(yield* store.claimNext());
      const child = yield* store.delegate(root, researcher, "research", "Check");
      const middle = Option.getOrThrow(yield* store.claimNext());
      expect(
        (yield* store.delegate(middle, AVA_BOT_ID, "loop", "cycle").pipe(Effect.result))._tag,
      ).toBe("Failure");
      const leaf = yield* store.delegate(middle, BotId.make("another"), "third", "Source");
      expect((yield* store.manageChild(root, leaf.runId, true).pipe(Effect.result))._tag).toBe(
        "Failure",
      );
      yield* store.finish(middle, { status: "completed", text: "" });
      expect((yield* store.manageChild(root, child.runId, false)).status).toBe(
        "waiting-for-children",
      );
      expect((yield* store.manageChild(root, child.runId, true)).status).toBe("cancelled");
      expect((yield* store.get(userId, BotRunId.make(leaf.runId))).status).toBe("cancelled");
      yield* store.cancel(userId, BotRunId.make(root.id));
      yield* store.finish(root, { status: "completed", text: "" });
      expect(yield* store.claimNext()).toEqual(Option.none());
    }).pipe(
      Effect.scoped,
      Effect.provide(TestLayer),
      Effect.provideService(Crypto.Crypto, fakeCrypto),
    ),
);

it.effect.skipIf(!withDatabase)(
  "routes only fresh Ava occurrences, respecting opt-outs, chat admission and the worker lease",
  () =>
    Effect.gen(function* () {
      const { db, userId, makeThread } = yield* fixture;
      // PostgreSQL compares lease expiry to its wall clock. The Effect test clock starts in 1970.
      const now = DateTime.makeUnsafe("2100-01-01T00:00:00Z");
      const date = DateTime.toDateUtc(now);
      const [task] = yield* db.use((sql) =>
        sql
          .insert(cloudTask)
          .values({
            id: randomUUID(),
            userId,
            title: "Review",
            prompt: "Compare sources",
            schedule: { _tag: "cron", expression: "0 5 * * *" },
            delivery: { email: false },
          })
          .returning(),
      );
      const runId = CloudRunId.make(randomUUID());
      yield* db.use((sql) =>
        sql.insert(cloudRun).values({
          id: runId,
          userId,
          taskId: task!.id,
          status: "scheduled",
          scheduledFor: date,
          notBefore: date,
        }),
      );
      yield* claimRun(runId, userId, now);
      const load = () =>
        db.use((sql) => sql.query.cloudRun.findFirst({ where: eq(cloudRun.id, runId) }));
      const run = (yield* load())!;
      let calls = 0;
      const choose = async () => {
        calls++;
        return "researcher";
      };
      for (const row of [
        { ...run, startedAt: date },
        { ...run, attempt: 2 },
        { ...run, botId: "researcher" },
      ])
        yield* routeRoutine(db, row, task!, defaultBots, choose);
      yield* routeRoutine(
        db,
        run,
        task!,
        defaultBots.map((b) => ({ ...b, delegation: false })),
        choose,
      );
      for (const delegateTo of ["ava", "bot_missing"]) {
        expect(yield* routeRoutine(db, run, { ...task!, delegateTo }, defaultBots, choose)).toBe(
          "ava",
        );
      }
      expect(calls).toBe(0);
      expect(yield* routeRoutine(db, run, task!, defaultBots, async () => "unknown")).toBe("ava");
      expect(yield* routeRoutine(db, { ...run, leasedBy: "old" }, task!, defaultBots, choose)).toBe(
        "ava",
      );
      const store = yield* BotOrchestrator;
      const threadId = yield* makeThread(BotId.make("researcher"));
      yield* store.submit(userId, request(threadId));
      const claim = Option.getOrThrow(yield* store.claimNext());
      expect(yield* routeRoutine(db, run, task!, defaultBots, choose)).toBe("ava");
      yield* store.finish(claim, { status: "completed", text: "done" });
      const before = calls;
      expect(
        yield* routeRoutine(db, run, { ...task!, delegateTo: "researcher" }, defaultBots, choose),
      ).toBe("researcher");
      expect(calls).toBe(before);
      expect((yield* load())!.botId).toBe("researcher");
      expect(task!.botId).toBe("ava");
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
);
