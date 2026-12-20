/** Server-owned AI SDK agent; Daytona is an isolated persistent tool target. */
import { CloudBoxes, type CloudBox } from "@avenire/cloud/cloud-box";
import {
  CloudRunId,
  MessageId,
  NotFound,
  ThreadId,
  UserId,
  type AnswerUI,
  type HydrationResult,
} from "@avenire/contracts";
import { Database } from "@avenire/database/client";
import { Mailer } from "@avenire/emailer/mailer";
import {
  cloudHydration,
  cloudRun,
  cloudTask,
  cloudToolCall,
  cloudWorkspaceFile,
  file,
  pendingApproval,
  ruthMessage,
  ruthThread,
  sandboxUsage,
  user,
  userSettings,
  type CloudTaskRow,
} from "@avenire/database/schema";
import { hydrate, cloudToolRegistrations, type CloudToolServices } from "../cloud/tools.ts";
import { makeRunEventWriter, type RunEventWriter } from "../cloud/events.ts";
import { inputsRootFor, runPaths, RUN_WALL_CLOCK } from "../cloud/paths.ts";
import { withToolJournal } from "../cloud/journal.ts";
import { newId } from "@avenire/shared/id";
import { AssetStore } from "../outputs/assets.ts";
import { matplotlibrc, VISUAL_THEME_MANIFEST } from "../outputs/visual-theme.ts";
import { cloudVisualTools } from "../cloud/visuals.ts";
import { and, asc, desc, eq, inArray, like, sql } from "drizzle-orm";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Crypto from "effect/Crypto";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import { makeRunPrompt } from "../prompts/cloud.ts";
import { projectAnswerText, compileAnswerText } from "../answer-ui/stream.ts";
import { lookupAnswerSource } from "../answer-ui/source-lookup.ts";
import { resolveReportFigures } from "../answer-ui/source-stream.ts";
import { readFiles, richReportMessage } from "./cloud-report.ts";
import { createAgent } from "./factory.ts";
import { RuthModels, RuthModelsLive, RUTH_MODEL_NAMES } from "../models/index.ts";
import { createImageTransport } from "../tools/images.ts";
import { RUTH_TOOL_SPECS, RUTH_TOOL_POLICY, type RuthToolName } from "../tools/specs.ts";
import { ruthKitTools } from "../tools/library.ts";
import type { ToolRegistration } from "../tools/registration.ts";
import { toAiSdkTools } from "../tools/ai-sdk.ts";
import { makeComputerRegistry, shellQuote, type ComputerServices } from "../tools/computer.ts";
import { sandboxToolRegistry } from "../tools/sandbox-tools.ts";
import { recordingRegistry, finalizeRecording } from "../tools/recording.ts";
import type { RuthToolServices } from "../tools/ruth.ts";
import {
  runCloudLoop,
  pendingToolCalls,
  CloudLoopError,
  type LoopCheckpoint,
} from "./cloud-loop.ts";

export { buildReport, reportMessage } from "./cloud-report.ts";
export { RUN_WALL_CLOCK } from "../cloud/paths.ts";
export class RuthCloudError extends Schema.TaggedError<RuthCloudError>()("RuthCloudError", {
  runId: Schema.String,
  reason: Schema.String,
  cause: Schema.optionalKey(Schema.Defect()),
}) {}
class RunCancelled extends Schema.TaggedError<RunCancelled>()("RunCancelled", {}) {}
class LeaseLost extends Schema.TaggedError<LeaseLost>()("LeaseLost", {}) {}
/** A claimed run: `lease` is the fencing token claimRun wrote, and the only one this executor may use. */
export interface CloudClaim {
  readonly runId: CloudRunId;
  readonly lease: string;
}
export class RuthCloud extends Context.Service<
  RuthCloud,
  {
    readonly execute: (claim: CloudClaim) => Effect.Effect<void, RuthCloudError>;
  }
>()("avenire/ai/RuthCloud") {}
export interface RuthCloudOptions {
  readonly appUrl: string;
  readonly maxActions?: number;
  readonly maxCost?: number;
  readonly answerUI?: boolean;
  readonly hydrate?: typeof hydrate;
}
export const cloudUsageSegments = (start: number, end: number) => {
  const segments: { day: string; seconds: number }[] = [];
  for (let cursor = start; cursor < end;) {
    const date = new Date(cursor);
    const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
    const until = Math.min(midnight, end);
    segments.push({
      day: date.toISOString().slice(0, 10),
      seconds: Math.ceil((until - cursor) / 1000),
    });
    cursor = until;
  }
  return segments;
};

/** The most specific human-readable reason in a failure: its reason/detail plus the cause's message. */
const describeFailure = (error: unknown): string | undefined => {
  if (typeof error !== "object" || error === null) return undefined;
  const fields = error as {
    reason?: unknown;
    detail?: unknown;
    message?: unknown;
    cause?: unknown;
  };
  const own = [fields.reason, fields.detail].find((value) => typeof value === "string") as
    | string
    | undefined;
  const cause =
    typeof fields.cause === "object" && fields.cause !== null && "message" in fields.cause
      ? String((fields.cause as { message: unknown }).message)
      : undefined;
  const text = [own ?? (typeof fields.message === "string" ? fields.message : undefined), cause]
    .filter(Boolean)
    .join(": ");
  return text ? text.slice(0, 1_000) : undefined;
};
export const makeRuthCloud = Effect.fn("RuthCloud.make")(function* (options: RuthCloudOptions) {
  const database = yield* Database;
  const mailer = yield* Mailer;
  const boxes = yield* CloudBoxes;
  const assets = yield* AssetStore;
  const crypto = yield* Crypto.Crypto;
  const models = yield* RuthModels;
  const services = yield* Effect.context<CloudToolServices | RuthToolServices | ComputerServices>();
  const hydrationServices = services;
  const hydrateRule = options.hydrate ?? hydrate;
  const answerUI = options.answerUI ?? true;
  const appUrl = options.appUrl.replace(/\/$/, "");
  const bestEffort = <A, E>(step: string, program: Effect.Effect<A, E>) =>
    program.pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterrupts(cause)
          ? Effect.interrupt
          : Effect.logWarning(`Ruth Cloud ${step} failed`).pipe(Effect.as(undefined)),
      ),
    );
  const execute = Effect.fn("RuthCloud.execute")(function* ({ runId, lease }: CloudClaim) {
    const loaded = yield* database.use((db) =>
      db.query.cloudRun.findFirst({ where: eq(cloudRun.id, runId) }),
    );
    if (!loaded) return yield* new RuthCloudError({ runId, reason: "Run not found" });
    const terminalRecovery = ["succeeded", "failed", "cancelled"].includes(loaded.status);
    if (terminalRecovery && (!loaded.leasedBy || loaded.usage.cleanupComplete)) return;
    // The lease may have expired and been reclaimed while this claim waited for a permit.
    if (loaded.leasedBy !== lease) return;
    const run = loaded;
    const userId = UserId.make(run.userId);
    const leaseOwner = lease;
    const ownedWhere = and(eq(cloudRun.id, runId), eq(cloudRun.userId, userId));
    const fencedWhere = and(ownedWhere, eq(cloudRun.leasedBy, leaseOwner));
    let task: CloudTaskRow | undefined;
    let box: CloudBox | undefined;
    /** False when the box was replaced since the run started: a recording cannot outlive its box. */
    let recordingReachable = true;
    let recording: { id: string; url: string } | null = null;
    let writer: RunEventWriter | undefined;
    let boxStartedAt: number | undefined;
    const hydrations: HydrationResult[] = [];
    const hydrationFailures: string[] = [];
    const logStep = (step: string) =>
      Effect.logInfo("Ruth Cloud step", { step, userId, runId, taskId: run.taskId });
    const snapshot = () => database.use((db) => db.query.cloudRun.findFirst({ where: ownedWhere }));
    const cancelled = Effect.fn("RuthCloud.checkCancellation")(function* () {
      const current = yield* snapshot();
      if (!current) return yield* new NotFound({ entity: "CloudRun", id: runId });
      if (current.leasedBy !== leaseOwner) return yield* new LeaseLost({});
      if (current.status === "cancelled") return yield* new RunCancelled({});
      return current;
    });
    const events = Effect.fn("RuthCloud.events")(function* () {
      writer ??= yield* makeRunEventWriter(runId);
      return writer;
    });
    /** Delivery is best effort and a lost fence is the only failure that matters to the run. */
    const deliver = (write: (log: RunEventWriter) => RunEventWriter["begin"]) =>
      events().pipe(
        Effect.flatMap(write),
        Effect.catchTag("RunEventConflict", () => Effect.fail(new LeaseLost({}))),
        Effect.catchTag("DatabaseError", (error) =>
          Effect.logWarning("Cloud run events are unavailable", { runId, error }),
        ),
      );
    const emit = (chunks: ReadonlyArray<import("ai").UIMessageChunk>) =>
      deliver((log) => log.append(chunks));
    /** The agent starts and stops recordings with screen_record; only one it left running is finalised here. */
    const stopRecording = Effect.fn("RuthCloud.stopRecording")(function* () {
      if (!box || !recordingReachable) return;
      const current = yield* snapshot();
      if (current?.leasedBy !== leaseOwner) return yield* new LeaseLost({});
      const id = current.recordingId;
      if (!id) return;
      const finalized = yield* finalizeRecording({
        sandbox: box.sandbox,
        recordingId: id,
        ctx: { userId, runId },
        title: "Ruth Cloud session recording",
      }).pipe(Effect.provideService(AssetStore, assets));
      recording = { id: finalized.asset.id, url: finalized.asset.url };
      // Keep the identity through report commit so a crash can recover the same asset/link.
    });
    /** The run's last event: the stream routes close on it. Safe to call more than once. */
    const endEvents = (status: "succeeded" | "failed" | "cancelled", error?: string) =>
      events().pipe(
        Effect.flatMap((log) =>
          log.end(
            status === "cancelled"
              ? [{ type: "abort", reason: "The run was cancelled." }]
              : status === "failed"
                ? [
                    { type: "error", errorText: error ?? "The run failed." },
                    { type: "finish", finishReason: "error" },
                  ]
                : [{ type: "finish", finishReason: "stop" }],
          ),
        ),
        Effect.ignore({ log: "Warn", message: "Could not close the Cloud run event log" }),
      );
    const finishReport = Effect.fn("RuthCloud.finishReport")(function* (
      status: "succeeded" | "failed" | "cancelled",
      summary: string,
      error?: string,
    ) {
      if (!task) {
        yield* database.use((db) =>
          db
            .update(cloudRun)
            .set({ status, error: error ?? null, finishedAt: sql`now()` })
            .where(ownedWhere),
        );
        yield* endEvents(status, error);
        return;
      }
      const current = yield* snapshot();
      if (!current) return yield* new NotFound({ entity: "CloudRun", id: runId });
      yield* stopRecording().pipe(
        Effect.onError(() => bestEffort("stop after recording failure", boxes.stop(userId))),
      );
      const manifests = yield* database.use((db) =>
        db.query.cloudHydration.findMany({
          where: and(eq(cloudHydration.runId, runId), eq(cloudHydration.userId, userId)),
          orderBy: [asc(cloudHydration.createdAt)],
        }),
      );
      // Outputs are exact by key, not by location: they may be filed anywhere or sit in the Inbox.
      const produced = yield* database.use((db) =>
        db
          .select({ id: file.id, title: file.title })
          .from(file)
          .where(
            and(
              eq(file.userId, userId),
              eq(file.source, "ruth-cloud"),
              like(file.dedupeKey, `ruth-cloud:${runId}:%`),
            ),
          )
          .orderBy(asc(file.createdAt)),
      );
      const approvals = yield* database.use((db) =>
        db
          .select({
            fileTitle: file.title,
            summary: pendingApproval.summary,
            conflict: pendingApproval.conflict,
          })
          .from(pendingApproval)
          .innerJoin(file, and(eq(pendingApproval.fileId, file.id), eq(file.userId, userId)))
          .where(
            and(
              eq(pendingApproval.userId, userId),
              eq(pendingApproval.runId, runId),
              inArray(pendingApproval.status, ["pending", "conflict"]),
            ),
          )
          .orderBy(asc(pendingApproval.createdAt)),
      );
      const proposedThreadId = yield* newId(ThreadId).pipe(
        Effect.provideService(Crypto.Crypto, crypto),
      );
      yield* database.use((db) =>
        db
          .insert(ruthThread)
          .values({ id: proposedThreadId, userId, kind: "ruth-cloud", title: "Ruth Cloud" })
          .onConflictDoNothing({
            target: ruthThread.userId,
            where: eq(ruthThread.kind, "ruth-cloud"),
          }),
      );
      const thread = yield* database.use((db) =>
        db.query.ruthThread.findFirst({
          where: and(eq(ruthThread.userId, userId), eq(ruthThread.kind, "ruth-cloud")),
        }),
      );
      if (!thread) return yield* new NotFound({ entity: "RuthCloudThread", id: userId });
      const now = DateTime.toDateUtc(yield* DateTime.now);
      const messageId = yield* newId(MessageId).pipe(Effect.provideService(Crypto.Crypto, crypto));
      const person =
        task.delivery.email && status !== "cancelled"
          ? yield* database.use((db) => db.query.user.findFirst({ where: eq(user.id, userId) }))
          : undefined;
      const reportUrl = `${appUrl}/ruth/${thread.id}?message=${messageId}`;
      const taskForReport = task;
      const plainSummary = projectAnswerText(summary);
      let resolved: ReadonlyMap<string, AnswerUI> | undefined;
      // Stable data-part IDs reconcile retries from the already committed execution checkpoint.
      if (answerUI && status === "succeeded" && current.usage?.reportText !== undefined) {
        const regions = compileAnswerText(summary, runId).filter(
          (part) => part.type === "data-answer-ui",
        );
        if (regions.length) {
          const fileIds = readFiles(manifests)
            .filter((f) => !f.skipped)
            .map((f) => f.fileId);
          if (
            regions.some((part) =>
              part.data.nodes.some((node) => typeof node.props.query === "string"),
            )
          ) {
            // Never widen a Cloud query beyond the files actually hydrated for this run.
            resolved = yield* bestEffort(
              "resolve report sources",
              Effect.tryPromise({
                try: (signal) =>
                  resolveReportFigures(
                    regions,
                    (text, abort, kind) =>
                      fileIds.length
                        ? Effect.runPromiseWith(services)(
                            lookupAnswerSource(userId, { fileIds }, text, abort, kind).pipe(
                              Effect.catchTag("DatabaseError", (cause) =>
                                Effect.as(
                                  Effect.logWarning("Report source lookup failed", cause),
                                  undefined,
                                ),
                              ),
                            ),
                            { signal: abort },
                          )
                        : Promise.resolve(undefined),
                    signal,
                  ),
                catch: (cause) =>
                  new RuthCloudError({ runId, reason: "Could not resolve report sources", cause }),
              }),
            );
          }
          yield* emit(
            regions.map((part) => ({
              ...part,
              data: resolved?.get(part.data.regionId) ?? part.data,
            })),
          );
        }
      }
      // Report and terminal state commit together; restart cannot post the same report twice.
      // The status comes back only from the attempt that posted, which alone sends the email.
      const postedStatus = yield* database.useTransaction(async (tx) => {
        const [locked] = await tx.select().from(cloudRun).where(ownedWhere).for("update");
        if (!locked || locked.reportMessageId || locked.leasedBy !== leaseOwner) return undefined;
        const finalStatus = locked.status === "cancelled" ? "cancelled" : status;
        const message = richReportMessage(
          messageId,
          {
            run: { ...locked, status: finalStatus, finishedAt: now },
            task: taskForReport,
            hydrations: manifests,
            produced,
            approvals,
            recording,
            summary: answerUI ? summary : plainSummary,
            appUrl,
            ...(error ? { error: error } : {}),
            hydrationFailures,
          },
          now.toISOString(),
          resolved,
        );
        await tx.insert(ruthMessage).values({
          id: message.id,
          threadId: thread.id,
          userId,
          role: message.role,
          parts: message.parts,
          metadata: message.metadata,
          createdAt: now,
        });
        await tx
          .update(cloudRun)
          .set({
            status: finalStatus,
            summary: plainSummary,
            reportMessageId: messageId,
            finishedAt: now,
            error: error ? error : null,
          })
          .where(ownedWhere);
        return finalStatus;
      });
      if (person && postedStatus && postedStatus !== "cancelled") {
        // The report is committed, so a mail failure is logged and never fails or retries the run.
        // The key makes a replay of this send a no-op at Resend.
        const idempotencyKey = `cloud-run-${runId}`;
        yield* (
          postedStatus === "failed"
            ? mailer.send({
                to: person.email,
                template: "cloud-run-failed",
                idempotencyKey,
                props: {
                  name: person.name,
                  taskTitle: taskForReport.title,
                  reason: error ?? plainSummary,
                  retryUrl: `${appUrl}/cloud`,
                },
              })
            : mailer.send({
                to: person.email,
                template: "morning-digest",
                idempotencyKey,
                props: {
                  name: person.name,
                  date: DateTime.formatIsoDate(
                    DateTime.makeZonedUnsafe(now, { timeZone: taskForReport.timeZone }),
                  ),
                  taskTitle: taskForReport.title,
                  summary: plainSummary.slice(0, 600),
                  filesRead: readFiles(manifests).length,
                  produced: produced.map((file) => ({
                    title: file.title,
                    url: `${appUrl}/library?file=${encodeURIComponent(file.id)}`,
                  })),
                  pendingApprovals: approvals.length,
                  reportUrl,
                },
              })
        ).pipe(
          Effect.catchTag("EmailSendError", (failure) =>
            Effect.logWarning("Ruth Cloud report email failed", { runId, error: failure.message }),
          ),
        );
      }
      yield* endEvents(status, error);
      yield* logStep("report posted and delivery sent");
    });

    /** Bill this attempt's box time (from when it ensured the box). Gaps between attempts, such as
     * worker downtime before a resume, are never billed; a crashed attempt's tail goes unbilled. */
    const meterBox = Effect.fn("RuthCloud.meterBox")(function* () {
      if (boxStartedAt === undefined) return;
      const started = boxStartedAt;
      const end = yield* Clock.currentTimeMillis;
      yield* database.useTransaction(async (tx) => {
        const [current] = await tx.select().from(cloudRun).where(fencedWhere).for("update");
        if (!current) return;
        const from = Math.max(started, current.usage.meteredUntil ?? 0);
        if (end <= from) return;
        for (const segment of cloudUsageSegments(from, end)) {
          // eslint-disable-next-line no-await-in-loop -- These writes commit with the run's metering watermark in this transaction.
          await tx
            .insert(sandboxUsage)
            .values({ userId, day: segment.day, cloudSeconds: segment.seconds })
            .onConflictDoUpdate({
              target: [sandboxUsage.userId, sandboxUsage.day],
              set: { cloudSeconds: sql`${sandboxUsage.cloudSeconds} + ${segment.seconds}` },
            });
        }
        await tx
          .update(cloudRun)
          .set({ usage: { ...current.usage, meteredUntil: end } })
          .where(fencedWhere);
      });
    });
    const cleanup = Effect.fn("RuthCloud.cleanup")(function* () {
      const current = yield* snapshot();
      if (current?.leasedBy !== leaseOwner) return;
      // A failed download/upload/delete remains a cleanup obligation. Stop compute on failure,
      // retaining its fenced lease and recording id so the scheduler can retry the same asset.
      yield* stopRecording().pipe(
        Effect.onError(() => bestEffort("stop after recording failure", boxes.stop(userId))),
      );
      const commands = yield* database.use((db) =>
        db.query.cloudToolCall.findMany({ where: eq(cloudToolCall.runId, runId) }),
      );
      if (box)
        for (const command of commands)
          if (command.sessionId)
            yield* bestEffort("command cleanup", box.endSession(command.sessionId));
      yield* meterBox();
      // Read the setting fresh: terminal recovery runs cleanup without loading the task.
      const retention = yield* database.use((db) =>
        db.query.cloudTask.findFirst({
          columns: { workspace: true },
          where: and(eq(cloudTask.id, run.taskId), eq(cloudTask.userId, userId)),
        }),
      );
      if (retention?.workspace === "delete") {
        yield* boxes.destroy(userId);
        // The cached inputs lived in that box; the next run hydrates into a fresh one.
        yield* database.use((db) =>
          db.delete(cloudWorkspaceFile).where(eq(cloudWorkspaceFile.userId, userId)),
        );
      } else yield* boxes.stop(userId);
      const metered = yield* snapshot();
      yield* database.use((db) =>
        db
          .update(cloudRun)
          .set({
            leasedBy: null,
            leaseExpiresAt: null,
            recordingId: null,
            usage: { ...metered!.usage, cleanupComplete: true },
          })
          .where(fencedWhere),
      );
    });
    const finishCleanup = () =>
      Effect.raceFirst(
        cleanup(),
        Effect.repeat(
          database
            .use((db) =>
              db
                .update(cloudRun)
                .set({ heartbeatAt: sql`now()`, leaseExpiresAt: sql`now() + interval '5 minutes'` })
                .where(fencedWhere)
                .returning({ id: cloudRun.id }),
            )
            .pipe(
              Effect.flatMap((rows) =>
                rows.length ? Effect.void : Effect.fail(new LeaseLost({})),
              ),
            ),
          Schedule.spaced("30 seconds"),
        ),
      );
    if (terminalRecovery) {
      // A stopped box may still hold a recording that was not collected before a worker crash.
      // Reconnect only its recorded identity; never create another sandbox for cleanup.
      box = Option.getOrUndefined(
        run.recordingId && run.sandboxId
          ? yield* boxes.reconnect(userId, run.sandboxId)
          : yield* boxes.running(userId),
      );
      recordingReachable = box?.id === run.sandboxId;
      yield* finishCleanup();
      return;
    }
    const program = Effect.gen(function* () {
      task = yield* database.use((db) =>
        db.query.cloudTask.findFirst({
          where: and(eq(cloudTask.id, run.taskId), eq(cloudTask.userId, userId)),
        }),
      );
      if (!task) return yield* new NotFound({ entity: "CloudTask", id: run.taskId });
      if (run.usage.execution?.status === "completed") {
        box = Option.getOrUndefined(
          run.recordingId && run.sandboxId
            ? yield* boxes.reconnect(userId, run.sandboxId)
            : yield* boxes.running(userId),
        );
        recordingReachable = box?.id === run.sandboxId;
        yield* finishReport("succeeded", run.usage.execution.text);
        return;
      }
      const modelName = run.modelName ?? task.model ?? "ruth-core";
      if (!RUTH_MODEL_NAMES.includes(modelName as (typeof RUTH_MODEL_NAMES)[number]))
        return yield* new RuthCloudError({ runId, reason: "The task model is not registered." });
      const name = modelName as (typeof RUTH_MODEL_NAMES)[number];
      const now = yield* DateTime.now;
      yield* database.use((db) =>
        db
          .update(cloudRun)
          .set({
            status: "provisioning",
            leasedBy: leaseOwner,
            heartbeatAt: sql`now()`,
            leaseExpiresAt: sql`now() + interval '5 minutes'`,
            startedAt: run.startedAt ?? DateTime.toDateUtc(now),
            modelName: name,
            promptVersion: "server-cua-v3-palette-gate",
          })
          .where(
            and(
              ownedWhere,
              run.leasedBy
                ? eq(cloudRun.leasedBy, run.leasedBy)
                : sql`${cloudRun.leasedBy} is null`,
              inArray(cloudRun.status, ["scheduled", "provisioning", "running"]),
            ),
          ),
      );
      // Heartbeat is scoped to this executor, and cancellation interrupts its model/tool program.
      const heartbeat = Effect.gen(function* () {
        yield* cancelled();
        const rows = yield* database.use((db) =>
          db
            .update(cloudRun)
            .set({ heartbeatAt: sql`now()`, leaseExpiresAt: sql`now() + interval '5 minutes'` })
            .where(fencedWhere)
            .returning({ id: cloudRun.id }),
        );
        if (!rows.length) return yield* new LeaseLost({});
      });
      const work = Effect.gen(function* () {
        // Open the stream before provisioning so a watcher sees the run begin immediately.
        yield* deliver((log) => log.begin);
        yield* logStep("ensure workspace");
        boxStartedAt = yield* Clock.currentTimeMillis;
        box = yield* boxes.ensure(userId, task!.network);
        const inputRoot = yield* inputsRootFor({ userId });
        yield* database.use((db) =>
          db
            .update(cloudRun)
            .set({ sandboxId: box!.id, inputsSlug: inputRoot.split("/").at(-1)! })
            .where(fencedWhere),
        );
        const paths = runPaths(runId);
        yield* box.exec(`mkdir -p ${shellQuote(paths.outDir)}`);
        yield* box.writeFile(
          `${paths.runDir}/visual-theme.json`,
          new TextEncoder().encode(JSON.stringify(VISUAL_THEME_MANIFEST)),
        );
        yield* box.writeFile(
          "/home/daytona/.config/matplotlib/matplotlibrc",
          new TextEncoder().encode(matplotlibrc()),
        );
        yield* box.startDesktop;
        recordingReachable = run.sandboxId === null || run.sandboxId === box.id;
        const ctx = {
          agent: "ruth-cloud" as const,
          userId,
          runId,
          fullAccess: false,
          leaseOwner,
          timeZone: task!.timeZone,
        };
        if (!run.messages.length) {
          for (const [index, rule] of task!.preHydration.entries()) {
            yield* cancelled();
            const result = yield* hydrateRule(
              { ...ctx, toolCallId: `pre-hydration-${index}` },
              rule,
              "pre-hydration",
            ).pipe(Effect.provideContext(hydrationServices), Effect.result);
            if (result._tag === "Success") hydrations.push(result.success);
            else hydrationFailures.push("A pre-hydration rule could not complete.");
          }
        }
        const checkpoint: LoopCheckpoint = {
          messages: run.messages.length
            ? run.messages
            : [
                {
                  role: "user",
                  content: makeRunPrompt({
                    answerUI,
                    taskPrompt: task!.prompt,
                    timeZone: task!.timeZone,
                    date: DateTime.formatIsoDate(
                      DateTime.makeZonedUnsafe(now, { timeZone: task!.timeZone }),
                    ),
                    outDir: paths.outDir,
                    hydrations,
                    hydrationFailures,
                  }),
                },
              ],
          stepIndex: run.stepIndex,
          usage: run.usage,
        };
        yield* database.use((db) =>
          db
            .update(cloudRun)
            .set({ status: "running", messages: checkpoint.messages })
            .where(fencedWhere),
        );
        const capabilities = models.capabilities(name);
        const images = createImageTransport(capabilities, models.maxImages);
        const completedTools = yield* database.use((db) =>
          db.query.cloudToolCall.findMany({
            where: and(
              eq(cloudToolCall.runId, runId),
              inArray(cloudToolCall.name, ["computer", "preview_widget"]),
              eq(cloudToolCall.status, "completed"),
            ),
            orderBy: [desc(cloudToolCall.createdAt)],
            limit: models.maxImages,
          }),
        );
        for (const record of completedTools.toReversed())
          if (record.status === "completed") images.attach(record.result);
        const computer = makeComputerRegistry(
          capabilities.screenProfile,
          options.maxActions ?? 500,
          run.usage.actions,
        );
        const base = Object.fromEntries(
          (["search_materials", "list_files", "find_files", "read_file"] as RuthToolName[]).map(
            (key) => [
              key,
              {
                spec: RUTH_TOOL_SPECS[key],
                policy: RUTH_TOOL_POLICY[key],
                execute: ruthKitTools[key] as ToolRegistration<RuthToolServices>["execute"],
              },
            ],
          ),
        );
        const registry = withToolJournal<CloudToolServices | RuthToolServices | ComputerServices>({
          ...base,
          ...cloudToolRegistrations,
          ...cloudVisualTools,
          ...computer.registry,
          ...recordingRegistry,
          publish_asset: sandboxToolRegistry.publish_asset,
        });
        const [preferences] = yield* database.use((db) =>
          db
            .select({ preferences: userSettings.preferences })
            .from(userSettings)
            .where(eq(userSettings.userId, userId)),
        );
        const agent = createAgent({
          kind: "ruth-cloud",
          simpleAnswers: preferences?.preferences.simpleAnswers === true,
          answerUI,
          models,
          name,
          bindTools: () =>
            toAiSdkTools<CloudToolServices | RuthToolServices | ComputerServices>(
              [
                "search_materials",
                "list_files",
                "find_files",
                "read_file",
                ...Object.keys(registry),
              ],
              ctx,
              services,
              registry,
              images,
            ),
        });
        const deadline = (run.startedAt?.getTime() ?? now.epochMilliseconds) + RUN_WALL_CLOCK;
        const result = yield* runCloudLoop({
          model: agent.model,
          system: agent.system,
          answerUI,
          tools: agent.tools,
          images,
          capabilities,
          checkpoint,
          deadline,
          maxActions: options.maxActions ?? 500,
          maxCost: options.maxCost ?? 5,
          check: () => cancelled().pipe(Effect.asVoid),
          emit,
          save: (state) =>
            database
              .useTransaction(async (tx) => {
                const rows = await tx
                  .update(cloudRun)
                  .set({
                    messages: state.messages,
                    stepIndex: state.stepIndex,
                    usage: { ...state.usage, actions: computer.actions() },
                  })
                  .where(fencedWhere)
                  .returning({ id: cloudRun.id });
                if (!rows.length) return false;
                for (const call of pendingToolCalls(state.messages)) {
                  // eslint-disable-next-line no-await-in-loop -- Tool intents commit atomically with this step's messages and usage.
                  await tx
                    .insert(cloudToolCall)
                    .values({
                      runId,
                      toolCallId: call.toolCallId,
                      name: call.toolName,
                      status: "pending",
                      input: call.input,
                    })
                    .onConflictDoNothing();
                }
                return true;
              })
              .pipe(
                Effect.flatMap((saved) => (saved ? Effect.void : Effect.fail(new LeaseLost({})))),
              ),
        });
        const current = yield* cancelled();
        if (current.error) return yield* new RuthCloudError({ runId, reason: current.error });
        yield* finishReport(
          "succeeded",
          result.checkpoint.usage.reportText ??
            current.summary ??
            result.text ??
            "Ruth Cloud finished.",
        );
      });
      const remaining = Math.max(
        1,
        (run.startedAt?.getTime() ?? now.epochMilliseconds) +
          RUN_WALL_CLOCK -
          (yield* Clock.currentTimeMillis),
      );
      yield* Effect.raceFirst(work, Effect.repeat(heartbeat, Schedule.spaced("30 seconds"))).pipe(
        Effect.timeoutOrElse({
          duration: remaining,
          orElse: () =>
            Effect.fail(
              new CloudLoopError({ reason: "The run exceeded its four-hour wall-clock limit." }),
            ),
        }),
      );
    });
    yield* program.pipe(
      Effect.catchCause((cause) =>
        Effect.gen(function* () {
          const error = Cause.findErrorOption(cause);
          const current = yield* snapshot();
          if (
            Cause.hasInterrupts(cause) ||
            (Option.isSome(error) && error.value instanceof LeaseLost)
          ) {
            // Worker shutdown is recoverable: keep recorder/commands/box and messages intact.
            yield* bestEffort("metering", meterBox());
            yield* database.use((db) =>
              db
                .update(cloudRun)
                .set({ leaseExpiresAt: sql`now()` })
                .where(fencedWhere),
            );
            return;
          }
          if (current?.leasedBy !== leaseOwner) return;
          const cancelledRun =
            current.status === "cancelled" ||
            (Option.isSome(error) && error.value instanceof RunCancelled);
          const retryableFailure =
            Option.isSome(error) &&
            typeof error.value === "object" &&
            error.value !== null &&
            "_tag" in error.value &&
            (["CloudError", "SandboxUnavailable"].includes(String(error.value._tag)) ||
              (error.value instanceof CloudLoopError && error.value.retryable));
          const failures = current.usage.resumeFailures ?? 0;
          if (!cancelledRun && task && retryableFailure && failures + 1 < task.maxAttempts) {
            yield* bestEffort("metering", meterBox());
            yield* database.use((db) =>
              db
                .update(cloudRun)
                .set({
                  usage: { ...current.usage, resumeFailures: failures + 1 },
                  leaseExpiresAt: sql`now() + interval '5 minutes'`,
                })
                .where(fencedWhere),
            );
            yield* Effect.logWarning("Ruth Cloud will resume after an infrastructure failure", {
              runId,
              failures: failures + 1,
              error: describeFailure(Option.getOrUndefined(error)),
            });
            return;
          }
          yield* finishReport(
            cancelledRun ? "cancelled" : "failed",
            current.summary ?? "Ruth Cloud could not finish this task.",
            cancelledRun
              ? undefined
              : (describeFailure(Option.getOrUndefined(error)) ?? "The Cloud executor failed."),
          );
        }),
      ),
    );
    const current = yield* snapshot();
    if (current && ["succeeded", "failed", "cancelled"].includes(current.status))
      yield* finishCleanup();
  });
  return RuthCloud.of({
    execute: (claim) =>
      execute(claim).pipe(
        Effect.provideContext(services),
        Effect.mapError((cause) =>
          cause instanceof RuthCloudError
            ? cause
            : new RuthCloudError({
                runId: claim.runId,
                reason: "The Cloud executor failed.",
                cause,
              }),
        ),
      ),
  });
});
export const RuthCloudLive = Layer.effect(
  RuthCloud,
  Effect.gen(function* () {
    const appUrl = yield* Config.String("APP_URL").pipe(
      Config.withDefault("https://avenire.space"),
    );
    const maxCost = yield* Config.Number("RUTH_CLOUD_MAX_COST_USD").pipe(Config.withDefault(5));
    const answerUI = yield* Config.Boolean("RUTH_ANSWER_UI").pipe(Config.withDefault(true));
    return yield* makeRuthCloud({ appUrl, maxCost, answerUI });
  }),
).pipe(Layer.provide(RuthModelsLive));
