import { BotRunId, BotId, isChatBot, ThreadId, UserId } from "@avenire/contracts";
import { isToolUIPart, type UIMessageChunk } from "ai";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import { Ruth } from "../agents/ruth.ts";
import { coalesceChunks } from "../cloud/events.ts";
import {
  MAX_DEPTH,
  BotOrchestrator,
  OrchestrationError,
  type BotClaim,
  type BotOutcome,
} from "./store.ts";

export class BotExecutor extends Context.Service<
  BotExecutor,
  {
    execute: (
      claim: BotClaim,
      signal: AbortSignal,
    ) => Effect.Effect<BotOutcome, OrchestrationError>;
  }
>()("avenire/ai/BotExecutor") {}

export const ChatExecutorLive = Layer.effect(
  BotExecutor,
  Effect.gen(function* () {
    const context = yield* Effect.context<never>();
    const ruth = yield* Ruth;
    const orchestrator = yield* BotOrchestrator;
    return BotExecutor.of({
      execute: Effect.fn("ChatExecutor.execute")(function* (claim, signal) {
        if (!isChatBot(claim.botId)) {
          return { status: "failed", text: "This bot has no configured executor." } as const;
        }
        const ancestors: string[] = [];
        let parent: Pick<BotClaim, "input" | "parentRunId" | "botId"> = claim;
        while (parent.parentRunId && ancestors.length < MAX_DEPTH) {
          parent = yield* orchestrator
            .get(UserId.make(claim.userId), BotRunId.make(parent.parentRunId))
            .pipe(
              Effect.mapError(
                (cause) => new OrchestrationError({ reason: "Parent unavailable", cause }),
              ),
            );
          ancestors.push(parent.botId);
        }
        const request =
          claim.input.kind === "chat"
            ? claim.input.request
            : parent?.input.kind === "chat"
              ? {
                  ...parent.input.request,
                  message: {
                    id: claim.id,
                    role: "user",
                    parts: [{ type: "text", text: claim.input.brief }],
                  },
                }
              : undefined;
        if (!request) return { status: "failed", text: "No original request." } as const;
        let delegated = false;
        let outcome: BotOutcome = { status: "completed", text: "" };
        const stream = yield* ruth
          .chat(
            {
              ...request,
              userId: UserId.make(claim.userId),
              threadId: ThreadId.make(claim.threadId),
            },
            {
              signal,
              manageChild: (id, stop) =>
                Effect.runPromiseWith(context)(orchestrator.manageChild(claim, id, stop), {
                  signal,
                }),
              ancestors,
              delegatedResults: claim.results,
              delegate: async ({ botId, brief }, id) => {
                const receipt = await Effect.runPromiseWith(context)(
                  orchestrator.delegate(claim, BotId.make(botId), id, brief),
                  { signal },
                );
                delegated = true;
                return receipt;
              },
              write: (action) => orchestrator.write(claim, action),
              onResponse: (message) => {
                const text = message.parts
                  .flatMap((part) => (part.type === "text" ? [part.text] : []))
                  .join("\n");
                const needsInput = message.parts.some(
                  (part) =>
                    isToolUIPart(part) &&
                    (part.state === "approval-requested" ||
                      (part.type === "tool-ask_user" && part.state === "input-available")),
                );
                const question = message.parts.find(
                  (part) => part.type === "tool-ask_user" && part.state === "input-available",
                );
                const prompt =
                  question?.type === "tool-ask_user" ? question.input?.question : undefined;
                outcome = needsInput
                  ? {
                      status: "needs-input",
                      text: prompt || "Review request",
                      messageId: message.id,
                    }
                  : { status: "completed", text };
              },
            },
          )
          .pipe(
            Effect.mapError(
              (cause) =>
                new OrchestrationError({ reason: "Could not start the chat turn.", cause }),
            ),
          );

        let errored = false;
        yield* Stream.fromReadableStream<UIMessageChunk, OrchestrationError>({
          evaluate: () => stream,
          onError: (cause) =>
            new OrchestrationError({ reason: "The chat stream stopped early.", cause }),
        }).pipe(
          Stream.groupedWithin(32, "100 millis"),
          Stream.runForEach((chunks) => {
            errored ||= chunks.some((chunk) => chunk.type === "error" || chunk.type === "abort");
            return orchestrator.chunks(
              claim,
              coalesceChunks(
                chunks.filter(
                  (c) =>
                    !(delegated && c.type === "finish") &&
                    !(claim.results.length && c.type === "start"),
                ),
              ),
            );
          }),
        );
        return errored ? { status: "failed", text: "The chat turn could not finish." } : outcome;
      }),
    });
  }),
);

export const executeBotClaim = Effect.fn("BotOrchestrator.execute")(function* (claim: BotClaim) {
  const orchestrator = yield* BotOrchestrator;
  const executor = yield* BotExecutor;
  const controller = new AbortController();
  const heartbeat = Effect.gen(function* () {
    while (true) {
      yield* Effect.sleep("2 seconds");
      if (yield* orchestrator.heartbeat(claim)) continue;
      controller.abort();
      return { status: "cancelled", text: "The user stopped this turn." } satisfies BotOutcome;
    }
  }).pipe(Effect.onError(() => Effect.sync(() => controller.abort())));
  const work = executor.execute(claim, controller.signal).pipe(
    Effect.catchTag("OrchestrationError", (error) =>
      Effect.logWarning("Bot turn execution failed", {
        runId: claim.id,
        reason: error.reason,
      }).pipe(
        Effect.andThen(orchestrator.chunks(claim, [{ type: "error", errorText: error.reason }])),
        Effect.as<BotOutcome>({ status: "failed", text: error.reason }),
      ),
    ),
  );
  const outcome = yield* Effect.raceFirst(work, heartbeat).pipe(
    Effect.ensuring(Effect.sync(() => controller.abort())),
  );
  yield* orchestrator.finish(claim, outcome);
});

export const BotWorkerLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const orchestrator = yield* BotOrchestrator;
    const fibers = yield* FiberSet.make();
    const tick = Effect.gen(function* () {
      yield* orchestrator.recover();
      const available = 8 - (yield* FiberSet.size(fibers));
      for (let index = 0; index < available; index++) {
        const claim = yield* orchestrator.claimNext();
        if (Option.isNone(claim)) return;
        yield* executeBotClaim(claim.value).pipe(
          Effect.catchCause((cause) =>
            Cause.hasInterrupts(cause)
              ? Effect.void
              : Effect.logError("Bot turn stopped before settlement", { runId: claim.value.id }),
          ),
          FiberSet.run(fibers),
        );
      }
    });
    yield* tick.pipe(
      Effect.catchTag("OrchestrationError", (error) =>
        Effect.logError("Bot queue tick failed", error.reason),
      ),
      Effect.repeat(Schedule.spaced("500 millis")),
      Effect.forkScoped,
    );
  }),
);
