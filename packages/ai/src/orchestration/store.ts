/*
 * Command receipts, linked child runs, and completion delivery follow the T3
 * Code orchestration v2 model. See docs/design/bot-orchestration.md.
 */
import {
  AVA_BOT_ID,
  BotId,
  BotRunId,
  NotFound,
  ThreadId,
  type BotRunResult,
  type BotRunStatus,
  type RuthChatRequest,
  type UserId,
} from "@avenire/contracts";
import { Database, type DatabaseTransaction } from "@avenire/database/client";
import {
  botRun,
  botRunEvent,
  cloudRun,
  ruthThread,
  type BotRunEventData,
  type BotRunRow,
} from "@avenire/database/schema";
import type { UIMessageChunk } from "ai";
import { and, asc, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { botHasChat, cloudOwnsWorkspace, lockUser } from "./admission.ts";

export const RUN_LEASE_MS = 30_000;
const MAX_CHILDREN = 8;
const MAX_DESCENDANTS = 16;
export const MAX_DEPTH = 4;

async function subtree(tx: DatabaseTransaction, root: BotRunRow) {
  const rows = [root];
  let level = [root.id];
  while (level.length) {
    // eslint-disable-next-line no-await-in-loop -- Each level depends on the previous set of child IDs.
    const children = await tx
      .select()
      .from(botRun)
      .where(and(eq(botRun.userId, root.userId), inArray(botRun.parentRunId, level)))
      .for("update");
    rows.push(...children);
    level = children.map((child) => child.id);
  }
  return rows;
}
const terminal = (status: BotRunStatus): status is BotRunResult["status"] =>
  status === "completed" ||
  status === "failed" ||
  status === "interrupted" ||
  status === "cancelled";

export class OrchestrationError extends Schema.TaggedError<OrchestrationError>()(
  "OrchestrationError",
  { reason: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}

export type BotClaim = BotRunRow & { lease: string };

const status = (value: BotRunStatus): BotRunEventData => ({ type: "status", status: value });

// Every writer already holds the run row lock or inserted the run in its transaction.
const appendEvents = async (
  tx: DatabaseTransaction,
  runId: string,
  events: ReadonlyArray<BotRunEventData>,
) => {
  if (!events.length) return;
  const [last] = await tx
    .select({ seq: botRunEvent.seq })
    .from(botRunEvent)
    .where(eq(botRunEvent.runId, runId))
    .orderBy(sql`${botRunEvent.seq} desc`)
    .limit(1);
  const next = (last?.seq ?? -1) + 1;
  await tx
    .insert(botRunEvent)
    .values(events.map((event, index) => ({ runId, seq: next + index, event })));
};

const runForUpdate = async (tx: DatabaseTransaction, id: string) => {
  const [row] = await tx.select().from(botRun).where(eq(botRun.id, id)).for("update");
  return row;
};

const ownsLease = (row: BotRunRow | undefined, claim: BotClaim, now: Date) =>
  row?.status === "running" &&
  row.lease === claim.lease &&
  row.leaseExpiresAt !== null &&
  row.leaseExpiresAt > now;

const resultOf = (run: BotRunRow, state: BotRunResult["status"], text: string): BotRunResult => ({
  runId: BotRunId.make(run.id),
  botId: BotId.make(run.botId),
  status: state,
  text,
});

const queueParent = async (tx: DatabaseTransaction, parent: BotRunRow, now: Date) => {
  const children = await tx
    .select()
    .from(botRun)
    .where(eq(botRun.parentRunId, parent.id))
    .orderBy(asc(botRun.requestedAt), asc(botRun.id));
  if (children.some((child) => !terminal(child.status))) return;
  const results = children.flatMap((child) =>
    terminal(child.status) ? [resultOf(child, child.status, child.result ?? "")] : [],
  );
  await tx
    .update(botRun)
    .set({ status: "queued", queuedAt: now, results })
    .where(eq(botRun.id, parent.id));
  await appendEvents(tx, parent.id, [status("queued")]);
};

const settle = async (
  tx: DatabaseTransaction,
  row: BotRunRow,
  state: BotRunResult["status"],
  text: string,
  now: Date,
) => {
  await tx
    .update(botRun)
    .set({
      status: state,
      result: text,
      lease: null,
      leaseExpiresAt: null,
      waitingForMessageId: null,
    })
    .where(eq(botRun.id, row.id));
  await appendEvents(tx, row.id, [status(state)]);
  if (!row.parentRunId) return;
  const parent = await runForUpdate(tx, row.parentRunId);
  if (!parent) return;
  await appendEvents(tx, parent.id, [{ type: "child-result", result: resultOf(row, state, text) }]);
  if (parent.status === "waiting-for-children") await queueParent(tx, parent, now);
};

type ChatReceipt = { runId: BotRunId };
type DelegationReceipt = ChatReceipt & { threadId: ThreadId };
export type BotOutcome =
  | { status: "completed"; text: string }
  | { status: "failed" | "cancelled"; text: string }
  | { status: "needs-input"; text: string; messageId: string };

const makeStore = Effect.gen(function* () {
  const database = yield* Database;
  const storeError = (cause: unknown) =>
    new OrchestrationError({ reason: "Could not store bot work.", cause });
  const transaction = <A>(action: (tx: DatabaseTransaction) => Promise<A>) =>
    database.useTransaction(action).pipe(Effect.mapError(storeError));
  const query = <A>(action: Parameters<typeof database.use<A>>[0]) =>
    database.use(action).pipe(Effect.mapError(storeError));

  const submit = Effect.fn("BotOrchestrator.submit")(function* (
    userId: UserId,
    request: RuthChatRequest,
    commandId: string = randomUUID(),
  ) {
    const receipt = yield* transaction(async (tx) => {
      await lockUser(tx, userId);
      const [thread] = await tx
        .select()
        .from(ruthThread)
        .where(and(eq(ruthThread.id, request.threadId), eq(ruthThread.userId, userId)));
      if (!thread) return { kind: "missing" } as const;
      const input = { kind: "chat", request } as const;
      const [prior] = await tx
        .select()
        .from(botRun)
        .where(and(eq(botRun.userId, userId), eq(botRun.commandId, commandId)));
      if (prior)
        return isDeepStrictEqual(prior.input, JSON.parse(JSON.stringify(input)))
          ? ({ kind: "accepted", runId: prior.id } as const)
          : ({ kind: "conflict" } as const);
      // A parked parent resumes against its last assistant message. Interleaving
      // another turn could attach the result to a different request.
      const pending = await tx
        .select({
          results: botRun.results,
          status: botRun.status,
          parent: botRun.parentRunId,
          waiting: botRun.waitingForMessageId,
        })
        .from(botRun)
        .where(
          and(
            eq(botRun.userId, userId),
            eq(botRun.threadId, thread.id),
            inArray(botRun.status, ["queued", "running", "waiting-for-children", "needs-input"]),
          ),
        );
      const reply = request.message;
      if (
        pending.some(
          (run) =>
            run.status === "waiting-for-children" ||
            (run.status !== "needs-input" && run.results.length > 0) ||
            (run.parent &&
              !(
                reply &&
                typeof reply === "object" &&
                "role" in reply &&
                reply.role === "assistant" &&
                "id" in reply &&
                reply.id === run.waiting
              )),
        )
      )
        return { kind: "busy" } as const;
      const [run] = await tx
        .insert(botRun)
        .values({
          id: randomUUID(),
          userId,
          botId: thread.botId,
          threadId: thread.id,
          commandId,
          input,
          status: "queued",
        })
        .returning({ id: botRun.id });
      await appendEvents(tx, run!.id, [status("queued")]);
      return { kind: "accepted", runId: run!.id } as const;
    });
    if (receipt.kind === "missing")
      return yield* new NotFound({ entity: "Thread", id: request.threadId });
    if (receipt.kind === "busy")
      return yield* new OrchestrationError({
        reason: "Wait for the current turn or answer its pending question first.",
      });
    if (receipt.kind === "conflict")
      return yield* new OrchestrationError({
        reason: "That command ID already belongs to another request.",
      });
    return { runId: BotRunId.make(receipt.runId) } satisfies ChatReceipt;
  });

  const delegate = Effect.fn("BotOrchestrator.delegate")(function* (
    claim: BotClaim,
    target: BotId,
    commandId: string,
    brief: string,
  ) {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const receipt = yield* transaction(async (tx) => {
      await lockUser(tx, claim.userId);
      const parent = await runForUpdate(tx, claim.id);
      if (
        !ownsLease(parent, claim, now) ||
        !parent ||
        parent.cancelRequested ||
        target === parent.botId
      )
        return undefined;
      const key = `delegation:${parent.id}:${commandId}`;
      const children = await tx.select().from(botRun).where(eq(botRun.parentRunId, parent.id));
      const prior = children.find((child) => child.commandId === key);
      if (prior)
        return prior.botId === target &&
          prior.input.kind === "delegation" &&
          prior.input.brief === brief
          ? { runId: prior.id, threadId: prior.threadId }
          : undefined;
      if (parent.results.length || children.length >= MAX_CHILDREN) return undefined;
      // User lock serializes sibling dispatches, including the tree-wide budget.
      let root = parent;
      for (let depth = 1; root.parentRunId; depth++) {
        if (depth >= MAX_DEPTH) return undefined;
        // eslint-disable-next-line no-await-in-loop -- Follow one stored parent pointer at a time.
        const ancestor = await runForUpdate(tx, root.parentRunId);
        if (
          !ancestor ||
          ancestor.userId !== claim.userId ||
          ancestor.botId === target ||
          ancestor.cancelRequested ||
          terminal(ancestor.status)
        )
          return undefined;
        root = ancestor;
      }
      if (root.botId !== AVA_BOT_ID || (await subtree(tx, root)).length > MAX_DESCENDANTS)
        return undefined;
      const [source] = await tx
        .select({ folderId: ruthThread.folderId })
        .from(ruthThread)
        .where(and(eq(ruthThread.id, parent.threadId), eq(ruthThread.userId, parent.userId)));
      const child = { runId: randomUUID(), threadId: randomUUID() };
      await tx.insert(ruthThread).values({
        id: child.threadId,
        userId: parent.userId,
        botId: target,
        title: "Delegated work",
        folderId: source?.folderId,
        fullAccess: false,
      });
      await tx.insert(botRun).values({
        id: child.runId,
        threadId: child.threadId,
        userId: parent.userId,
        botId: target,
        parentRunId: parent.id,
        commandId: key,
        input: { kind: "delegation", brief },
        status: "queued",
      });
      await appendEvents(tx, child.runId, [status("queued")]);
      await appendEvents(tx, parent.id, [
        { type: "delegated", childRunId: child.runId, threadId: child.threadId, botId: target },
      ]);
      return child;
    });
    if (!receipt)
      return yield* new OrchestrationError({ reason: "This delegation could not be accepted." });
    return {
      runId: BotRunId.make(receipt.runId),
      threadId: ThreadId.make(receipt.threadId),
    } satisfies DelegationReceipt;
  });

  const recover = Effect.fn("BotOrchestrator.recover")(function* () {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const expired = yield* query((db) =>
      db
        .select({ id: botRun.id, userId: botRun.userId })
        .from(botRun)
        .where(and(eq(botRun.status, "running"), lte(botRun.leaseExpiresAt, now)))
        .orderBy(asc(botRun.leaseExpiresAt))
        .limit(100),
    );
    for (const item of expired) {
      yield* transaction(async (tx) => {
        await lockUser(tx, item.userId);
        const row = await runForUpdate(tx, item.id);
        if (row?.status !== "running" || !row.leaseExpiresAt || row.leaseExpiresAt > now) return;
        if (row.cancelRequested) {
          await settle(tx, row, "cancelled", "The user stopped this turn.", now);
          return;
        }
        // Chat's tool calls may have acted before a worker died. Never re-run an uncertain turn.
        const [child] = await tx
          .select({ id: botRun.id })
          .from(botRun)
          .where(eq(botRun.parentRunId, row.id))
          .limit(1);
        if (child && row.results.length === 0) {
          await parkForChildren(tx, row, now);
          return;
        }
        await settle(tx, row, "interrupted", "The worker stopped before this turn finished.", now);
      });
    }
  });

  const claimNext = Effect.fn("BotOrchestrator.claimNext")(function* () {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const candidates = yield* query((db) =>
      db
        .select({ id: botRun.id, userId: botRun.userId })
        .from(botRun)
        .where(sql`${botRun.status} = 'queued'
        and not exists (select 1 from bot_run parked where parked.thread_id = ${botRun.threadId}
          and parked.id <> ${botRun.id} and (parked.status = 'waiting-for-children'
          or (parked.status = 'queued' and jsonb_array_length(parked.results) > 0)))
        and not exists (select 1 from bot_run active where active.user_id = ${botRun.userId}
          and active.bot_id = ${botRun.botId} and active.status = 'running')
        and not exists (select 1 from ${cloudRun} where ${cloudRun.userId} = ${botRun.userId}
          and ${cloudRun.botId} = ${botRun.botId} and ${cloudOwnsWorkspace})`)
        .orderBy(asc(botRun.queuedAt), asc(botRun.id))
        .limit(100),
    );
    for (const candidate of candidates) {
      const claim = yield* transaction(async (tx) => {
        await lockUser(tx, candidate.userId);
        const row = await runForUpdate(tx, candidate.id);
        if (row?.status !== "queued" || (await botHasChat(tx, row.userId, row.botId))) return;
        const [cloud] = await tx
          .select({ botId: cloudRun.botId })
          .from(cloudRun)
          .where(and(eq(cloudRun.userId, row.userId), cloudOwnsWorkspace))
          .limit(1);
        if (cloud?.botId === row.botId) return;
        if (!cloud) {
          const [earlierCloud] = await tx
            .select({ id: cloudRun.id })
            .from(cloudRun)
            .where(
              and(
                eq(cloudRun.userId, row.userId),
                eq(cloudRun.botId, row.botId),
                eq(cloudRun.status, "scheduled"),
                lte(cloudRun.notBefore, now),
                lte(cloudRun.notBefore, row.queuedAt),
              ),
            )
            .limit(1);
          if (earlierCloud) return;
        }
        const lease = randomUUID();
        const leaseExpiresAt = new Date(now.getTime() + RUN_LEASE_MS);
        await tx
          .update(botRun)
          .set({ status: "running", lease, leaseExpiresAt })
          .where(eq(botRun.id, row.id));
        await appendEvents(tx, row.id, [status("running")]);
        return { ...row, status: "running", lease, leaseExpiresAt } satisfies BotClaim;
      });
      if (claim) return Option.some(claim);
    }
    return Option.none<BotClaim>();
  });

  const withClaim = <A>(
    claim: BotClaim,
    action: (tx: DatabaseTransaction, row: BotRunRow, now: Date) => Promise<A>,
  ) =>
    Effect.gen(function* () {
      const now = DateTime.toDateUtc(yield* DateTime.now);
      const result = yield* transaction(async (tx) => {
        const row = await runForUpdate(tx, claim.id);
        if (!row || !ownsLease(row, claim, now)) return { accepted: false } as const;
        return { accepted: true, value: await action(tx, row, now) } as const;
      });
      if (!result.accepted)
        return yield* new OrchestrationError({ reason: "The worker no longer owns this turn." });
      return result.value;
    });

  const parkForChildren = async (tx: DatabaseTransaction, row: BotRunRow, now: Date) => {
    await tx
      .update(botRun)
      .set({ status: "waiting-for-children", lease: null, leaseExpiresAt: null })
      .where(eq(botRun.id, row.id));
    await appendEvents(tx, row.id, [status("waiting-for-children")]);
    await queueParent(tx, row, now);
  };

  const finish = Effect.fn("BotOrchestrator.finish")(function* (
    claim: BotClaim,
    outcome: BotOutcome,
  ) {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const accepted = yield* transaction(async (tx) => {
      await lockUser(tx, claim.userId);
      const row = await runForUpdate(tx, claim.id);
      if (!row || !ownsLease(row, claim, now)) return false;
      if (row.cancelRequested || outcome.status === "cancelled") {
        await settle(tx, row, "cancelled", "The user stopped this turn.", now);
        return true;
      }
      const [child] = await tx
        .select({ id: botRun.id })
        .from(botRun)
        .where(eq(botRun.parentRunId, row.id))
        .limit(1);
      if (child && row.results.length === 0) {
        await parkForChildren(tx, row, now);
        return true;
      }
      const message = row.input.kind === "chat" ? row.input.request.message : null;
      const replyId =
        message &&
        typeof message === "object" &&
        "role" in message &&
        message.role === "assistant" &&
        "id" in message &&
        typeof message.id === "string"
          ? message.id
          : null;
      const [waiting] =
        replyId && outcome.status !== "failed"
          ? await tx
              .select()
              .from(botRun)
              .where(
                and(
                  eq(botRun.userId, row.userId),
                  eq(botRun.threadId, row.threadId),
                  eq(botRun.status, "needs-input"),
                  eq(botRun.waitingForMessageId, replyId),
                ),
              )
              .orderBy(desc(botRun.requestedAt), desc(botRun.id))
              .limit(1)
              .for("update")
          : [];
      if (outcome.status === "needs-input") {
        const parked = waiting && waiting.parentRunId ? waiting : row;
        await tx
          .update(botRun)
          .set({
            status: "needs-input",
            result: outcome.text,
            lease: null,
            leaseExpiresAt: null,
            waitingForMessageId: outcome.messageId,
          })
          .where(eq(botRun.id, parked.id));
        await appendEvents(tx, parked.id, [status("needs-input")]);
        if (parked.id !== row.id) await settle(tx, row, "completed", outcome.text, now);
        else if (waiting) await settle(tx, waiting, "completed", waiting.result ?? "", now);
      } else {
        await settle(tx, row, outcome.status, outcome.text, now);
        if (waiting) await settle(tx, waiting, outcome.status, outcome.text, now);
      }
      return true;
    });
    if (!accepted)
      return yield* new OrchestrationError({ reason: "The worker no longer owns this turn." });
  });

  async function cancelTree(tx: DatabaseTransaction, row: BotRunRow, now: Date) {
    const userId = row.userId;
    const runs = await subtree(tx, row);
    // The user's answer is a separately leased turn on the waiting child's thread.
    const waiting = runs.filter((run) => run.status === "needs-input").map((run) => run.threadId);
    if (waiting.length)
      runs.push(
        ...(await tx
          .select()
          .from(botRun)
          .where(
            and(
              eq(botRun.userId, userId),
              inArray(botRun.threadId, waiting),
              inArray(botRun.status, ["queued", "running"]),
            ),
          )
          .for("update")),
      );
    for (const run of runs) {
      if (run.status === "running") {
        // eslint-disable-next-line no-await-in-loop -- Mark parents first so settlement cannot resume them.
        await tx.update(botRun).set({ cancelRequested: true }).where(eq(botRun.id, run.id));
      } else if (!terminal(run.status)) {
        // eslint-disable-next-line no-await-in-loop -- Journal cancellation in parent-before-child order.
        await settle(tx, run, "cancelled", "The user stopped this turn.", now);
      }
    }
  }

  const manageChild = Effect.fn("BotOrchestrator.manageChild")(function* (
    claim: BotClaim,
    runId: string,
    stop: boolean,
  ) {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const result = yield* transaction(async (tx) => {
      await lockUser(tx, claim.userId);
      const caller = await runForUpdate(tx, claim.id);
      if (!caller || !ownsLease(caller, claim, now) || caller.cancelRequested) return;
      const [child] = await tx
        .select()
        .from(botRun)
        .where(and(eq(botRun.id, runId), eq(botRun.userId, caller.userId)))
        .for("update");
      if (!child?.parentRunId) return;
      const parent = await runForUpdate(tx, child.parentRunId);
      if (!parent || parent.userId !== caller.userId || parent.threadId !== caller.threadId) return;
      if (stop && !terminal(child.status)) await cancelTree(tx, child, now);
      const current = stop ? await runForUpdate(tx, runId) : child;
      if (current)
        return {
          threadId: current.threadId,
          status: current.status,
          stopping: current.cancelRequested && !terminal(current.status),
          text: current.result ?? "",
        };
    });
    if (!result)
      return yield* new OrchestrationError({ reason: "Specialist request unavailable." });
    return result;
  });

  const cancel = Effect.fn("BotOrchestrator.cancel")(function* (userId: UserId, runId: BotRunId) {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const found = yield* transaction(async (tx) => {
      await lockUser(tx, userId);
      const row = await runForUpdate(tx, runId);
      if (!row || row.userId !== userId) return false;
      if (terminal(row.status)) return true;
      await cancelTree(tx, row, now);
      return true;
    });
    if (!found) return yield* new NotFound({ entity: "BotRun", id: runId });
  });

  const owned = (userId: UserId, runId: BotRunId) =>
    Effect.gen(function* () {
      const [row] = yield* query((db) =>
        db
          .select()
          .from(botRun)
          .where(and(eq(botRun.id, runId), eq(botRun.userId, userId))),
      );
      if (!row) return yield* new NotFound({ entity: "BotRun", id: runId });
      return row;
    });

  const eventPage = (runId: BotRunId, after: number) =>
    query((db) =>
      db
        .select()
        .from(botRunEvent)
        .where(and(eq(botRunEvent.runId, runId), gt(botRunEvent.seq, after)))
        .orderBy(asc(botRunEvent.seq))
        .limit(250),
    );

  return {
    submit,
    delegate,
    recover,
    claimNext,
    finish,
    cancel,
    manageChild,
    write: (claim: BotClaim, action: (tx: DatabaseTransaction) => Promise<void>) =>
      withClaim(claim, action),
    get: owned,
    // The authenticated worker's lease determines which bot can read, including on continuations.
    evidence: (claim: BotClaim, botId?: BotId) =>
      claim.botId !== AVA_BOT_ID && botId !== undefined && claim.botId !== botId
        ? Effect.fail(new OrchestrationError({ reason: "This bot can only read its own work." }))
        : withClaim(claim, async (tx, row) => {
            const scope = botId ?? (row.botId === AVA_BOT_ID ? undefined : row.botId);
            const chats = await tx
              .select({
                runId: botRun.id,
                threadId: botRun.threadId,
                botId: botRun.botId,
                text: botRun.result,
              })
              .from(botRun)
              .where(
                and(
                  eq(botRun.userId, row.userId),
                  scope ? eq(botRun.botId, scope) : undefined,
                  inArray(botRun.status, ["completed", "needs-input"]),
                ),
              )
              .orderBy(desc(botRun.requestedAt), desc(botRun.id))
              .limit(20);
            const overnight = await tx
              .select({
                runId: cloudRun.id,
                botId: cloudRun.botId,
                status: cloudRun.status,
                scheduledFor: cloudRun.scheduledFor,
                summary: cloudRun.summary,
              })
              .from(cloudRun)
              .where(
                and(
                  eq(cloudRun.userId, row.userId),
                  scope ? eq(cloudRun.botId, scope) : undefined,
                  inArray(cloudRun.status, ["succeeded", "failed", "cancelled"]),
                ),
              )
              .orderBy(desc(cloudRun.scheduledFor), desc(cloudRun.id))
              .limit(20);
            return { chats, overnight };
          }),
    events: (userId: UserId, runId: BotRunId, after = -1) =>
      owned(userId, runId).pipe(Effect.andThen(eventPage(runId, after))),
    heartbeat: (claim: BotClaim) =>
      withClaim(claim, async (tx, row, now) => {
        if (row.cancelRequested) return false;
        await tx
          .update(botRun)
          .set({ leaseExpiresAt: new Date(now.getTime() + RUN_LEASE_MS) })
          .where(eq(botRun.id, row.id));
        return true;
      }),
    chunks: (claim: BotClaim, chunks: ReadonlyArray<UIMessageChunk>) =>
      withClaim(claim, (tx, row) =>
        appendEvents(
          tx,
          row.id,
          chunks.map((chunk) => ({ type: "chunk", chunk })),
        ),
      ),
    stream: (userId: UserId, runId: BotRunId, after = -1) =>
      Effect.gen(function* () {
        yield* owned(userId, runId);
        const stream = Stream.paginate(after, (cursor) =>
          Effect.gen(function* () {
            while (true) {
              const events = yield* eventPage(runId, cursor);
              if (events.length) {
                const chunks = events.flatMap(({ event }): UIMessageChunk[] =>
                  event.type === "chunk" ? [event.chunk] : [],
                );
                const end = events.find(
                  ({ event }) =>
                    event.type === "status" &&
                    (terminal(event.status) || event.status === "needs-input"),
                );
                if (end) {
                  if (end.event.type === "status" && end.event.status === "interrupted") {
                    chunks.push({
                      type: "error",
                      errorText: "The worker stopped before this turn finished.",
                    });
                  }
                  if (end.event.type === "status" && end.event.status === "cancelled")
                    chunks.push({ type: "abort" });
                  return [chunks, Option.none<number>()] as const;
                }
                return [chunks, Option.some(events.at(-1)!.seq)] as const;
              }
              yield* owned(userId, runId);
              yield* Effect.sleep("300 millis");
            }
          }),
        );
        return yield* Stream.toReadableStreamEffect(stream);
      }),
  };
});

export class BotOrchestrator extends Context.Service<
  BotOrchestrator,
  Effect.Success<typeof makeStore>
>()("avenire/ai/BotOrchestrator") {}
export const BotOrchestratorLive = Layer.effect(BotOrchestrator, makeStore);
