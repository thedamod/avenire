import { BotOrchestrator } from "@avenire/ai/orchestration";
import { BotRunId, RUTH_CHAT_RUN_HEADER, RuthChatRequest, RuthChatStop } from "@avenire/contracts";
import { createUIMessageStreamResponse } from "ai";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { HttpRequestError, readJsonBody } from "~/server/http";
import { runRoute } from "~/server/runtime";
import { assertMutationOrigin, requireUser } from "~/server/session";

export const runtime = "nodejs";
export const POST = (request: Request) =>
  runRoute(
    Effect.gen(function* () {
      yield* assertMutationOrigin(request);
      const userId = yield* requireUser(request);
      const body = yield* readJsonBody(request);
      const input = yield* Schema.decodeUnknownEffect(RuthChatRequest)(body).pipe(
        Effect.mapError(
          () => new HttpRequestError({ status: 400, message: "Invalid chat request." }),
        ),
      );
      const commandId = request.headers.get("idempotency-key")?.trim();
      if (commandId !== undefined && (!commandId || commandId.length > 160)) {
        return yield* new HttpRequestError({ status: 400, message: "Invalid idempotency key." });
      }
      const orchestrator = yield* BotOrchestrator;
      const { runId } = yield* orchestrator.submit(userId, input, commandId && `chat:${commandId}`);
      const stream = yield* orchestrator.stream(userId, runId);
      return createUIMessageStreamResponse({ stream, headers: { [RUTH_CHAT_RUN_HEADER]: runId } });
    }).pipe(
      Effect.catchTags({
        NotFound: () =>
          Effect.succeed(Response.json({ error: "Thread not found." }, { status: 404 })),
      }),
    ),
  );

export const GET = (request: Request) =>
  runRoute(
    Effect.gen(function* () {
      const userId = yield* requireUser(request);
      const url = new URL(request.url);
      const id = url.searchParams.get("runId");
      if (!id)
        return yield* new HttpRequestError({ status: 400, message: "A chat run ID is required." });
      const orchestrator = yield* BotOrchestrator;
      const stream = yield* orchestrator.stream(userId, BotRunId.make(id));
      return createUIMessageStreamResponse({ stream });
    }).pipe(
      Effect.catchTag("NotFound", () =>
        Effect.succeed(Response.json({ error: "Run not found." }, { status: 404 })),
      ),
    ),
  );

export const DELETE = (request: Request) =>
  runRoute(
    Effect.gen(function* () {
      yield* assertMutationOrigin(request);
      const userId = yield* requireUser(request);
      const input = yield* Schema.decodeUnknownEffect(RuthChatStop)(
        yield* readJsonBody(request),
      ).pipe(
        Effect.mapError(
          () => new HttpRequestError({ status: 400, message: "A chat run ID is required." }),
        ),
      );
      const orchestrator = yield* BotOrchestrator;
      yield* orchestrator.cancel(userId, input.runId);
      return new Response(null, { status: 204 });
    }).pipe(
      Effect.catchTag("NotFound", () =>
        Effect.succeed(Response.json({ error: "Run not found." }, { status: 404 })),
      ),
    ),
  );
